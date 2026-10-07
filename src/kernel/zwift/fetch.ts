import { log } from '../debug';
import { CancelledError, TTL, type Pages } from '../pages/pages';
import type { ZActivity, ZEntry, ZEvent, ZResults, ZRideData, ZSubgroup } from './api';
import { toReplayPage, type ZwiftRace } from './convert';
import { routeMeta } from './routeData';
import { zwiftPath } from './routes';

// A zwift.com race, fetched through the zwift.com tab (the bookmarklet, with the login that page
// carries) and this browser's cache: the event, every category on the same course, their results,
// and each rider's activity and ride data. Written as a replay page (convert.ts) for the viewer.

const DAY = 24 * 3600 * 1000;
const PAGE = 50;

export interface ZwiftLoad {
  /** The race as a replay page. */
  html: string;
  /** Categories left out because they rode another course. */
  skipped: string[];
  /** Riders whose ride data couldn't be had (a private activity, mostly). */
  noData: number;
}

export class LoginError extends Error {
  constructor() {
    super('zwift.com says you are not logged in any more: reload the zwift.com page and click the bookmarklet again');
  }
}

/** Results and ride data of a race that ended two days ago don't change any more. */
function keepFor(eventStart: string): number {
  const age = Date.now() - Date.parse(eventStart);
  return age > 2 * DAY ? TTL.replay : TTL.freshReplay;
}

export async function fetchZwiftRace(pages: Pages, start: string, progress: (label: string, frac: number) => void): Promise<ZwiftLoad> {
  const json = async <T>(path: string, ttl: number | ((html: string) => number)) => {
    try {
      return JSON.parse((await pages.get(path, ttl)).html) as T;
    } catch (e) {
      // The login ran out (they last six hours): nothing else will load either.
      if (e instanceof Error && /HTTP 401\b/.test(e.message)) {
        pages.stop();
        throw new LoginError();
      }
      throw e;
    }
  };

  // Where it was clicked: an event and maybe a category, or one rider's activity in one.
  let eventId: number, subgroupId: number | null = null;
  const ev = /^\/events\/view\/(\d+)(?:\/(\d+))?$/.exec(start);
  if (ev) {
    eventId = +ev[1];
    subgroupId = ev[2] ? +ev[2] : null;
  } else {
    const act = /^\/activity\/(\d+)$/.exec(start);
    if (!act) throw new Error(`not a zwift.com race: ${start}`);
    progress('Fetching the activity', 0.02);
    const a = await json<ZActivity>(zwiftPath.activity(act[1]), TTL.replay);
    const id = a.eventInfo?.id ?? a.eventInfo?.eventId;
    if (!id) throw new Error('this activity is not from an event: open an event race on zwift.com');
    eventId = id;
    subgroupId = a.evenSubgroupId ?? a.eventSubgroupId ?? null;
  }

  progress('Fetching the event', 0.04);
  // Kept like its results: for good once the race is two days old, so it replays from the cache alone.
  const event = await json<ZEvent>(zwiftPath.event(eventId), (html) => keepFor((JSON.parse(html) as ZEvent).eventStart));
  const subgroups = event.eventSubgroups ?? [];
  const picked = subgroups.find((s) => s.id === subgroupId) ?? subgroups[0];
  if (!picked) throw new Error('this event has no categories');
  // Every category riding the same course, the one clicked on first; the replay has one course.
  const same = (s: ZSubgroup) => s.routeId === picked.routeId && s.laps === picked.laps && (s.distanceInMeters ?? 0) === (picked.distanceInMeters ?? 0);
  const chosen = [picked, ...subgroups.filter((s) => s !== picked && same(s))];
  const skipped = subgroups.filter((s) => !chosen.includes(s)).map((s) => s.subgroupLabel);
  const ttl = keepFor(event.eventStart);

  // Results, page by page.
  const groups: ZwiftRace['groups'] = [];
  for (const [k, sg] of chosen.entries()) {
    progress(`Fetching the results · ${sg.subgroupLabel}`, 0.06 + (k / chosen.length) * 0.06);
    const entries: ZEntry[] = [];
    for (let at = 0; ; at += PAGE) {
      const page = (await json<ZResults>(zwiftPath.results(sg.id, at, PAGE), ttl)).entries ?? [];
      entries.push(...page);
      if (page.length < PAGE) break;
    }
    if (entries.length) groups.push({ sg, entries });
  }
  if (!groups.length) throw new Error('this event has no results yet');
  groups.sort((a, b) => chosen.indexOf(a.sg) - chosen.indexOf(b.sg));

  // Each rider's activity, then its ride data: two requests a rider, a few at a time (pages.ts).
  const everyone = groups.flatMap((g) => g.entries).filter((e) => e.activityData?.activityId);
  const rides: ZwiftRace['rides'] = {}, starts: ZwiftRace['starts'] = {};
  let done = 0, noData = 0;
  const tick = () => progress(`Fetching ride data · ${done} / ${everyone.length}`, 0.12 + (done / Math.max(1, everyone.length)) * 0.68);
  tick();
  const routeP = routeMeta(picked.routeId, event.mapId);
  await Promise.all(everyone.map(async (e) => {
    try {
      const a = await json<ZActivity>(zwiftPath.activity(e.activityData!.activityId!), TTL.replay);
      if (a.startDate) starts[e.profileId] = a.startDate;
      const url = a.fitnessData?.fullDataUrl;
      if (!url) throw new Error('no ride data');
      const u = new URL(url);
      rides[e.profileId] = await json<ZRideData>(u.pathname + u.search, TTL.replay);
    } catch (err) {
      if (err instanceof CancelledError || err instanceof LoginError) throw err;
      noData++;
      log(`no ride data for ${e.profileId}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      done++;
      tick();
    }
  }));
  const route = await routeP;
  log(`zwift event ${eventId}: ${groups.map((g) => `${g.sg.subgroupLabel} ${g.entries.length}`).join(', ')}; ${pages.fetched} fetched, the rest cached; route ${route?.name ?? 'unknown'}`);
  return { html: toReplayPage({ event, groups, rides, starts, route }), skipped, noData };
}

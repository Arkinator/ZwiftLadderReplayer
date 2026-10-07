import { log } from '../debug';
import type { RaceData, RiderProfile } from '../model/types';
import { CancelledError, TTL, type Pages } from '../pages/pages';
import { DURATIONS, emptyRace, powerProfile } from '../zwiftpower/profiles';
import type { ZActivity, ZListedActivity, ZRideData } from './api';
import { zwiftPath } from './routes';

// Each rider's power before an open race, from their own recent rides on Zwift: Zwift's power-curve
// API only ever answers for the logged-in rider, but riders' activity lists and ride files are
// open to anyone logged in (except private ones). Their hardest rides of the 90 days before the
// race day go in as races with a power curve, like a ladder profile's, for the W' fit (wbal.ts).

const DAY = 24 * 3600 * 1000;
/** How far back the W' fit looks, days; rides on the race day itself don't count. */
const WINDOW_DAYS = 90;
/** Rides read per rider: their races first, then the hardest by average power. */
const MAX_RIDES = 5;
/** Shorter rides say little about W', ms. */
const MIN_RIDE_MS = 15 * 60 * 1000;
/** Activity list pages read per rider at most, and their size. */
const MAX_PAGES = 6, PAGE = 30;
/** A rider's list changes with every ride, ms. */
const LIST_TTL = DAY;
/** Activity names that say it was a race. */
const RACE_NAME = /\brace\b|\bcrit\b|ladder|\bzrl\b|league|premier|series|\btt\b|time trial|tour de/i;

export interface RideCurve {
  eventId: number | null;
  /** ISO date. */
  date: string;
  /** Best average power by duration, s → W. */
  curveW: Record<number, number>;
  activityId?: string;
  /** The activity's name ("Zwift - Race: …"). */
  name?: string;
}

/** Best average power over each duration, from one sample a second (gaps hold the last value). */
export function bestPowers(ride: Pick<ZRideData, 'timeInSec' | 'powerInWatts'>, durations = DURATIONS): Record<number, number> {
  const n = Math.min(ride.timeInSec.length, ride.powerInWatts.length);
  if (n < 2) return {};
  const t0 = ride.timeInSec[0], len = Math.min(6 * 3600, Math.round(ride.timeInSec[n - 1] - t0) + 1);
  const sum = new Float64Array(len + 1);
  let k = 0;
  for (let s = 0; s < len; s++) {
    while (k + 1 < n && ride.timeInSec[k + 1] - t0 <= s) k++;
    sum[s + 1] = sum[s] + Math.max(0, ride.powerInWatts[k] || 0);
  }
  const out: Record<number, number> = {};
  for (const d of durations) {
    if (d > len) continue;
    let best = 0;
    for (let s = d; s <= len; s++) best = Math.max(best, sum[s] - sum[s - d]);
    if (best > 0) out[d] = Math.round(best / d);
  }
  return out;
}

/** The rides worth reading for a race on `raceDay`: cycling, long enough, in the window; races first, then the hardest. */
export function pickRides(acts: ZListedActivity[], raceDay: string): ZListedActivity[] {
  const end = Date.parse(raceDay.slice(0, 10)), start = end - WINDOW_DAYS * DAY;
  const race = (a: ZListedActivity) => Number(RACE_NAME.test(a.name ?? ''));
  return acts
    .filter((a) => {
      const t = Date.parse(a.startDate ?? '');
      return !a.privateActivity && (a.sport ?? 'CYCLING') === 'CYCLING' && t >= start && t < end && (a.movingTimeInMs ?? 0) >= MIN_RIDE_MS && (a.avgWatts ?? 0) > 0;
    })
    .sort((a, b) => race(b) - race(a) || (b.avgWatts ?? 0) - (a.avgWatts ?? 0))
    .slice(0, MAX_RIDES);
}

/** A profile from the rides' curves, or null without any. */
export function historyProfile(id: number, name: string, rides: RideCurve[]): RiderProfile | null {
  const races = rides.filter((r) => Object.keys(r.curveW).length).map((r) => ({ ...emptyRace(String(r.eventId ?? ''), r.date), curveW: r.curveW }));
  return races.length ? powerProfile(id, name, races) : null;
}

/** A rider's activities before `day` (the window back from it), and the best power of the ones worth reading. */
export async function riderRides(pages: Pages, id: number, day: string): Promise<{ listed: ZListedActivity[]; rides: RideCurve[] }> {
  const json = async <T>(path: string, ttl: number) => JSON.parse((await pages.get(path, ttl)).html) as T;
  const listed: ZListedActivity[] = [];
  const from = Date.parse(day.slice(0, 10)) - WINDOW_DAYS * DAY;
  for (let p = 0; p < MAX_PAGES; p++) {
    const page = await json<ZListedActivity[]>(zwiftPath.activities(id, p * PAGE, PAGE), LIST_TTL);
    listed.push(...page);
    if (page.length < PAGE || Date.parse(page[page.length - 1].startDate ?? '') < from) break;
  }
  const rides: RideCurve[] = [];
  for (const a of pickRides(listed, day)) {
    const act = await json<ZActivity>(zwiftPath.activity(a.id_str), TTL.replay);
    const url = act.fitnessData?.fullDataUrl;
    if (!url) continue;
    const u = new URL(url);
    const ride = await json<ZRideData>(u.pathname + u.search, TTL.replay);
    rides.push({ eventId: act.eventInfo?.id ?? null, date: (a.startDate ?? '').slice(0, 10), curveW: bestPowers(ride), activityId: a.id_str, name: a.name ?? '' });
  }
  return { listed, rides };
}

/** Every rider's power history before the race; riders with nothing public are left out. */
export async function zwiftHistory(pages: Pages, race: RaceData, progress: (done: number, of: number) => void): Promise<RiderProfile[]> {
  const riders = race.riders.filter((r) => r.stream);
  let done = 0;
  progress(0, riders.length);
  const got = await Promise.all(riders.map(async (r) => {
    try {
      return historyProfile(r.id, r.name, (await riderRides(pages, r.id, race.date)).rides);
    } catch (e) {
      if (e instanceof CancelledError) throw e;
      log(`no Zwift power history for ${r.id}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    } finally {
      progress(++done, riders.length);
    }
  }));
  const found = got.filter((p): p is RiderProfile => !!p);
  log(`Zwift power history: ${found.length} of ${riders.length} riders, ${pages.fetched} fetched`);
  return found;
}

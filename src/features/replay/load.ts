import type { Analysis } from '../../kernel/analysis';
import { keepInput, log, logRace } from '../../kernel/debug';
import { ladderVar } from '../../kernel/ladder/extract';
import { isResultPage, replayOfResult } from '../../kernel/ladder/result';
import { ladderPath } from '../../kernel/ladder/routes';
import type { RaceData, RiderProfile } from '../../kernel/model/types';
import { replayTtl, TTL, type Pages } from '../../kernel/pages/pages';
import { analyseRace, readProfiles, readRace, withZp, type RawProfile } from '../../kernel/race';
import { cachedZpHistories, type PowerRace } from '../../kernel/zwiftpower/history';
import { fetchShare, savedLogin, type GistRef } from '../../kernel/share/gist';
import { fetchZwiftRace } from '../../kernel/zwift/fetch';
import type { ZEvent } from '../../kernel/zwift/api';
import { ZWIFT_ORIGIN, zwiftPath } from '../../kernel/zwift/routes';
import { categoryOf, EVENT_TTL, upcoming } from '../../kernel/zwift/scout';
import { HandoffError, type PageUi } from '../../shell/Page';
import { FETCH_SHARE, scoutZwiftEvent, type Input } from '../../shell/start';
import { adoptCorrections } from './corrections';

// Getting a race on screen: the replay page and every rider's profile, from the ladder tab (through
// the cache) or from a file, or a zwift.com race from Zwift's API, then read and analysed.

/** Where a replay opens: a moment to watch (with a few seconds' run-up), or, with `resume`, exactly where it was. */
export interface Start {
  t: number;
  rider: number;
  resume?: { speed: number; playing: boolean };
}

export interface Shown {
  race: RaceData;
  analysis: Analysis | null;
  /** Opened at a moment: start here, following this rider. */
  start?: Start;
  /** What the race was read from, to share it. */
  source: RaceSource;
  /** A zwift.com race: the zwift.com tab, still there to read the riders' power history through. */
  zwift?: Pages;
  /** A ladder race: where its pages came from, for rider pages opened from it (shell/relay.ts). */
  pages?: Pages;
  /** The riders' ZwiftPower races this browser has (a scouting fetched them), for the move model's CP. */
  zp?: Map<number, PowerRace[]>;
}

/** The pages a race was read from, and the gist it came from if it was shared. */
export interface RaceSource {
  html: string;
  profiles: RiderProfile[];
  gist: GistRef | null;
}

export async function loadReplay(input: Input, ui: PageUi): Promise<Shown> {
  if (input.from === 'gist') {
    await ui.step('Fetching the shared race from GitHub', 0.1);
    const shared = await fetchShare(input.gist, savedLogin());
    log(`shared race ${input.gist.owner}/${input.gist.id}: event ${shared.eventId}, ${shared.profiles.length} profiles`);
    keepInput({ source: `gist ${input.gist.owner}/${input.gist.id}`, replay: shared.replay, profiles: [] });
    adoptCorrections(shared.eventId, shared.corrections);
    return show(shared.replay, shared.profiles, 0, ui, false, input.gist);
  }
  if (input.from === 'parcel' && isResultPage(input.parcel.html)) {
    // A saved result page: its replay, if this browser has it (the bookmarklet fetches it otherwise).
    const id = replayOfResult(input.parcel.html);
    if (!id) throw new Error('this result page links no replay');
    return loadReplay({ from: 'ladder', path: ladderPath.replay(id), pages: input.pages }, ui).catch((e: unknown) => {
      throw new Error(`its replay isn't in this browser yet: click the bookmarklet on the result page instead (${e instanceof Error ? e.message : String(e)})`);
    });
  }
  if (input.from === 'parcel') {
    const { parcel } = input;
    // A dropped file: no profiles, except the dev server's saved ones; a race made on another page (a planned race) brings its own.
    keepInput({ source: parcel.source, replay: parcel.html, profiles: [] });
    await ui.step('Reading rider profiles', FETCH_SHARE);
    return show(parcel.html, parcel.profiles ?? await devProfiles(), 0, ui);
  }
  if (input.from === 'zwift') {
    // An event that hasn't started has no race yet: scout who signed up instead.
    const ev = /^\/events\/view\/(\d+)(?:\/(\d+))?$/.exec(input.path);
    if (ev) {
      await ui.step('Fetching the event', 0.03);
      const event = JSON.parse((await input.pages.get(zwiftPath.event(ev[1]), EVENT_TTL)).html) as ZEvent;
      if (upcoming(event, categoryOf(event, ev[2] ? +ev[2] : null))) {
        if (!input.pages.can(zwiftPath.entrants(1, 0))) throw new Error('this event hasn\'t started yet. Reinstall the bookmarklet to scout who signed up for it');
        log(`zwift event ${ev[1]} starts ${event.eventStart}: scouting`);
        return scoutZwiftEvent();
      }
    }
    // No ladder profiles for an open race: the riders' data is what Zwift's results carry.
    const z = await fetchZwiftRace(input.pages, input.path, (label, frac) => ui.progress(label, frac));
    const old = !input.pages.can(zwiftPath.activities(1, 0));
    keepInput({ source: `zwift.com ${input.path}`, replay: z.html, profiles: [] });
    const extra = [
      z.noData ? `${z.noData} without ride data (private)` : '',
      z.skipped.length ? `${z.skipped.join(', ')} left out: another course` : '',
      // Bookmarklets from before it could read riders' activity lists would drop those requests.
      old ? 'reinstall the bookmarklet for W′ from the riders\' rides' : '',
    ].filter(Boolean).join(' · ');
    const shown = await show(z.html, [], 0, ui, false, null, extra);
    return old ? shown : { ...shown, zwift: input.pages };
  }
  if (input.from === 'zwiftpower') {
    // A race on ZwiftPower: it has results but no ride data, so the replay comes from the ladder or zwift.com, as far as they're in this browser.
    const id = Number(/[?&]zid=(\d+)/.exec(input.path)?.[1]);
    if (!id) throw new Error('a rider opens on the rider page');
    const shown = await openAnyRace(input.pages, id, true, [], undefined, ui);
    if (!shown) {
      throw new HandoffError(
        'Fetch the race on zwift.com',
        'ZwiftPower only has the results. Every rider\'s ride, which the replay is built from, comes from Zwift with your zwift.com login, and this tab can\'t use that.',
        `${ZWIFT_ORIGIN}/events/view/${id}`,
        'Open the event on zwift.com',
        'A ladder race? Those aren\'t on zwift.com: click the bookmark on its replay on ladder.cycleracing.club instead.',
      );
    }
    ui.toast(`Loaded ${raceName(shown.race)} from this browser's cache`);
    return shown;
  }
  if (input.from === 'link') throw new Error('a rider opens on the rider page');
  const { pages } = input;
  let path = input.path;
  if (/^\/result\/\d+$/.test(path)) {
    // A fixture's result page: the race is its replay.
    await ui.step('Fetching the result', 0.02);
    const id = replayOfResult((await pages.get(path, TTL.result)).html);
    if (!id) throw new Error('this result has no replay on the ladder site (yet)');
    log(`result ${path}: replay ${id}`);
    path = ladderPath.replay(id);
  }
  await ui.step('Fetching the race replay', 0.05);
  const replay = (await pages.get(path, replayTtl)).html;
  const ids = [...new Set([...(ladderVar<number[]>(replay, 'home') ?? []), ...(ladderVar<number[]>(replay, 'away') ?? [])])];
  let done = 0;
  const tick = () => ui.progress(`Fetching rider profiles · ${done} / ${ids.length}`, 0.1 + (done / Math.max(1, ids.length)) * (FETCH_SHARE - 0.1));
  tick();
  const raw: RawProfile[] = await Promise.all(ids.map((id) =>
    pages.get(ladderPath.profile(id), TTL.profile)
      .then((g) => ({ id, html: g.html }), (err: unknown) => ({ id, error: err instanceof Error ? err.message : String(err) }))
      .finally(() => { done++; tick(); }),
  ));
  log(`ladder page ${path}: ${pages.fetched} pages fetched, the rest from the cache`);
  keepInput({ source: 'bookmarklet', replay, profiles: raw });
  await ui.step('Reading rider profiles', FETCH_SHARE);
  const { profiles, skipped } = readProfiles(raw);
  return { ...(await show(replay, profiles, skipped, ui)), pages };
}

/** A race from the cache (or the ladder tab), quietly: a scouting card's "watch". */
export async function openRace(pages: Pages, eventId: number, profiles: RiderProfile[], start: Shown['start'], ui: PageUi): Promise<Shown> {
  await ui.step('Opening the race', 0.3);
  const { html } = await pages.get(ladderPath.replay(eventId), replayTtl);
  const shown = await show(html, profiles, 0, ui, true, null);
  ui.done();
  return { ...shown, start };
}

/**
 * A race from the rider page's race lists: the ladder replay where there is one (`ladderFirst`),
 * else the race as zwift.com has it, from the cache or a tab that reaches zwift.com. Null when
 * neither can be had from here.
 */
export async function openAnyRace(pages: Pages, eventId: number, ladderFirst: boolean, profiles: RiderProfile[], start: Shown['start'], ui: PageUi): Promise<Shown | null> {
  if (ladderFirst) {
    try {
      return await openRace(pages, eventId, profiles, start, ui);
    } catch (e) {
      log(`no ladder replay of ${eventId}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  try {
    const z = await fetchZwiftRace(pages, `/events/view/${eventId}`, (label, frac) => ui.progress(label, frac));
    const shown = await show(z.html, profiles, 0, ui, true, null);
    ui.done();
    return { ...shown, start };
  } catch (e) {
    ui.done();
    log(`no zwift.com race ${eventId} from here: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

async function show(html: string, profiles: RiderProfile[], skipped: number, ui: PageUi, quiet = false, gist: GistRef | null = null, extra = ''): Promise<Shown> {
  await ui.step('Reading the race', 0.84);
  let race = readRace(html, profiles);
  // The riders' ZwiftPower races this browser has kept: W′ and CP from them too.
  const zp = await cachedZpHistories(race.riders.filter((r) => r.stream).map((r) => r.id));
  if (zp.size) {
    log(`ZwiftPower races of ${zp.size} riders from the cache`);
    race = withZp(race, zp);
  }
  logRace(race);
  await ui.step('Analysing tactics', 0.95);
  const analysis = analyseRace(race);
  const matched = race.riders.filter((r) => r.profile).length;
  const note = profiles.length || skipped ? ` · ${matched} of ${race.riders.length} rider profiles` : '';
  if (!quiet) ui.toast(`Loaded ${raceName(race)}${race.categories ? ` · ${race.riders.length} riders in ${race.categories.join(', ')}` : ''}${note}${extra ? ` · ${extra}` : ''}`);
  return { race, analysis, source: { html, profiles, gist }, zp };
}

/** Dev only: rider profiles from the dev server's /riders.json helper; none in the built page. */
async function devProfiles(): Promise<RiderProfile[]> {
  if (!import.meta.env.DEV) return [];
  try {
    const res = await fetch('/riders.json');
    if (!res.ok) return [];
    const body = (await res.json()) as { profiles?: RiderProfile[]; errors?: { file: string; error: string }[] };
    for (const e of body.errors ?? []) console.warn('[wattson]', `skipped ${e.file}: ${e.error}`);
    log(`dev helper: ${body.profiles?.length ?? 0} rider profiles from rider*.html`);
    return body.profiles ?? [];
  } catch {
    return [];
  }
}

/** What a race is called: the two teams, or an open race's event name. */
export function raceName(race: RaceData): string {
  return race.categories ? race.eventName : `${race.teams.home.name || 'Home'} vs ${race.teams.away.name || 'Away'}`;
}

/** The tab title for a race. */
export function raceTitle(race: RaceData): string {
  return `${raceName(race)} · Wattson`;
}

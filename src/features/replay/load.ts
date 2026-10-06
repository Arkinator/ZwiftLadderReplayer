import type { Analysis } from '../../kernel/analysis';
import { keepInput, log, logRace } from '../../kernel/debug';
import { ladderVar } from '../../kernel/ladder/extract';
import { ladderPath } from '../../kernel/ladder/routes';
import type { RaceData, RiderProfile } from '../../kernel/model/types';
import { replayTtl, TTL, type Pages } from '../../kernel/pages/pages';
import { analyseRace, readProfiles, readRace, type RawProfile } from '../../kernel/race';
import { fetchShare, savedLogin, type GistRef } from '../../kernel/share/gist';
import type { PageUi } from '../../shell/Page';
import { FETCH_SHARE, type Input } from '../../shell/start';
import { adoptCorrections } from './corrections';

// Getting a race on screen: the replay page and every rider's profile, from the ladder tab (through
// the cache) or from a file, then read and analysed.

export interface Shown {
  race: RaceData;
  analysis: Analysis | null;
  /** Opened at a moment: start here, following this rider. */
  start?: { t: number; rider: number };
  /** What the race was read from, to share it. */
  source: RaceSource;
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
  if (input.from === 'parcel') {
    const { parcel } = input;
    const raw = parcel.profiles ?? [];
    keepInput({ source: parcel.source, replay: parcel.html, profiles: raw });
    await ui.step('Reading rider profiles', FETCH_SHARE);
    const { profiles, skipped } = raw.length ? readProfiles(raw) : { profiles: await devProfiles(), skipped: 0 };
    return show(parcel.html, profiles, skipped, ui);
  }
  const { pages, path } = input;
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
  return show(replay, profiles, skipped, ui);
}

/** A race from the cache (or the ladder tab), quietly: a scouting card's "watch". */
export async function openRace(pages: Pages, eventId: number, profiles: RiderProfile[], start: Shown['start'], ui: PageUi): Promise<Shown> {
  await ui.step('Opening the race', 0.3);
  const { html } = await pages.get(ladderPath.replay(eventId), replayTtl);
  const shown = await show(html, profiles, 0, ui, true, null);
  ui.done();
  return { ...shown, start };
}

async function show(html: string, profiles: RiderProfile[], skipped: number, ui: PageUi, quiet = false, gist: GistRef | null = null): Promise<Shown> {
  await ui.step('Reading the race', 0.84);
  const race = readRace(html, profiles);
  logRace(race);
  await ui.step('Analysing tactics', 0.95);
  const analysis = analyseRace(race);
  const matched = race.riders.filter((r) => r.profile).length;
  const note = profiles.length || skipped ? ` · ${matched} of ${race.riders.length} rider profiles` : '';
  if (!quiet) ui.toast(`Loaded ${race.teams.home.name} vs ${race.teams.away.name}${note}`);
  return { race, analysis, source: { html, profiles, gist } };
}

/** Dev only: rider profiles from the dev server's /riders.json helper; none in the built page. */
async function devProfiles(): Promise<RiderProfile[]> {
  if (!import.meta.env.DEV) return [];
  try {
    const res = await fetch('/riders.json');
    if (!res.ok) return [];
    const body = (await res.json()) as { profiles?: RiderProfile[]; errors?: { file: string; error: string }[] };
    for (const e of body.errors ?? []) console.warn('[race-replay]', `skipped ${e.file}: ${e.error}`);
    log(`dev helper: ${body.profiles?.length ?? 0} rider profiles from rider*.html`);
    return body.profiles ?? [];
  } catch {
    return [];
  }
}

/** The tab title for a race. */
export function raceTitle(race: RaceData): string {
  return `${race.teams.home.name || 'Home'} vs ${race.teams.away.name || 'Away'} · Race Replay`;
}

import { logError, logProfile } from '../debug';
import { parseProfile } from '../ladder/profile';
import { ladderPath } from '../ladder/routes';
import type { RiderProfile } from '../model/types';
import { rememberRiders } from '../pages/riders';
import { CancelledError, NotFoundError, replayTtl, TTL, type Pages } from '../pages/pages';
import type { RawProfile } from '../race';
import { analyseReplay, digestRace, type RaceDigest } from './digest';

// One scouting run: the riders' profiles, then the replays of their last races, each digested as it
// arrives. Riders who raced together share a replay. Stopping (the signal) keeps what has loaded.

const DAY = 24 * 3600 * 1000;

export interface ScoutPlan {
  /** Riders whose races are looked at in depth. */
  riders: number[];
  /** Riders whose profiles are loaded; at least `riders`. A team page loads the whole roster for the chance to race (scout/chance.ts). */
  profileIds: number[];
  /** Races per rider. */
  perRider: number;
  /** Only races from the last this many days; null = any. */
  days: number | null;
  /** Only races before this ISO date, e.g. the fixture's own; null = any. */
  before: string | null;
  /** Profiles cached longer ago than this are fetched again. */
  profileMaxAgeMs?: number;
  /** The rider's name for problem notes. */
  nameOf(id: number): string;
  /** Digest everyone in each replay, not just `riders`: the field they raced against. */
  everyone?: boolean;
}

export interface ScoutProgress {
  label: string;
  done: number;
  total: number;
}

export interface ScoutCallbacks {
  progress?(p: ScoutProgress): void;
  /** Once every profile is in (or failed), before any replay. */
  profiles?(profiles: Map<number, RiderProfile>, raw: RawProfile[]): void;
  /** Digests of one replay, as it is analysed. */
  digests?(ds: RaceDigest[]): void;
}

export interface ScoutResult {
  profiles: Map<number, RiderProfile>;
  digests: RaceDigest[];
  /** Problems worth telling the user, in order. */
  notes: string[];
  /** Stopped before the end. */
  stopped: boolean;
}

export async function runScout(pages: Pages, plan: ScoutPlan, on: ScoutCallbacks = {}, signal?: AbortSignal, now = Date.now()): Promise<ScoutResult> {
  const stopped = () => !!signal?.aborted;
  const quiet = (e: unknown) => e instanceof CancelledError || stopped();
  // Stopping drops what's queued at once; a page already on its way isn't waited for.
  let aborted: () => void = () => {};
  const whenAborted = new Promise<void>((resolve) => { aborted = resolve; });
  const onAbort = () => { pages.stop(); aborted(); };
  signal?.addEventListener('abort', onAbort);
  if (signal?.aborted) onAbort();
  const all = (jobs: Promise<void>[]) => Promise.race([Promise.all(jobs), whenAborted]);
  const notes: string[] = [];
  const profiles = new Map<number, RiderProfile>();
  const digests: RaceDigest[] = [];
  const result = () => ({ profiles, digests, notes, stopped: stopped() });
  try {
    // 1. Profiles: FTP, weight, vELO, and the list of races to look at.
    const raw: RawProfile[] = [];
    let done = 0;
    on.progress?.({ label: 'Rider profiles', done, total: plan.profileIds.length });
    await all(plan.profileIds.map(async (id) => {
      try {
        const { html } = await pages.get(ladderPath.profile(id), TTL.profile, plan.profileMaxAgeMs ?? Infinity);
        raw.push({ id, html });
        if (stopped()) return;
        const p = parseProfile(html, id);
        logProfile(p);
        profiles.set(id, p);
      } catch (e) {
        if (!quiet(e)) { notes.push(`Profile of ${plan.nameOf(id)}: ${message(e)}`); logError(`profile ${id}`, e); }
      } finally {
        if (!stopped()) on.progress?.({ label: 'Rider profiles', done: ++done, total: plan.profileIds.length });
      }
    }));
    if (stopped()) return result();
    rememberRiders([...profiles.values()]);
    on.profiles?.(profiles, raw);

    // 2. Each rider's last races in the window; riders who raced together share a replay.
    const events = racesToScout(plan, profiles, now);

    // 3. Replays, analysed as they arrive; the raw page goes once it's digested.
    done = 0;
    on.progress?.({ label: 'Race replays', done, total: events.length });
    const known = [...profiles.values()];
    let missing = 0;
    await all(events.map(async (eventId) => {
      try {
        const { html } = await pages.get(ladderPath.replay(eventId), replayTtl);
        if (stopped()) return;
        const { race, analysis } = analyseReplay(html, known);
        const ds = digestRace(race, analysis, plan.everyone ? race.riders.map((r) => r.id) : plan.riders);
        digests.push(...ds);
        on.digests?.(ds);
      } catch (e) {
        if (e instanceof NotFoundError) missing++;
        else if (!quiet(e)) { notes.push(`Replay ${eventId}: ${message(e)}`); logError(`replay ${eventId}`, e); }
      } finally {
        if (!stopped()) on.progress?.({ label: 'Race replays', done: ++done, total: events.length });
      }
    }));
    if (stopped()) return result();
    if (missing) notes.unshift(`${missing} of ${events.length} replays aren't available on the ladder site; those races are left out.`);
    return result();
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Just the profiles, without any replay: the whole roster's, for the chance to race while the user is
 * still picking whom to scout. Problems are logged and the rider left out; the progress counts them.
 */
export async function loadProfiles(pages: Pages, ids: number[], maxAgeMs: number, progress?: (done: number, total: number) => void): Promise<Map<number, RiderProfile>> {
  const profiles = new Map<number, RiderProfile>();
  let done = 0;
  progress?.(done, ids.length);
  await Promise.all(ids.map(async (id) => {
    try {
      const { html } = await pages.get(ladderPath.profile(id), TTL.profile, maxAgeMs);
      const p = parseProfile(html, id);
      logProfile(p);
      profiles.set(id, p);
    } catch (e) {
      if (!(e instanceof CancelledError)) logError(`profile ${id}`, e);
    } finally {
      progress?.(++done, ids.length);
    }
  }));
  rememberRiders([...profiles.values()]);
  return profiles;
}

/** The replays to fetch, newest first: each rider's last `perRider` races in the window. */
export function racesToScout(plan: Pick<ScoutPlan, 'riders' | 'perRider' | 'days' | 'before'>, profiles: Map<number, RiderProfile>, now = Date.now()): number[] {
  const cutoff = plan.days === null ? '' : new Date(now - plan.days * DAY).toISOString().slice(0, 10);
  const before = plan.before ?? '9999';
  const wanted = new Map<number, string>();
  for (const p of plan.riders.flatMap((id) => profiles.get(id) ?? [])) {
    p.races.filter((r) => r.eventId && r.date >= cutoff && r.date < before).slice(0, plan.perRider).forEach((r) => wanted.set(r.eventId!, r.date));
  }
  return [...wanted].sort((a, b) => b[1].localeCompare(a[1])).map(([id]) => id);
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

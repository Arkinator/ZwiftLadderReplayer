import { log } from '../debug';
import { ladderPath } from '../ladder/routes';
import type { RiderProfile } from '../model/types';
import { cacheGet } from './cache';
import { CancelledError, PACE, replayTtl, TTL, type Pages } from './pages';

// While a page is connected to the ladder, the pages likely to be opened next are fetched into
// this browser's cache in the background: the last races of the riders on screen, and the
// profiles of the riders in those races. One page at a time, a second apart, on a queue of its own,
// so whatever is clicked goes first; and later, without a ladder tab, those open from the cache.

/** Races per rider worth having. */
export const PRELOAD_RACES = 10;
/** Pages fetched per page view at most. */
export const PRELOAD_MAX = 60;

/** The replays to have for these riders: each one's last `perRider` races with an event, newest first, once each. */
export function racesOf(profiles: RiderProfile[], perRider = PRELOAD_RACES, not: number[] = []): number[] {
  const seen = new Set<number>(not), out: number[] = [];
  for (const k of Array.from({ length: perRider }, (_, i) => i)) {
    for (const p of profiles) {
      const id = p.races.filter((r) => r.eventId)[k]?.eventId;
      if (id && !seen.has(id)) { seen.add(id); out.push(id); }
    }
  }
  return out;
}

/**
 * Fetches what isn't cached yet, in the background, until done or `signal` stops it. Returns how
 * many pages were fetched. Does nothing without a connection.
 */
export async function preload(pages: Pages, paths: string[], signal: AbortSignal): Promise<number> {
  if (!pages.online || !paths.length) return 0;
  const own = pages.fork();
  own.pace = PACE.gentle;
  signal.addEventListener('abort', () => own.stop());
  let fetched = 0;
  for (const path of paths.slice(0, PRELOAD_MAX)) {
    if (signal.aborted) break;
    if ((await cacheGet(path)) !== null) continue;
    try {
      await own.get(path, path.startsWith('/profile/') ? TTL.profile : replayTtl);
      fetched++;
    } catch (e) {
      if (e instanceof CancelledError) break;
      // A race without a replay, say: the next one.
    }
  }
  if (fetched) log(`preloaded ${fetched} pages into the cache`);
  return fetched;
}

/** Paths for the replays of these events. */
export const replayPaths = (ids: number[]) => ids.map((id) => ladderPath.replay(id));

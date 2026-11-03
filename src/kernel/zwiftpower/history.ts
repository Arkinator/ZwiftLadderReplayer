import { log } from '../debug';
import type { ProfileRace } from '../model/types';
import { Pages } from '../pages/pages';
import { parseZpResults } from './rider';
import { zpPath } from './routes';

// Every race a rider rode on ZwiftPower (not only the ladder's) as power curves: the scouting
// page's 90-day bests and a replay's W′ and CP take them beside the ladder races. Fetched through a
// ZwiftPower tab, then kept in this browser for a month, so a replay opened later reads them from
// the cache; scouting a race still to come wants them no older than a day.

const DAY = 24 * 3600 * 1000;
/** How long a rider's ZwiftPower races are kept: every race before a date stays as it was. */
export const ZP_HISTORY_TTL = 30 * DAY;
/** Scouting a race still to come: their races as of today. */
export const ZP_FRESH = DAY;

/** One race's best power by duration, dated (ISO day). */
export type PowerRace = Pick<ProfileRace, 'date' | 'curveW' | 'curveWkg'>;

/** A results file as power curves: the races with power, newest first. */
export function powerRaces(json: string): PowerRace[] {
  return parseZpResults(json)
    .filter((r) => Object.keys(r.w).length || Object.keys(r.wkg).length)
    .map((r) => ({ date: r.date.slice(0, 10), curveW: r.w, curveWkg: r.wkg }));
}

/**
 * The riders' ZwiftPower races, by Zwift id: from the cache, else (with a ZwiftPower tab behind
 * `pages`) fetched. Riders it has nothing for are left out; a ZwiftPower tab that isn't logged in
 * stops it, since it is the same for everyone.
 */
export async function zpHistories(pages: Pages, ids: number[], maxAgeMs = Infinity, progress?: (done: number, of: number) => void): Promise<Map<number, PowerRace[]>> {
  const out = new Map<number, PowerRace[]>();
  let done = 0, failed = 0;
  progress?.(0, ids.length);
  await Promise.all(ids.map(async (id) => {
    try {
      const { html } = await pages.get(zpPath.results(id), ZP_HISTORY_TTL, maxAgeMs);
      let races: PowerRace[];
      try {
        races = powerRaces(html);
      } catch {
        throw new Error("ZwiftPower did not answer with data: log in on zwiftpower.com in that tab, then click Wattson's ZwiftPower button again");
      }
      if (races.length) out.set(id, races);
    } catch (e) {
      if (e instanceof Error && /log in on zwiftpower/.test(e.message)) throw e;
      failed++;
      if (pages.online) log(`no ZwiftPower races for ${id}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      progress?.(++done, ids.length);
    }
  }));
  if (pages.online) log(`ZwiftPower: races of ${out.size} riders, ${failed} without, ${pages.fetched} fetched`);
  return out;
}

/** What this browser has kept of the riders' ZwiftPower races, whatever its age; nothing is fetched. */
export function cachedZpHistories(ids: number[]): Promise<Map<number, PowerRace[]>> {
  return zpHistories(new Pages(null), ids);
}

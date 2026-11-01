import { log } from '../debug';
import type { RiderProfile } from '../model/types';
import type { Pages } from '../pages/pages';
import { zpProfile, type ZpPowerProfile } from './profiles';
import { parseZpProfile, parseZpResults, parseZpRivals, type ZpRider } from './rider';
import { zpPath } from './routes';
import { ZP_FRESH, ZP_HISTORY_TTL } from './history';

// A rider's ZwiftPower data for the rider page: from a ZwiftPower tab (the bookmarklet on their
// profile there) or from this browser's cache; each part is optional.

const DAY = 24 * 3600 * 1000;
/** ZwiftPower's results and profile change with every race. */
export const ZP_TTL = DAY;

/** Whatever of the rider's ZwiftPower data can be had; null with none at all. */
export async function loadZp(pages: Pages, id: number): Promise<{ rider: ZpRider; power: RiderProfile | null } | null> {
  const get = async <T>(path: string, ttl: number, parse: (s: string) => T, maxAgeMs = Infinity): Promise<T | null> => {
    try {
      return parse((await pages.get(path, ttl, maxAgeMs)).html);
    } catch (e) {
      log(`ZwiftPower ${path.replace(/\d{4,}/, '<id>')}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  };
  const [races, rivals, info, power] = await Promise.all([
    // Kept a month for replays' move model (history.ts), but no older than a day here.
    get(zpPath.results(id), ZP_HISTORY_TTL, parseZpResults, ZP_FRESH),
    get(zpPath.rivals(id), ZP_TTL, parseZpRivals),
    get(zpPath.profile(id), ZP_TTL, (s) => {
      // Not logged in, ZwiftPower answers with its login page.
      if (!/Race Ranking|Zwift Racing Score|zFTP/.test(s)) throw new Error('no profile in the answer (logged in on ZwiftPower?)');
      return parseZpProfile(s);
    }),
    get(zpPath.powerProfile(id), 7 * DAY, (s) => zpProfile(id, String(id), JSON.parse(s) as ZpPowerProfile)),
  ]);
  if (!races && !rivals && !info && !power) return null;
  return { rider: { id, races: races ?? [], rivals: rivals ?? [], info }, power };
}

// The riders' ZwiftPower races for the bench scripts (TASK-36): ZP_DIRS, colon-separated folders of
// <rider id>.json.gz (gzipped {rider, fetched, status, data}, data as ZwiftPower's
// cache3/profile/<id>_all.json), read in that order, the first folder that has the rider wins.
// simOfRace takes the map; withBests keeps only races dated before the race day.
// No ZP_DIRS: an empty map, bests from the ladder races only (as before 9 Nov).

import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { RaceData } from '../src/kernel/model/types';
import { powerRaces, type PowerRace } from '../src/kernel/zwiftpower/history';

const DIRS = (process.env.ZP_DIRS ?? '').split(':').filter(Boolean);

function racesOf(id: number): PowerRace[] | null {
  for (const d of DIRS) {
    const f = `${d}/${id}.json.gz`;
    if (existsSync(f)) return powerRaces(gunzipSync(readFileSync(f)).toString());
  }
  return null;
}

/** Each rider's ZwiftPower races, for the riders a folder has. */
export function zpOfRace(race: RaceData): Map<number, PowerRace[]> {
  const out = new Map<number, PowerRace[]>();
  if (!DIRS.length) return out;
  for (const r of race.riders) {
    const xs = racesOf(r.id);
    if (xs) out.set(r.id, xs);
  }
  return out;
}

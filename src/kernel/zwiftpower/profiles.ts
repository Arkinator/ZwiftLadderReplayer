import type { ProfileRace, RiderProfile } from '../model/types';

// A rider's ZwiftPower power profile as the profile the viewer knows from the ladder: each best
// effort of the last 90 days goes in as part of the race it came from, so the W' fit (wbal.ts)
// uses it as it uses a ladder profile's races, and only races before this one count.

interface ZpPoint { x: number; y: number; date: number; zid: string }

/** /api3.php?do=critical_power_profile: best watts by duration (x, s), per window and for some races. */
export interface ZpPowerProfile {
  efforts?: Record<string, ZpPoint[]>;
  events?: Record<string, { name?: string; zid?: string }>;
}

/** Durations taken from the curve, s: the W' fit's and the usual short ones. */
export const DURATIONS = [5, 15, 30, 60, 120, 300, 600, 1200];
/** A curve point this close to a duration stands for it. */
const NEAR = 0.1;

export function zpProfile(id: number, name: string, zp: ZpPowerProfile): RiderProfile | null {
  const curve = [...(zp.efforts?.['90days'] ?? []), ...(zp.efforts?.['30days'] ?? [])].filter((p) => p.x > 0 && p.y > 0 && p.date > 0);
  if (!curve.length) return null;
  const races = new Map<string, ProfileRace>();
  for (const d of DURATIONS) {
    // The best effort at about this duration, and the race it was ridden in.
    const near = curve.filter((p) => Math.abs(p.x - d) <= d * NEAR);
    if (!near.length) continue;
    const best = near.reduce((a, b) => (b.y > a.y || (b.y === a.y && Math.abs(b.x - d) < Math.abs(a.x - d)) ? b : a));
    const date = new Date(best.date * 1000).toISOString().slice(0, 10);
    const key = `${best.zid}|${date}`;
    const race = races.get(key) ?? emptyRace(best.zid, date);
    race.curveW[d] = Math.max(race.curveW[d] ?? 0, best.y);
    races.set(key, race);
  }
  return powerProfile(id, name, [...races.values()]);
}

/** A profile that knows only the rider's power in some races: what the W' fit needs. */
export function powerProfile(id: number, name: string, races: ProfileRace[]): RiderProfile {
  return {
    id, name,
    category: null, categoryWomen: null, country: null, heightCm: null, racingAge: null,
    weightKg: [], ftp: [], zftp: [], zmap: [], vo2max: [], racingScore: [], velo1: [], velo2: [], wkg5min: [],
    races: [...races].sort((a, b) => b.date.localeCompare(a.date)),
  };
}

export function emptyRace(zid: string, date: string): ProfileRace {
  return {
    resultId: 0, eventId: Number(zid) || null, date, team: '', opponent: '', route: '', world: '',
    result: null, teamScore: null, opponentScore: null, position: null, points: null, avgWkg: null, avgHr: null,
    curveWkg: {}, curveW: {},
  };
}

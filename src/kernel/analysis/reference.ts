import { meanMaxPower } from '../model/wbal';
import type { Rider } from '../model/types';
import type { AnalysisConfig } from './config';

export interface RefPower {
  watts: number;
  /** Where it came from: profile FTP as of the race, the W' model's CP, or 95 % of the race's best 20 min. */
  source: 'ftp' | 'cp' | 'race20';
}

/** Power the surge and sprint thresholds scale with. */
export function refPower(r: Rider): RefPower | null {
  if (r.ftp) return { watts: r.ftp, source: 'ftp' };
  if (r.energy) return { watts: r.energy.cp, source: 'cp' };
  if (!r.stream) return null;
  const mmp = meanMaxPower(r.stream, [1200, 600]);
  const best = mmp[1200] ?? mmp[600];
  return best ? { watts: best * 0.95, source: 'race20' } : null;
}

/**
 * Best power per duration from the rider's profile races in the days before this race, W.
 * Durations between the profile's own points are interpolated on log time.
 */
export function profileBests(r: Rider, raceDate: string, config: AnalysisConfig): ((secs: number) => number | null) | null {
  const races = (r.profile?.races ?? []).filter((x) => {
    const days = (Date.parse(raceDate.slice(0, 10)) - Date.parse(x.date)) / 86_400_000;
    return days >= 1 && days <= config.pbHistoryDays;
  });
  const best = new Map<number, number>();
  for (const x of races) for (const [k, v] of Object.entries(x.curveW)) best.set(Number(k), Math.max(best.get(Number(k)) ?? 0, v));
  const pts = [...best].sort((a, b) => a[0] - b[0]);
  if (!pts.length) return null;
  return (secs) => {
    if (secs <= pts[0][0]) return pts[0][1];
    if (secs > pts[pts.length - 1][0]) return null;
    for (let i = 1; i < pts.length; i++) {
      const [ta, pa] = pts[i - 1], [tb, pb] = pts[i];
      if (secs <= tb) return pa + (pb - pa) * (Math.log(secs / ta) / Math.log(tb / ta));
    }
    return null;
  };
}

import type { Bests, Dated, RiderProfile, Side } from '../model/types';
import type { LineupRider } from '../model/lineup';
import { fitCriticalPower } from '../model/wbal';
import { fitPmax, mortonThrough } from '../model/pd';
import type { PowerRace } from '../zwiftpower/history';
import { gaussian, type Random } from './random';
import { simOptions } from './options';
import { CURVE_S, mlBasis, veloOf, type MlBasis } from './w2';

// A rider as the race simulation sees them: CP and W′ (the anaerobic reserve) fitted from their
// power bests, their sprint, weight and drag. Riders without bests: Zwift's estimates on their
// profile (zFTP for CP, zMAP for W′), else their category's typical numbers, marked noData.

export interface SimRider {
  id: number;
  name: string;
  side: Side;
  weightKg: number;
  /** Critical power, W, and W′, J. */
  cp: number;
  wPrime: number;
  /** Best 5 s and 15 s power, W: the most a rider can put out, and their sprint. */
  p5: number;
  p15: number;
  /**
   * TASK-47 (options.ts pd): Morton's Pmax, W: the rider rides on P(t) = CP + W′ / (t + W′ / (Pmax − CP)),
   * the most they can put out falling with W′ (model/pd.ts). Without it: CP + W′ / t up to the 5 s best.
   */
  pmax?: number;
  /** Drag area alone in the wind, m². */
  cda: number;
  /** Where the numbers come from: power bests, Zwift's estimates (zFTP, zMAP), or the category's typical numbers. */
  from: 'bests' | 'zwift' | 'typical';
  /** No power data at all: the category's typical numbers stand in. */
  noData: boolean;
  /** W2: what its models know of the rider before the race (null: no 90-day CP fit, the models leave them out). */
  ml?: MlBasis | null;
  /** Best power at CURVE_S (w2.ts), W, as scouted (0: none); times form on the day (TASK-37: the climbs' drop chance reads it). */
  curve?: number[];
  /** vELO before the race day (W2: a share of runs is ridden in vELO's order). */
  velo?: number | null;
}

const FIT_DURATIONS = [60, 120, 300, 600, 1200];
/** zMAP is about the power a rider holds for this long: W′ = (zMAP − zFTP) × this. */
const MAP_S = 300;
const W_PRIME_MIN = 6000, W_PRIME_MAX = 30000;
const DEFAULT_KG = 75;
/**
 * Solo CdA at 75 kg and 177 cm, scaling like body surface area (Du Bois: weight^0.425 × height^0.725),
 * as Zwift does: fitted to riders alone in ladder replays (test/plan-replay.test.ts). Height takes
 * the spread between riders from ±8 % to ±5 %; short, light riders have markedly less drag.
 */
export const CDA_75 = 0.265;
const KG_REF = 75, CM_REF = 177;

/** A rider's solo CdA, m² (height unknown: the reference height). */
export const cdaOf = (kg: number, cm?: number | null) => CDA_75 * (kg / KG_REF) ** 0.425 * ((cm || CM_REF) / CM_REF) ** 0.725;
/**
 * Typical numbers per category, W/kg: CP, W′ in J/kg, 5 s and 15 s. Unknown category: B. W′ as
 * C and D riders' bests give it once held to their 1-minute best (80–155 J/kg, Innsbruckring
 * replay), a little more per category up.
 */
const TYPICAL: Record<string, { cp: number; wPrime: number; p5: number; p15: number }> = {
  A: { cp: 4.2, wPrime: 180, p5: 13, p15: 11 },
  B: { cp: 3.5, wPrime: 160, p5: 12, p15: 10 },
  C: { cp: 2.9, wPrime: 145, p5: 11, p15: 9 },
  D: { cp: 2.3, wPrime: 130, p5: 10, p15: 8 },
};

const has = (b: Bests) => Object.values(b.w).some((v) => v > 0) || Object.values(b.wkg).some((v) => v > 0);

/** Watts at a duration: as given, or from W/kg and the weight. */
const wattsAt = (b: Bests, s: number, kg: number) => b.w[s] || (b.wkg[s] ? b.wkg[s] * kg : 0);

/** The last value on or before `before` (ISO date; any without). */
const at = (xs: Dated[] | undefined, before?: string) => (xs ?? []).filter((x) => !before || x.date.slice(0, 10) <= before).at(-1)?.value ?? null;

/** Weight from the roster, from a duration with both W and W/kg, else the profile. */
function weightOf(r: LineupRider, p?: RiderProfile, before?: string): number | null {
  if (r.roster?.weightKg) return r.roster.weightKg;
  for (const b of [r.bests.d90, r.bests.all, r.bests.d30])
    for (const [s, w] of Object.entries(b.w)) if (w > 0 && b.wkg[Number(s)] > 0) return w / b.wkg[Number(s)];
  return at(p?.weightKg, before);
}

/**
 * The rider for the simulation, from their bests; else from their profile (as it stood `before` a
 * race already ridden). `raceDay` (ISO date, default today): what W2's models know of them is from
 * the races before it, their ZwiftPower races (`zp`) too.
 */
export function simRider(r: LineupRider, p?: RiderProfile, before?: string, raceDay = new Date().toISOString().slice(0, 10), zp: PowerRace[] = []): SimRider {
  const s = bare(r, p, before);
  return { ...s, ml: mlBasis(p, raceDay, s.weightKg, zp), velo: veloOf(p, raceDay) };
}

function bare(r: LineupRider, p?: RiderProfile, before?: string): SimRider {
  const kg = weightOf(r, p, before) ?? DEFAULT_KG;
  const b = has(r.bests.d90) ? r.bests.d90 : r.bests.all;
  const base = { id: r.id, name: r.name, side: r.side, weightKg: kg, cda: cdaOf(kg, p?.heightCm), curve: CURVE_S.map((t) => wattsAt(b, t, kg)) };
  const points = FIT_DURATIONS.map((t) => ({ t, p: wattsAt(b, t, kg) })).filter((q) => q.p > 0);
  const fit = fitCriticalPower(points);
  const category = (r.roster?.category ?? p?.category ?? 'B').charAt(0).toUpperCase();
  const t = TYPICAL[category] ?? TYPICAL.B;
  // W1.4's scales, on every rider however they are scouted.
  const o = simOptions(), cs = o.cpScale ?? 1, ws = o.wPrimeScale ?? 1;
  if (!fit) {
    const ftp = at(p?.zftp, before), map = at(p?.zmap, before);
    if (ftp) {
      // From zMAP as a 5-minute power, which overstates it for a minute's effort: no more than the category's typical W′.
      const wPrime = map && map > ftp ? Math.min(t.wPrime * kg, W_PRIME_MAX, Math.max(W_PRIME_MIN, (map - ftp) * MAP_S)) : t.wPrime * kg;
      // The sprint: the category's, scaled by how this rider's CP compares with the category's.
      const k = ftp / (t.cp * kg);
      return pd({ ...base, cp: ftp * cs, wPrime: wPrime * ws, p5: t.p5 * kg * k, p15: t.p15 * kg * k, from: 'zwift', noData: false });
    }
    return pd({ ...base, cp: t.cp * kg * cs, wPrime: t.wPrime * kg * ws, p5: t.p5 * kg, p15: t.p15 * kg, from: 'typical', noData: true });
  }
  // Short bests can be missing; then a sprint in line with the rider's CP.
  const p15 = wattsAt(b, 15, kg) || Math.max(wattsAt(b, 30, kg), fit.cp * 2.2);
  const p5 = wattsAt(b, 5, kg) || p15 * 1.15;
  // The fit leans on the longer efforts and overstates W′ for a minute or so: no faster over 60 s than their best.
  const p60 = wattsAt(b, 60, kg);
  const wPrime = p60 > fit.cp ? Math.min(fit.wPrime, Math.max(W_PRIME_MIN, (p60 - fit.cp) * 60)) : fit.wPrime;
  if (o.pd) {
    // TASK-47: Pmax from the whole curve, CP and W′ as fitted.
    const pm = fitPmax(fit.cp, wPrime, Object.keys({ ...b.w, ...b.wkg }).map(Number).map((d) => ({ t: d, p: wattsAt(b, d, kg) })));
    if (pm) return { ...base, cp: fit.cp * cs, wPrime: wPrime * ws, pmax: fit.cp * cs + (pm - fit.cp) * ws, p5, p15, from: 'bests', noData: false };
  }
  return pd({ ...base, cp: fit.cp * cs, wPrime: wPrime * ws, p5, p15, from: 'bests', noData: false });
}

/** With options.ts pd and no curve to fit: Morton's model through CP, W′ and the 5 s best. */
const pd = (r: SimRider): SimRider => (simOptions().pd ? { ...r, pmax: mortonThrough(r.cp, r.wPrime, r.p5).pmax } : r);

/** The riders on the day: CP, W′ and sprint each a few % up or down (`spread`, one standard deviation). */
export function onTheDay(riders: SimRider[], rnd: Random, spread: number): SimRider[] {
  return riders.map((r) => {
    const f = Math.max(0.7, 1 + spread * gaussian(rnd));
    return { ...r, cp: r.cp * f, wPrime: r.wPrime * f, p5: r.p5 * f, p15: r.p15 * f, curve: r.curve?.map((w) => w * f), ...(r.pmax ? { pmax: r.pmax * f } : {}) };
  });
}

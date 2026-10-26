import type { Bests, Side } from '../model/types';
import type { LineupRider } from '../model/lineup';
import { fitCriticalPower } from '../model/wbal';
import { gaussian, type Random } from './random';

// A rider as the race simulation sees them: CP and W′ (the anaerobic reserve) fitted from their
// power bests, their sprint, weight and drag. Riders without bests get their category's typical
// numbers and are marked noData; the planner draws them lighter.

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
  /** Drag area alone in the wind, m². */
  cda: number;
  /** No power bests: the category's typical numbers stand in. */
  noData: boolean;
}

const FIT_DURATIONS = [60, 120, 300, 600, 1200];
const DEFAULT_KG = 75;
/** Solo CdA at 75 kg, scaling with weight^0.425 like frontal area: fitted to riders alone in ladder replays (test/plan-replay.test.ts). */
export const CDA_75 = 0.265;
/** Typical numbers per category, W/kg: CP, W′ in J/kg, 5 s and 15 s. Unknown category: B. */
const TYPICAL: Record<string, { cp: number; wPrime: number; p5: number; p15: number }> = {
  A: { cp: 4.2, wPrime: 250, p5: 13, p15: 11 },
  B: { cp: 3.5, wPrime: 230, p5: 12, p15: 10 },
  C: { cp: 2.9, wPrime: 210, p5: 11, p15: 9 },
  D: { cp: 2.3, wPrime: 190, p5: 10, p15: 8 },
};

const has = (b: Bests) => Object.values(b.w).some((v) => v > 0) || Object.values(b.wkg).some((v) => v > 0);

/** Watts at a duration: as given, or from W/kg and the weight. */
const wattsAt = (b: Bests, s: number, kg: number) => b.w[s] || (b.wkg[s] ? b.wkg[s] * kg : 0);

/** Weight from the roster, else from a duration with both W and W/kg. */
function weightOf(r: LineupRider): number | null {
  if (r.roster?.weightKg) return r.roster.weightKg;
  for (const b of [r.bests.d90, r.bests.all, r.bests.d30])
    for (const [s, w] of Object.entries(b.w)) if (w > 0 && b.wkg[Number(s)] > 0) return w / b.wkg[Number(s)];
  return null;
}

export function simRider(r: LineupRider): SimRider {
  const kg = weightOf(r) ?? DEFAULT_KG;
  const base = { id: r.id, name: r.name, side: r.side, weightKg: kg, cda: CDA_75 * (kg / DEFAULT_KG) ** 0.425 };
  const b = has(r.bests.d90) ? r.bests.d90 : r.bests.all;
  const points = FIT_DURATIONS.map((t) => ({ t, p: wattsAt(b, t, kg) })).filter((q) => q.p > 0);
  const fit = fitCriticalPower(points);
  if (!fit) {
    const t = TYPICAL[(r.roster?.category ?? 'B').charAt(0).toUpperCase()] ?? TYPICAL.B;
    return { ...base, cp: t.cp * kg, wPrime: t.wPrime * kg, p5: t.p5 * kg, p15: t.p15 * kg, noData: true };
  }
  // Short bests can be missing; then a sprint in line with the rider's CP.
  const p15 = wattsAt(b, 15, kg) || Math.max(wattsAt(b, 30, kg), fit.cp * 2.2);
  const p5 = wattsAt(b, 5, kg) || p15 * 1.15;
  return { ...base, cp: fit.cp, wPrime: fit.wPrime, p5, p15, noData: false };
}

/** The riders on the day: CP, W′ and sprint each a few % up or down (`spread`, one standard deviation). */
export function onTheDay(riders: SimRider[], rnd: Random, spread: number): SimRider[] {
  return riders.map((r) => {
    const f = Math.max(0.7, 1 + spread * gaussian(rnd));
    return { ...r, cp: r.cp * f, wPrime: r.wPrime * f, p5: r.p5 * f, p15: r.p15 * f };
  });
}

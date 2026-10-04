import { gradeAt, interp } from './course';
import { streamEnd, topPoints } from './frame';
import type { RaceData, Rider, Side } from './types';
import { fitCriticalPower, meanMaxPower } from './wbal';

// Power correction: what if a rider had ridden a stretch harder or easier? Their power per
// kilometre is scaled, and the ride is redone with the physics of a bike: slope, rolling
// resistance, air drag and the draft of the riders around them, who ride exactly as they raced.
//
// The model never has to be right about the absolute speed. It first works out, second by second,
// the power it took to move exactly as the rider did (inverse dynamics); riding that forward again
// gives back the race to the metre. A correction adds the extra (or missing) measured watts on top
// and rides forward again; the change in arrival time at each point is added to the raced time.
// So an unchanged ride is the race, and constants that are a little off mostly cancel out.
//
// What a rider could have done instead is bounded twice: no kilometre above their power curve
// (CP + W′ / its duration), and no more work above CP over the race than they did in it.

/** Segment length: the editor's bars, m. */
export const SEG_M = 1000;
/** Checkpoints for arrival times, m. */
export const CHECK_M = 100;
const G = 9.81;
/** Bike and kit, kg. */
const BIKE_KG = 8;
/** Rolling resistance on Zwift's roads. */
const CRR = 0.004;
/** Air density, kg/m³. */
const RHO = 1.2;
/** Rotating mass as a share of the total. */
const INERTIA = 1.04;
/** Assumed when the replay has no weight or height. */
const DEFAULT_KG = 75, DEFAULT_CM = 178;
/** Drafting: a wheel this close ahead cuts air drag to DRAFT_FACTOR; the effect fades out by DRAFT_FADE_M. */
const DRAFT_FULL_M = 2.5, DRAFT_FADE_M = 12, DRAFT_FACTOR = 0.67;
/** Smallest step the replayed track may take in a second, m (keeps distance strictly rising), and the slowest the forward ride goes, m/s. */
const MIN_STEP_M = 0.1;
/** A corrected ride slower than the race gets this long past the raced arrival before it's called off, s. */
const OVERTIME_S = 900;
/** A km's average can't be set below this share of what was raced. */
const MIN_RATIO = 0.3;
/** Durations the fallback CP fit uses, s. */
const FIT_DURATIONS = [120, 300, 600, 1200];

/** Every rider's course distance at every whole second, rising, for drafting and arrival times. */
export interface Positions {
  /** By rider id: distance at t = 0, 1, 2, … s. */
  d: Map<number, Float64Array>;
  /** By rider id: last second they were on the course (reached the line, or their data ended). */
  until: Map<number, number>;
  total: number;
}

export function positions(race: RaceData): Positions {
  const T = Math.ceil(Math.max(0, ...race.riders.map((r) => (r.stream ? streamEnd(r.stream) : 0)))) + OVERTIME_S + 2;
  const d = new Map<number, Float64Array>(), until = new Map<number, number>();
  for (const r of race.riders) {
    const s = r.stream;
    if (!s) continue;
    const a = new Float64Array(T + 1);
    let mx = -Infinity;
    for (let t = 0; t <= T; t++) { mx = Math.max(mx, interp(s.t, s.d, t)); a[t] = mx; }
    if (r.lineTime !== null) for (let t = Math.ceil(r.lineTime); t <= T; t++) a[t] = Math.max(a[t], race.course.total);
    d.set(r.id, a);
    until.set(r.id, r.lineTime ?? streamEnd(s));
  }
  return { d, until, total: race.course.total };
}

/** When the rider passed distance x, s (interpolated); Infinity if they never did. */
export function timeAt(a: Float64Array, x: number): number {
  if (x <= a[0]) return 0;
  let lo = 0, hi = a.length - 1;
  if (x > a[hi]) return Infinity;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < x) lo = mid; else hi = mid;
  }
  return lo + (x - a[lo]) / Math.max(1e-9, a[hi] - a[lo]);
}

export interface Capped {
  k: number;
  /** Stopped by the race's W′ budget, or by the power curve for that km. */
  why: 'budget' | 'curve';
}

export interface CorrectionModel {
  rider: Rider;
  /** Segments of SEG_M, the last one shorter. */
  K: number;
  /** Raced average power per segment, W (measured). */
  base: number[];
  /** Seconds spent in each segment. */
  secs: number[];
  /** Highest average the power curve allows over each segment, W. */
  cap: number[];
  cp: number;
  /** J. */
  wPrime: number;
  /** Highest 1 s power in the race, W. */
  peak: number;
  /** Where CP and W′ come from. */
  energyFrom: 'profile' | 'race';
  /** Weight or height weren't known and were assumed. */
  assumedBody: boolean;
  /** Work above CP over the race, J: what a correction may spend. */
  budget: number;
  /** Checkpoint distances, m, and the raced arrival times there, s. */
  xs: Float64Array;
  tRaced: Float64Array;
  /** Share of seconds ridden with a wheel to draft as raced. */
  draftRaced: number;
  /** Work above CP with these factors, J. */
  spent(ratios: number[]): number;
  /** Sets segment k to `watts` where the limits allow it; changes `ratios` in place. */
  setSegment(ratios: number[], k: number, watts: number): Capped | null;
  /** Arrival times at the checkpoints with these factors (rising; Infinity past the time limit), and the share of seconds in the draft. */
  ride(ratios: number[]): { t: Float64Array; draft: number };
}

/** Null when the rider can't be corrected: no data, or they never reached the line. */
export function correctionModel(race: RaceData, riderId: number, pos: Positions = positions(race)): CorrectionModel | null {
  const rider = race.riders.find((r) => r.id === riderId);
  const s = rider?.stream;
  const raced = pos.d.get(riderId);
  if (!rider || !s || !raced || rider.lineTime === null) return null;
  const total = race.course.total;
  const course = race.course;
  const kg = rider.weightKg ?? DEFAULT_KG;
  const cm = rider.heightCm ?? DEFAULT_CM;
  const m = kg + BIKE_KG, me = m * INERTIA;
  // Body surface estimate for frontal area (Bassett et al.), as Zwift sizes riders by height and weight.
  const cda = 0.0293 * (cm / 100) ** 0.725 * kg ** 0.425 + 0.0604;
  const halfRhoCda = 0.5 * RHO * cda;

  const others = race.riders.filter((r) => r.id !== riderId && pos.d.has(r.id)).map((r) => ({ a: pos.d.get(r.id)!, until: pos.until.get(r.id)! }));
  const draftAt = (t: number, d: number) => {
    let f = 1;
    for (const o of others) {
      if (t > o.until) continue;
      const od = o.a[Math.min(o.a.length - 1, t)];
      if (od >= total) continue;
      const gap = od - d;
      if (gap > 0.3 && gap <= DRAFT_FADE_M) f = Math.min(f, gap <= DRAFT_FULL_M ? DRAFT_FACTOR : DRAFT_FACTOR + ((1 - DRAFT_FACTOR) * (gap - DRAFT_FULL_M)) / (DRAFT_FADE_M - DRAFT_FULL_M));
    }
    return f;
  };
  const resist = (v: number, d: number, draft: number) => CRR * m * G + halfRhoCda * v * v * draft + m * G * (gradeAt(course, d) / 100);

  // The raced track, second by second, strictly rising so each step has a speed.
  const t0 = Math.max(0, Math.floor(s.t[0]));
  const tEnd = Math.ceil(rider.lineTime);
  const n = tEnd - t0 + 2;
  const a = new Float64Array(n);
  a[0] = raced[t0];
  for (let k = 1; k < n; k++) a[k] = a[k - 1] + Math.max(MIN_STEP_M, raced[Math.min(raced.length - 1, t0 + k)] - raced[Math.min(raced.length - 1, t0 + k - 1)]);

  // Per step: where it starts, the power the motion took, and the measured power.
  const steps = n - 2;
  const dAt = new Float64Array(steps), pNeed = new Float64Array(steps), pMeas = new Float64Array(steps), segOf = new Int32Array(steps);
  const K = Math.ceil(total / SEG_M);
  for (let k = 0; k < steps; k++) {
    const t = t0 + k;
    const v = a[k + 1] - a[k], vn = a[k + 2] - a[k + 1];
    const d = a[k];
    pNeed[k] = v * (me * (vn - v) + resist(v, d, draftAt(t, d)));
    pMeas[k] = Math.max(0, interp(s.t, s.power, t + 1));
    dAt[k] = d;
    segOf[k] = Math.max(0, Math.min(K - 1, Math.floor(d / SEG_M)));
  }

  // CP and W′: the rider's estimate, else fitted from this race alone.
  let cp: number, wPrime: number, energyFrom: 'profile' | 'race';
  if (rider.energy) {
    ({ cp, wPrime } = rider.energy);
    energyFrom = 'profile';
  } else {
    const best = meanMaxPower(s, FIT_DURATIONS);
    const fit = fitCriticalPower(FIT_DURATIONS.filter((x) => best[x]).map((x) => ({ t: x, p: best[x] })));
    cp = fit?.cp ?? (best[1200] ?? best[600] ?? 200) * 0.95;
    wPrime = fit?.wPrime ?? 15000;
    energyFrom = 'race';
  }

  const base = new Array<number>(K).fill(0), secs = new Array<number>(K).fill(0);
  const bySeg: number[][] = Array.from({ length: K }, () => []);
  for (let k = 0; k < steps; k++) {
    if (dAt[k] >= total) continue;
    base[segOf[k]] += pMeas[k];
    secs[segOf[k]]++;
    bySeg[segOf[k]].push(pMeas[k]);
  }
  for (let k = 0; k < K; k++) base[k] = secs[k] ? base[k] / secs[k] : 0;
  let peak = 0;
  for (let k = 0; k < steps; k++) peak = Math.max(peak, pMeas[k]);
  peak *= 1.02;
  const cap = base.map((b, k) => Math.max(b, Math.min(peak, cp + wPrime / Math.max(10, secs[k]))));

  const spentSeg = (k: number, ratio: number) => {
    let sum = 0;
    for (const p of bySeg[k]) sum += Math.max(0, p * ratio - cp);
    return sum;
  };
  const spent = (ratios: number[]) => {
    let sum = 0;
    for (let k = 0; k < K; k++) sum += spentSeg(k, ratios[k] ?? 1);
    return sum;
  };
  const budget = spent(new Array(K).fill(1));

  const setSegment = (ratios: number[], k: number, watts: number): Capped | null => {
    if (!base[k]) return null;
    const want = Math.max(MIN_RATIO, watts / base[k]);
    const curveMax = cap[k] / base[k];
    let rest = 0;
    for (let j = 0; j < K; j++) if (j !== k) rest += spentSeg(j, ratios[j]);
    const room = budget - rest;
    let budgetMax = curveMax;
    if (spentSeg(k, curveMax) > room + 1e-6) {
      let lo = MIN_RATIO, hi = curveMax;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (spentSeg(k, mid) <= room) lo = mid; else hi = mid;
      }
      budgetMax = lo;
    }
    // Never forced below where it already is: lowering one km first is how to free budget.
    const allowed = Math.min(curveMax, Math.max(budgetMax, Math.min(ratios[k], want)));
    ratios[k] = Math.min(want, allowed);
    return want > allowed + 1e-4 ? { k, why: budgetMax < curveMax ? 'budget' : 'curve' } : null;
  };

  // Step at or before distance d: the replayed ride uses that step's power.
  const stepAt = (d: number) => {
    if (d <= dAt[0]) return 0;
    let lo = 0, hi = steps - 1;
    if (d >= dAt[hi]) return hi;
    const dd = d + 1e-6;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (dAt[mid] <= dd) lo = mid; else hi = mid;
    }
    return lo;
  };

  const NX = Math.floor(total / CHECK_M) + 1 + (total % CHECK_M ? 1 : 0);
  const xs = Float64Array.from({ length: NX }, (_, k) => Math.min(total, k * CHECK_M));
  const tRaced = Float64Array.from(xs, (x) => timeAt(raced, x));
  tRaced[NX - 1] = rider.lineTime;

  /** Forward ride, one second per step: the exact mirror of the inverse step above. */
  const forward = (ratios: number[]) => {
    const out = new Float64Array(NX);
    let t = t0, d = a[0], v = a[1] - a[0], xi = 0, inDraft = 0, ridden = 0;
    while (xi < NX && xs[xi] <= d) out[xi++] = t;
    const limit = rider.lineTime! + OVERTIME_S;
    while (xi < NX && t < limit) {
      const k = stepAt(d);
      const seg = Math.max(0, Math.min(K - 1, Math.floor(d / SEG_M)));
      const p = pNeed[k] + pMeas[k] * ((ratios[seg] ?? 1) - 1);
      const draft = draftAt(t, d);
      const d2 = d + v;
      const v2 = Math.max(MIN_STEP_M, v + (p / v - resist(v, d, draft)) / me);
      while (xi < NX && xs[xi] <= d2) { out[xi] = t + (xs[xi] - d) / Math.max(1e-9, d2 - d); xi++; }
      if (draft < 1) inDraft++;
      ridden++;
      v = v2; d = d2; t++;
    }
    for (; xi < NX; xi++) out[xi] = Infinity;
    return { t: out, draft: ridden ? inDraft / ridden : 0 };
  };
  const asRaced = forward(new Array(K).fill(1));

  const ride = (ratios: number[]) => {
    const run = forward(ratios);
    const t = new Float64Array(NX);
    let mx = 0;
    for (let k = 0; k < NX; k++) { mx = Math.max(mx, tRaced[k] + run.t[k] - asRaced.t[k]); t[k] = mx; }
    return { t, draft: run.draft };
  };

  return {
    rider, K, base, secs, cap, cp, wPrime, peak, energyFrom, assumedBody: rider.weightKg === null || rider.heightCm === null,
    budget, xs, tRaced, draftRaced: asRaced.draft, spent, setSegment, ride,
  };
}

/** Where a corrected rider is at time t, m along the course. */
export function distanceAt(xs: Float64Array, ts: Float64Array, t: number): number {
  const n = xs.length;
  if (t <= ts[0]) return xs[0];
  if (!(t < ts[n - 1])) return Number.isFinite(ts[n - 1]) ? xs[n - 1] : xs[lastFinite(ts)];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ts[mid] < t) lo = mid; else hi = mid;
  }
  return xs[lo] + ((xs[hi] - xs[lo]) * (t - ts[lo])) / Math.max(1e-9, ts[hi] - ts[lo]);
}

function lastFinite(ts: Float64Array): number {
  let k = ts.length - 1;
  while (k > 0 && !Number.isFinite(ts[k])) k--;
  return k;
}

export interface Standing {
  /** Finishing place of the rider (1-based, DQ'd riders take none); null for none. */
  place: number | null;
  score: Record<Side, number>;
}

/** The final order and ladder score, with the rider's official finish time moved by `shiftS`. */
export function standingWith(race: RaceData, riderId: number, shiftS = 0): Standing {
  const top = topPoints(race);
  const fin = race.riders
    .filter((r) => r.finishTime !== null && r.lineTime !== null)
    .map((r) => ({ r, t: r.finishTime! + (r.id === riderId ? shiftS : 0) }))
    .sort((a, b) => a.t - b.t);
  const score: Record<Side, number> = { home: 0, away: 0 };
  let place = 0, mine: number | null = null;
  for (const { r } of fin) {
    if (r.dq) continue;
    place++;
    if (r.id === riderId) mine = place;
    score[r.side] += Math.max(0, top + 1 - place);
  }
  return { place: mine, score };
}

import { gradeAt, interp } from './course';
import { streamEnd, topPoints } from './frame';
import type { RaceData, Rider, Side } from './types';
import { fitCriticalPower, meanMaxPower } from './wbal';

// Power correction: what if a rider had judged an effort differently? Their power is changed in a
// window of a few minutes, 5 s at a time, and the ride is redone with the physics of a bike: slope,
// rolling resistance, air drag and the draft of the riders around them, who ride exactly as they
// raced. The rest of the race is ridden at the same power, place by place, as it was.
//
// The model never has to be right about the absolute speed. It first works out, second by second,
// the power it took to move exactly as the rider did (inverse dynamics); riding that forward again
// gives back the race to the metre. A correction adds the extra (or missing) measured watts on top
// and rides forward again; the change in arrival time at each point is added to the raced time.
// So an unchanged ride is the race, and constants that are a little off mostly cancel out.
//
// What a rider could have done instead is bounded twice: no stretch of the window above their power
// curve, and W′ never below empty anywhere in the race (Skiba's balance). Going harder in the window
// leaves less for later, the sprint included; easing off leaves more.

/** Length of one bar of the editor, s. */
export const BAR_S = 5;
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
  /** Stopped by W′ running out (at `at`, s), or by the power curve. */
  why: 'balance' | 'curve';
  at?: number;
}

/** A correction: from `start` (s since the race start), the average power of each BAR_S bar, W. */
export interface Edit {
  start: number;
  watts: number[];
}

export interface CorrectionModel {
  rider: Rider;
  /** First second of the rider's data, and when they reached the line, s. */
  t0: number;
  tLine: number;
  cp: number;
  /** J. */
  wPrime: number;
  /** For power zones: the rider's FTP, else CP. */
  ftp: number;
  /** Where CP and W′ come from. */
  energyFrom: 'profile' | 'race';
  /** Weight or height weren't known and were assumed. */
  assumedBody: boolean;
  /** Checkpoint distances, m, and the raced arrival times there, s. */
  xs: Float64Array;
  tRaced: Float64Array;
  /** Share of seconds ridden with a wheel to draft as raced. */
  draftRaced: number;
  /** Where on the course the rider was at time t as raced, m. */
  racedAt(t: number): number;
  /** The window start that keeps `len` seconds inside the rider's race. */
  clampStart(start: number, len: number): number;
  /** The race as ridden over `len` seconds from `start`: the edit that changes nothing. */
  asRaced(start: number, len: number): Edit;
  /** Highest average power the rider can hold for `durS`, W: their power curve. */
  curve(durS: number): number;
  /** W′ balance through the window, J, one value per second, and its lowest point over the whole race. */
  balance(edit: Edit): { window: Float64Array; lowest: number; lowestAt: number };
  /** The lowest the balance may go: empty, or the raced low if the estimate already overdraws. */
  floor: number;
  /** Sets bar k to `watts` where the limits allow it; changes `edit` in place. */
  setBar(edit: Edit, k: number, watts: number): Capped | null;
  /** Arrival times at the checkpoints with this edit (rising; Infinity past the time limit), and the share of seconds in the draft. */
  ride(edit: Edit): { t: Float64Array; draft: number };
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
  const dAt = new Float64Array(steps), pNeed = new Float64Array(steps), pMeas = new Float64Array(steps);
  for (let k = 0; k < steps; k++) {
    const t = t0 + k;
    const v = a[k + 1] - a[k], vn = a[k + 2] - a[k + 1];
    const d = a[k];
    pNeed[k] = v * (me * (vn - v) + resist(v, d, draftAt(t, d)));
    pMeas[k] = Math.max(0, interp(s.t, s.power, t + 1));
    dAt[k] = d;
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

  const ftp = rider.ftp ?? cp;

  // The power curve: the race's own bests, or the CP model where it allows more, never above the
  // best short burst of the race.
  const pre = new Float64Array(steps + 1);
  for (let k = 0; k < steps; k++) pre[k + 1] = pre[k] + pMeas[k];
  const raceBest = new Map<number, number>();
  const best = (dur: number) => {
    let b = raceBest.get(dur);
    if (b === undefined) {
      b = 0;
      for (let k = dur; k <= steps; k++) b = Math.max(b, pre[k] - pre[k - dur]);
      b /= Math.max(1, Math.min(dur, steps));
      raceBest.set(dur, b);
    }
    return b;
  };
  const burst = best(BAR_S) * 1.02;
  const curve = (dur: number) => Math.max(best(dur), Math.min(burst, cp + wPrime / dur));

  // W′ balance as raced, per step, and the lowest it got up to each step.
  const skiba = (bal: number, p: number) => (p > cp ? bal - (p - cp) : bal + ((cp - p) * (wPrime - bal)) / wPrime);
  const racedBal = new Float64Array(steps), lowBefore = new Float64Array(steps + 1);
  let bal = wPrime;
  lowBefore[0] = wPrime;
  for (let k = 0; k < steps; k++) { bal = skiba(bal, pMeas[k]); racedBal[k] = Math.min(wPrime, bal); lowBefore[k + 1] = Math.min(lowBefore[k], racedBal[k]); }
  const floor = Math.min(0, lowBefore[steps]);

  const clampStart = (start: number, len: number) => Math.max(t0, Math.min(Math.floor(start), t0 + steps - len));
  const barsOf = (edit: Edit) => edit.watts.length;
  /** Raced average power of each bar from `start`. */
  const racedBars = (start: number, n: number) => Array.from({ length: n }, (_, j) => {
    const a0 = start - t0 + j * BAR_S;
    return (pre[Math.min(steps, a0 + BAR_S)] - pre[Math.max(0, a0)]) / BAR_S;
  });
  const asRacedEdit = (start: number, len: number): Edit => {
    const s0 = clampStart(start, len);
    return { start: s0, watts: racedBars(s0, Math.floor(len / BAR_S)) };
  };
  const baseCache = new Map<string, number[]>();
  const baseOf = (edit: Edit) => {
    const key = `${edit.start}|${barsOf(edit)}`;
    let b = baseCache.get(key);
    if (!b) baseCache.set(key, (b = racedBars(edit.start, barsOf(edit))));
    return b;
  };
  /** Power at step k with the edit: measured power scaled to the bar's new average (or that average flat, where the rider coasted). */
  const powerAt = (edit: Edit, base: number[], k: number) => {
    const j = Math.floor((k - (edit.start - t0)) / BAR_S);
    if (k < edit.start - t0 || j >= edit.watts.length) return pMeas[k];
    const b = base[j], w = edit.watts[j];
    return b > 1 ? pMeas[k] * (w / b) : w;
  };

  const balance = (edit: Edit) => {
    const base = baseOf(edit);
    const k0 = edit.start - t0, n = barsOf(edit) * BAR_S;
    const win = new Float64Array(n);
    let b = k0 > 0 ? racedBal[k0 - 1] : wPrime, lowest = lowBefore[k0], lowestAt = t0;
    for (let k = 0; k < k0; k++) if (racedBal[k] === lowest) { lowestAt = t0 + k; break; }
    for (let k = k0; k < steps; k++) {
      b = Math.min(wPrime, skiba(b, powerAt(edit, base, k)));
      if (k < k0 + n) win[k - k0] = b;
      if (b < lowest) { lowest = b; lowestAt = t0 + k; }
    }
    return { window: win, lowest, lowestAt };
  };

  /** No run of bars through k above the power curve. */
  const withinCurve = (edit: Edit, k: number) => {
    const w = edit.watts, n = w.length;
    for (let i = 0; i <= k; i++) {
      let sum = 0;
      for (let j = i; j < n; j++) {
        sum += w[j];
        if (j >= k && sum / (j - i + 1) > curve((j - i + 1) * BAR_S) + 1e-6) return false;
      }
    }
    return true;
  };

  const setBar = (edit: Edit, k: number, watts: number): Capped | null => {
    if (k < 0 || k >= edit.watts.length) return null;
    const want = Math.max(0, watts), now = edit.watts[k];
    // Easing off never breaks a limit.
    if (want <= now) { edit.watts[k] = want; return null; }
    const ok = (w: number) => {
      edit.watts[k] = w;
      if (!withinCurve(edit, k)) return 'curve' as const;
      return balance(edit).lowest >= floor - 1e-6 ? null : ('balance' as const);
    };
    if (ok(want) === null) return null;
    let lo = now, hi = want;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (ok(mid) === null) lo = mid; else hi = mid;
    }
    const why = ok(hi)!;
    const at = why === 'balance' ? balance(edit).lowestAt : undefined;
    edit.watts[k] = lo;
    return { k, why, at };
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
  const forward = (edit: Edit | null) => {
    const base = edit ? baseOf(edit) : [];
    const out = new Float64Array(NX);
    let t = t0, d = a[0], v = a[1] - a[0], xi = 0, inDraft = 0, ridden = 0;
    while (xi < NX && xs[xi] <= d) out[xi++] = t;
    const limit = rider.lineTime! + OVERTIME_S;
    while (xi < NX && t < limit) {
      // The power the place needs as raced, plus what the edit changes at this second.
      const k = stepAt(d), kt = t - t0;
      const p = pNeed[k] + (edit && kt < steps ? powerAt(edit, base, kt) - pMeas[kt] : 0);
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
  const asRaced = forward(null);

  const ride = (edit: Edit) => {
    const run = forward(edit);
    const t = new Float64Array(NX);
    let mx = 0;
    for (let k = 0; k < NX; k++) { mx = Math.max(mx, tRaced[k] + run.t[k] - asRaced.t[k]); t[k] = mx; }
    return { t, draft: run.draft };
  };

  return {
    rider, t0, tLine: rider.lineTime, cp, wPrime, ftp, energyFrom, assumedBody: rider.weightKg === null || rider.heightCm === null,
    xs, tRaced, draftRaced: asRaced.draft,
    racedAt: (t: number) => a[Math.max(0, Math.min(n - 1, Math.round(t - t0)))],
    clampStart, asRaced: asRacedEdit, curve, balance, floor, setBar, ride,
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

import { gradeAt, interp } from './course';
import { streamEnd, topPoints } from './frame';
import type { RaceData, Rider, Side } from './types';
import { fitCriticalPower, meanMaxPower } from './wbal';

// Power correction: what if a rider had judged an effort differently? Their power is changed in a
// 2:30 window, 2 s at a time, and the ride is redone with the physics of a bike: slope, rolling
// resistance, air drag and the draft of the riders around them, who ride exactly as they raced.
//
// Before the window the rider rides as raced. In it, the edit. After it, the power they raced at
// that same moment; no braking, as in Zwift you can only stop pedalling. A rider who ends up behind
// where they were chases back towards that position at up to CP; one who ends up ahead keeps the
// raced power.
//
// The model never has to be right about the absolute speed. It works out, second by second, the
// power it took to move exactly as the rider did (inverse dynamics), so riding that forward gives
// back the race. An edit adds the extra (or missing) measured watts on top. The same rules ridden
// with nothing edited give the reference: the change in arrival time at each point against it is
// added to the raced time, so an unchanged window is the race.
//
// What the rider could have done instead is bounded three ways: no more work above CP in the
// window than they did there in the race, W′ never below empty in it (Skiba's balance), and no
// second above their peak power.

/** Length of the window, s, and of one bar of the editor, s. */
export const WINDOW_S = 150;
export const BAR_S = 2;
export const BARS = WINDOW_S / BAR_S;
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
/** Counts as riding in the draft below this share of the air drag. */
const IN_DRAFT = 0.9;
/** Smallest step the replayed track may take in a second, m (keeps distance strictly rising), and the slowest the forward ride goes, m/s. */
const MIN_STEP_M = 0.1;
/** A corrected ride slower than the race gets this long past the raced arrival before it's called off, s. */
const OVERTIME_S = 900;
/** Chasing back after the window: up to this much faster than raced, m/s, closing this share of the gap per second. */
const CHASE_MAX_MS = 3, CHASE_GAIN = 0.15;
/** A bar below this raced average is set flat instead of scaled (the rider was coasting), W. */
const COASTING_W = 5;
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
  /** The bar. */
  k: number;
  /** More work above CP than raced in the window, W′ running empty in it, or above the rider's peak power. */
  why: 'budget' | 'empty' | 'peak';
}

/** A correction: the window from `start` (s since the race start), the average power of each BAR_S bar, W. */
export interface Edit {
  start: number;
  watts: number[];
}

export interface WindowEval {
  /** Work above CP, J. */
  spent: number;
  /** Lowest W′ balance, and at the end, J. */
  low: number;
  end: number;
  /** W′ balance at the start and after each second, J. */
  series: Float64Array;
}

/** The window as raced. */
export interface WindowInfo {
  start: number;
  /** Raced average power of each bar, W. */
  base: number[];
  /** Work above CP in the window as raced, J: what an edit may spend. */
  budget: number;
  /** W′ balance at the window's start, J, and the lowest it may go: empty, or the raced low if that was below. */
  wb0: number;
  floor: number;
  raced: WindowEval;
}

export interface CorrectionModel {
  rider: Rider;
  /** First second of the rider's data, and when they reached the line, s. */
  t0: number;
  tLine: number;
  /** Latest start that keeps the window inside the rider's race. */
  lastStart: number;
  cp: number;
  /** J. */
  wPrime: number;
  /** For power zones: the rider's FTP, else CP. */
  ftp: number;
  /** Highest 1 s power in the race, W: no bar goes above it. */
  peak: number;
  /** Where CP and W′ come from. */
  energyFrom: 'profile' | 'race';
  /** Weight or height weren't known and were assumed. */
  assumedBody: boolean;
  /** Checkpoint distances, m, and the raced arrival times there, s. */
  xs: Float64Array;
  tRaced: Float64Array;
  /** Where on the course the rider was at time t as raced, m. */
  racedAt(t: number): number;
  /** Measured power averaged over `blockS` blocks, from the start to the line: the whole race at a glance. */
  blocks(blockS: number): { t: number; w: number }[];
  /** A window start inside the rider's race, in whole seconds. */
  clampStart(start: number): number;
  window(start: number): WindowInfo;
  /** The edit that changes nothing. */
  asRaced(start: number): Edit;
  evaluate(edit: Edit): WindowEval;
  /** Sets bar k to `watts` where the limits allow it; changes `edit` in place. */
  setBar(edit: Edit, k: number, watts: number): Capped | null;
  /** Arrival times at the checkpoints with this edit (rising; Infinity past the time limit), and the share of seconds in the draft, with the edit and as raced. */
  ride(edit: Edit): { t: Float64Array; draft: number; draftRaced: number };
}

type Forward = { t: Float64Array; draft: number };

/** Null when the rider can't be corrected: no data, too short a race, or they never reached the line. */
export function correctionModel(race: RaceData, riderId: number, pos: Positions = positions(race)): CorrectionModel | null {
  const rider = race.riders.find((r) => r.id === riderId);
  const s = rider?.stream;
  const raced = pos.d.get(riderId);
  if (!rider || !s || !raced || rider.lineTime === null) return null;
  const lineTime = rider.lineTime;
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
  const n = Math.ceil(lineTime) - t0 + 2;
  const steps = n - 2;
  if (steps < WINDOW_S) return null;
  const a = new Float64Array(n);
  a[0] = raced[t0];
  for (let k = 1; k < n; k++) a[k] = a[k - 1] + Math.max(MIN_STEP_M, raced[Math.min(raced.length - 1, t0 + k)] - raced[Math.min(raced.length - 1, t0 + k - 1)]);

  // Per second: the power the motion took, and the measured power.
  const pNeed = new Float64Array(steps), pMeas = new Float64Array(steps);
  for (let k = 0; k < steps; k++) {
    const t = t0 + k;
    const v = a[k + 1] - a[k], vn = a[k + 2] - a[k + 1];
    pNeed[k] = v * (me * (vn - v) + resist(v, a[k], draftAt(t, a[k])));
    pMeas[k] = Math.max(0, interp(s.t, s.power, t + 1));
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
  let peak = 0;
  for (let k = 0; k < steps; k++) peak = Math.max(peak, pMeas[k]);

  // W′ balance as raced, at the start of each second.
  const skiba = (bal: number, p: number) => Math.min(wPrime, p > cp ? bal - (p - cp) : bal + ((cp - p) * (wPrime - bal)) / wPrime);
  const racedBal = new Float64Array(steps + 1);
  racedBal[0] = wPrime;
  for (let k = 0; k < steps; k++) racedBal[k + 1] = skiba(racedBal[k], pMeas[k]);

  const lastStart = t0 + steps - WINDOW_S;
  const clampStart = (start: number) => Math.max(t0, Math.min(lastStart, Math.round(start)));

  /** Power at step k of the window with these bars: measured, scaled to the bar's new average (flat where the rider coasted). */
  const powerIn = (base: number[], watts: number[], k: number, kStart: number) => {
    const j = Math.floor((k - kStart) / BAR_S);
    const b = base[j], w = watts[j];
    if (Math.abs(w - b) < 0.01) return pMeas[k];
    return b > COASTING_W ? pMeas[k] * (w / b) : w;
  };

  const evalWith = (kStart: number, base: number[], watts: number[]): WindowEval => {
    let bal = racedBal[kStart], spent = 0, low = bal;
    const series = new Float64Array(WINDOW_S + 1);
    series[0] = bal;
    for (let i = 0; i < WINDOW_S; i++) {
      const p = powerIn(base, watts, kStart + i, kStart);
      if (p > cp) spent += p - cp;
      bal = skiba(bal, p);
      series[i + 1] = bal;
      low = Math.min(low, bal);
    }
    return { spent, low, end: bal, series };
  };

  const NX = Math.floor(total / CHECK_M) + 1 + (total % CHECK_M ? 1 : 0);
  const xs = Float64Array.from({ length: NX }, (_, k) => Math.min(total, k * CHECK_M));
  const tRaced = Float64Array.from(xs, (x) => timeAt(raced, x));
  tRaced[NX - 1] = lineTime;

  /** Forward ride, one second per step, under the rules above. */
  const forward = (edit: Edit, base: number[]): Forward => {
    const out = new Float64Array(NX);
    const kStart = edit.start - t0, kEnd = kStart + WINDOW_S;
    let t = t0, d = a[0], v = a[1] - a[0], xi = 0, inDraft = 0, ridden = 0;
    while (xi < NX && xs[xi] <= d) out[xi++] = t;
    const limit = lineTime + OVERTIME_S;
    while (xi < NX && t < limit) {
      const k = t - t0;
      const draft = draftAt(t, d);
      const f = resist(v, d, draft);
      let p: number;
      if (k < kStart) p = pNeed[k];
      else if (k < kEnd) p = pNeed[k] + powerIn(base, edit.watts, k, kStart) - pMeas[k];
      else {
        // After the window: the raced power of this moment, and a chase back to where the rider was.
        const racedP = Math.max(0, pNeed[Math.min(k, steps - 1)]);
        const ka = Math.min(k, n - 2);
        const behind = a[ka] - d;
        if (behind > 0.5) {
          const vt = Math.max(MIN_STEP_M, a[ka + 1] - a[ka] + Math.min(CHASE_MAX_MS, CHASE_GAIN * behind));
          const need = v * (me * (vt - v) + f);
          p = Math.min(Math.max(racedP, need), Math.max(racedP, cp));
        } else p = racedP;
      }
      const d2 = d + v;
      const v2 = Math.max(MIN_STEP_M, v + (p / v - f) / me);
      while (xi < NX && xs[xi] <= d2) { out[xi] = t + (xs[xi] - d) / Math.max(1e-9, d2 - d); xi++; }
      if (draft < IN_DRAFT) inDraft++;
      ridden++;
      v = v2; d = d2; t++;
    }
    for (; xi < NX; xi++) out[xi] = Infinity;
    return { t: out, draft: ridden ? inDraft / ridden : 0 };
  };

  const windows = new Map<number, WindowInfo & { ref: Forward }>();
  const windowOf = (start: number) => {
    const st = clampStart(start);
    let w = windows.get(st);
    if (!w) {
      const kStart = st - t0;
      const base = Array.from({ length: BARS }, (_, j) => {
        let sum = 0;
        for (let i = 0; i < BAR_S; i++) sum += pMeas[kStart + j * BAR_S + i];
        return sum / BAR_S;
      });
      const racedEval = evalWith(kStart, base, base);
      // The reference: the same rules with nothing edited.
      w = { start: st, base, budget: racedEval.spent, wb0: racedBal[kStart], floor: Math.min(0, racedEval.low), raced: racedEval, ref: forward({ start: st, watts: base }, base) };
      if (windows.size > 40) windows.delete(windows.keys().next().value!);
      windows.set(st, w);
    }
    return w;
  };
  const evaluate = (edit: Edit) => evalWith(edit.start - t0, windowOf(edit.start).base, edit.watts);

  const setBar = (edit: Edit, k: number, watts: number): Capped | null => {
    if (k < 0 || k >= edit.watts.length) return null;
    const info = windowOf(edit.start);
    const want = Math.max(0, Math.min(peak, watts)), now = edit.watts[k];
    const ok = (x: number) => {
      edit.watts[k] = x;
      const e = evaluate(edit);
      return { budget: e.spent <= info.budget + 1, empty: e.low >= info.floor - 1 };
    };
    const at = ok(want);
    // Easing off never breaks a limit.
    if ((at.budget && at.empty) || want <= now) {
      edit.watts[k] = want;
      return watts > peak + 1 ? { k, why: 'peak' } : null;
    }
    let lo = Math.min(now, want), hi = want;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      const r = ok(mid);
      if (r.budget && r.empty) lo = mid; else hi = mid;
    }
    edit.watts[k] = lo;
    return { k, why: at.budget ? 'empty' : 'budget' };
  };

  const ride = (edit: Edit) => {
    const info = windowOf(edit.start);
    const run = forward(edit, info.base);
    const t = new Float64Array(NX);
    let mx = 0;
    for (let k = 0; k < NX; k++) { mx = Math.max(mx, tRaced[k] + run.t[k] - info.ref.t[k]); t[k] = mx; }
    return { t, draft: run.draft, draftRaced: info.ref.draft };
  };

  const blocks = (blockS: number) => {
    const out: { t: number; w: number }[] = [];
    for (let k = 0; k < steps; k += blockS) {
      let sum = 0, c = 0;
      for (let i = k; i < Math.min(steps, k + blockS); i++) { sum += pMeas[i]; c++; }
      out.push({ t: t0 + k, w: c ? sum / c : 0 });
    }
    return out;
  };

  return {
    rider, t0, tLine: lineTime, lastStart, cp, wPrime, ftp, peak, energyFrom, assumedBody: rider.weightKg === null || rider.heightCm === null,
    xs, tRaced,
    racedAt: (t: number) => a[Math.max(0, Math.min(n - 1, Math.round(t - t0)))],
    blocks, clampStart,
    window: (start: number) => {
      const { ref: _ref, ...info } = windowOf(start);
      return info;
    },
    asRaced: (start: number) => {
      const w = windowOf(start);
      return { start: w.start, watts: w.base.slice() };
    },
    evaluate, setBar, ride,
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

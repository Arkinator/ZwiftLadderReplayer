import { gradeAt, interp, pointAt } from './course';
import { DRAFT_AHEAD_M, draftNet, draftShare } from './draft';
import { physicsEra } from './era';
import { streamEnd, topPoints } from './frame';
import type { RaceData, Rider, Side } from './types';
import { fitCriticalPower, meanMaxPower } from './wbal';

// Power correction: what if a rider had judged an effort differently? Their power is changed 2 s at
// a time, wherever in the race, and the ride is redone with the physics of a bike: slope, rolling
// resistance, air drag and the draft of the riders around them, who ride exactly as they raced.
//
// Up to the first changed bar the rider rides as raced; through to the last one, with the changes;
// after it, the power they raced at that same moment, without braking (in Zwift you can only stop
// pedalling). A rider who ends up behind where they were chases back towards that position at up to
// CP; one who ends up ahead keeps the raced power.
//
// The model never has to be right about the absolute speed. It works out, second by second, the
// power it took to move exactly as the rider did (inverse dynamics), so riding that forward gives
// back the race. A change adds the extra (or missing) measured watts on top. The same rules ridden
// with nothing changed give the reference: the change in arrival time at each point against it is
// added to the raced time, so no change is the race.
//
// What the rider could have done instead is bounded by their W′ balance (Skiba's model: it drains
// above CP and refills below it): from the stretch being worked on (the window on screen and every
// changed bar) to the finish, it may not run below empty (or below the raced low, where the
// estimate already overdraws it), and no second goes above their peak power. Work above CP alone
// is no limit: the same work spread without easing off in between empties W′ sooner.

/** Length of the window on screen, s, and of one bar, s. Bars sit on a fixed grid from the rider's first second. */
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
/** Counts as riding in the draft below this share of the air drag: on a single wheel up to about 8 m back on the flat (model/draft.ts). */
export const IN_DRAFT = 0.95;
/** Half the stretch of course the heading is taken over, for sideways offsets, m. */
const HEADING_M = 3;
/** Smallest step the replayed track may take in a second, m (keeps distance strictly rising), and the slowest the forward ride goes, m/s. */
const MIN_STEP_M = 0.1;
/** A corrected ride slower than the race gets this long past the raced arrival before it's called off, s. */
const OVERTIME_S = 900;
/** Chasing back after the changes: up to this much faster than raced, m/s, closing this share of the gap per second. */
const CHASE_MAX_MS = 3, CHASE_GAIN = 0.15;
/** A bar below this raced average is set flat instead of scaled (the rider was coasting), W. */
const COASTING_W = 5;
/** A bar within this of its raced average counts as unchanged, W. */
const SAME_W = 0.5;
/** Durations the fallback CP fit uses, s. */
const FIT_DURATIONS = [120, 300, 600, 1200];

/** Every rider's course distance at every whole second, rising, for drafting and arrival times. */
export interface Positions {
  /** By rider id: distance at t = 0, 1, 2, … s. */
  d: Map<number, Float64Array>;
  /** By rider id: last second they were on the course (reached the line, or their data ended). */
  until: Map<number, number>;
  /** By rider id: how far right of the course line they rode at each second, m (NaN off the course). */
  side: Map<number, Float32Array>;
  total: number;
}

export function positions(race: RaceData): Positions {
  const T = Math.ceil(Math.max(0, ...race.riders.map((r) => (r.stream ? streamEnd(r.stream) : 0)))) + OVERTIME_S + 2;
  const d = new Map<number, Float64Array>(), until = new Map<number, number>(), side = new Map<number, Float32Array>();
  const c = race.course, xy = c.x.length > 1 && c.d[c.d.length - 1] > 0;
  for (const r of race.riders) {
    const s = r.stream;
    if (!s) continue;
    const a = new Float64Array(T + 1);
    let mx = -Infinity;
    for (let t = 0; t <= T; t++) { mx = Math.max(mx, interp(s.t, s.d, t)); a[t] = mx; }
    if (r.lineTime !== null) for (let t = Math.ceil(r.lineTime); t <= T; t++) a[t] = Math.max(a[t], race.course.total);
    d.set(r.id, a);
    const end = r.lineTime ?? streamEnd(s);
    until.set(r.id, end);
    // Sideways from the course line, across its heading where the rider is.
    const lat = new Float32Array(T + 1).fill(NaN);
    if (xy) {
      for (let t = Math.max(0, Math.ceil(s.t[0])); t <= Math.min(T, end); t++) {
        const [x0, y0] = pointAt(c, Math.max(0, a[t] - HEADING_M)), [x1, y1] = pointAt(c, Math.min(c.total, a[t] + HEADING_M)), [cx, cy] = pointAt(c, a[t]);
        const hl = Math.hypot(x1 - x0, y1 - y0);
        if (hl > 0.5) lat[t] = ((interp(s.t, s.x, t) - cx) * (y1 - y0) - (interp(s.t, s.y, t) - cy) * (x1 - x0)) / hl;
      }
    }
    side.set(r.id, lat);
  }
  return { d, until, side, total: race.course.total };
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

/** A correction: new average power, W, for some bars, by bar number on the rider's grid. */
export type Changes = Record<number, number>;

export interface Capped {
  /** The bar. */
  k: number;
  /** W′ would run empty (at `at`, s), or above the rider's peak power. */
  why: 'empty' | 'peak';
  at?: number;
}

export interface StretchEval {
  /** The stretch being worked on, s: the window and every change. */
  from: number;
  to: number;
  /** Work above CP over the stretch, with the changes and as raced, J: for information, not a limit. */
  spent: number;
  racedSpent: number;
  /** The lowest W′ balance from the stretch's start to the finish, J, and when; with the changes and as raced. */
  low: number;
  lowAt: number;
  racedLow: number;
  racedLowAt: number;
  /** The lowest it may go: empty, or the raced low if the estimate already overdraws it. */
  floor: number;
}

export interface CorrectionModel {
  rider: Rider;
  /** First second of the rider's data, and when they reached the line, s. */
  t0: number;
  tLine: number;
  /** Latest window start that keeps the window inside the rider's race. */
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
  /** Power averaged over `blockS` blocks, from the start to the line, with the changes: the whole race at a glance. */
  blocks(blockS: number, changes?: Changes): { t: number; w: number }[];
  /** A window start inside the rider's race, on the bar grid. */
  clampStart(start: number): number;
  /** The bar a window start (on the grid) begins with, and when a bar begins, s. */
  barAt(t: number): number;
  barStart(k: number): number;
  /** Raced average power of bar k, W, and with the changes. */
  raced(k: number): number;
  watts(changes: Changes, k: number): number;
  /** The changed bars, first to last; null when nothing is changed. */
  changed(changes: Changes): [number, number] | null;
  /** W′ balance through the window from `start`, at its start and after each second, J, with the changes and as raced. */
  balance(changes: Changes, start: number): { now: Float64Array; raced: Float64Array };
  /** The limits over the stretch: the window from `start` and every changed bar. */
  stretch(changes: Changes, start: number): StretchEval;
  /** Sets bar k to `watts` where the limits allow it; changes `changes` in place. A bar back at its raced power is dropped. */
  setBar(changes: Changes, k: number, watts: number, start: number): Capped | null;
  /** Arrival times at the checkpoints with these changes (rising; Infinity past the time limit), and the share of seconds in the draft, with them and as raced. */
  ride(changes: Changes): { t: Float64Array; draft: number; draftRaced: number };
}

type Forward = { t: Float64Array; draft: number };

/**
 * Share of air drag left to a rider at second t and distance d, from the riders around them as they
 * raced (Zwift's draft, model/draft.ts): how many are within DRAFT_AHEAD_M ahead, the gap to the
 * nearest and how far to the side of them the rider is, keeping to the side of the road they raced
 * on; as much of it as shows in the speed on that grade, in the race's physics era.
 */
export function draftField(race: RaceData, riderId: number, pos: Positions): (t: number, d: number) => number {
  const total = race.course.total, era = physicsEra(race.date);
  const mine = pos.side.get(riderId);
  const others = race.riders.filter((r) => r.id !== riderId && pos.d.has(r.id)).map((r) => ({ a: pos.d.get(r.id)!, until: pos.until.get(r.id)!, side: pos.side.get(r.id)! }));
  return (t, d) => {
    let ahead = 0, gap = Infinity, near = -1;
    for (let k = 0; k < others.length; k++) {
      const o = others[k];
      if (t > o.until) continue;
      const od = o.a[Math.min(o.a.length - 1, t)];
      if (od >= total) continue;
      const g = od - d;
      if (g <= 0 || g > DRAFT_AHEAD_M) continue;
      ahead++;
      if (g < gap) { gap = g; near = k; }
    }
    if (!ahead) return 1;
    const ti = Math.min(others[near].side.length - 1, t), off = Math.abs(others[near].side[ti] - (mine?.[ti] ?? NaN));
    return 1 - draftShare(ahead, gap, Number.isFinite(off) ? off : null) * draftNet(era, gradeAt(race.course, d));
  };
}

/** CP and W′: the rider's estimate, else fitted from this race alone. */
export function riderEnergy(rider: Rider): { cp: number; wPrime: number; energyFrom: 'profile' | 'race' } {
  if (rider.energy) return { cp: rider.energy.cp, wPrime: rider.energy.wPrime, energyFrom: 'profile' };
  const best = rider.stream ? meanMaxPower(rider.stream, FIT_DURATIONS) : {};
  const fit = fitCriticalPower(FIT_DURATIONS.filter((x) => best[x]).map((x) => ({ t: x, p: best[x] })));
  return { cp: fit?.cp ?? (best[1200] ?? best[600] ?? 200) * 0.95, wPrime: fit?.wPrime ?? 15000, energyFrom: 'race' };
}

/** Null when the rider can't be corrected: no data, too short a race, or they never reached the line. */
export function correctionModel(race: RaceData, riderId: number, pos: Positions = positions(race)): CorrectionModel | null {
  const rider = race.riders.find((r) => r.id === riderId);
  const s = rider?.stream;
  const racedD = pos.d.get(riderId);
  if (!rider || !s || !racedD || rider.lineTime === null) return null;
  const lineTime = rider.lineTime;
  const total = race.course.total;
  const course = race.course;
  const kg = rider.weightKg ?? DEFAULT_KG;
  const cm = rider.heightCm ?? DEFAULT_CM;
  const m = kg + BIKE_KG, me = m * INERTIA;
  // Body surface estimate for frontal area (Bassett et al.), as Zwift sizes riders by height and weight.
  const cda = 0.0293 * (cm / 100) ** 0.725 * kg ** 0.425 + 0.0604;
  const halfRhoCda = 0.5 * RHO * cda;

  const draftAt = draftField(race, riderId, pos);
  const resist = (v: number, d: number, draft: number) => CRR * m * G + halfRhoCda * v * v * draft + m * G * (gradeAt(course, d) / 100);

  // The raced track, second by second, strictly rising so each step has a speed.
  const t0 = Math.max(0, Math.floor(s.t[0]));
  const n = Math.ceil(lineTime) - t0 + 2;
  const steps = n - 2;
  if (steps < WINDOW_S) return null;
  const a = new Float64Array(n);
  a[0] = racedD[t0];
  for (let k = 1; k < n; k++) a[k] = a[k - 1] + Math.max(MIN_STEP_M, racedD[Math.min(racedD.length - 1, t0 + k)] - racedD[Math.min(racedD.length - 1, t0 + k - 1)]);

  // Per second: the power the motion took, and the measured power.
  const pNeed = new Float64Array(steps), pMeas = new Float64Array(steps);
  for (let k = 0; k < steps; k++) {
    const t = t0 + k;
    const v = a[k + 1] - a[k], vn = a[k + 2] - a[k + 1];
    pNeed[k] = v * (me * (vn - v) + resist(v, a[k], draftAt(t, a[k])));
    pMeas[k] = Math.max(0, interp(s.t, s.power, t + 1));
  }

  const { cp, wPrime, energyFrom } = riderEnergy(rider);
  const ftp = rider.ftp ?? cp;
  let peak = 0;
  for (let k = 0; k < steps; k++) peak = Math.max(peak, pMeas[k]);

  // W′ balance as raced, at the start of each second.
  const skiba = (bal: number, p: number) => Math.min(wPrime, p > cp ? bal - (p - cp) : bal + ((cp - p) * (wPrime - bal)) / wPrime);
  const racedBal = new Float64Array(steps + 1);
  racedBal[0] = wPrime;
  for (let k = 0; k < steps; k++) racedBal[k + 1] = skiba(racedBal[k], pMeas[k]);

  // Bars: BAR_S seconds each, from the rider's first second; the last full one ends before the line.
  const nBars = Math.floor(steps / BAR_S);
  const racedBar = Array.from({ length: nBars }, (_, j) => {
    let sum = 0;
    for (let i = 0; i < BAR_S; i++) sum += pMeas[j * BAR_S + i];
    return sum / BAR_S;
  });
  const barAt = (t: number) => Math.max(0, Math.min(nBars - 1, Math.floor((t - t0) / BAR_S)));
  const barStart = (k: number) => t0 + k * BAR_S;
  const lastStart = barStart(nBars - BARS);
  const clampStart = (start: number) => barStart(Math.max(0, Math.min(nBars - BARS, Math.round((start - t0) / BAR_S))));
  const watts = (ch: Changes, k: number) => ch[k] ?? racedBar[k];
  const changed = (ch: Changes): [number, number] | null => {
    const ks = Object.keys(ch).map(Number).filter((k) => k >= 0 && k < nBars);
    return ks.length ? [Math.min(...ks), Math.max(...ks)] : null;
  };

  /** Power at step k: measured, scaled to its bar's new average (flat where the rider coasted). */
  const powerAt = (ch: Changes, k: number) => {
    const j = Math.floor(k / BAR_S);
    const w = j < nBars ? ch[j] : undefined;
    if (w === undefined) return pMeas[k];
    const b = racedBar[j];
    return b > COASTING_W ? pMeas[k] * (w / b) : w;
  };

  /** Over steps [kFrom, kTo): work above CP over [kFrom, kSpent), the lowest W′ balance and when, and the balance after each second. */
  const run = (ch: Changes, kFrom: number, kTo: number, series?: Float64Array, kSpent = kTo) => {
    let bal = racedBal[kFrom], spent = 0, low = bal, lowK = kFrom;
    if (series) series[0] = bal;
    for (let k = kFrom; k < kTo; k++) {
      const p = powerAt(ch, k);
      if (p > cp && k < kSpent) spent += p - cp;
      bal = skiba(bal, p);
      if (bal < low) { low = bal; lowK = k + 1; }
      if (series) series[k - kFrom + 1] = bal;
    }
    return { spent, low, lowAt: t0 + lowK };
  };
  const none: Changes = {};

  const stretch = (ch: Changes, start: number): StretchEval => {
    let kFrom = clampStart(start) - t0, kTo = kFrom + WINDOW_S;
    const c = changed(ch);
    if (c) { kFrom = Math.min(kFrom, c[0] * BAR_S); kTo = Math.max(kTo, (c[1] + 1) * BAR_S); }
    // W′ is followed to the finish: after the changes the rider rides as raced, sprint included.
    const now = run(ch, kFrom, steps, undefined, kTo), raced = run(none, kFrom, steps, undefined, kTo);
    return {
      from: t0 + kFrom, to: t0 + kTo, spent: now.spent, racedSpent: raced.spent,
      low: now.low, lowAt: now.lowAt, racedLow: raced.low, racedLowAt: raced.lowAt, floor: Math.min(0, raced.low),
    };
  };

  const balance = (ch: Changes, start: number) => {
    const kFrom = clampStart(start) - t0;
    const c = changed(ch);
    // The balance at the window's start depends on changes before it.
    const kRun = c ? Math.min(kFrom, c[0] * BAR_S) : kFrom;
    const all = new Float64Array(kFrom + WINDOW_S - kRun + 1);
    run(ch, kRun, kFrom + WINDOW_S, all);
    const racedS = new Float64Array(WINDOW_S + 1);
    run(none, kFrom, kFrom + WINDOW_S, racedS);
    return { now: all.slice(kFrom - kRun), raced: racedS };
  };

  const setBar = (ch: Changes, k: number, w: number, start: number): Capped | null => {
    if (k < 0 || k >= nBars) return null;
    const set = (x: number) => {
      if (Math.abs(x - racedBar[k]) < SAME_W) delete ch[k];
      else ch[k] = x;
    };
    const want = Math.max(0, Math.min(peak, w)), now = watts(ch, k);
    const ok = (x: number) => {
      set(x);
      const e = stretch(ch, start);
      return e.low >= e.floor - 1;
    };
    // Easing off never breaks a limit.
    if (want <= now) { set(want); return null; }
    if (ok(want)) return w > peak + 1 ? { k, why: 'peak' } : null;
    const emptyAt = stretch(ch, start).lowAt;
    let lo = now, hi = want;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (ok(mid)) lo = mid; else hi = mid;
    }
    set(lo);
    return { k, why: 'empty', at: emptyAt };
  };

  const NX = Math.floor(total / CHECK_M) + 1 + (total % CHECK_M ? 1 : 0);
  const xs = Float64Array.from({ length: NX }, (_, k) => Math.min(total, k * CHECK_M));
  const tRaced = Float64Array.from(xs, (x) => timeAt(racedD, x));
  tRaced[NX - 1] = lineTime;

  /** Forward ride, one second per step: as raced before kFrom, with the changes up to kTo, raced power and the chase after. */
  const forward = (ch: Changes, kFrom: number, kTo: number): Forward => {
    const out = new Float64Array(NX);
    let t = t0, d = a[0], v = a[1] - a[0], xi = 0, inDraft = 0, ridden = 0;
    while (xi < NX && xs[xi] <= d) out[xi++] = t;
    const limit = lineTime + OVERTIME_S;
    while (xi < NX && t < limit) {
      const k = t - t0;
      const draft = draftAt(t, d);
      const f = resist(v, d, draft);
      let p: number;
      if (k < kFrom) p = pNeed[k];
      else if (k < kTo) p = pNeed[k] + powerAt(ch, k) - pMeas[k];
      else {
        // After the changes: the raced power of this moment, and a chase back to where the rider was.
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

  // The reference for a stretch: the same rules with nothing changed.
  const refs = new Map<string, Forward>();
  const refFor = (kFrom: number, kTo: number) => {
    const key = `${kFrom}|${kTo}`;
    let r = refs.get(key);
    if (!r) {
      r = forward(none, kFrom, kTo);
      if (refs.size > 40) refs.delete(refs.keys().next().value!);
      refs.set(key, r);
    }
    return r;
  };
  const asRaced = forward(none, steps, steps);

  const ride = (ch: Changes) => {
    const c = changed(ch);
    if (!c) return { t: tRaced.slice(), draft: asRaced.draft, draftRaced: asRaced.draft };
    const kFrom = c[0] * BAR_S, kTo = (c[1] + 1) * BAR_S;
    const ref = refFor(kFrom, kTo);
    const r = forward(ch, kFrom, kTo);
    const t = new Float64Array(NX);
    let mx = 0;
    for (let k = 0; k < NX; k++) { mx = Math.max(mx, tRaced[k] + r.t[k] - ref.t[k]); t[k] = mx; }
    return { t, draft: r.draft, draftRaced: ref.draft };
  };

  const blocks = (blockS: number, ch: Changes = none) => {
    const out: { t: number; w: number }[] = [];
    for (let k = 0; k < steps; k += blockS) {
      let sum = 0, c = 0;
      for (let i = k; i < Math.min(steps, k + blockS); i++) { sum += powerAt(ch, i); c++; }
      out.push({ t: t0 + k, w: c ? sum / c : 0 });
    }
    return out;
  };

  return {
    rider, t0, tLine: lineTime, lastStart, cp, wPrime, ftp, peak, energyFrom, assumedBody: rider.weightKg === null || rider.heightCm === null,
    xs, tRaced,
    racedAt: (t: number) => a[Math.max(0, Math.min(n - 1, Math.round(t - t0)))],
    blocks, clampStart, barAt, barStart,
    raced: (k: number) => racedBar[k] ?? 0,
    watts, changed, balance, stretch, setBar, ride,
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
  /** Where the rider crossed the line among the placed riders, DQ'd or not; null if they didn't. */
  line: number | null;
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
  let place = 0, mine: number | null = null, line: number | null = null;
  for (const { r } of fin) {
    if (r.dq) {
      if (r.id === riderId) line = place + 1;
      continue;
    }
    place++;
    if (r.id === riderId) mine = place;
    score[r.side] += Math.max(0, top + 1 - place);
  }
  return { place: mine, line: line ?? mine, score };
}

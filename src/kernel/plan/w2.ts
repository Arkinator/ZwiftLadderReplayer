import type { RiderProfile } from '../model/types';
import type { SimCourse } from './course';
import models from './w2-models.json';

// W2 (4 Nov): the Ladder HUD's two race models inside the sim, as fitted there (ml/live.py) and
// refitted for Wattson with every rider as the default rider, on the training races only
// (scripts/w2-models.py → w2-models.json):
//   drop   — at the foot of each climb before the finale, the chance a rider of a group is dropped
//            on it, if it is raced hard (as often as it was on this route before);
//   sprint — at 1 km to go, each rider's score in their group's sprint (a conditional logit: the
//            order is drawn as score + Gumbel noise).
// Their inputs are rebuilt as the HUD builds them (Ladder Buddy's src/fit/ml-features.js and
// src/analysis/ml-live.js): the rider's ability from their profile before the race day, and their
// state from the power they put out in the run, second by second. Heart rate the sim doesn't
// have: those inputs are taken as typical (the training median, not flagged missing), or at a live
// start as they stood then, with each rider's place in the group.
// Riders hold the wheel wherever the models don't drop them (moves still split groups), and a
// share of runs, by how far the race is, finishes in vELO's order. On the win-chance bench
// (backlog doc-3) this takes Wattson from 0.160 to 0.122 mean Brier.

export interface Logit {
  feats: string[];
  fill: number[];
  flag: string[];
  mu: number[];
  sd: number[];
  coef: number[];
  intercept: number;
}

interface W2Models {
  veloT: number;
  veloWeight: [number, number][];
  hardBase: number;
  past: Record<string, number | null>;
  relative: string[];
  drop: Logit;
  sprint: Logit;
  routes: Record<string, { lengthM: number; asc: number[]; hard: number[] }[]>;
}

export const W2M = models as unknown as W2Models;

/** A row of model inputs; null or NaN: missing. */
export type Row = Record<string, number | null>;

/** Heart-rate inputs: the sim has no HR, so these are typical rather than missing. */
const NEUTRAL = new Set(['hr30_frac', 'hr120_frac', 'hr_resid', 'day_hr_resid', 'day_hr_per_wkg']);
const isNeutral = (f: string) => NEUTRAL.has(f) || NEUTRAL.has(f.replace(/_vs_group$/, ''));

interface Compiled { m: Logit; neutral: Uint8Array; flagAt: Int32Array }
const compiled = new WeakMap<Logit, Compiled>();
function compile(m: Logit): Compiled {
  let c = compiled.get(m);
  if (!c) {
    const flagAt = new Int32Array(m.feats.length).fill(-1);
    m.flag.forEach((f, j) => { flagAt[m.feats.indexOf(f)] = m.feats.length + j; });
    c = { m, neutral: Uint8Array.from(m.feats, (f) => (isNeutral(f) ? 1 : 0)), flagAt };
    compiled.set(m, c);
  }
  return c;
}

const missing = (v: number | null | undefined): v is null | undefined => v === null || v === undefined || Number.isNaN(v);

/** The model's linear score for a row (ml-live.js linear, with the neutral inputs). */
export function linear(m: Logit, row: Row): number {
  const { neutral, flagAt } = compile(m);
  let s = m.intercept;
  for (let i = 0; i < m.feats.length; i++) {
    const v = row[m.feats[i]];
    const miss = missing(v);
    s += (((miss ? m.fill[i] : v) - m.mu[i]) / m.sd[i]) * m.coef[i];
    if (miss && flagAt[i] >= 0 && !neutral[i]) s += m.coef[flagAt[i]];
  }
  return s;
}

export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

const median = (a: (number | null)[]): number | null => {
  const s = a.filter((x): x is number => x !== null && Number.isFinite(x)).sort((x, y) => x - y);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// ── The rider before the race (ml-live.js basisOf, ml-features.js ability) ───────────────────────

const DAY_MS = 86_400_000;
const BEST_DAYS = 90;
const FIT_DURATIONS = [120, 300, 600, 1200];
const W_PRIME_MIN = 6000, W_PRIME_MAX = 30000;
const DURS = [5, 15, 30, 60, 120, 300, 600, 1200];
const MAX_BEST_WKG: Record<number, number> = { 5: 30, 15: 25, 30: 20, 60: 15, 120: 12, 300: 10, 600: 9, 1200: 8 };
const MAX_RACE_WKG = 10;
const HR_MAX_PER_P90 = 1.091, HR_MIN_RACES = 5, HIST_MIN = 5;

/** What the models know of a rider before the race: CP and W′ from the 90-day bests, weight, and the ability inputs. */
export interface MlBasis {
  cp0: number;
  w0: number;
  kg: number;
  /** Median W/kg of their earlier races (for day_wkg_rel); null with fewer than 5. */
  histWkg: number | null;
  /** Their max HR, and HR against W/kg in earlier races (ml-features.js historyOf): for a live start's HR inputs. */
  hrMax: number | null;
  hist: { hrPerWkg: number; wkg: number; a: number; b: number } | null;
  /** The inputs fixed for the race: ability, vELO, the default rider's record. */
  ability: Row;
  /** The work buckets' thresholds, W (THR × CP). */
  thrW: number[];
}

function fitCP(points: { t: number; p: number }[]): { cp: number; wPrime: number } | null {
  if (points.length < 2) return null;
  const xs = points.map((q) => q.t), ys = points.map((q) => q.p * q.t);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  if (sxx === 0) return null;
  const cp = sxy / sxx, wPrime = my - cp * mx;
  if (!(cp > 0 && wPrime > 0)) return null;
  return { cp, wPrime: Math.min(W_PRIME_MAX, Math.max(W_PRIME_MIN, wPrime)) };
}

/** Best power by duration over the races 1 to `days` days before the race day, W. */
function bestCurve(p: RiderProfile, day: number, kg: number, days: number): Record<number, number> {
  const best: Record<number, number> = {};
  for (const r of p.races ?? []) {
    const age = (day - Date.parse(r.date)) / DAY_MS;
    if (!(age >= 1 && age <= days)) continue;
    for (const [k, w] of Object.entries(r.curveW ?? {})) if (w > 0) best[+k] = Math.max(best[+k] ?? 0, w);
    for (const [k, wkg] of Object.entries(r.curveWkg ?? {})) if (wkg > 0 && !(r.curveW?.[+k] > 0)) best[+k] = Math.max(best[+k] ?? 0, wkg * kg);
  }
  return best;
}

/** The best for any duration, log-interpolated between the curve's points; null outside them. */
function bestAt(curve: Record<number, number>, s: number): number | null {
  const pts = Object.entries(curve).map(([k, w]) => [Number(k), w]).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < pts.length; i++) {
    const [t0, w0] = pts[i - 1], [t1, w1] = pts[i];
    if (s >= t0 && s <= t1) return w0 + ((w1 - w0) * Math.log(s / t0)) / Math.log(t1 / t0);
  }
  return null;
}

/** The rider's vELO as it stood before the race day (ISO date): the latest value dated before it. */
export const veloOf = (p: RiderProfile | null | undefined, raceDay: string): number | null => (p ? veloBefore(p, Date.parse(raceDay.slice(0, 10))) : null);

function veloBefore(p: RiderProfile, day: number): number | null {
  let best: { date: string; value: number } | null = null;
  for (const e of p.velo1 ?? []) if (Date.parse(e.date) < day && e.value > 0 && (!best || e.date > best.date)) best = e;
  return best?.value ?? null;
}

/** The rider for the models, from their profile as it stood before the race day (ISO date); null without a 90-day CP fit (the HUD leaves those out too). */
export function mlBasis(p: RiderProfile | null | undefined, raceDay: string, kg: number): MlBasis | null {
  if (!p || !(kg > 0)) return null;
  const dayS = raceDay.slice(0, 10), day = Date.parse(dayS);
  kg = Math.round(kg * 10) / 10;
  const fitBest: Record<number, number> = {};
  for (const r of p.races ?? []) {
    const age = (day - Date.parse(r.date)) / DAY_MS;
    if (!(age >= 1 && age <= BEST_DAYS)) continue;
    for (const t of FIT_DURATIONS) {
      const w = r.curveW?.[t] > 0 ? r.curveW[t] : r.curveWkg?.[t] > 0 ? r.curveWkg[t] * kg : null;
      if (w) fitBest[t] = Math.max(fitBest[t] ?? 0, w);
    }
  }
  const fit = fitCP(FIT_DURATIONS.filter((t) => fitBest[t] > 0).map((t) => ({ t, p: fitBest[t] })));
  if (!fit) return null;
  const before = (p.races ?? []).filter((x) => x.date.slice(0, 10) < dayS);
  const hrs = before.filter((x) => (x.avgHr ?? 0) > 0).map((x) => x.avgHr!).sort((a, b) => a - b);
  const hrMax = hrs.length >= HR_MIN_RACES ? HR_MAX_PER_P90 * hrs[Math.min(hrs.length - 1, Math.floor(0.9 * hrs.length))] : null;
  const hist = before.filter((x) => (x.avgWkg ?? 0) > 0 && (x.avgHr ?? 0) > 0);
  const cp0 = Math.round(fit.cp), w0 = Math.round(fit.wPrime);
  const a: Row = { cp_wkg: cp0 / kg, wp_kjkg: w0 / kg / 1000, kg, hrmax: hrMax };
  a.races90 = (p.races ?? []).filter((x) => { const age = (day - Date.parse(x.date)) / DAY_MS; return age >= 1 && age <= BEST_DAYS; }).length;
  const ago = before.map((x) => (day - Date.parse(x.date)) / DAY_MS).filter((d) => d >= 0);
  a.days_since_last = ago.length ? Math.min(...ago) : null;
  a.races_7d = ago.filter((d) => d <= 7).length;
  a.races_30d = ago.filter((d) => d <= 30).length;
  const last = [...before].sort((x, y) => y.date.localeCompare(x.date))[0];
  const lw = last?.avgWkg ?? 0;
  a.last_wkg_rel = lw > 0 && lw <= MAX_RACE_WKG ? lw / (cp0 / kg) : null;
  for (const [tag, days] of [['b90', 90], ['b180', 180], ['b365', 365]] as const) {
    const curve = bestCurve(p, day, kg, days);
    for (const d of DURS) {
      const wkg = (bestAt(curve, d) ?? NaN) / kg;
      a[`${tag}_${d}`] = wkg > (MAX_BEST_WKG[d] ?? Infinity) ? NaN : wkg;
    }
  }
  for (const d of [60, 300, 1200]) {
    a[`form90_180_${d}`] = (a[`b90_${d}`] as number) / (a[`b180_${d}`] as number);
    a[`form90_365_${d}`] = (a[`b90_${d}`] as number) / (a[`b365_${d}`] as number);
  }
  a.pr_velo1 = veloBefore(p, day);
  for (const [k, v] of Object.entries(W2M.past)) a[k] = v;
  let hf: MlBasis['hist'] = null;
  if (hist.length >= HIST_MIN) {
    const xs = hist.map((x) => x.avgWkg!), ys = hist.map((x) => x.avgHr!), n = xs.length;
    const mx = xs.reduce((q, v) => q + v, 0) / n, my = ys.reduce((q, v) => q + v, 0) / n;
    const sxx = xs.reduce((q, v) => q + (v - mx) ** 2, 0), b = sxx > 0 ? xs.reduce((q, v, k) => q + (v - mx) * (ys[k] - my), 0) / sxx : 0;
    hf = { hrPerWkg: median(hist.map((x) => x.avgHr! / x.avgWkg!))!, wkg: median(xs)!, a: my - b * mx, b };
  }
  return { cp0, w0, kg, histWkg: hf?.wkg ?? null, hrMax, hist: hf, ability: a, thrW: THR.map((x) => x * cp0) };
}

// ── The rider's state in the race (ml-features.js StateRunner, without HR) ────────────────────────

const THR = [0.5, 0.75, 0.9, 1.0, 1.2];
const TAUS = [15, 60, 300, Infinity];
const BUCKETS = THR.flatMap((thr) => TAUS.map((tau) => ({ name: `b${thr}_${Number.isFinite(tau) ? tau : 'inf'}`, thr, fade: Number.isFinite(tau) ? Math.exp(-1 / tau) : 1 })));
const FADES = TAUS.map((tau) => (Number.isFinite(tau) ? Math.exp(-1 / tau) : 1));
const RING = 300;
/** The fades unrolled in push() (TASK-31): 15, 60 and 300 s, and none (TAUS' last). */
const [F15, F60, F300] = FADES;
const UNROLLED = TAUS.length === 4 && FADES[3] === 1;
const DAY_FROM_S = 60, DAY_MIN_S = 300;

/** A rider's state, one second at a time: push(power) adds second t. Plain data (it is copied into every run). */
export interface Tracker {
  t: number;
  /** The last RING seconds' power, by second mod RING. */
  ring: Float64Array;
  acc: Float64Array;
  kj: number;
  bal: number;
  dayP: number;
  dayN: number;
}

export const newTracker = (b: MlBasis): Tracker => ({ t: 0, ring: new Float64Array(RING), acc: new Float64Array(BUCKETS.length), kj: 0, bal: b.w0, dayP: 0, dayN: 0 });

export const copyTracker = (x: Tracker): Tracker => ({ ...x, ring: x.ring.slice(), acc: x.acc.slice() });

export function push(x: Tracker, b: MlBasis, p: number): void {
  const t = x.t;
  x.ring[t % RING] = p;
  x.kj += p;
  if (t >= DAY_FROM_S) { x.dayP += p; x.dayN++; }
  // Work over each threshold, fading at each speed (BUCKETS: threshold-major).
  const acc = x.acc, nt = TAUS.length, thr = b.thrW;
  if (UNROLLED) {
    // The same arithmetic as below, unrolled (a fade of 1 is a plain sum): the search's hottest loop.
    for (let j = 0, o = 0; j < thr.length; j++, o += 4) {
      const ex = p > thr[j] ? p - thr[j] : 0;
      acc[o] = acc[o] * F15 + ex;
      acc[o + 1] = acc[o + 1] * F60 + ex;
      acc[o + 2] = acc[o + 2] * F300 + ex;
      acc[o + 3] = acc[o + 3] + ex;
    }
  } else for (let j = 0; j < THR.length; j++) {
    const ex = p > thr[j] ? p - thr[j] : 0, o = j * nt;
    for (let k = 0; k < nt; k++) acc[o + k] = acc[o + k] * FADES[k] + ex;
  }
  // Skiba's balance with the scouted CP and W′ (the HUD's WBalance, without its CP raise); the first second only starts it.
  if (t > 0) x.bal = p > b.cp0 ? x.bal - (p - b.cp0) : x.bal + ((b.cp0 - p) * (b.w0 - x.bal)) / b.w0;
  x.t = t + 1;
}

/** Mean power over the last s seconds (as many as there are). */
export function meanLast(x: Tracker, s: number): number {
  const n = Math.min(s, x.t, RING);
  if (!n) return 0;
  let sum = 0;
  for (let u = x.t - n; u < x.t; u++) sum += x.ring[u % RING];
  return sum / n;
}

/** The state inputs at second t (from the seconds before it). */
export function stateRow(x: Tracker, b: MlBasis, out: Row): Row {
  out.wbal_kjkg = x.bal / b.kg / 1000;
  out.wbal_frac = x.bal / b.w0;
  out.kj_kg = x.kj / b.kg / 1000;
  out.elapsed_s = x.t;
  for (let k = 0; k < BUCKETS.length; k++) out[BUCKETS[k].name] = x.acc[k] / b.kg / 1000;
  for (const s of [30, 120, 300]) out[`p${s}_cp`] = meanLast(x, s) / b.cp0;
  out.day_wkg_rel = b.histWkg && x.t >= DAY_MIN_S && x.dayN ? x.dayP / x.dayN / b.kg / b.histWkg : null;
  return out;
}

const HR_LAG_S = 45;

/**
 * The HR inputs at second t from the race's power and HR by second (0: none), as StateRunner works
 * them out: a live start knows them, the sim's seconds after it don't (they stay as at the start).
 */
export function hrRow(P: ArrayLike<number>, H: ArrayLike<number>, t: number, b: MlBasis): Row {
  const out: Row = { hr30_frac: null, hr120_frac: null, hr_resid: null, day_hr_resid: null, day_hr_per_wkg: null };
  const mean = (a: ArrayLike<number>, u0: number, u1: number, skip = false) => {
    let s = 0, c = 0;
    for (let k = Math.max(0, Math.floor(u0)); k < u1 && k < a.length; k++) { if (skip && !(a[k] > 0)) continue; s += a[k]; c++; }
    return c ? s / c : null;
  };
  if (!b.hrMax) return out;
  const h30 = mean(H, t - 30, t, true), h120 = mean(H, t - 120, t, true);
  out.hr30_frac = h30 && h30 / b.hrMax;
  out.hr120_frac = h120 && h120 / b.hrMax;
  // HR against lagged power, fitted on what's at least 2 minutes old.
  const fade = Math.exp(-1 / HR_LAG_S), lag = new Float64Array(t);
  let pf: number | null = null, n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, dp = 0, dn = 0, dh = 0, dnh = 0;
  for (let u = 0; u < t; u++) {
    const p = P[u] ?? 0, h = H[u] ?? 0;
    pf = pf === null ? p : pf * fade + p * (1 - fade);
    lag[u] = pf;
    if (u >= DAY_FROM_S) { dp += p; dn++; if (h > 0) { dh += h; dnh++; } }
    const v = u - 120;
    if (v > 120 && H[v] > 0) { n++; sx += lag[v]; sy += H[v]; sxx += lag[v] * lag[v]; sxy += lag[v] * H[v]; }
  }
  if (n > 300 && h120 !== null) {
    const bb = (n * sxy - sx * sy) / (n * sxx - sx * sx), a = (sy - bb * sx) / n, pred = mean(lag, t - 120, t);
    if (pred !== null) out.hr_resid = (h120 - (a + bb * pred)) / b.hrMax;
  }
  if (b.hist && t >= DAY_MIN_S && dn && dnh > dn / 2) {
    const wkg = dp / dn / b.kg, h = dh / dnh;
    out.day_hr_per_wkg = h / wkg / b.hist.hrPerWkg;
    out.day_hr_resid = (h - (b.hist.a + b.hist.b * wkg)) / (b.hrMax ?? 180);
  }
  return out;
}

// ── The course: its climbs, how often each is raced hard ───────────────────────────────────────────

/** Climbs this close to the line are the finale's: no drop decided on them. */
export const FINALE_FROM_M = 1500;
/** The sprint's inputs are read this far from the line. */
export const SPRINT_FROM_M = 1000;
const SAME_CLIMB_M = 200, HARD_PRIOR = 2;

export interface W2Climb {
  fromM: number;
  toM: number;
  /** Chance it is raced hard. */
  hard: number;
  /** The climb's own inputs. */
  seg: Row;
}

/** Elevation gained from a to b on the sim course, m. */
function gainOf(c: SimCourse, a: number, b: number): number {
  let g = 0;
  for (let m = a; m < b; m += c.stepM) g += c.grade[Math.min(c.grade.length - 1, Math.floor(m / c.stepM))] * Math.min(c.stepM, b - m);
  return g;
}

const seg = (c: SimCourse, a: number, b: number): Row => {
  const gain = gainOf(c, a, b);
  return { seg_m: b - a, seg_gain_m: gain, seg_grade: gain / (b - a), race_frac: a / c.lengthM };
};

const climbsMemo = new WeakMap<SimCourse, W2Climb[]>();

/** The course's climbs before the finale, each with its chance of being raced hard: from the races on this route with an ascent at the same spot, shrunk toward the average. */
export function w2Climbs(c: SimCourse): W2Climb[] {
  let out = climbsMemo.get(c);
  if (out) return out;
  const races = W2M.routes[(c.route ?? '').toLowerCase()] ?? [];
  out = (c.climbs ?? []).filter((x) => x.toM <= c.lengthM - FINALE_FROM_M).map((x) => {
    const on = races.filter((r) => r.asc.some((a) => Math.abs(a - x.fromM) <= SAME_CLIMB_M));
    const k = on.filter((r) => r.hard.some((a) => Math.abs(a - x.fromM) <= SAME_CLIMB_M)).length;
    return { fromM: x.fromM, toM: x.toM, hard: (k + HARD_PRIOR * W2M.hardBase) / (on.length + HARD_PRIOR), seg: seg(c, x.fromM, x.toM) };
  });
  climbsMemo.set(c, out);
  return out;
}

/** The finale's inputs for the sprint (ml-live.js: the last km). */
export const finaleSeg = (c: SimCourse): Row => ({ ...seg(c, c.lengthM - SPRINT_FROM_M, c.lengthM - 1), seg_m: 999 });

// ── Rows for a group ────────────────────────────────────────────────────────────────────────────

/** A group's riders as the models see them: each known rider's basis and state. */
export interface Member { i: number; b: MlBasis; x: Tracker; mate: number; hr?: Row | null }

/** Every known member's row: ability, state, the group's CP against theirs, and `extra`. */
function rows(ms: Member[], extra: Row): Row[] {
  const cps = ms.map((m) => m.b.cp0 / m.b.kg), max = Math.max(...cps), med = median(cps)!;
  return ms.map((m, k) => {
    const r: Row = { ...m.b.ability, ...extra };
    stateRow(m.x, m.b, r);
    if (m.hr) Object.assign(r, m.hr);
    r.group_cp_max_rel = max / cps[k];
    r.group_cp_med_rel = med / cps[k];
    return r;
  });
}

/** The drop chance on a climb for each known member (same order); `steps`: per member the inputs of how the climb is going (none: at its foot). */
export function dropChances(ms: Member[], climb: W2Climb, steps?: Row[]): number[] {
  const foot: Row = { climb_s: 0, climb_done: 0, sofar_wkg: null, sofar_ratio: null, gap_med_s: 0 };
  const rs = rows(ms, { ...climb.seg, ...foot });
  if (steps) rs.forEach((r, k) => Object.assign(r, steps[k]));
  // The inputs minus the group's mean (NaN-skipping).
  for (const f of W2M.relative) {
    let s = 0, n = 0;
    for (const r of rs) { const v = r[f]; if (!missing(v)) { s += v; n++; } }
    for (const r of rs) { const v = r[f]; r[`${f}_vs_group`] = missing(v) || !n ? null : v - s / n; }
  }
  return rs.map((r) => sigmoid(linear(W2M.drop, r)));
}

/** Each known member's sprint score (same order), at `speed` m/s. */
export function sprintScores(ms: Member[], finale: Row, speed: number): number[] {
  const w60 = ms.map((m) => meanLast(m.x, 60) / m.b.kg), w60m = median(w60) ?? 0;
  const rs = rows(ms, finale);
  return rs.map((r, k) => {
    // Where in the group they ride: a live start's (as at the start, w2Pos), else all together at the front.
    r.gap_front_30s ??= 0;
    r.front3_30s ??= 1;
    Object.assign(r, {
      group_n: ms.length, group_speed: speed,
      mates: ms.filter((m) => m !== ms[k] && m.mate === ms[k].mate).length,
      draft_ratio: w60m > 0 ? w60[k] / w60m : null,
    });
    return linear(W2M.sprint, r);
  });
}

/** vELO's weight in the win chance at a share of the race (the HUD's, by the leader's share). */
export function veloWeight(share: number): number {
  const pts = W2M.veloWeight;
  const f = Math.min(1, Math.max(0, share));
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
    if (f <= x1) return y0 + ((y1 - y0) * (f - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

// ── In the run ──────────────────────────────────────────────────────────────────────────────────

/** A share of the rider's own pace a dropped rider rides at, from where they're dropped to the top. */
export const DROP_EASE = 0.85;

/** One run's draws for the models (shared by a plan and its baseline): per climb × rider, the hard draw (by the group's first rider), the drop draw, where on the climb a drop happens; per rider the sprint's Gumbel noise. */
export interface W2Draw {
  hardU: Float64Array;
  dropU: Float64Array;
  at: Float64Array;
  gumbel: Float64Array;
  /** Whether this run's order is vELO's (veloU below the weight), and that order's noise. */
  veloU: number;
  veloGumbel: Float64Array;
}

export function w2Draw(climbs: number, n: number, rnd: () => number): W2Draw {
  const u = (k: number) => Float64Array.from({ length: k }, () => rnd());
  const hardU = u(climbs * n), dropU = u(climbs * n), at = u(climbs * n);
  const g = () => Float64Array.from({ length: n }, () => -Math.log(-Math.log(Math.min(1 - 1e-12, Math.max(1e-12, rnd())))));
  const gumbel = g(), veloU = rnd(), veloGumbel = g();
  return { hardU, dropU, at, gumbel, veloU, veloGumbel };
}

/** What a live start knows beyond the groups (live.ts w2Start): each rider's state so far, and for a group on a climb its riders' inputs of how the climb is going. */
export interface W2Start {
  trackers: (Tracker | null)[];
  /** HR inputs as at the start (hrRow), kept for the run. */
  hr?: (Row | null)[];
  on: { climb: number; members: number[]; steps: Row[]; hardSoFar: boolean }[];
}

/** The run's model state. */
export interface W2Run {
  climbs: W2Climb[];
  basis: (MlBasis | null)[];
  x: (Tracker | null)[];
  mate: Int8Array;
  /** Climb × rider: decided already. */
  decided: Uint8Array;
  /** Dropped: from where, to the climb's top (NaN: not dropped). */
  dropAt: Float64Array;
  dropTop: Float64Array;
  /** The sprint: each rider's group at 1 km to go (−1: none yet), and score (a rider the models don't know: the group's median). */
  block: Int32Array;
  score: Float64Array;
  blocks: number;
  finale: Row;
  hr: (Row | null)[] | null;
  lengthM: number;
  d: W2Draw;
}

interface Who { members: number[]; pos: number; v: number }

export function w2Begin(course: SimCourse, riders: { ml?: MlBasis | null; side: string }[], d: W2Draw, from: { groups: Who[]; ml?: W2Start } | null): W2Run {
  const n = riders.length, climbs = w2Climbs(course);
  const basis = riders.map((r) => r.ml ?? null);
  const st: W2Run = {
    climbs, basis,
    x: basis.map((b, i) => (b ? (from?.ml?.trackers[i] ? copyTracker(from.ml.trackers[i]!) : newTracker(b)) : null)),
    mate: Int8Array.from(riders, (r) => (r.side === 'home' ? 0 : 1)),
    decided: new Uint8Array(climbs.length * n),
    dropAt: new Float64Array(n).fill(NaN), dropTop: new Float64Array(n).fill(NaN),
    block: new Int32Array(n).fill(-1), score: new Float64Array(n), blocks: 0,
    finale: finaleSeg(course), lengthM: course.lengthM, d, hr: from?.ml?.hr ?? null,
  };
  if (from) {
    for (const g of from.groups) {
      // Climbs behind the group are done; the one it is on is decided now, from how it is going.
      climbs.forEach((c, k) => {
        if (c.fromM >= g.pos) return;
        const on = g.pos < c.toM ? from.ml?.on.find((o) => o.climb === k && o.members.some((i) => g.members.includes(i))) : undefined;
        if (g.pos < c.toM) decide(st, k, g.members, g.pos, on?.hardSoFar ?? false, on);
        else for (const i of g.members) st.decided[k * n + i] = 1;
      });
      if (g.pos >= course.lengthM - SPRINT_FROM_M) sprintBlock(st, g.members, g.v);
    }
  }
  return st;
}

const membersOf = (st: W2Run, ids: number[]): Member[] => ids.filter((i) => st.basis[i] && st.x[i]).map((i) => ({ i, b: st.basis[i]!, x: st.x[i]!, mate: st.mate[i], hr: st.hr?.[i] }));

/** The models' call for a group on climb k, from `pos` (its foot, or where a live start has it). */
function decide(st: W2Run, k: number, ids: number[], pos: number, hardNow: boolean, on?: { members: number[]; steps: Row[] }) {
  const n = st.basis.length, c = st.climbs[k];
  const todo = ids.filter((i) => !st.decided[k * n + i]);
  for (const i of todo) st.decided[k * n + i] = 1;
  if (todo.length < 2) return;
  const first = Math.min(...todo);
  const hard = hardNow || st.d.hardU[k * n + first] < c.hard;
  if (!hard) return;
  const ms = membersOf(st, todo);
  const steps = on ? ms.map((m) => on.steps[on.members.indexOf(m.i)] ?? {}) : undefined;
  const ps = ms.length ? dropChances(ms, c, steps) : [];
  // A rider the models don't know: the group's mean chance (the HUD's).
  const pOf = new Map(ms.map((m, j) => [m.i, ps[j]]));
  const mean = ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0.1;
  for (const i of todo) {
    if (st.d.dropU[k * n + i] < (pOf.get(i) ?? mean)) {
      st.dropAt[i] = pos + st.d.at[k * n + i] * (c.toM - pos);
      st.dropTop[i] = c.toM;
    }
  }
}

/** The group's riders sprint together: their scores now. */
function sprintBlock(st: W2Run, ids: number[], speed: number) {
  const ms = membersOf(st, ids);
  const sc = ms.length ? sprintScores(ms, st.finale, speed) : [];
  const med = median(sc) ?? 0, of = new Map(ms.map((m, j) => [m.i, sc[j]]));
  const b = st.blocks++;
  for (const i of ids) { st.block[i] = b; st.score[i] = of.get(i) ?? med; }
}

/** After a second of the race: every rider's state, then the models' calls for the groups that reached a climb's foot or 1 km to go. `prev`: each rider's position before it. */
export function w2Second(st: W2Run, groups: Who[], power: Float64Array, prev: Float64Array): void {
  for (const g of groups) for (const i of g.members) { const x = st.x[i]; if (x) push(x, st.basis[i]!, power[i]); }
  const sprintM = st.lengthM - SPRINT_FROM_M;
  for (const g of groups) {
    let lo = Infinity;
    for (const i of g.members) lo = Math.min(lo, prev[i]);
    // A plain loop, in climb order (the search's hottest path: a closure per climb, group and second cost 5 %).
    for (let k = 0; k < st.climbs.length; k++) { const c = st.climbs[k]; if (lo < c.fromM && c.fromM <= g.pos) decide(st, k, g.members, c.fromM, false); }
    if (lo < sprintM && sprintM <= g.pos) sprintBlock(st, g.members.filter((i) => st.block[i] < 0), g.v);
  }
}

/** Dropped on this climb and past the point: riding their own pace, eased, to the top. */
export const w2Dropped = (st: W2Run, i: number, pos: number) => pos >= st.dropAt[i] && pos < st.dropTop[i];

/**
 * Holding the wheel whatever it costs: everywhere but where the models drop them (the bench: W′
 * dropping riders off the climbs made the win chance worse, 0.142 → 0.127 mean Brier). Moves still
 * split groups (racing.ts: not while one is under way).
 */
export const w2Glued = (st: W2Run, i: number, pos: number) => !(pos >= st.dropAt[i] && pos < st.dropTop[i]);

/** The line: inside each group that sprinted together, the places by score and luck, on the group's own times. */
export function w2Finish(st: W2Run, finish: Float64Array): void {
  const by = new Map<number, number[]>();
  finish.forEach((t, i) => { if (!Number.isNaN(t) && st.block[i] >= 0) (by.get(st.block[i]) ?? by.set(st.block[i], []).get(st.block[i])!).push(i); });
  for (const ids of by.values()) {
    if (ids.length < 2) continue;
    const times = ids.map((i) => finish[i]).sort((a, b) => a - b);
    const order = [...ids].sort((a, b) => st.score[b] + st.d.gumbel[b] - (st.score[a] + st.d.gumbel[a]));
    order.forEach((i, k) => { finish[i] = times[k]; });
  }
}

/**
 * vELO's weight by race share (the leader's): the share of runs whose order is vELO's alone, as the
 * scouting page's forecast draws it (forecast.ts: rating plus Gumbel noise, an Elo order). Fitted
 * per checkpoint on the training races (scripts/winchance-bench.py w2-velo-weight): the Brier of
 * (1 − w) · W2 + w · forecast, smallest.
 */
export const W2_VELO_WEIGHT: [number, number][] = [[0, 0.38], [0.25, 0.33], [0.5, 0.18], [0.75, 0.08], [0.9, 0.02], [1, 0.02]];

export function w2VeloWeight(share: number, pts: [number, number][] = W2_VELO_WEIGHT): number {
  const f = Math.min(1, Math.max(0, share));
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
    if (f <= x1) return y0 + ((y1 - y0) * (f - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

const ELO_K = Math.LN10 / 400;

/** Whether a vELO run can be drawn: both teams have a rider with a rating (as forecast.ts). */
export const w2VeloRated = (riders: { velo?: number | null; side: string }[]) => ['home', 'away'].every((s) => riders.some((r) => r.side === s && r.velo));

/** A vELO run: those still racing at the start cross the line in vELO's order, on the run's own times (a rider without a rating: their team's average). */
export function w2VeloOrder(riders: { velo?: number | null; side: string }[], finish: Float64Array, d: W2Draw, fixed: ArrayLike<number> | null): void {
  const avg = (side: string) => { const v = riders.filter((r) => r.side === side && r.velo).map((r) => r.velo!); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
  const team = { home: avg('home'), away: avg('away') } as Record<string, number>;
  const ids = [...finish.keys()].filter((i) => !Number.isNaN(finish[i]) && !(fixed && !Number.isNaN(fixed[i])));
  const times = ids.map((i) => finish[i]).sort((a, b) => a - b);
  const perf = (i: number) => (riders[i].velo || team[riders[i].side]) * ELO_K + d.veloGumbel[i];
  ids.sort((a, b) => perf(b) - perf(a)).forEach((i, k) => { finish[i] = times[k]; });
}

import type { RiderProfile } from '../model/types';
import type { SimCourse } from './course';
import type { SimRider } from './rider';
import { aeroShare, DEBT, LEAD, resistance, speedAt } from './engine';
import { frontAir } from '../model/draft';
import { climbPaceAt, lookup, simOptions } from './options';
import { CLIMB_FIN_M, climbFactors } from './effort';
import type { PowerRace } from '../zwiftpower/history';
import models from './w2-models.json';

// W2 (4 Nov): the Ladder HUD's sprint model inside the sim, as fitted there (ml/live.py) and
// refitted for Wattson with every rider as the default rider, on the training races only
// (scripts/w2-models.py → w2-models.json): at 1 km to go (or a finale climb's foot, TASK-69), each rider's score in their group's
// sprint (a conditional logit: the order is drawn as score + Gumbel noise). Its inputs are rebuilt
// as the HUD builds them (Ladder Buddy's src/fit/ml-features.js and src/analysis/ml-live.js): the
// rider's ability from their profile before the race day, and their state from the power they put
// out in the run, second by second. Heart rate the sim doesn't have: those inputs are taken as
// typical (the training median, not flagged missing), or at a live start as they stood then, with
// each rider's place in the group.
// The climbs (TASK-37, TASK-68; doc-6): at the foot of every climb, the finale's too, each rider of a group
// is dropped with a chance from the required power (the group's pace up it against the rider's best
// for its duration), their W′, place in the group and bests, with one shock per group (needDrop), fitted
// on real front blocks. Until TASK-37 the HUD's drop model decided them (the file's `drop` model, now
// unused). Riders hold the wheel wherever they aren't dropped; a move on a climb drops whom the climb's
// draw picks at its need (w2Move), elsewhere moves still split groups. A share of runs, by how far the
// race is, finishes in vELO's order.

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
/** The durations of a rider's bests curve (SimRider.curve), s. */
export const CURVE_S = DURS;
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
function bestCurve(races: PowerRace[], day: number, kg: number, days: number): Record<number, number> {
  const best: Record<number, number> = {};
  for (const r of races) {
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

/** The rider for the models, from their profile as it stood before the race day (ISO date) and their ZwiftPower races (`zp`, any date: only those before it count); null without a 90-day CP fit (the HUD leaves those out too). */
export function mlBasis(p: RiderProfile | null | undefined, raceDay: string, kg: number, zp: PowerRace[] = []): MlBasis | null {
  if (!p || !(kg > 0)) return null;
  const dayS = raceDay.slice(0, 10), day = Date.parse(dayS);
  kg = Math.round(kg * 10) / 10;
  const fitBest: Record<number, number> = {};
  // TASK-50: the bests (and the CP fit on them) from the ladder and ZwiftPower races before the race day, as the rest of the sim's (TASK-36).
  const all: PowerRace[] = [...(p.races ?? []), ...zp];
  for (const r of all) {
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
    const curve = bestCurve(all, day, kg, days);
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

// ── The course: its climbs ─────────────────────────────────────────────────────────────────────

/** The sprint's inputs are read this far from the line (or at the foot of a finale climb: sprintFrom). */
export const SPRINT_FROM_M = 1000;
/**
 * TASK-69 (doc-6): a last listed climb that tops out inside the last km with its foot before 1 km out (and no more than
 * this far from the line) is the sprint: the groups at its foot sprint together, ordered by the sprint model refitted on
 * real groups at such feet. Further out, the climb is a selection like any other and the sprint is read 1 km out.
 */
export const SPRINT_FOOT_MAX_M = 3000;

export interface W2Climb {
  fromM: number;
  toM: number;
  /** The climb's own inputs (seg_grade: its mean grade). */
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

/** The course's climbs, the finale's too (TASK-37: real finales drop 10–40 % of a group on their climbs). */
export function w2Climbs(c: SimCourse): W2Climb[] {
  let out = climbsMemo.get(c);
  if (out) return out;
  out = (c.climbs ?? []).map((x) => ({ fromM: x.fromM, toM: x.toM, seg: seg(c, x.fromM, x.toM) }));
  climbsMemo.set(c, out);
  return out;
}

/**
 * Where the sprint is read, m from the start: 1 km out, or the foot of the last listed climb when it tops out inside the
 * last km and its foot is before 1 km out, within SPRINT_FOOT_MAX_M of the line (TASK-69).
 */
export function sprintFrom(c: SimCourse, climbs: W2Climb[] = w2Climbs(c)): number {
  const L = c.lengthM, km = L - SPRINT_FROM_M;
  const last = climbs.length ? climbs.reduce((a, x) => (x.toM > a.toM ? x : a)) : null;
  return last && last.toM > km && last.fromM < km && last.fromM >= L - SPRINT_FOOT_MAX_M ? last.fromM : km;
}

/** The finale's inputs for the sprint (ml-live.js: the last km; from a finale climb's foot, from there: TASK-69). */
export const finaleSeg = (c: SimCourse, from = c.lengthM - SPRINT_FROM_M): Row => ({ ...seg(c, from, c.lengthM - 1), seg_m: 999 });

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

/**
 * Each known member's sprint score (same order), at `speed` m/s. TASK-50: the model is refitted on
 * the training races' groups 1 km out (doc-6), its inputs from ladder + ZwiftPower bests, and it
 * weighs the last km's grade (% uphill) by the rider's CP W/kg and ln(kg): on a rising finish the
 * stronger, lighter rider's sprint counts more. TASK-69: refitted with the groups at a finale climb's foot where the sprint
 * is read there (sprintFrom; the grade then from the foot to the line).
 */
export function sprintScores(ms: Member[], finale: Row, speed: number): number[] {
  const w60 = ms.map((m) => meanLast(m.x, 60) / m.b.kg), w60m = median(w60) ?? 0;
  const rs = rows(ms, finale), up = Math.max(0, Number(finale.seg_grade) || 0) * 100;
  return rs.map((r, k) => {
    // Where in the group they ride: a live start's (as at the start, w2Pos), else all together at the front.
    r.gap_front_30s ??= 0;
    r.front3_30s ??= 1;
    Object.assign(r, {
      group_n: ms.length, group_speed: speed,
      mates: ms.filter((m) => m !== ms[k] && m.mate === ms[k].mate).length,
      draft_ratio: w60m > 0 ? w60[k] / w60m : null,
      g_cp: (r.cp_wkg as number) * up, g_lnkg: Math.log(ms[k].b.kg) * up,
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

/** One run's draws for the models (shared by a plan and its baseline): per climb × rider, the drop draw and where on the climb a drop happens; per rider the sprint's Gumbel noise. */
export interface W2Draw {
  dropU: Float64Array;
  at: Float64Array;
  gumbel: Float64Array;
  /** Whether this run's order is vELO's (veloU below the weight), and that order's noise. */
  veloU: number;
  veloGumbel: Float64Array;
  /** TASK-68: per climb × rider a standard normal: a group's shock on a climb is its first rider's. */
  climbZ: Float64Array;
}

export function w2Draw(climbs: number, n: number, rnd: () => number): W2Draw {
  const u = (k: number) => Float64Array.from({ length: k }, () => rnd());
  const dropU = u(climbs * n), at = u(climbs * n);
  const g = () => Float64Array.from({ length: n }, () => -Math.log(-Math.log(Math.min(1 - 1e-12, Math.max(1e-12, rnd())))));
  const gumbel = g(), veloU = rnd(), veloGumbel = g();
  const climbZ = Float64Array.from({ length: climbs * n }, () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd()));
  return { dropU, at, gumbel, veloU, veloGumbel, climbZ };
}

/** What a live start knows beyond the groups (live.ts w2Start): each rider's state so far. */
export interface W2Start {
  trackers: (Tracker | null)[];
  /** HR inputs as at the start (hrRow), kept for the run. */
  hr?: (Row | null)[];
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
  /** The sprint: each rider's group at the sprint (sprintM; −1: none yet), and score (a rider the models don't know: the group's median). */
  block: Int32Array;
  score: Float64Array;
  blocks: number;
  finale: Row;
  hr: (Row | null)[] | null;
  lengthM: number;
  d: W2Draw;
  /** The riders on the day (their bests curve, CP, W′) and their W′ left now, J (the race's own array). */
  riders: SimRider[];
  /**
   * The riders as scouted: the drop model reads their bests (TASK-68). It was fitted on them, so it holds real riders' form
   * on the day already: read on the day's riders, whose form the sim draws again (RACE_SPREAD, 7 % per rider), it ordered a
   * block's drops by ability at a within-group AUC of 0.67, against a real 0.73.
   */
  base: SimRider[];
  wbal: Float64Array;
  /** Each climb's duration as its drop chances were worked out (needPace's S), s; NaN: not yet. */
  climbS: Float64Array;
  /** Each climb's pace factor there (needPace's f; a move's drops ride at it, TASK-75); NaN: not yet. */
  climbF: Float64Array;
  /** Per rider, the pace factor (power ÷ CP) of the block the climb's draw dropped them from (needPace's f; TASK-72); NaN: none. */
  dropF: Float64Array;
  /** A short finale climb's weight on the 40 s best at the line (shortFinale; 0: none). */
  b40: number;
  /** Per climb, its factor on the pace table (effort.ts climbFactors, TASK-67). */
  climbK: Float64Array;
  /** Per climb × rider, the shock of the group they were decided in (TASK-68); NaN: not decided. */
  z: Float64Array;
  /** Per climb × rider, the log-odds of their drop drawn at the foot (shock and shifts in; TASK-75: a move redraws on it); NaN: not decided. */
  lp: Float64Array;
  /** Where the groups sprint together from (sprintFrom), m. */
  sprintM: number;
}

interface Who { members: number[]; pos: number; v: number }

export function w2Begin(course: SimCourse, riders: SimRider[], d: W2Draw, from: { groups: Who[]; ml?: W2Start } | null, wbal: Float64Array, base: SimRider[] = riders): W2Run {
  const n = riders.length, climbs = w2Climbs(course), sprintM = sprintFrom(course, climbs);
  const basis = riders.map((r) => r.ml ?? null);
  const st: W2Run = {
    climbs, basis,
    x: basis.map((b, i) => (b ? (from?.ml?.trackers[i] ? copyTracker(from.ml.trackers[i]!) : newTracker(b)) : null)),
    mate: Int8Array.from(riders, (r) => (r.side === 'home' ? 0 : 1)),
    decided: new Uint8Array(climbs.length * n),
    dropAt: new Float64Array(n).fill(NaN), dropTop: new Float64Array(n).fill(NaN),
    block: new Int32Array(n).fill(-1), score: new Float64Array(n), blocks: 0,
    finale: finaleSeg(course, sprintM), lengthM: course.lengthM, d, hr: from?.ml?.hr ?? null, riders, base, wbal, climbS: new Float64Array(climbs.length).fill(NaN), climbF: new Float64Array(climbs.length).fill(NaN), dropF: new Float64Array(n).fill(NaN),
    b40: shortFinale(course, riders, climbs), climbK: climbFactors(course, riders).k, z: new Float64Array(climbs.length * n).fill(NaN), lp: new Float64Array(climbs.length * n).fill(NaN),
    sprintM,
  };
  if (from) {
    from.groups.forEach((g, gi) => {
      // Climbs behind the group are done; the one it is on is decided now, from where it is.
      climbs.forEach((c, k) => {
        if (c.fromM >= g.pos) return;
        if (g.pos < c.toM) decide(st, k, g.members, g.pos, gi > 0 ? 1 : 0);
        else for (const i of g.members) st.decided[k * n + i] = 1;
      });
      if (g.pos >= sprintM) sprintBlock(st, g.members, g.v);
    });
  }
  return st;
}

/**
 * TASK-45 (doc-6): a short climb in the finale sorts the sprint by 30–60 s power. On real races whose
 * last climb (under 90 s, topping out in the last 1.5 km) is ridden by the front group, the order at
 * the line follows the riders' 90-day 40 s best (rank correlation 0.40 on uphill finishes, 0.31 with
 * the top 0.3–1.5 km out; all-time bests 0.36 / 0.26, the sim 0.17 / 0.19 on held races). A rank-
 * ordered logit on the training races gives β 5.44 / 3.55 per ln(W/kg); on top of the sprint model's
 * score, which already reads short bests, half that was best of ×1, ×½ and ×¼ on the 2,785 held races.
 * TASK-50: refitted jointly with the sprint model on the training races (ladder + ZwiftPower bests):
 * 1.37 on an uphill finish, 0.14 with the top 0.3–1.5 km out. TASK-69: refitted with the sprint model read at a finale
 * climb's foot: 1.26 / 0.09.
 * The climb's duration: the field's median rider up it at the levers' finale intensity (doc-6 "Climb
 * levers", the finale column of L1, by duration × grade × dominance).
 */
export const SHORT_FINALE = { maxS: 90, fromEndM: 1500, uphillM: 300, uphill: 1.2645, finale: 0.0935 };
/** The levers' L1 finale intensity (power ÷ CP) by duration (< 45, 45–90, 90–180, 180 s+) × grade (< 3, 3–5, 5 %+) × dominant (no, yes). */
const L1_FINALE = [
  [[1.391039627039627, 1.320489851150203], [1.387900855920114, 1.4984999999999997], [1.38112987012987, 1.5023787878787878]],
  [[1.1099402985074625, 1.1833019390581718], [1.3012079207920793, 1.2201153846153847], [1.3389753086419753, 1.4403693181818182]],
  [[0.9897337662337661, 1.0906479217603913], [1.1126553398058252, 1.1055188679245285], [1.2064573170731707, 1.1800149253731342]],
  [[1.019758064516129, 1.003725], [1.0501421725239615, 1.0456202531645569], [1.039909090909091, 1.0295298507462687]],
];
const binOf = (x: number, edges: number[]) => { let k = 0; while (k < edges.length && x >= edges[k]) k++; return k; };

/** The weight on ln(40 s best, W/kg) at the line for a course whose last climb is short and tops out in the finale; 0: none. */
export function shortFinale(course: SimCourse, riders: SimRider[], climbs: W2Climb[]): number {
  const c = climbs.at(-1), L = course.lengthM, sf = SHORT_FINALE;
  if (!c || !(c.toM > L - sf.fromEndM) || !riders.length) return 0;
  const gains = climbs.map((x) => Number(x.seg.seg_gain_m) || 0), gain = gains[gains.length - 1];
  const grade = Math.max(0, gain / Math.max(1, c.toM - c.fromM));
  const others = gains.filter((g) => Math.abs(g - gain) > Math.max(3, 0.2 * gain));
  const dom = gain / Math.max(5, others.length ? Math.max(...others) : 5) >= 1.5 ? 1 : 0;
  const mid = [...riders].sort((a, b) => a.cp / a.weightKg - b.cp / b.weightKg)[riders.length >> 1];
  let f = 1.1, s = 60;
  for (let it = 0; it < 4; it++) {
    s = Math.max(25, c.toM - c.fromM) / speedAt(mid, f * mid.cp, grade, aeroShare(riders.length, f));
    f = L1_FINALE[binOf(s, [45, 90, 180])][binOf(grade, [0.03, 0.05])][dom];
  }
  if (s > sf.maxS) return 0;
  return c.toM >= L - sf.uphillM ? sf.uphill : sf.finale;
}

const membersOf = (st: W2Run, ids: number[]): Member[] => ids.filter((i) => st.basis[i] && st.x[i]).map((i) => ({ i, b: st.basis[i]!, x: st.x[i]!, mate: st.mate[i], hr: st.hr?.[i] }));

/** The call for a group on climb k, from `pos` (its foot, or where a live start has it): who is dropped, where. */
function decide(st: W2Run, k: number, ids: number[], pos: number, behind = 0) {
  const n = st.basis.length, c = st.climbs[k];
  const todo = ids.filter((i) => !st.decided[k * n + i]);
  for (const i of todo) st.decided[k * n + i] = 1;
  if (todo.length < 2) return;
  const grade = Number(c.seg.seg_grade) || 0, set = climbPaceAt((pos + c.toM) / 2), kf = st.climbK[k] ?? 1;
  const np = needPace(st.base, todo, grade, c.toM - pos, pos / st.lengthM, set, kf, behind);
  st.climbS[k] = np.S; st.climbF[k] = np.f;
  // W′ left as a share of the day's, in the scouted riders' joules.
  const z = st.d.climbZ[k * n + todo[0]], wb = new Float64Array(n);
  for (const i of todo) wb[i] = (st.wbal[i] / st.riders[i].wPrime) * st.base[i].wPrime;
  const ps = needChances(st.base, wb, todo, grade, c.toM - pos, pos / st.lengthM, set, kf, behind, st.lengthM - c.toM <= CLIMB_FIN_M, z, CLIMB_MOVE.base);
  todo.forEach((i, j) => {
    st.z[k * n + i] = z;
    st.lp[k * n + i] = Math.log(Math.max(1e-12, ps[j]) / Math.max(1e-12, 1 - ps[j]));
    if (st.d.dropU[k * n + i] < ps[j]) {
      st.dropAt[i] = pos + dropShare(st.d.at[k * n + i], np.S) * (c.toM - pos);
      st.dropTop[i] = c.toM;
      st.dropF[i] = np.f;
    }
  });
}

/** The listed climb a position is on (index into the run's climbs), or −1. */
export function w2ClimbAt(st: W2Run, pos: number): number {
  for (let k = 0; k < st.climbs.length; k++) if (pos >= st.climbs[k].fromM && pos < st.climbs[k].toM) return k;
  return -1;
}

/**
 * A move on listed climb k, launched at `pos` by `attacker` in a group of `ids`. TASK-68: until then a move took the glue off and
 * who fell off its wheel was decided by the follow coin and the fight for the wheel, not by ability; since, the attacker's opponents
 * are dropped there if the climb's draw picks them, and the rest hold the wheel (racing.ts: glued), teammates too. TASK-75: the draw
 * picks them at the climb's draw from the foot with a move on it (CLIMB_MOVE's mv and shift more on the log-odds drawn there, the same uniform
 * and shock): riders the foot's draw would drop later on go now, and a move drops more, in the drop model's order. TASK-68 redrew at
 * the need of the rest of the climb with the move in it, which for a move part way up asked less than the climb from its foot did:
 * the sim's climbs with a move dropped no more than those without.
 */
export function w2Move(st: W2Run, k: number, ids: number[], attacker: number, pos: number): void {
  const c = st.climbs[k], n = st.basis.length;
  if (!(pos >= c.fromM && pos < c.toM)) return;
  for (const i of ids) {
    if (i === attacker || (st.dropTop[i] === c.toM && st.dropAt[i] <= pos)) continue;
    const l = st.lp[k * n + i];
    if (st.dropTop[i] === c.toM || (Number.isFinite(l) && st.d.dropU[k * n + i] < sigmoid(l + (CLIMB_MOVE.mv + CLIMB_MOVE.shift)))) {
      if (st.dropTop[i] !== c.toM) st.dropF[i] = st.climbF[k];
      st.dropAt[i] = pos; st.dropTop[i] = c.toM;
    }
  }
}

/**
 * TASK-72 (doc-6): who can't hold a move off the listed climbs, read as real moves select. On TASK-63's training folds (real
 * moves from launch groups of 3+, to 1 km out; 186,000 rider-moves) a rider of the launch group is out of the attacker's 2 s
 * chain 30 s after the move in 14 % of cases (and stays out: 13 % at its end, 13 % two minutes on), most moves dropping no one
 * (77 %) and 8 % everyone. The riders out are those at the back of the group (place, within-move AUC 0.70) and the weaker for
 * the move's length (0.66), hardly those with less W′ (0.50–0.56). The sim let a move go by a coin, fought for its wheel and
 * cracked followers whose W′ couldn't pay it: its riders out of the chain ranked by place at 0.54 and by ability at 0.60–0.62,
 * and three times as many came back. A random-intercept logistic as the climbs' (DROP_68), one shock per move, on the sim's
 * inputs at the launch: the need (the cost of holding the attacker's wheel at their speed ÷ the rider's best for the move's
 * length, W/kg), W′ left, the length, from halfway / the last 10 %, the place in the group (0 its head), the 60 s and 5 min
 * bests against the group's, a teammate of the attacker, within 500 m of a listed climb's foot. Fitted on A (checked on B:
 * the linear part ranks the drops at 0.78; its draws drop 0.150 against a real 0.139, none in 75 % of moves against 77 %,
 * everyone in 7.5 % against 7.8 %, by ability at 0.657 and by place at 0.682 against 0.661 and 0.699), then on A + B.
 */
export const MOVE_DROP = { b0: -4.1611, need: 5.7114, w: -0.7038, lS: 4.1346, late: 1.0629, fin: 1.4646, place: 1.5457, placeS: -1.2122, l60: 0.4537, l300: -6.5278, mate: 0.2932, needS: 2.5195, pre: -0.7831 };
export const MOVE_TAU = 6.1197;
/**
 * The sim's own shift on MOVE_DROP's rate before halfway, from halfway, in the last 10 %: calibrated so its moves drop the real share
 * of their group 30 s on (fold A, moves off the listed climbs: real 0.130 / 0.145 / 0.132; the sim 0.122 / 0.146 / 0.132). TASK-72's
 * −0.6 / −1.2 / −1.5 held back the draw of moves a third too long (racing.ts MOVE_LEN, TASK-75).
 */
export const MOVE_SHIFT = [1.7, 0.2, -1.0];
/** Within this of a listed climb's foot a move is MOVE_DROP's `pre`, m. */
export const MOVE_PRE_M = 500;

/** A rider's place in a move beyond the need: the phase, their place in the group, their bests against the group's, a teammate's move, before a climb. */
export interface MoveCtx { late?: boolean; fin?: boolean; place?: number; l60?: number; l300?: number; mate?: boolean; pre?: boolean; /** The move's shock (a standard normal). */ z?: number }

/** The chance a rider can't hold a move of S seconds at a need, with W′ (share) left at its launch (MOVE_DROP). */
export function moveDrop(need: number, w: number, s: number, x: MoveCtx = {}): number {
  const d = MOVE_DROP, ln = Math.log(Math.min(5, Math.max(0.2, need))), lS = Math.log(Math.min(600, Math.max(5, s)) / 60), pl = x.place ?? 0.5;
  return sigmoid(d.b0 + MOVE_SHIFT[x.fin ? 2 : x.late ? 1 : 0] + d.need * ln + d.w * Math.min(1, Math.max(0, w)) + d.lS * lS + (x.fin ? d.fin : 0) + (x.late ? d.late : 0) + d.place * pl + d.placeS * pl * lS
    + d.l60 * (x.l60 ?? 0) + d.l300 * (x.l300 ?? 0) + (x.mate ? d.mate : 0) + (x.pre ? d.pre : 0) + d.needS * ln * lS + MOVE_TAU * (x.z ?? 0));
}

/**
 * TASK-72: a move off the listed climbs, launched at `pos` by `attacker` at `power` W for `durS` s in a group of `ids` (its
 * order) riding at `v` m/s: the riders who can't hold it, drawn by MOVE_DROP with the move's shock `z` and each rider's uniform
 * `u(i)`. The need is holding the attacker's speed (their power in the group's draft, leading LEAD of the time) in their wheel.
 */
export function w2MoveOff(st: W2Run, ids: number[], attacker: number, pos: number, power: number, durS: number, grade: number, z: number, u: (i: number) => number): number[] {
  const rs = st.base, a = st.riders[attacker], n = ids.length, others = ids.filter((i) => i !== attacker);
  if (!others.length || !(power > 0)) return [];
  const ia = power / a.cp, va = speedAt(a, power, grade, LEAD * frontAir(n) + (1 - LEAD) * aeroShare(n, ia)), S = Math.max(5, durS);
  const b60 = others.map((i) => bestFor(rs[i], 60) / rs[i].weightKg), b300 = others.map((i) => bestFor(rs[i], 300) / rs[i].weightKg), m60 = median(b60)!, m300 = median(b300)!;
  const late = pos / st.lengthM >= 0.5, fin = pos / st.lengthM >= 0.9, pre = st.climbs.some((c) => pos >= c.fromM - MOVE_PRE_M && pos < c.fromM);
  const out: number[] = [];
  others.forEach((i, j) => {
    const r = rs[i], hold = (resistance(r, va, grade, aeroShare(2, ia)) * va) / r.weightKg;
    const p = moveDrop(hold / (bestFor(r, S) / r.weightKg), st.wbal[i] / st.riders[i].wPrime, S, {
      late, fin, pre, place: n > 1 ? ids.indexOf(i) / (n - 1) : 0.5, l60: Math.log(b60[j] / m60), l300: Math.log(b300[j] / m300), mate: st.mate[i] === st.mate[attacker], z,
    });
    if (u(i) < p) out.push(i);
  });
  return out;
}

/**
 * The drop chance on a climb (TASK-68, doc-6), fitted on real front blocks at the foot of the training races' listed climbs
 * (TASK-63's two folds, 49,000 rider-climbs; out: not in the block's 2 s chain at the top), on the sim's own inputs there:
 * need = the group's pace up the climb as the sim works it out (needPace) ÷ the rider's best for its duration S, both W/kg;
 * W′ the share left; S; whether the climb is the finale's (tops out within CLIMB_FIN_M of the line) or from halfway on;
 * the rider's place in the group (0 at its head, 1 at its back: the order it last changed in); their 60 s and 5 min
 * bests against the group's medians. A logistic regression with one shock per group and climb (normal, sd DROP_TAU):
 * real selections are a group's, the climb raced hard or not that day and the riders going in their order. Independent
 * draws from a pooled model order a block's drops by ability at a within-group AUC of 0.61, real drops at 0.73; with the
 * shared shock 0.72 (fold A's fit on fold B), and the spread of the share dropped per climb as real (sd 0.30 against
 * 0.31). Its linear part ranks fold B's drops at 0.79 (TASK-37's model 0.74, which leant on W′, real riders much less so:
 * W′ at the foot ranks real drops at 0.58). Fitted on A + B.
 */
export const DROP_68 = { b0: -3.4752, need: 4.4916, w: -1.1954, lS: 3.0974, fin: 2.2977, late: 0.561, place: 1.5121, placeS: -0.7745, l60: -2.8342, l300: -4.1992, needS: 3.5466 };
export const DROP_TAU = 3.3544;
/**
 * TASK-75 (doc-6): a climb's drops by its moves. Real climbs drop riders where they are raced: on TASK-63's training folds (front
 * blocks of 3+ at the foot, every rider's stream; 47,554 rider-climbs in 6,292 blocks) a climb with a move launched on it by a block
 * rider drops 0.15 / 0.26 / 0.48 of the block by the top (climbs under a minute / 1–3 min / longer), one without 0.07 / 0.11 / 0.32;
 * the sim's dropped as many with a move as without (0.07 / 0.15 / 0.41 against 0.08 / 0.16 / 0.39): its draw at the foot decided
 * them, and a move only brought forward the drops drawn already. DROP_68's linear part (its inputs at the foot) as an offset, with
 * one shock per block and climb: a climb without a move `base` (−0.84 on fold A, −0.93 on B), a move on it `mv` more (+1.55 on both
 * folds; the log-likelihood on B −6,190 → −6,145), fitted on A + B. The draw at the foot is the climb ridden without a move; a move
 * redraws the block's riders on the same uniform and shock at mv + `shift` more (w2Move). `shift` is the sim's own: at the real mv
 * alone its climbs with a move dropped 0.075 / 0.151 / 0.402 (the sim's moves don't come where its climbs are raced hard, real ones
 * do: the fitted mv holds that), at mv + 2.95 0.148 / 0.254 / 0.499 against a real 0.152 / 0.262 / 0.483 (fold A), the drops'
 * order by ability kept (within-block AUC 0.687, TASK-74's 0.696; a constant shift on the rest of the climb's need instead, 0.673).
 */
export const CLIMB_MOVE = { base: -0.884, mv: 1.553, shift: 2.947 };
/**
 * The sim's own shift on the fitted rate, by the climb's class (S < 60, 60–180, 180 s+) × phase (before halfway, from
 * halfway, the finale): the sim's moves and spent W′ drop riders on climbs too. Calibrated so the sim's riders leave
 * the front block on climbs as real ones do (training races). TASK-75: recalibrated with CLIMB_MOVE (the foot's draw the climb
 * without a move; fold A, climbs without a move 0.064 / 0.100 / 0.330 against a real 0.067 / 0.110 / 0.320).
 */
export const DROP_SHIFT = [[-0.30, -0.57, -0.27], [-1.65, -0.19, -0.12], [-0.70, -0.99, -0.04]];
/**
 * Where on a climb a drawn rider goes: the draw's share of the way up to the power p0 × (S ÷ 60)^−e (S the climb's duration).
 * Real outs leave short climbs at the foot and long ones late: within their block they ride as hard as its kept riders for
 * a quarter, a half of a 3 min+ climb, of one under a minute not at all (OUT_EASE). TASK-68's one power (3, a median eighth
 * of the way up) dropped them early everywhere. Fitted with OUT_EASE (TASK-72): a 30 s climb's drawn riders go a median
 * 0.03 of the way up, a minute's 0.16, 3 min's 0.54.
 */
export const DROP_AT = { p0: 2.66, e: 1 };
/** The share of the way up a climb of S seconds a drawn rider with the draw's uniform u goes at (DROP_AT). */
export const dropShare = (u: number, s: number) => u ** (DROP_AT.p0 * (Math.max(10, Number.isFinite(s) ? s : 60) / 60) ** -DROP_AT.e);
/**
 * TASK-72 (doc-6): how hard a rider dropped on a climb rides, against the block they were dropped from: its pace factor (dropF) ×
 * e^(a + b · ln(S ÷ 60)), at most 1, S the climb's duration. Within their own block real outs ride less hard than its kept riders
 * all the way up (power ÷ CP, the quarters' log ratio: climbs under a minute −0.21 / −0.24 / −0.26 / −0.16, 1–3 min −0.05 /
 * −0.09 / −0.16 / −0.14, 3 min+ −0.01 / −0.03 / −0.07 / −0.10; training races), and they are a little weaker (best for the
 * climb −0.055 to −0.073): the outs of short climbs are riders who didn't go as hard, not riders who couldn't. Dropped at
 * their own pace (the pace table's cell for where they were) the sim's ran 0.95 of the block's W/kg, and 60 % of those drawn on
 * a short climb topped out in the block. Fitted with DROP_AT on fold A (a −0.15 / −0.21 / −0.27 × b 0.056 / 0.09 / 0.12 × e 0.7 / 1):
 * the outs by class and phase, their quarters, the gaps' shares and the final gaps (the error against real 25.3 on TASK-71's
 * branch, 16.2 here).
 */
export const OUT_EASE = { a: -0.21, b: 0.09 };
export const outEase = (s: number) => (Number.isFinite(s) ? Math.min(1, Math.exp(OUT_EASE.a + OUT_EASE.b * Math.log(Math.max(10, s) / 60))) : 1);
/**
 * climbDebt (TASK-42): climbs this long (s) let a rider go when W′ is in full debt (w2Spent).
 */
export const LONG_S = 180;

/** A rider's place on a climb beyond the need: the phase, their place in the group, their bests against the group's. */
export interface DropCtx { fin?: boolean; late?: boolean; place?: number; l60?: number; l300?: number; /** The group's shock on the climb (a standard normal; 0: the typical climb). */ z?: number; /** Added to the linear part (CLIMB_MOVE). */ extra?: number }

/** The chance of a drop on a climb of S seconds at a need, with W′ (share) left at the foot. */
export function needDrop(need: number, w: number, s: number, x: DropCtx = {}): number {
  const d = DROP_68, ln = Math.log(Math.max(0.2, need)), lS = Math.log(Math.min(3000, Math.max(10, s)) / 60), pl = x.place ?? 0.5;
  const cls = s < 60 ? 0 : s < 180 ? 1 : 2, ph = x.fin ? 2 : x.late ? 1 : 0;
  return sigmoid(d.b0 + DROP_SHIFT[cls][ph] + d.need * ln + d.w * Math.min(1, Math.max(0, w)) + d.lS * lS + (x.fin ? d.fin : x.late ? d.late : 0)
    + d.place * pl + d.placeS * pl * lS + d.l60 * (x.l60 ?? 0) + d.l300 * (x.l300 ?? 0) + d.needS * ln * lS + DROP_TAU * (x.z ?? 0) + (x.extra ?? 0));
}

/** The best a rider has for s seconds, W: log-interpolated on their curve (flat beyond its ends); with fewer than two points, CP + W′ / s. */
export function bestFor(r: Pick<SimRider, 'curve' | 'cp' | 'wPrime'>, s: number): number {
  const pts: [number, number][] = [];
  (r.curve ?? []).forEach((w, k) => { if (w > 0) pts.push([CURVE_S[k], w]); });
  if (pts.length < 2) return r.cp + r.wPrime / s;
  if (s <= pts[0][0]) return pts[0][1];
  for (let k = 1; k < pts.length; k++) {
    const [t0, w0] = pts[k - 1], [t1, w1] = pts[k];
    if (s <= t1) return w0 + ((w1 - w0) * Math.log(s / t0)) / Math.log(t1 / t0);
  }
  return pts[pts.length - 1][1];
}

/**
 * The group's pace up a climb (W/kg: the pace table's factor × the climb's, `k` (effort.ts), or `set`, × its median
 * rider's CP) and the climb's duration at it for that rider, s.
 */
export function needPace(riders: SimRider[], ids: number[], grade: number, lenM: number, frac: number, set: number | null = null, k = 1, behind = 0): { pace: number; S: number; f: number } {
  const n = ids.length, t = simOptions().paceTable;
  const f = set ?? (t ? lookup(t, [grade, frac, n, behind]) * k : 0.97 * Math.min(1.8, Math.max(0.5, 1 + 10 * grade)));
  const byCp = [...ids].sort((a, b) => riders[a].cp / riders[a].weightKg - riders[b].cp / riders[b].weightKg), mid = riders[byCp[n >> 1]];
  return { pace: f * (mid.cp / mid.weightKg), S: Math.max(10, Math.max(25, lenM) / speedAt(mid, f * mid.cp, grade, aeroShare(n, f))), f };
}

/**
 * Each rider's drop chance on a climb of `lenM` at `grade` from `frac` of the race: the group's pace
 * is the pace table's factor there × its median rider's CP (W/kg); the climb takes that rider as long
 * as that pace carries them up it; W′ is each rider's share left now; `ids` in the group's order (the place);
 * `fin`: the climb is the finale's; `z` the group's shock on it. `set`: the climb's set intensity (options.ts climbPace, TASK-38) in place
 * of the table's.
 */
export function needChances(riders: SimRider[], wbal: ArrayLike<number>, ids: number[], grade: number, lenM: number, frac: number, set: number | null = null, k = 1, behind = 0, fin = false, z = 0, extra = 0): number[] {
  const { pace, S } = needPace(riders, ids, grade, lenM, frac, set, k, behind), n = ids.length;
  const b60 = ids.map((i) => bestFor(riders[i], 60) / riders[i].weightKg), b300 = ids.map((i) => bestFor(riders[i], 300) / riders[i].weightKg);
  const m60 = median(b60)!, m300 = median(b300)!;
  return ids.map((i, j) => {
    const r = riders[i];
    return needDrop(pace / (bestFor(r, S) / r.weightKg), Math.min(1, Math.max(0, wbal[i] / r.wPrime)), S,
      { fin, late: frac >= 0.5, place: n > 1 ? j / (n - 1) : 0.5, l60: Math.log(b60[j] / m60), l300: Math.log(b300[j] / m300), z, extra });
  });
}

/** The group's riders sprint together: their scores now. */
function sprintBlock(st: W2Run, ids: number[], speed: number) {
  const ms = membersOf(st, ids);
  const sc = ms.length ? sprintScores(ms, st.finale, speed) : [];
  const med = median(sc) ?? 0, of = new Map(ms.map((m, j) => [m.i, sc[j]]));
  const b = st.blocks++;
  for (const i of ids) { st.block[i] = b; st.score[i] = of.get(i) ?? med; }
}

/** Riders this far behind the one ahead are in their 2 s chain (racing.ts GROUP_GAP_S), s. */
const CHAIN_S = 2;

/**
 * TASK-72 (doc-6): the riders a climb's draw decides when group gi reaches its foot: the group and those behind it in its 2 s chain
 * (each group's head within CHAIN_S of the last rider ahead, at its speed; `back`: each rider's place behind their group's head, m).
 * Real riders strung out 1–2 s at a foot are in the block and go out in its order; drawn group by group (each its own shock and
 * order), the sim's blocks of two groups or more (a fifth of its riders at a foot) ranked their drops by ability at 0.62–0.66,
 * those of one group 0.68–0.76 as real (0.65–0.78).
 */
function chainFrom(groups: Who[], gi: number, back: ArrayLike<number> | null): number[] {
  const out = [...groups[gi].members];
  for (let j = gi + 1; back && j < groups.length; j++) {
    const a = groups[j - 1], tail = a.pos - (a.members.length ? back[a.members[a.members.length - 1]] : 0);
    if ((tail - groups[j].pos) / Math.max(1, groups[j].v) >= CHAIN_S) break;
    out.push(...groups[j].members);
  }
  return out;
}

/** After a second of the race: every rider's state, then the models' calls for the groups that reached a climb's foot or the sprint (sprintM). `prev`: each rider's position before it. */
export function w2Second(st: W2Run, groups: Who[], power: Float64Array, prev: Float64Array, back: ArrayLike<number> | null = null): void {
  for (const g of groups) for (const i of g.members) { const x = st.x[i]; if (x) push(x, st.basis[i]!, power[i]); }
  const sprintM = st.sprintM;
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    let lo = Infinity;
    for (const i of g.members) lo = Math.min(lo, prev[i]);
    // A plain loop, in climb order (the search's hottest path: a closure per climb, group and second cost 5 %).
    for (let k = 0; k < st.climbs.length; k++) { const c = st.climbs[k]; if (lo < c.fromM && c.fromM <= g.pos) decide(st, k, chainFrom(groups, gi, back), c.fromM, gi > 0 ? 1 : 0); }
    if (lo < sprintM && sprintM <= g.pos) sprintBlock(st, g.members.filter((i) => st.block[i] < 0), g.v);
  }
}

/** Dropped on this climb and past the point: riding their own pace, eased, to the top. */
export const w2Dropped = (st: W2Run, i: number, pos: number) => pos >= st.dropAt[i] && pos < st.dropTop[i];

/** climbDebt: on a climb of 3 min+ (LONG_S) with W′ in full debt (DEBT): let go, the pace drops them. */
export function w2Spent(st: W2Run, i: number, pos: number): boolean {
  if (!simOptions().climbDebt || st.wbal[i] > -DEBT * st.riders[i].wPrime) return false;
  for (let k = 0; k < st.climbs.length; k++) { const c = st.climbs[k]; if (pos >= c.fromM && pos < c.toM) return st.climbS[k] >= LONG_S; }
  return false;
}

/**
 * Holding the wheel whatever it costs: everywhere but where the models drop them (the bench: W′
 * dropping riders off the climbs made the win chance worse, 0.142 → 0.127 mean Brier). Moves still
 * split groups (racing.ts: not while one is under way).
 */
export const w2Glued = (st: W2Run, i: number, pos: number) => !(pos >= st.dropAt[i] && pos < st.dropTop[i]);

/**
 * The line: inside each group that sprinted together (its block at the sprint: 1 km to go, or a finale climb's foot),
 * the places by score and luck, on the group's own times. One selection (TASK-69, doc-6): the sprint model was fitted on
 * real groups there against their real line order, so it holds the finale climb's selection already. Riders the climb's
 * draw drops after that point keep their gaps in the group's times (how many lose time), but who takes those times is
 * the model's order: T1 (TASK-46) kept the drawn riders' own places behind, which counted the selection twice. After a
 * short finale climb the 40 s best counts on top of the score (shortFinale, TASK-45).
 */
export function w2Finish(st: W2Run, finish: Float64Array): void {
  const by = new Map<number, number[]>();
  finish.forEach((t, i) => { if (!Number.isNaN(t) && st.block[i] >= 0) (by.get(st.block[i]) ?? by.set(st.block[i], []).get(st.block[i])!).push(i); });
  for (const ids of by.values()) {
    if (ids.length < 2) continue;
    const times = ids.map((i) => finish[i]).sort((a, b) => a - b);
    // A short finale climb: the 40 s best on top of the sprint score (TASK-45).
    const sc = (i: number) => st.score[i] + st.d.gumbel[i] + (st.b40 ? st.b40 * Math.log(bestFor(st.riders[i], 40) / st.riders[i].weightKg) : 0);
    const order = [...ids].sort((a, b) => sc(b) - sc(a));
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

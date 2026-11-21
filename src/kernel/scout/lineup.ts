import { interp } from '../model/course';
import type { ProfileRace, RiderProfile } from '../model/types';
import { mulberry32 } from '../plan/random';
import type { RaceCourse } from './course';
import { norm } from './turnout';

// Line-up guess: who a team will field in a fixture, before (or while) it declares. Each candidate
// gets a score from their ladder history (turnout and a few more features); the line-up is then a
// set of exactly `size` riders, drawn with chance ∝ the product of exp(score) over its riders
// (conditional Poisson sampling). That keeps the chances summing to the line-up size and makes
// substitutes compete for the same slots, so a sample is a whole plausible line-up, not independent
// coin flips. Declared riders are in for sure and only the open slots are drawn. A few "new rider"
// slots stand for riders the history doesn't know (newcomers, or roster riders who never rode).
// Line-ups are assumed not to change tactically at the last moment (the user, 21 Nov 2026).
//
// Route fit (TASK-99): teams bring their stronger riders by 20-min W/kg, and more so the hillier the
// course; lighter riders to hilly courses, heavier ones to flat; riders with a sprint (15 s against
// 20 min) to flat courses and crits. Small effects (the odds of a rider 10 % lighter than the team
// move about ×1.14 from the flattest courses to the hilliest), but they make the guess depend on the
// route. Riders' past share of the team's races on this course type or route added nothing, nor did
// a punch (1 min against 20 min) on uphill finishes.

/** One ladder race of a rider, for any team. */
export interface PastRace {
  /** The race's key, the same for everyone in it: the Zwift event id, or date + teams. */
  key: string;
  /** Its start: an ISO date-time, or just the ISO date (then the hour is unknown). */
  at: string;
  /** The team the rider rode for. */
  team: string;
}

export interface LineupQuery {
  team: string;
  /** The fixture's start, ISO; races at or after it are ignored. */
  at: string;
  /** The riders who could ride (the roster); declared riders are added if missing. */
  candidates: number[];
  /** Riders already in the line-up. */
  declared?: number[];
  /** Riders per team; default: the team's usual line-up size lately (else 5). */
  size?: number;
  /** Ladder races per rider, any team, any order. */
  history: Map<number, PastRace[]>;
  /** The candidates' power (riderPower), where known. A rider without it gets the fitted no-power weight, so pass it whenever profiles are at hand, as the fit had it. */
  power?: Map<number, RiderPower>;
  /** The fixture's course (lineupCourse); without it no route fit. */
  course?: LineupCourse;
}

/** A rider's best W/kg over the year before the fixture at 15 s, 1 min and 20 min, and their weight. */
export interface RiderPower { wkg15: number; wkg60: number; wkg1200: number; kg: number | null }

/** A course as the route fit sees it: climbing per km, and flat or a crit (courseBench's types). */
export interface LineupCourse { upPerKm: number; flat: boolean }

/** What the guess knows about a candidate, for the page. */
export interface LineupFeatures {
  /** Turnout (turnout.ts): recency-weighted share of the team's races in the last 8 weeks, 0–1. */
  share: number;
  /** The same over a year, half-life 90 days, 0–1. */
  shareYear: number;
  /** Days since their last race for the team; null: none in a year. */
  daysSince: number | null;
  /** Weighted share of their own races in the last 8 weeks ridden for other teams, 0–1. */
  otherTeams: number;
  /** Their latest ladder race was for another team, after their last one for this team. */
  moved: boolean;
  /** Raced on the ladder the day before or earlier the same day (UTC days: profiles give no hour). */
  justRaced: boolean;
  /** How much likelier they ride at this time of day than at others, log ratio; 0 when unknown. */
  slot: number;
  /**
   * Their power against the candidates' mean (log ratios): 20-min W/kg, weight, 1 min and 15 s
   * against their 20 min; null without power data.
   */
  power: { level: number; kg: number; punch: number; sprint: number } | null;
  /** The course's lean, the same for everyone: hilliness (SDs from the ladder's mean) and flat-or-crit (centred); 0 without a course. */
  hill: number;
  flat: number;
}

export interface LineupGuess {
  size: number;
  /** Chance each candidate rides (declared: 1). */
  p: Map<number, number>;
  /** Expected riders the history doesn't know, in all. */
  pNew: number;
  features: Map<number, LineupFeatures>;
  /** n line-ups drawn jointly; a new rider is a negative id (−1, −2, …). */
  samples(n: number, seed?: number): number[][];
}

const DAY = 24 * 3600 * 1000;
export const LINEUP = {
  windowDays: 56, halfLifeDays: 21, yearDays: 365, yearHalfLifeDays: 90, slotHours: 2, slotPrior: 3, newSlots: 4,
  // The route fit's course scale, over the training fixtures' courses (courseBench's table): log(1 + m up per km) mean and SD; the share flat or crit.
  hillMean: 2.172, hillSd: 0.403, flatShare: 0.395,
};

/**
 * The score's weights, fitted by scripts/lineup-backtest.ts (FIT=1) on the 21,774 training sides
 * (held fixtures left out; TASK-98, the power and route fit TASK-99). Days since the last race and
 * riding the team's previous race were tried too and added nothing over these (written up in the
 * tickets), nor did course-type or route affinity, or a punch on uphill finishes (TASK-99).
 */
export const LINEUP_COEF: Record<keyof ReturnType<typeof featureVector> | 'newRider' | 'newRate', number> = {
  share: 0.873, shareYear: 0.215, otherTeams: 1.129, moved: -3.074, justRaced: -0.96, slot: 0.952, newRider: -1.664, newRate: 0.53,
  level: 1.527, kg: 0.3, punch: 0.441, sprint: 0.124, noPower: -0.206, hillLevel: 0.459, hillKg: -0.398, flatSprint: 0.256,
};

/**
 * The history from the riders' profiles (their race lists give the day only); `startsAt` adds the
 * start time by Zwift event id where known (a fixture or replay page), for the time-of-day feature.
 */
export function historyFromProfiles(profiles: Iterable<RiderProfile>, startsAt?: Map<number, string>): Map<number, PastRace[]> {
  const out = new Map<number, PastRace[]>();
  for (const p of profiles) {
    out.set(p.id, p.races.map((r) => ({
      // The key turnout.ts uses, so a race ridden by two candidates is one team race.
      key: r.eventId ? `e${r.eventId}` : `${r.date}|${r.opponent}`,
      at: (r.eventId && startsAt?.get(r.eventId)) || r.date,
      team: r.team,
    })));
  }
  return out;
}

/** The candidates' features as of the query. Exported for the backtest. */
export function lineupFeatures(q: Pick<LineupQuery, 'team' | 'at' | 'candidates' | 'history' | 'power' | 'course'>): { features: Map<number, LineupFeatures>; newRate: number; usualSize: number | null } {
  const now = Date.parse(q.at);
  const same = (t: string) => norm(t) === norm(q.team);
  const hist = new Map<number, (PastRace & { t: number })[]>();
  for (const id of q.candidates) {
    hist.set(id, (q.history.get(id) ?? []).map((r) => ({ ...r, t: Date.parse(r.at) })).filter((r) => r.t < now && now - r.t <= LINEUP.yearDays * DAY));
  }
  const w = (t: number, hl: number) => 0.5 ** ((now - t) / DAY / hl);
  const hour = (r: PastRace) => (r.at.length > 10 ? (Date.parse(r.at) % DAY) / 3600000 : null);
  const atHour = (now % DAY) / 3600000;
  const yesterday = new Date(now - DAY).toISOString().slice(0, 10);
  const near = (h: number) => Math.min(Math.abs(h - atHour), 24 - Math.abs(h - atHour)) <= LINEUP.slotHours;

  // The team's races, as seen by any candidate: when, and who rode.
  const team = new Map<string, { key: string; t: number; h: number | null; riders: number[] }>();
  for (const [id, rs] of hist) for (const r of rs) if (same(r.team)) {
    const x = team.get(r.key) ?? { key: r.key, t: r.t, h: hour(r), riders: [] };
    x.riders.push(id);
    team.set(r.key, x);
  }
  const races = [...team.values()].sort((a, b) => b.t - a.t);
  const recent = races.filter((r) => now - r.t <= LINEUP.windowDays * DAY);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const total8 = sum(recent.map((r) => w(r.t, LINEUP.halfLifeDays)));
  const totalY = sum(races.map((r) => w(r.t, LINEUP.yearHalfLifeDays)));
  const slotRaces = races.filter((r) => r.h !== null && near(r.h));
  const slotTotal = sum(slotRaces.map((r) => w(r.t, LINEUP.yearHalfLifeDays)));

  // How often the team lately fielded someone new: a rider without a race for it in the 300 days
  // before (the window's races can look that far back within the year's history).
  let slots = 0, fresh = 0;
  for (const r of recent) {
    const wt = w(r.t, LINEUP.halfLifeDays);
    slots += wt * r.riders.length;
    fresh += wt * r.riders.filter((id) => !races.some((o) => o.t < r.t && o.t >= r.t - 300 * DAY && o.riders.includes(id))).length;
  }
  const sizes = races.slice(0, 10).map((r) => r.riders.length);
  const usualSize = sizes.length ? mode(sizes) : null;

  // Power against the mean of the candidates who have it; the course's lean.
  const pw = q.candidates.map((id) => q.power?.get(id) ?? null).filter((x): x is RiderPower => !!x);
  const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0);
  const shape = (x: RiderPower) => ({ level: Math.log(x.wkg1200), punch: Math.log(x.wkg60 / x.wkg1200), sprint: Math.log(x.wkg15 / x.wkg1200) });
  const mean = { level: avg(pw.map((x) => shape(x).level)), punch: avg(pw.map((x) => shape(x).punch)), sprint: avg(pw.map((x) => shape(x).sprint)), kg: avg(pw.flatMap((x) => (x.kg ? [Math.log(x.kg)] : []))) };
  const hill = q.course ? (Math.log1p(q.course.upPerKm) - LINEUP.hillMean) / LINEUP.hillSd : 0;
  const flat = q.course ? (q.course.flat ? 1 : 0) - LINEUP.flatShare : 0;

  const features = new Map<number, LineupFeatures>();
  for (const id of q.candidates) {
    const mp = q.power?.get(id), sh = mp ? shape(mp) : null;
    const rs = hist.get(id)!;
    const mine = rs.filter((r) => same(r.team));
    const got = (xs: typeof races, hl: number) => sum(xs.filter((r) => r.riders.includes(id)).map((r) => w(r.t, hl)));
    const share = total8 > 0 ? got(recent, LINEUP.halfLifeDays) / total8 : 0;
    const shareYear = totalY > 0 ? got(races, LINEUP.yearHalfLifeDays) / totalY : 0;
    const lastMine = Math.max(-Infinity, ...mine.map((r) => r.t));
    const lastAny = rs.reduce<(typeof rs)[number] | null>((a, r) => (!a || r.t > a.t ? r : a), null);
    const own8 = rs.filter((r) => now - r.t <= LINEUP.windowDays * DAY);
    const own8w = sum(own8.map((r) => w(r.t, LINEUP.halfLifeDays)));
    const other8w = sum(own8.filter((r) => !same(r.team)).map((r) => w(r.t, LINEUP.halfLifeDays)));
    // The time of day: their share of the team's races near this hour against their share of all,
    // pulled to no difference by slotPrior races' worth.
    const slotGot = got(slotRaces, LINEUP.yearHalfLifeDays);
    const slotShare = (slotGot + LINEUP.slotPrior * shareYear) / (slotTotal + LINEUP.slotPrior);
    features.set(id, {
      share,
      shareYear,
      daysSince: mine.length ? (now - lastMine) / DAY : null,
      otherTeams: own8w > 0 ? other8w / own8w : 0,
      moved: !!lastAny && !same(lastAny.team) && lastAny.t > lastMine,
      justRaced: !!lastAny && lastAny.at.slice(0, 10) >= yesterday,
      slot: slotTotal > 0 && shareYear > 0 ? Math.log((slotShare + 0.02) / (shareYear + 0.02)) : 0,
      power: mp && sh ? { level: sh.level - mean.level, kg: mp.kg ? Math.log(mp.kg) - mean.kg : 0, punch: sh.punch - mean.punch, sprint: sh.sprint - mean.sprint } : null,
      hill,
      flat,
    });
  }
  return { features, newRate: slots > 0 ? fresh / slots : 0, usualSize };
}

/** The numbers the score weighs; a candidate without a team race in the year is a new rider. */
export function featureVector(f: LineupFeatures) {
  return {
    share: Math.log(f.share + 0.03),
    shareYear: Math.log(f.shareYear + 0.03),
    otherTeams: f.otherTeams,
    moved: f.moved ? 1 : 0,
    justRaced: f.justRaced ? 1 : 0,
    slot: f.slot,
    level: f.power?.level ?? 0,
    kg: f.power?.kg ?? 0,
    punch: f.power?.punch ?? 0,
    sprint: f.power?.sprint ?? 0,
    noPower: f.power ? 0 : 1,
    hillLevel: (f.power?.level ?? 0) * f.hill,
    hillKg: (f.power?.kg ?? 0) * f.hill,
    flatSprint: (f.power?.sprint ?? 0) * f.flat,
  };
}

/**
 * A rider's power for the route fit, from their profile's ladder races in the year before `at`
 * (days strictly before its day): the best W/kg at 15 s, 1 min and 20 min, and their median weight
 * (W over W/kg at 20 min); null without a race with power.
 */
export function riderPower(p: { races: Pick<ProfileRace, 'date' | 'curveWkg' | 'curveW'>[] }, at: string): RiderPower | null {
  const day = at.slice(0, 10), from = new Date(Date.parse(day) - LINEUP.yearDays * DAY).toISOString().slice(0, 10);
  let wkg15 = 0, wkg60 = 0, wkg1200 = 0;
  const kg: number[] = [];
  for (const r of p.races) {
    const c = r.curveWkg;
    if (r.date >= day || r.date < from || !(c[15] > 0 && c[60] > 0 && c[1200] > 0)) continue;
    wkg15 = Math.max(wkg15, c[15]); wkg60 = Math.max(wkg60, c[60]); wkg1200 = Math.max(wkg1200, c[1200]);
    const k = r.curveW[1200] / c[1200];
    if (k > 30 && k < 150) kg.push(k);
  }
  if (!wkg1200) return null;
  kg.sort((a, b) => a - b);
  return { wkg15, wkg60, wkg1200, kg: kg.length ? kg[kg.length >> 1] : null };
}

/** The fixture's course for the route fit: climbing every 25 m along the profile, per km, and courseBench's type (scripts/coursebench.py). */
export function lineupCourse(c: Pick<RaceCourse, 'km' | 'alt' | 'distanceKm' | 'climbs' | 'lapKm' | 'laps'>): LineupCourse {
  const xs = c.km.map((k) => k * 1000), end = c.distanceKm * 1000;
  let up = 0;
  for (let x = 0; x < end; x += 25) up = up + Math.max(0, interp(xs, c.alt, x + 25) - interp(xs, c.alt, x));
  const upPerKm = up / Math.max(0.1, c.distanceKm), big = Math.max(0, ...c.climbs.map((x) => x.gain));
  const mountain = big >= 150 || upPerKm >= 18, crit = !!c.lapKm && c.lapKm <= 4.5 && c.laps >= 3 && big < 60;
  const hilly = big >= 60 || upPerKm >= 11;
  return { upPerKm, flat: !mountain && (crit || (!hilly && big < 20)) };
}

export const isNew = (f: LineupFeatures) => f.daysSince === null;

/** A candidate's score (log weight); the new-rider score when the history doesn't know them. */
export function lineupScore(f: LineupFeatures | null, newRate: number, coef = LINEUP_COEF): number {
  if (!f || isNew(f)) return coef.newRider + coef.newRate * Math.log(newRate + 0.01);
  const x = featureVector(f);
  let s = 0;
  for (const k of Object.keys(x) as (keyof typeof x)[]) s += coef[k] * x[k];
  return s;
}

/** The guess: chances per candidate, and joint samples. */
export function guessLineup(q: LineupQuery, coef = LINEUP_COEF): LineupGuess {
  const declared = [...new Set(q.declared ?? [])];
  const candidates = [...new Set([...q.candidates, ...declared])];
  const { features, newRate, usualSize } = lineupFeatures({ ...q, candidates });
  const size = Math.max(declared.length, q.size ?? usualSize ?? 5);
  const open = candidates.filter((id) => !declared.includes(id));
  // Known riders, then the anonymous new-rider slots (the history's unknowns count towards them).
  // More unknowns than slots (a big roster of riders who never rode) share the slots' weight, so the
  // chance of someone new stays what the backtest fitted.
  const unknown = open.filter((id) => isNew(features.get(id)!)).length;
  const pool = [...open, ...Array.from({ length: Math.max(0, LINEUP.newSlots - unknown) }, (_, i) => -(i + 1))];
  const spread = unknown > LINEUP.newSlots ? Math.log(LINEUP.newSlots / unknown) : 0;
  const score = pool.map((id) => (id > 0 && !isNew(features.get(id)!) ? lineupScore(features.get(id)!, newRate, coef) : lineupScore(null, newRate, coef) + spread));
  const k = size - declared.length;
  const incl = inclusion(score, k);
  const p = new Map<number, number>(declared.map((id) => [id, 1]));
  let pNew = 0;
  pool.forEach((id, i) => {
    if (id > 0) p.set(id, incl[i]);
    if (id < 0 || isNew(features.get(id)!)) pNew += incl[i];
  });
  return {
    size, p, pNew, features,
    samples(n, seed = 1) {
      const rnd = mulberry32(seed);
      return Array.from({ length: n }, () => [...declared, ...drawSet(score, k, rnd).map((i) => pool[i])]);
    },
  };
}

// Conditional Poisson sampling: a set S of exactly k items with chance ∝ Π_{i∈S} w_i, w = exp(score).
// e_k (the elementary symmetric polynomials) of the items from j on, by dynamic programming.

/** tail[j][r] = e_r(w_j, …, w_{n−1}), r ≤ k; weights scaled by the largest so nothing overflows. */
function tails(score: number[], k: number): { w: number[]; tail: Float64Array[] } {
  const top = Math.max(...score);
  const w = score.map((s) => Math.exp(s - top));
  const n = w.length;
  const tail = Array.from({ length: n + 1 }, () => new Float64Array(k + 1));
  tail[n][0] = 1;
  for (let j = n - 1; j >= 0; j--) {
    tail[j][0] = 1;
    for (let r = 1; r <= k; r++) tail[j][r] = tail[j + 1][r] + w[j] * tail[j + 1][r - 1];
  }
  return { w, tail };
}

/** Each item's chance to be in the set of k. */
export function inclusion(score: number[], k: number): number[] {
  const n = score.length;
  if (k <= 0) return score.map(() => 0);
  if (k >= n) return score.map(() => 1);
  const { w, tail } = tails(score, k);
  // head[r] = e_r(w_0, …, w_{j−1}) as j runs; item j is in with w_j e_{k−1}(the others) / e_k(all).
  const head = new Float64Array(k + 1);
  head[0] = 1;
  const out: number[] = [];
  for (let j = 0; j < n; j++) {
    let rest = 0;
    for (let a = 0; a <= k - 1; a++) rest += head[a] * tail[j + 1][k - 1 - a];
    out.push(Math.min(1, (w[j] * rest) / tail[0][k]));
    for (let r = k; r >= 1; r--) head[r] += w[j] * head[r - 1];
  }
  return out;
}

/** One set of k item indices, drawn exactly: item by item, in with its chance given what's left. */
export function drawSet(score: number[], k: number, rnd: () => number): number[] {
  const n = score.length;
  if (k <= 0) return [];
  if (k >= n) return score.map((_, i) => i);
  const { w, tail } = tails(score, k);
  const out: number[] = [];
  let r = k;
  for (let j = 0; j < n && r > 0; j++) {
    if (rnd() < (w[j] * tail[j + 1][r - 1]) / tail[j][r]) { out.push(j); r--; }
  }
  return out;
}

/** The log-likelihood of the chosen set, and its gradient per score (chosen − chance). For the fit. */
export function setLogLik(score: number[], chosen: boolean[]): { ll: number; grad: number[] } {
  const k = chosen.filter(Boolean).length;
  const incl = inclusion(score, k);
  const top = Math.max(...score);
  const { tail } = tails(score, k);
  const ll = score.reduce((s, x, i) => s + (chosen[i] ? x - top : 0), 0) - Math.log(tail[0][k]);
  return { ll, grad: score.map((_, i) => (chosen[i] ? 1 : 0) - incl[i]) };
}

function mode(xs: number[]): number {
  const c = new Map<number, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

import type { Side } from '../model/types';
import type { SimCourse } from './course';
import { lasts as pdLasts } from '../model/pd';
import { aeroShare, holdPower, speedAt, startRace, step, type Policy, type Race } from './engine';
import { pointsFor } from '../scout/forecast';
import { mulberry32 } from './random';
import { onTheDay, type SimRider } from './rider';

// The hard test: everyone arrives fresh at the foot of a climb and rides it flat out, holding the
// wheel ahead as long as their W′ lasts; then they race on at CP for a while (AFTER_M). Who is in
// the front group at the top, and still there after? Run many times, each with the riders' form
// on the day a little up or down.

export interface HardTestRider {
  id: number;
  name: string;
  side: Side;
  noData: boolean;
  /** Where their numbers come from: power bests, Zwift's estimates, or their category's typical numbers. */
  from: SimRider['from'];
  /** Share of runs in the front group at the top, and AFTER_M later. */
  top: number;
  after: number;
  /** Median W′ left at the top, share of their W′. */
  wbalTop: number;
  /** Median time from the foot to the top, s, and behind the front group there (0 when in it). */
  climbS: number;
  gapS: number;
  /** Median average power up the climb in the runs they made the front group, W; null if they never did. */
  frontW: number | null;
  /** Steady power that rides the climb in the front group's median time, in its draft, W. */
  needW: number;
  /** Their own best pacing alone: the steady power that empties W′ at the top (5 s best at most), and the time it takes. */
  soloW: number;
  soloS: number;
  /** Expected points if the race finished AFTER_M after the top. */
  points: number;
}

/** Shares of runs with a front group of 1, 2–3, 4–6 and 7+ riders. */
export type Sizes = [number, number, number, number];

export interface HardTest {
  runs: number;
  fromM: number;
  toM: number;
  /** Where "after" is measured, m from the start (the line if that comes first). */
  afterM: number;
  riders: HardTestRider[];
  sizes: { top: Sizes; after: Sizes };
  /** Average riders per team in the front group. */
  perTeam: { top: Record<Side, number>; after: Record<Side, number> };
  /** Share of runs with everyone still together at the top. */
  together: number;
  /** Median gap from the front group to the next rider at the top, s; null if they mostly stay together. */
  gapTop: number | null;
  /** Median time of the front group from the foot to the top, s. */
  frontS: number;
  /** Expected points per team if the race finished AFTER_M after the top. */
  points: Record<Side, number>;
}

export const AFTER_M = 2000;
/** Riders crossing a point less than this after the one before them are in the same group. */
export const GROUP_GAP_S = 2;
export const RUNS = 500;
export const FORM_SPREAD = 0.03;
/**
 * In a whole race, form on the day spreads wider than in the hard test (everyone fresh at the foot):
 * fitted to 8 shared ladder races (log-loss of the winning team's chance lowest at 0.05–0.07; at
 * 0.03 the favourite was given 87 % on average and 4 % for one that won). A small sample: 0.03 is
 * clearly too narrow, the exact value isn't pinned down. W1 (3 Nov): 0.0695, the within-rider sd of
 * race-to-race form over 2,108 riders (scripts/sim-fit.ts), kept on the yardstick; W0 was 0.06.
 */
export const RACE_SPREAD = 0.0695;

const sizeBucket = (n: number) => (n <= 1 ? 0 : n <= 3 ? 1 : n <= 6 ? 2 : 3);

/** The course from `fromM` to `toM`, as one of its own. */
function slice(c: SimCourse, fromM: number, toM: number): SimCourse {
  const a = Math.floor(fromM / c.stepM), b = Math.ceil(toM / c.stepM);
  return { lengthM: toM - fromM, stepM: c.stepM, grade: c.grade.slice(a, Math.max(a + 1, b)) };
}

/** Flat out to the top, then at CP; hold the wheel with all that's left. */
/** Time to ride from the foot to `toM` at a steady power, s: the rider alone, or with copies of themselves for a group's draft. */
function climbTime(c: SimCourse, r: SimRider, power: number, toM: number, v0: number, size = 1): number {
  // Unlimited, so the time shows what a power would take even beyond what the rider has.
  const free = { ...r, wPrime: 1e12, p5: 1e9, pmax: undefined };
  const race = startRace(c, Array.from({ length: size }, () => free), 0, v0);
  while (race.groups.length && race.groups[0].pos < toM && race.t < 3600) step(race, () => ({ power, hold: Infinity }));
  const g = race.groups[0];
  return !g ? race.finish[0] : race.t - 1 + (toM - (g.from ?? 0)) / Math.max(1e-6, g.pos - (g.from ?? 0));
}

/** The steady power that rides the climb in `secs` in a group of `size`, W. */
function powerFor(c: SimCourse, r: SimRider, secs: number, toM: number, v0: number, size: number): number {
  let lo = 0, hi = 3000;
  for (let k = 0; k < 25; k++) { const m = (lo + hi) / 2; if (climbTime(c, r, m, toM, v0, size) > secs) lo = m; else hi = m; }
  return hi;
}

/** The rider's best steady pacing alone: CP + W′ over the time it takes, at most their 5 s best. */
function soloPacing(c: SimCourse, r: SimRider, toM: number, v0: number): { w: number; s: number } {
  const t = (p: number) => climbTime(c, r, p, toM, v0);
  let lo = r.cp, hi = r.p5;
  // How long a power lasts from full: W′ / (P − CP), or the power-duration model's (TASK-47).
  const lasts = (p: number) => (r.pmax ? pdLasts({ cp: r.cp, wPrime: r.wPrime, pmax: r.pmax }, p) : r.wPrime / (p - r.cp));
  if (t(hi) <= lasts(hi)) return { w: hi, s: t(hi) };
  for (let k = 0; k < 25; k++) { const m = (lo + hi) / 2; if (t(m) > lasts(m)) hi = m; else lo = m; }
  return { w: lo, s: t(lo) };
}

/** The speed everyone reaches the foot at: the middle rider's CP, in the group. */
const footSpeed = (c: SimCourse, riders: SimRider[]) => {
  const mid = [...riders].sort((a, b) => a.cp - b.cp)[riders.length >> 1];
  return speedAt(mid, mid.cp, c.grade[0], aeroShare(riders.length, c.grade[0]));
};

const policy = (topM: number): Policy => (race, i, g) => {
  const r = race.riders[i];
  if (g.pos >= topM) return { power: r.cp, hold: Infinity };
  const left = Math.max(15, (topM - g.pos) / Math.max(1, g.v));
  return { power: holdPower(r, left, Math.max(0, race.wbal[i])), hold: Infinity };
};

/** The riders crossing together with the first one, by crossing time (NaN: never got there). */
function frontGroup(times: Float64Array): { members: number[]; gap: number | null } {
  const order = [...times.keys()].filter((i) => !Number.isNaN(times[i])).sort((a, b) => times[a] - times[b]);
  let k = 1;
  while (k < order.length && times[order[k]] - times[order[k - 1]] < GROUP_GAP_S) k++;
  return { members: order.slice(0, k), gap: k < order.length ? times[order[k]] - times[order[k - 1]] : null };
}

/** One hard test: crossing times at the top, at the end, and W′ at the top. */
function ride(course: SimCourse, topM: number, riders: SimRider[]) {
  const n = riders.length;
  const race: Race = startRace(course, riders, 0, footSpeed(course, riders));
  const top = new Float64Array(n).fill(NaN), wbalTop = new Float64Array(n), work = new Float64Array(n);
  const pol = policy(topM);
  const crossTop = () => {
    for (const g of race.groups) {
      const from = g.from ?? g.pos;
      if (from < topM && g.pos >= topM) for (const i of g.members) { top[i] = race.t - 1 + (topM - from) / (g.pos - from); wbalTop[i] = race.wbal[i] / riders[i].wPrime; }
    }
  };
  while (race.groups.length && race.t < 3 * 3600) {
    // Groups about to finish leave the race in this step: the top is at the line, or they cross both.
    const before = race.groups.map((g) => ({ g, members: [...g.members], pos: g.pos }));
    const climbing = [...top.keys()].filter((i) => Number.isNaN(top[i]));
    step(race, pol);
    for (const i of climbing) work[i] += race.power[i];
    crossTop();
    for (const b of before) {
      if (race.groups.includes(b.g)) continue;
      for (const i of b.members) if (!Number.isNaN(race.finish[i]) && Number.isNaN(top[i])) {
        top[i] = race.finish[i] - (course.lengthM - topM) / Math.max(1, b.g.v);
        wbalTop[i] = race.wbal[i] / riders[i].wPrime;
      }
    }
  }
  return { top, end: race.finish, wbalTop, work };
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };

/** The hard test on the climb from `fromM` to `toM` (m from the start of `course`). */
export function hardTest(course: SimCourse, riders: SimRider[], fromM: number, toM: number, runs = RUNS, spread = FORM_SPREAD, seed = 1): HardTest {
  const afterM = Math.min(course.lengthM, toM + AFTER_M), part = slice(course, fromM, afterM), topM = toM - fromM;
  const n = riders.length, rnd = mulberry32(seed * 7919 + riders.reduce((s, r) => s + r.id, 0) + Math.round(fromM));
  const inTop = new Float64Array(n), inAfter = new Float64Array(n), wb: number[][] = riders.map(() => []);
  const sizes = { top: [0, 0, 0, 0] as Sizes, after: [0, 0, 0, 0] as Sizes };
  const perTeam = { top: { home: 0, away: 0 }, after: { home: 0, away: 0 } };
  const gaps: number[] = [], frontS: number[] = [], frontN: number[] = [];
  const climbS: number[][] = riders.map(() => []), gapS: number[][] = riders.map(() => []), frontW: number[][] = riders.map(() => []);
  const pts = new Float64Array(n), teamPts = { home: 0, away: 0 };
  let together = 0;
  for (let k = 0; k < runs; k++) {
    const day = onTheDay(riders, rnd, spread);
    const run = ride(part, topM, day);
    for (const [key, times, tally] of [['top', run.top, inTop], ['after', run.end, inAfter]] as const) {
      const f = frontGroup(times);
      sizes[key][sizeBucket(f.members.length)]++;
      for (const i of f.members) { tally[i]++; perTeam[key][riders[i].side]++; }
      if (key === 'top') {
        if (f.members.length === n) together++;
        else if (f.gap !== null) gaps.push(f.gap);
        const first = run.top[f.members[0]];
        frontS.push(first);
        frontN.push(f.members.length);
        for (const i of f.members) frontW[i].push(run.work[i] / run.top[i]);
        riders.forEach((_, i) => { climbS[i].push(run.top[i]); gapS[i].push(f.members.includes(i) ? 0 : run.top[i] - first); });
      }
    }
    riders.forEach((_, i) => wb[i].push(run.wbalTop[i]));
    // Points as if the line were AFTER_M after the top: 11 − place.
    [...run.end.keys()].filter((i) => !Number.isNaN(run.end[i])).sort((a, b) => run.end[a] - run.end[b])
      .forEach((i, place) => { const p = pointsFor(place + 1); pts[i] += p; teamPts[riders[i].side] += p; });
  }
  const medFrontS = median(frontS), frontSize = Math.max(1, Math.round(median(frontN))), v0 = footSpeed(part, riders);
  const share = (s: Sizes) => s.map((x) => x / runs) as Sizes;
  const per = (t: Record<Side, number>) => ({ home: t.home / runs, away: t.away / runs });
  return {
    runs, fromM, toM, afterM,
    riders: riders.map((r, i) => {
      const solo = soloPacing(part, r, topM, v0);
      return {
        id: r.id, name: r.name, side: r.side, noData: r.noData, from: r.from, top: inTop[i] / runs, after: inAfter[i] / runs, wbalTop: median(wb[i]),
        climbS: median(climbS[i]), gapS: median(gapS[i]), frontW: frontW[i].length ? median(frontW[i]) : null,
        needW: powerFor(part, r, medFrontS, topM, v0, frontSize), soloW: solo.w, soloS: solo.s, points: pts[i] / runs,
      };
    }),
    sizes: { top: share(sizes.top), after: share(sizes.after) },
    perTeam: { top: per(perTeam.top), after: per(perTeam.after) },
    together: together / runs,
    gapTop: gaps.length > runs / 2 ? median(gaps) : null,
    frontS: medFrontS,
    points: { home: teamPts.home / runs, away: teamPts.away / runs },
  };
}


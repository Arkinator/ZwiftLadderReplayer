import type { Side } from '../model/types';
import type { SimCourse } from './course';
import { aeroShare, speedAt, startRace, step, type Policy, type Race } from './engine';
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
  /** Share of runs in the front group at the top, and AFTER_M later. */
  top: number;
  after: number;
  /** Median W′ left at the top, share of their W′. */
  wbalTop: number;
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
}

export const AFTER_M = 2000;
/** Riders crossing a point less than this after the one before them are in the same group. */
export const GROUP_GAP_S = 2;
export const RUNS = 500;
export const FORM_SPREAD = 0.03;

const sizeBucket = (n: number) => (n <= 1 ? 0 : n <= 3 ? 1 : n <= 6 ? 2 : 3);

/** The course from `fromM` to `toM`, as one of its own. */
function slice(c: SimCourse, fromM: number, toM: number): SimCourse {
  const a = Math.floor(fromM / c.stepM), b = Math.ceil(toM / c.stepM);
  return { lengthM: toM - fromM, stepM: c.stepM, grade: c.grade.slice(a, Math.max(a + 1, b)) };
}

/** Flat out to the top, then at CP; hold the wheel with all that's left. */
const policy = (topM: number): Policy => (race, i, g) => {
  const r = race.riders[i];
  if (g.pos >= topM) return { power: r.cp, hold: Infinity };
  const left = Math.max(15, (topM - g.pos) / Math.max(1, g.v));
  return { power: r.cp + race.wbal[i] / left, hold: Infinity };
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
  const n = riders.length, cpMid = [...riders].sort((a, b) => a.cp - b.cp)[n >> 1];
  const race: Race = startRace(course, riders, 0, speedAt(cpMid, cpMid.cp, course.grade[0], aeroShare(n)));
  const top = new Float64Array(n).fill(NaN), wbalTop = new Float64Array(n);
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
    step(race, pol);
    crossTop();
    for (const b of before) {
      if (race.groups.includes(b.g)) continue;
      for (const i of b.members) if (!Number.isNaN(race.finish[i]) && Number.isNaN(top[i])) {
        top[i] = race.finish[i] - (course.lengthM - topM) / Math.max(1, b.g.v);
        wbalTop[i] = race.wbal[i] / riders[i].wPrime;
      }
    }
  }
  return { top, end: race.finish, wbalTop };
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };

/** The hard test on the climb from `fromM` to `toM` (m from the start of `course`). */
export function hardTest(course: SimCourse, riders: SimRider[], fromM: number, toM: number, runs = RUNS, spread = FORM_SPREAD, seed = 1): HardTest {
  const afterM = Math.min(course.lengthM, toM + AFTER_M), part = slice(course, fromM, afterM), topM = toM - fromM;
  const n = riders.length, rnd = mulberry32(seed * 7919 + riders.reduce((s, r) => s + r.id, 0) + Math.round(fromM));
  const inTop = new Float64Array(n), inAfter = new Float64Array(n), wb: number[][] = riders.map(() => []);
  const sizes = { top: [0, 0, 0, 0] as Sizes, after: [0, 0, 0, 0] as Sizes };
  const perTeam = { top: { home: 0, away: 0 }, after: { home: 0, away: 0 } };
  const gaps: number[] = [];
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
      }
    }
    riders.forEach((_, i) => wb[i].push(run.wbalTop[i]));
  }
  const share = (s: Sizes) => s.map((x) => x / runs) as Sizes;
  const per = (t: Record<Side, number>) => ({ home: t.home / runs, away: t.away / runs });
  return {
    runs, fromM, toM, afterM,
    riders: riders.map((r, i) => ({ id: r.id, name: r.name, side: r.side, noData: r.noData, top: inTop[i] / runs, after: inAfter[i] / runs, wbalTop: median(wb[i]) })),
    sizes: { top: share(sizes.top), after: share(sizes.after) },
    perTeam: { top: per(perTeam.top), after: per(perTeam.after) },
    together: together / runs,
    gapTop: gaps.length > runs / 2 ? median(gaps) : null,
  };
}


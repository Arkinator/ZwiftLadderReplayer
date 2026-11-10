import type { Side } from '../model/types';
import type { SimCourse } from './course';
import { pointsFor } from '../scout/forecast';
import { mulberry32 } from './random';
import type { SimRider } from './rider';
import { RACE_SPREAD } from './hardtest';
import type { Behaviour } from './behaviour';
import { drawRun, GROUP_GAP_S, raceRun, type Run } from './racing';
import { winChance } from './options';

// The baseline race: no plan. Everyone races the whole course as racing.ts rides it, at their race
// pace, with their behaviour if given, and sprints at the end. Places, 11 − place points, the team
// score; many runs, each with the riders' form a little up or down. Plans (plan.ts) are measured
// against it, on the same draws.

export { PACE, SPRINT_M } from './racing';

export interface BaselineRider {
  id: number;
  name: string;
  side: Side;
  noData: boolean;
  from: SimRider['from'];
  /** Share of runs finishing in each place, 1st first. */
  places: number[];
  /** Average place and points. */
  place: number;
  points: number;
  /** Median time to the line, s, and behind the winner. */
  timeS: number;
  gapS: number;
  /** Share of runs finishing with the winner's group (less than GROUP_GAP_S between riders). */
  front: number;
  /** Median W′ left at the sprint, share of their W′. */
  wbalSprint: number;
}

export interface Baseline {
  runs: number;
  riders: BaselineRider[];
  /** Expected points per team, and the home team's chance to win, draw, lose. */
  points: Record<Side, number>;
  win: number;
  draw: number;
  loss: number;
  /** Median winning time, s, and size of the group that sprints for the win. */
  timeS: number;
  frontSize: number;
  /** A run to watch for each result that came up, the commonest first (typicalRuns). */
  typical: Typical[];
}

/** A run standing for one result: the run's index (as rideRange rides them), the team points, and the share of runs with that result. */
export interface Typical {
  k: number;
  points: Record<Side, number>;
  share: number;
}

export const BASELINE_RUNS = 300;

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };

/** The master random for a line-up: the same riders and seed give the same draws. */
export const masterOf = (riders: SimRider[], seed: number) => mulberry32(seed * 104729 + riders.reduce((s, r) => s + r.id, 0));

/** Finishing order (rider indices, first first; DNFs last), and each rider's points and team totals. */
export function result(riders: SimRider[], finish: Float64Array) {
  const order = [...finish.keys()].sort((a, b) => (finish[a] || Infinity) - (finish[b] || Infinity));
  const pts = new Float64Array(riders.length), team = { home: 0, away: 0 };
  order.forEach((i, at) => { const p = Number.isNaN(finish[i]) ? 0 : pointsFor(at + 1); pts[i] = p; team[riders[i].side] += p; });
  let inFront = 1;
  while (inFront < order.length && finish[order[inFront]] - finish[order[inFront - 1]] < GROUP_GAP_S) inFront++;
  return { order, pts, team, inFront };
}

/**
 * For each result that came up (the home team wins, a draw, the away team wins), the run most like
 * the others with that result: the riders' places nearest their average places in those runs, then
 * the team points nearest their average. Commonest result first.
 */
export function typicalRuns(riders: SimRider[], runs: Run[]): Typical[] {
  const n = riders.length;
  // Only the sim's own runs are watched: a vELO run's order at the line isn't the one it rode (W2).
  const rs = runs.map((run, k) => {
    const { order, team } = result(riders, run.finish), place = new Float64Array(n);
    order.forEach((i, at) => { place[i] = at; });
    return { k, team, place, res: Math.sign(team.home - team.away) };
  }).filter((x, _, all) => !runs[x.k].velo || all.every((y) => runs[y.k].velo));
  const out: Typical[] = [];
  for (const res of [1, 0, -1]) {
    const these = rs.filter((x) => x.res === res);
    if (!these.length) continue;
    const avg = new Float64Array(n);
    let home = 0, away = 0;
    for (const x of these) { for (let i = 0; i < n; i++) avg[i] += x.place[i] / these.length; home += x.team.home / these.length; away += x.team.away / these.length; }
    const off = (x: (typeof rs)[number]) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += Math.abs(x.place[i] - avg[i]);
      return s + 0.01 * (Math.abs(x.team.home - home) + Math.abs(x.team.away - away));
    };
    const best = these.reduce((a, b) => (off(b) < off(a) ? b : a));
    out.push({ k: best.k, points: { ...best.team }, share: these.length / rs.length });
  }
  return out.sort((a, b) => b.share - a.share);
}

/** The baseline over many runs, from the runs themselves (as plan.ts pairs them). */
export function summarize(riders: SimRider[], runs: Run[]): Baseline {
  const n = riders.length, N = runs.length;
  const placeN = riders.map(() => new Float64Array(n)), pts = new Float64Array(n), front = new Float64Array(n);
  const times: number[][] = riders.map(() => []), gaps: number[][] = riders.map(() => []), wb: number[][] = riders.map(() => []);
  const wins: number[] = [], sizes: number[] = [];
  let sumHome = 0, sumAway = 0, win = 0, draw = 0;
  for (const run of runs) {
    const { order, pts: p, team, inFront } = result(riders, run.finish);
    const first = run.finish[order[0]];
    order.forEach((i, at) => {
      placeN[i][at]++;
      pts[i] += p[i];
      times[i].push(run.finish[i]);
      gaps[i].push(run.finish[i] - first);
      if (at < inFront) front[i]++;
      wb[i].push(run.rec.wSprint[i]);
    });
    wins.push(first);
    sizes.push(inFront);
    sumHome += team.home; sumAway += team.away;
    if (team.home > team.away) win++; else if (team.home === team.away) draw++;
  }
  return {
    runs: N,
    riders: riders.map((r, i) => ({
      id: r.id, name: r.name, side: r.side, noData: r.noData, from: r.from,
      places: [...placeN[i]].map((c) => c / N),
      place: placeN[i].reduce((s, c, at) => s + c * (at + 1), 0) / N,
      points: pts[i] / N,
      timeS: median(times[i]), gapS: median(gaps[i]), front: front[i] / N, wbalSprint: median(wb[i]),
    })),
    points: { home: sumHome / N, away: sumAway / N },
    // As shown (TASK-48): the temperature at the start.
    ...winChance({ win: win / N, draw: draw / N, loss: 1 - (win + draw) / N }, 0),
    timeS: median(wins), frontSize: median(sizes),
    typical: typicalRuns(riders, runs),
  };
}

/** The baseline race over the whole course; with `behaviour` (one per rider), raced as each rider races. */
export function baseline(course: SimCourse, riders: SimRider[], runs = BASELINE_RUNS, spread = RACE_SPREAD, seed = 1, behaviour?: Behaviour[]): Baseline {
  const master = masterOf(riders, seed), bs = behaviour ?? null;
  return summarize(riders, Array.from({ length: runs }, () => raceRun(course, drawRun(course, riders, bs, spread, master), bs)));
}

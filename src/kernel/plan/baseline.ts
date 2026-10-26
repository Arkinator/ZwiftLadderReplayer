import type { Side } from '../model/types';
import type { SimCourse } from './course';
import { rideTo, startRace, type Policy } from './engine';
import { gradeAt } from './course';
import { pointsFor } from '../scout/forecast';
import { gaussian, mulberry32, type Random } from './random';
import { onTheDay, type SimRider } from './rider';
import { FORM_SPREAD } from './hardtest';

// The baseline race: no plan. Everyone rides the whole course at their race pace (PACE of CP) and
// holds the wheel ahead as long as their W′ lasts; then each launches their sprint somewhere in the
// last few hundred metres, at their 15 s power with some luck on the day, as far as the W′ they have
// left takes them. Places, 11 − place points, the team score; many runs, each with the riders' form
// a little up or down. Plans (TASK-5) are measured against it, on the same draws.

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
}

/** Share of CP everyone rides at the front: what riders averaged against their CP in ladder races (Innsbruckring, 30 minutes). */
export const PACE = 0.97;
/** Sprints are launched this far from the line, give or take SPRINT_SPREAD_M. */
export const SPRINT_M = 250;
const SPRINT_SPREAD_M = 100;
/** A rider's sprint on the day: their 15 s power, give or take this. */
const SPRINT_LUCK = 0.05;
const GROUP_GAP_S = 2;
export const BASELINE_RUNS = 300;
/**
 * Riders ride climbs harder and descents easier than the flat: power × (1 + GRADE_K × grade),
 * within these bounds. Ladder riders put out about 1.5 times their flat power on the climbs
 * (5 replays, grades over 2 %).
 */
const GRADE_K = 10, GRADE_MIN = 0.5, GRADE_MAX = 1.8;

/** One run's sprint for each rider: where they launch, m before the line, and how hard. */
function sprints(riders: SimRider[], rnd: Random) {
  return riders.map((r) => ({ at: SPRINT_M + SPRINT_SPREAD_M * (2 * rnd() - 1), power: r.p15 * Math.max(0.7, 1 + SPRINT_LUCK * gaussian(rnd)) }));
}

/** How hard a rider rides on a grade, against their pace on the flat: harder up, easier down, the extra above CP as far as W′ lasts. */
const onGrade = (r: SimRider, wbal: number, grade: number) => {
  const flat = r.cp * PACE, f = Math.min(GRADE_MAX, Math.max(GRADE_MIN, 1 + GRADE_K * grade));
  return f > 1 ? flat + (f - 1) * flat * (wbal / r.wPrime) : flat * f;
};

/** Race pace, then the sprint: each for themselves from their launch, no wheel held. */
const policy = (lineM: number, sprint: ReturnType<typeof sprints>, wbalAt: Float64Array): Policy => (race, i, g) => {
  const s = sprint[i], r = race.riders[i];
  if (lineM - g.pos > s.at) {
    const grade = gradeAt(race.course, g.pos);
    if (g.members.length > 1 && grade < 0.02) {
      // Off the climbs a group rides together: at the members' average pace, each paying for the same speed (power over CdA).
      let x = 0;
      for (const j of g.members) x += onGrade(race.riders[j], race.wbal[j], grade) / race.riders[j].cda;
      return { power: (x / g.members.length) * r.cda, hold: Infinity };
    }
    return { power: onGrade(r, race.wbal[i], grade), hold: Infinity };
  }
  if (Number.isNaN(wbalAt[i])) wbalAt[i] = race.wbal[i] / race.riders[i].wPrime;
  return { power: s.power, hold: 0 };
};

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };

/** The baseline race over the whole course. */
export function baseline(course: SimCourse, riders: SimRider[], runs = BASELINE_RUNS, spread = FORM_SPREAD, seed = 1): Baseline {
  const n = riders.length, rnd = mulberry32(seed * 104729 + riders.reduce((s, r) => s + r.id, 0));
  const placeN = riders.map(() => new Float64Array(n)), pts = new Float64Array(n), front = new Float64Array(n);
  const times: number[][] = riders.map(() => []), gaps: number[][] = riders.map(() => []), wb: number[][] = riders.map(() => []);
  const wins: number[] = [], sizes: number[] = [];
  let sumHome = 0, sumAway = 0, win = 0, draw = 0;
  for (let k = 0; k < runs; k++) {
    const day = onTheDay(riders, rnd, spread), wbalAt = new Float64Array(n).fill(NaN);
    const race = rideTo(startRace(course, day), policy(course.lengthM, sprints(day, rnd), wbalAt));
    const order = [...race.finish.keys()].sort((a, b) => (race.finish[a] || Infinity) - (race.finish[b] || Infinity));
    const first = race.finish[order[0]];
    let inFront = 1;
    while (inFront < n && race.finish[order[inFront]] - race.finish[order[inFront - 1]] < GROUP_GAP_S) inFront++;
    let home = 0, away = 0;
    order.forEach((i, at) => {
      const p = pointsFor(at + 1);
      placeN[i][at]++;
      pts[i] += p;
      if (riders[i].side === 'home') home += p; else away += p;
      times[i].push(race.finish[i]);
      gaps[i].push(race.finish[i] - first);
      if (at < inFront) front[i]++;
      wb[i].push(Number.isNaN(wbalAt[i]) ? race.wbal[i] / day[i].wPrime : wbalAt[i]);
    });
    wins.push(first);
    sizes.push(inFront);
    sumHome += home; sumAway += away;
    if (home > away) win++; else if (home === away) draw++;
  }
  return {
    runs,
    riders: riders.map((r, i) => ({
      id: r.id, name: r.name, side: r.side, noData: r.noData, from: r.from,
      places: [...placeN[i]].map((c) => c / runs),
      place: placeN[i].reduce((s, c, at) => s + c * (at + 1), 0) / runs,
      points: pts[i] / runs,
      timeS: median(times[i]), gapS: median(gaps[i]), front: front[i] / runs, wbalSprint: median(wb[i]),
    })),
    points: { home: sumHome / runs, away: sumAway / runs },
    win: win / runs, draw: draw / runs, loss: 1 - (win + draw) / runs,
    timeS: median(wins), frontSize: median(sizes),
  };
}

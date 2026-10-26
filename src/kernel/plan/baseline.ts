import type { Side } from '../model/types';
import type { SimCourse } from './course';
import { rideTo, startRace, type Group, type Policy, type Race } from './engine';
import { gradeAt } from './course';
import { pointsFor } from '../scout/forecast';
import { gaussian, mulberry32, type Random } from './random';
import { onTheDay, type SimRider } from './rider';
import { FORM_SPREAD } from './hardtest';
import type { Behaviour } from './behaviour';

// The baseline race: no plan. Everyone rides the whole course at their race pace (PACE of CP) and
// holds the wheel ahead as long as their W′ lasts; then each launches their sprint somewhere in the
// last few hundred metres, at their 15 s power with some luck on the day, as far as the W′ they have
// left takes them. Places, 11 − place points, the team score; many runs, each with the riders' form
// a little up or down. Plans (TASK-5) are measured against it, on the same draws.
//
// With the riders' behaviour (behaviour.ts) they race as they have raced: each attacks where and as
// often as they do, rides it as hard and as long, and the others in their group go with it or let
// it go (teammates always let it go, and no one follows on an empty W′). A rider with only
// teammates up the road sits in; one with only opponents up the road rides harder to close the gap,
// as readily as they close gaps. Sprints start where each rider starts theirs.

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
function sprints(riders: SimRider[], rnd: Random, bs?: Behaviour[]) {
  return riders.map((r, i) => ({ at: (bs?.[i].sprintM ?? SPRINT_M) + SPRINT_SPREAD_M * (2 * rnd() - 1), power: r.p15 * Math.max(0.7, 1 + SPRINT_LUCK * gaussian(rnd)) }));
}

/** An attack is only launched with this share of W′ left, and followed with this much. */
const ATTACK_WBAL = 0.5, FOLLOW_WBAL = 0.25;
/** No attacks this close to a rider's sprint, m. */
const ATTACK_CLEAR_M = 300;
/** Sitting in behind a teammate: this share of their pace. Chasing: this much harder, times their readiness. */
const SIT_IN = 0.85, CHASE = 0.15;
const BIN_M = 100;

/** Where a rider attacks in one run, m from the start: as many as their rate gives (Poisson), placed by where and on what they attack. */
function attackPlan(course: SimCourse, b: Behaviour, rnd: Random): number[] {
  const bins = Math.max(1, Math.floor(course.lengthM / BIN_M)), w = new Float64Array(bins);
  let climbs = 0;
  for (let k = 0; k < bins; k++) if (gradeAt(course, (k + 0.5) * BIN_M) >= 0.02) climbs++;
  const onClimb = climbs ? b.attackClimb / climbs : 0, offClimb = climbs < bins ? (climbs ? 1 - b.attackClimb : 1) / (bins - climbs) : 0;
  let total = 0;
  for (let k = 0; k < bins; k++) {
    const frac = (k + 0.5) / bins, part = frac >= 0.9 ? 3 : Math.min(2, Math.floor(frac * 3));
    // Each part's share spread over its length (the thirds before the last 10 % are 0.3, 0.3, 0.3).
    w[k] = (b.attackWhere[part] / (part === 3 ? 0.1 : 0.3)) * (gradeAt(course, (k + 0.5) * BIN_M) >= 0.02 ? onClimb : offClimb);
    total += w[k];
  }
  // Poisson count by inversion.
  const mean = b.attackPerKm * (course.lengthM / 1000);
  let n = 0;
  for (let p = Math.exp(-mean), c = p, u = rnd(); u > c && n < 20; ) { n++; p *= mean / n; c += p; }
  const out: number[] = [];
  for (let a = 0; a < n && total > 0; a++) {
    let u = rnd() * total, k = 0;
    while (k < bins - 1 && u > w[k]) u -= w[k++];
    out.push((k + rnd()) * BIN_M);
  }
  return out.sort((x, y) => x - y);
}

/** One run's moves: who attacks where, who is on a move or letting one go until when. */
interface Moves {
  bs: Behaviour[];
  plans: number[][];
  next: Int32Array;
  /** Attacking until (s) and at what power, W. */
  until: Float64Array;
  power: Float64Array;
  /** The attacker each rider lets go (−1: none): while in the attacker's group and the attack lasts, they hold no more than their own pace. */
  letGo: Int32Array;
  rnd: Random;
}

/** How hard a rider rides on a grade, against their pace on the flat: harder up, easier down, the extra above CP as far as W′ lasts. */
const onGrade = (r: SimRider, wbal: number, grade: number) => {
  const flat = r.cp * PACE, f = Math.min(GRADE_MAX, Math.max(GRADE_MIN, 1 + GRADE_K * grade));
  return f > 1 ? flat + (f - 1) * flat * (wbal / r.wPrime) : flat * f;
};

/** A rider's pace in their group, and whether they sit in: with only teammates up the road they do; with only opponents up the road they ride harder. */
function paceIn(race: Race, i: number, g: Group, grade: number, m: Moves | null): { p: number; sits: boolean } {
  const r = race.riders[i], p = onGrade(r, race.wbal[i], grade);
  if (!m) return { p, sits: false };
  let mate = false, opp = false;
  for (const h of race.groups) {
    if (h === g) break;
    for (const j of h.members) { if (race.riders[j].side === r.side) mate = true; else opp = true; }
  }
  return mate && !opp ? { p: p * SIT_IN, sits: true } : { p: opp && !mate ? p * (1 + CHASE * m.bs[i].chase) : p, sits: false };
}

/** Launches rider i's next attack if they've reached it with the legs for it; the others in the group decide whether to go with it. */
function attack(race: Race, i: number, g: Group, lineM: number, sprintAt: number, m: Moves) {
  const plan = m.plans[i], r = race.riders[i];
  if (m.next[i] >= plan.length || g.pos < plan[m.next[i]]) return;
  while (m.next[i] < plan.length && plan[m.next[i]] <= g.pos) m.next[i]++;
  if (g.members.length < 2 || race.t < m.until[i] || race.wbal[i] < ATTACK_WBAL * r.wPrime || lineM - g.pos < sprintAt + ATTACK_CLEAR_M) return;
  const b = m.bs[i];
  m.until[i] = race.t + b.attackS;
  m.power[i] = b.attackPower * r.cp;
  for (const j of g.members) {
    if (j === i) continue;
    const q = race.riders[j];
    const go = q.side !== r.side && race.wbal[j] >= FOLLOW_WBAL * q.wPrime && m.rnd() < m.bs[j].follow;
    if (!go) m.letGo[j] = i;
  }
}

/** Race pace (and moves, with behaviour), then the sprint: each for themselves from their launch, no wheel held. */
const policy = (lineM: number, sprint: ReturnType<typeof sprints>, wbalAt: Float64Array, m: Moves | null): Policy => (race, i, g) => {
  const s = sprint[i], r = race.riders[i];
  if (lineM - g.pos > s.at) {
    const grade = gradeAt(race.course, g.pos);
    if (m) {
      attack(race, i, g, lineM, s.at, m);
      if (race.t < m.until[i]) return { power: m.power[i], hold: Infinity };
    }
    let power = paceIn(race, i, g, grade, m).p;
    if (g.members.length > 1 && (grade < 0.02 || m)) {
      // Off the climbs a group rides together (racing, on them too: only a move splits it): at the average pace of those riding (not sitting in), each paying for the same speed (power over CdA).
      let x = 0, k = 0, xs = 0;
      for (const j of g.members) {
        const q = paceIn(race, j, g, grade, m), y = q.p / race.riders[j].cda;
        xs += y;
        if (!q.sits) { x += y; k++; }
      }
      power = (k ? x / k : xs / g.members.length) * r.cda;
    }
    // Letting a move go: no more than their own pace to keep the attacker's wheel.
    const a = m ? m.letGo[i] : -1, letting = a >= 0 && race.t < m!.until[a] && g.members.includes(a);
    return { power, hold: letting ? power : Infinity };
  }
  if (Number.isNaN(wbalAt[i])) wbalAt[i] = race.wbal[i] / race.riders[i].wPrime;
  return { power: s.power, hold: 0 };
};

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };

/** The baseline race over the whole course; with `behaviour` (one per rider), raced as each rider races. */
export function baseline(course: SimCourse, riders: SimRider[], runs = BASELINE_RUNS, spread = FORM_SPREAD, seed = 1, behaviour?: Behaviour[]): Baseline {
  const n = riders.length, rnd = mulberry32(seed * 104729 + riders.reduce((s, r) => s + r.id, 0));
  const placeN = riders.map(() => new Float64Array(n)), pts = new Float64Array(n), front = new Float64Array(n);
  const times: number[][] = riders.map(() => []), gaps: number[][] = riders.map(() => []), wb: number[][] = riders.map(() => []);
  const wins: number[] = [], sizes: number[] = [];
  let sumHome = 0, sumAway = 0, win = 0, draw = 0;
  for (let k = 0; k < runs; k++) {
    const day = onTheDay(riders, rnd, spread), wbalAt = new Float64Array(n).fill(NaN);
    const sprint = sprints(day, rnd, behaviour);
    const moves: Moves | null = behaviour ? {
      bs: behaviour, plans: behaviour.map((b) => attackPlan(course, b, rnd)), next: new Int32Array(n),
      until: new Float64Array(n), power: new Float64Array(n), letGo: new Int32Array(n).fill(-1), rnd,
    } : null;
    const race = rideTo(startRace(course, day), policy(course.lengthM, sprint, wbalAt, moves));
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

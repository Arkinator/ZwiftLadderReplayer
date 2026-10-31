import type { SimCourse } from './course';
import { gradeAt } from './course';
import type { SimRider } from './rider';

// The race, a second at a time. Riders ride in groups: a group shares one position and speed. Its
// pace is set by whoever wants to go fastest; the others pay what that pace costs them, sitting in
// (their drag cut by the draft) and turning at the front in turn. A rider who can't, or won't, pay
// it drops into a group of their own behind; a group that rides up to the one ahead joins it.
//
// Power goes into speed through gravity, rolling resistance and drag (Zwift's physics, roughly).
// Above CP a rider spends W′, below it W′ comes back (Skiba's differential balance); with W′ empty
// a rider can hold CP at most.

/** What a rider wants this second: the power they'd ride at the front, and the most they'll pay to keep the wheel. */
export interface Intent {
  power: number;
  hold: number;
}

export interface Group {
  /** Metres from the start, and speed, m/s. */
  pos: number;
  v: number;
  /** Rider indices. */
  members: number[];
  /** Where it was a second ago. */
  from?: number;
  /** For policies: what they worked out for the group this second (t: the second). */
  memo?: { t: number; pace: number; ahead: number };
}

export type Policy = (race: Race, rider: number, group: Group) => Intent;

export interface Race {
  course: SimCourse;
  riders: SimRider[];
  /** Seconds since the start. */
  t: number;
  /** Front group first; finished riders are in none. */
  groups: Group[];
  /** W′ left per rider, J, and their power over the last second, W. */
  wbal: Float64Array;
  power: Float64Array;
  /** Seconds to the line per rider; NaN until they finish. */
  finish: Float64Array;
}

const G = 9.81, CRR = 0.004, RHO = 1.225, BIKE_KG = 8;
/**
 * What sitting in a wheel saves of the drag. Zwift's draft is stronger (model/draft.ts: 10–30 % of the
 * air drag in groups of 2–10, on average), but the planner's riders already ride too fast, and with it
 * the finishing gaps on ten ladder races come out further off (58 → 65 s); it waits on the pace.
 */
export const DRAFT = 0.12;
/** A group this close to the one ahead, and not slower, has caught it. */
export const MERGE_M = 5;
const V_MIN = 1, A_MAX = 1.5;

/** The drag share a group's riders pay on average, taking turns at the front. */
export const aeroShare = (n: number) => (n > 1 ? 1 - (DRAFT * (n - 1)) / n : 1);

/** Gravity and rolling resistance per kg on a grade, N/kg. */
const slopeForce = (grade: number) => { const th = Math.atan(grade); return G * (Math.sin(th) + CRR * Math.cos(th)); };

/** The force against a rider at speed v, N (`slope` from slopeForce). */
const force = (r: SimRider, v: number, slope: number, aero: number) => (r.weightKg + BIKE_KG) * slope + 0.5 * RHO * r.cda * aero * v * v;

/** The force against a rider at speed v on a grade, N. */
export const resistance = (r: SimRider, v: number, grade: number, aero: number) => force(r, v, slopeForce(grade), aero);

/** Steady speed at a power on a grade, m/s (bisection; for tests and starting speeds). */
export function speedAt(r: SimRider, power: number, grade: number, aero = 1): number {
  let lo = 0.1, hi = 30;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (resistance(r, mid, grade, aero) * mid > power) hi = mid; else lo = mid;
  }
  return lo;
}

/** The most a rider can put out this second: up to their 5 s best while W′ lasts, then CP. */
export const capacity = (race: Race, i: number) => {
  const r = race.riders[i], bal = race.wbal[i];
  return bal > 0 ? Math.min(r.p5, r.cp + bal) : r.cp;
};

export function startRace(course: SimCourse, riders: SimRider[], at = 0, v = 10): Race {
  return {
    course,
    riders,
    t: 0,
    groups: [{ pos: at, v, members: riders.map((_, i) => i) }],
    wbal: Float64Array.from(riders, (r) => r.wPrime),
    power: new Float64Array(riders.length),
    finish: new Float64Array(riders.length).fill(NaN),
  };
}

/** Scratch for step(): what each member of a group will pay to hold the pace. */
let holdBuf = new Float64Array(64);

/** One second of the race. */
export function step(race: Race, policy: Policy): void {
  const { riders, course } = race;
  const moved: Group[] = [], queue = race.groups.slice();
  // Groups dropped riders form go on the end of the queue, and are stepped this second too (policies see race.groups as it was).
  for (let q = 0; q < queue.length; q++) {
    const g = queue[q], n = g.members.length, aero = aeroShare(n), slope = slopeForce(gradeAt(course, g.pos));
    const v = Math.max(V_MIN, g.v);
    // The pace: the fastest any member would make it at their power.
    let setter = -1, v1 = V_MIN;
    if (holdBuf.length < n) holdBuf = new Float64Array(2 * n);
    const hold = holdBuf;
    for (let k = 0; k < n; k++) {
      const i = g.members[k], r = riders[i], cap = capacity(race, i), it = policy(race, i, g);
      const want = Math.min(it.power, cap);
      hold[k] = Math.min(it.hold, cap);
      const a = Math.min(A_MAX, (want / v - force(r, v, slope, aero)) / (r.weightKg + BIKE_KG));
      const vk = Math.max(V_MIN, v + a);
      if (vk > v1 || setter < 0) { v1 = vk; setter = k; }
    }
    // What the pace costs each member; who can't pay it drops.
    const vm = (v + v1) / 2, acc = v1 - v, stay: number[] = [];
    let drop: number[] | null = null;
    for (let k = 0; k < n; k++) {
      const i = g.members[k], r = riders[i];
      const p = Math.max(0, (force(r, vm, slope, aero) + (r.weightKg + BIKE_KG) * acc) * vm);
      if (k !== setter && p > hold[k] + 1) { (drop ??= []).push(i); continue; }
      stay.push(i);
      spend(race, i, p);
    }
    if (drop) queue.push({ pos: g.pos, v: g.v, members: drop });
    const from = g.pos;
    g.from = from;
    g.members = stay;
    g.v = v1;
    g.pos += vm;
    if (g.pos >= course.lengthM) {
      for (const i of stay) race.finish[i] = race.t + (course.lengthM - from) / vm;
    } else moved.push(g);
  }
  race.t += 1;
  race.groups = merge(moved);
}

/** Skiba's balance over one second at power p. */
function spend(race: Race, i: number, p: number) {
  const r = race.riders[i];
  race.power[i] = p;
  const bal = race.wbal[i];
  race.wbal[i] = p > r.cp ? Math.max(0, bal - (p - r.cp)) : bal + ((r.cp - p) * (r.wPrime - bal)) / r.wPrime;
}

/** Front first, a group that has caught the one ahead joined to it (or been passed by it: its riders jump on, for as long as they can hold it). */
function merge(groups: Group[]): Group[] {
  // Insertion sort, front first: the groups are nearly in order already (stable, as sort() is).
  for (let k = 1; k < groups.length; k++) {
    const g = groups[k];
    let j = k - 1;
    for (; j >= 0 && groups[j].pos < g.pos; j--) groups[j + 1] = groups[j];
    groups[j + 1] = g;
  }
  const out: Group[] = [];
  for (const g of groups) {
    const ahead = out[out.length - 1];
    const passed = ahead && (g.from ?? g.pos) > (ahead.from ?? ahead.pos);
    if (ahead && ahead.pos - g.pos < MERGE_M && (g.v >= ahead.v || passed)) ahead.members.push(...g.members);
    else out.push(g);
  }
  return out;
}

/** Steps until every group is past `untilM` (or the line), or `maxS` seconds. */
export function rideTo(race: Race, policy: Policy, untilM = race.course.lengthM, maxS = 6 * 3600): Race {
  while (race.groups.some((g) => g.pos < untilM) && race.t < maxS) step(race, policy);
  return race;
}

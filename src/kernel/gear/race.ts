import { gradeAt, interp } from '../model/course';
import { draftField, positions, riderEnergy, type Positions } from '../model/correction';
import type { RaceData } from '../model/types';
import type { Setup } from './fit';

// What the bike did in a race: the rider moves exactly as they raced, second by second (so the
// same wheels, the same draft, the same climbs), and another bike changes only the power that took.
// A lighter bike costs less going up and accelerating, a slicker one less in the wind (and less
// in the draft, where there is less wind to cut). Where the rider coasted, a faster bike saves nothing: they'd have had to brake.
// That power, through their W′ balance, is what they would have had left when it counted.

const G = 9.81, CRR = 0.004, RHO = 1.2, INERTIA = 1.04;
/** Smallest step the track may take in a second, m. */
const MIN_STEP_M = 0.1;
/** Terrain: climbing from this grade, descending below this one; on the flat, in the draft below this share of the air. */
const CLIMB = 0.03, DESCENT = -0.02, IN_DRAFT = 0.9;
/** The sprint: the last stretch before the line, s; the hardest moment is looked for before it. */
export const SPRINT_S = 60;

export type Terrain = 'wind' | 'draft' | 'climb' | 'descent';
export const TERRAINS: Terrain[] = ['wind', 'draft', 'climb', 'descent'];

/** A rider's race, second by second, ready to be ridden on another bike. */
export interface GearRide {
  rider: number;
  t0: number;
  steps: number;
  /** Per second: power as raced, W; and what a change of 1 kg and of 1 m² of drag area cost there, W. */
  pMeas: Float64Array;
  perKg: Float64Array;
  perCda: Float64Array;
  terrain: Uint8Array;
  /** Seconds on each terrain (TERRAINS order). */
  seconds: number[];
  cp: number;
  wPrime: number;
  energyFrom: 'profile' | 'race';
  /** The hardest moment as raced: the lowest W′ balance before the sprint (step and J), and W′ into the sprint. */
  lowK: number;
  racedLow: number;
  sprintK: number;
  racedSprint: number;
}

const skiba = (cp: number, wp: number, bal: number, p: number) => Math.min(wp, p > cp ? bal - (p - cp) : bal + ((cp - p) * (wp - bal)) / wp);

/** Null without the rider's data or a finish. */
export function gearRide(race: RaceData, riderId: number, pos: Positions = positions(race)): GearRide | null {
  const rider = race.riders.find((r) => r.id === riderId);
  const s = rider?.stream, racedD = pos.d.get(riderId);
  if (!rider || !s || !racedD || rider.lineTime === null) return null;
  const t0 = Math.max(0, Math.floor(s.t[0])), n = Math.ceil(rider.lineTime) - t0 + 2, steps = n - 2;
  if (steps < 2 * SPRINT_S) return null;
  const a = new Float64Array(n);
  a[0] = racedD[t0];
  for (let k = 1; k < n; k++) a[k] = a[k - 1] + Math.max(MIN_STEP_M, racedD[Math.min(racedD.length - 1, t0 + k)] - racedD[Math.min(racedD.length - 1, t0 + k - 1)]);
  const draftAt = draftField(race, riderId, pos);
  const pMeas = new Float64Array(steps), perKg = new Float64Array(steps), perCda = new Float64Array(steps), terrain = new Uint8Array(steps);
  const seconds = TERRAINS.map(() => 0);
  for (let k = 0; k < steps; k++) {
    const t = t0 + k, v = a[k + 1] - a[k], vn = a[k + 2] - a[k + 1];
    const grade = gradeAt(race.course, a[k]) / 100, draft = draftAt(t, a[k]);
    pMeas[k] = Math.max(0, interp(s.t, s.power, t + 1));
    perKg[k] = v * (INERTIA * (vn - v) + G * (CRR + grade));
    perCda[k] = 0.5 * RHO * v ** 3 * draft;
    const tr = grade >= CLIMB ? 2 : grade <= DESCENT ? 3 : draft < IN_DRAFT ? 1 : 0;
    terrain[k] = tr;
    seconds[tr]++;
  }
  const { cp, wPrime, energyFrom } = riderEnergy(rider);
  const sprintK = steps - SPRINT_S;
  let bal = wPrime, racedLow = Infinity, lowK = 0;
  for (let k = 0; k < sprintK; k++) {
    bal = skiba(cp, wPrime, bal, pMeas[k]);
    if (bal < racedLow) { racedLow = bal; lowK = k + 1; }
  }
  return { rider: riderId, t0, steps, pMeas, perKg, perCda, terrain, seconds, cp, wPrime, energyFrom, lowK, racedLow, sprintK, racedSprint: bal };
}

/** Another bike against the one raced. Watts: what it would have taken on it, less than raced is negative. */
export interface GearDelta {
  /** Mean power over the race, W, and per terrain (TERRAINS order; NaN with no time there). */
  watts: number;
  terrain: number[];
  /** W′ left at the hardest moment and into the sprint, against as raced, J. */
  low: number;
  sprint: number;
}

/** The race ridden on `bike` instead of `raced`, both against the same baseline. */
export function rideOn(g: GearRide, raced: Setup, bike: Setup): GearDelta {
  const dKg = bike.kg - raced.kg, dCda = bike.cda - raced.cda;
  const sum = [0, 0, 0, 0];
  let total = 0, balR = g.wPrime, bal = g.wPrime, low = 0;
  for (let k = 0; k < g.sprintK; k++) {
    const pr = g.pMeas[k], p = Math.max(0, pr + dKg * g.perKg[k] + dCda * g.perCda[k]);
    sum[g.terrain[k]] += p - pr;
    total += p - pr;
    balR = skiba(g.cp, g.wPrime, balR, pr);
    bal = skiba(g.cp, g.wPrime, bal, p);
    if (k + 1 === g.lowK) low = bal - balR;
  }
  const sprint = bal - balR;
  for (let k = g.sprintK; k < g.steps; k++) {
    const pr = g.pMeas[k], p = Math.max(0, pr + dKg * g.perKg[k] + dCda * g.perCda[k]);
    sum[g.terrain[k]] += p - pr;
    total += p - pr;
  }
  return { watts: total / g.steps, terrain: sum.map((x, i) => (g.seconds[i] ? x / g.seconds[i] : NaN)), low, sprint };
}

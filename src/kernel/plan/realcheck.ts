// Do the sim's plan gains hold up in real races? (TASK-27, doc-5 step 5.) Real moves in 2,437 training
// races (scripts/attack-replay.ts, up to 10 per race), each ridden in the sim from the second it
// started, with and without it, 40 paired runs each. The sim's predicted gain for the attacker's team
// (win chance, with − without) against what the move earned in the real race (real result − the sim
// without it). The moves the sim says gain (+2.5 points or more on half the runs) are scored on the
// other half's prediction, against the real gain less the kind's average (riders attack when they
// feel good: the real gain of every move of a kind, whatever the sim says, is that).
import type { SimCourse } from './course';
import { gradeAt } from './course';
import type { Move, Plan } from './plan';

export type MoveKind = 'climb' | 'long' | 'early' | 'mid' | 'late' | 'sprint';
export type Verdict = 'yes' | 'partly' | 'untested' | 'no';

export interface RealCheck {
  kind: MoveKind;
  label: string;
  /** For a flag. */
  short: string;
  verdict: Verdict;
  /** Win-chance points (×100): what the sim predicted for real moves of this kind it says gain, and what they earned (95 % range); none for sprints (a different check). */
  predicted?: number;
  real?: number;
  realLo?: number;
  realHi?: number;
  /** Real moves behind it (those the sim says gain), and their races. */
  moves: number;
  races: number;
  note: string;
}

/** By kind; a move is the first that fits of climb, long, then where it starts. */
export const REAL_CHECKS: Record<MoveKind, RealCheck> = {
  climb: { kind: 'climb', short: 'Climb', label: 'Attack on a climb', verdict: 'yes', predicted: 2.0, real: 2.6, realLo: 0.5, realHi: 4.9, moves: 1330, races: 883, note: 'real moves the sim says gain gained about as much in the real races' },
  long: { kind: 'long', short: 'Long move', label: 'Long move (2 min+)', verdict: 'partly', predicted: 2.2, real: 3.0, realLo: -2.4, realHi: 8.0, moves: 209, races: 190, note: 'they gained in the real races, but few real moves and a wide range' },
  mid: { kind: 'mid', short: 'Mid-race', label: 'Attack mid-race', verdict: 'yes', predicted: 1.2, real: 2.3, realLo: 0.8, realHi: 3.9, moves: 3900, races: 1792, note: 'real moves the sim says gain gained at least as much in the real races' },
  late: { kind: 'late', short: 'Last quarter', label: 'Attack in the last quarter', verdict: 'partly', predicted: 5.3, real: 2.6, realLo: -0.3, realHi: 5.7, moves: 771, races: 598, note: 'about half of what the sim predicts showed up in the real races' },
  sprint: { kind: 'sprint', short: 'Sprint', label: 'Sprint plan', verdict: 'no', moves: 12245, races: 3744, note: 'in real ladder sprints a launch earlier or later than the rider usually goes (+0.000 of a place share per 100 m, from −0.002 to +0.002) or a teammate leading out (+0.013, slightly worse) made no difference to places in the group (TASK-30); the sim\'s sprint order uses neither, so a sprint plan\'s gain is only its riders making no attacks of their own' },
  early: { kind: 'early', short: 'First 15 %', label: 'Attack in the first 15 %', verdict: 'untested', predicted: 0.2, real: 2.4, realLo: -0.5, realHi: 5.1, moves: 823, races: 659, note: 'the sim predicts almost nothing for the real early moves, so real races can\'t back the bigger gains plans find there (real early hard attacks with teammates in the group: +0.8 points, from −2.0 to +3.3)' },
};

/** Grade at or above this (average over the move), %: a climb. */
const CLIMB_PCT = 3;
const LONG_S = 120;
/** An attack's speed for a move given in seconds, m/s (as the search map takes it). */
const ATTACK_V = 11;

/** The kind of one of the plan's own attacks, or a sprint plan; null for orders and rivals' attacks. */
export function kindOf(m: Move, sim: SimCourse): MoveKind | null {
  if (m.type === 'sprint') return 'sprint';
  if (m.type !== 'attack' || m.rival) return null;
  const L = sim.lengthM, toM = Math.min(L, 'm' in m.until ? m.until.m : m.fromM + m.until.s * ATTACK_V);
  const s = 'm' in m.until ? (toM - m.fromM) / ATTACK_V : m.until.s;
  let g = 0, n = 0;
  for (let x = m.fromM; x <= toM; x += sim.stepM) { g += gradeAt(sim, x); n++; }
  if (n && (100 * g) / n >= CLIMB_PCT) return 'climb';
  if (s >= LONG_S) return 'long';
  const f = m.fromM / L;
  return f < 0.15 ? 'early' : f >= 0.75 ? 'late' : 'mid';
}

/** The real-race checks for a plan's own attacks, one per kind, in the order of the moves. */
export function realChecks(p: Plan, sim: SimCourse): RealCheck[] {
  const kinds = p.moves.map((m) => kindOf(m, sim)).filter((k): k is MoveKind => k !== null);
  return [...new Set(kinds)].map((k) => REAL_CHECKS[k]);
}

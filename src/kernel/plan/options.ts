// Switches for the sim's experiments, scored on the yardstick (scripts/sim-yardstick.ts) and the
// win-chance bench (scripts/winchance-bench.py, backlog doc-3). The default is W3 (4 Nov): W1's pace
// table and form spread (w1.ts) with the Ladder HUD's drop and sprint models deciding the climbs and
// the sprints (w2.ts), and rivals answering moves as fitted to real ones (R1); { ...W1, w2: true } is
// W2, { ...W1 } is W1, {} is W0. Set once, before riding.

/** A table over bins: value at [i0][i1]… flattened, row-major, with each axis's bin edges (a value below edge 0 is bin 0). */
export interface BinTable {
  edges: number[][];
  values: number[];
}

export interface SimOptions {
  /** W1.1: the group's pace (power ÷ CP) by grade × race progress × group size, in place of PACE × (1 + 10 · grade). */
  paceTable?: BinTable;
  /** W1.2: the drag share a rider pays in a group of n (index n − 1, the last for bigger groups) by grade bin (edges [−2 %, 2 %]), in place of aeroShare. */
  aeroTable?: { gradeEdges: number[]; byN: number[][] };
  /** W1.3: form on the day, one standard deviation (default RACE_SPREAD). */
  raceSpread?: number;
  /** W1.4: CP and W′ as scouted, times these. */
  cpScale?: number;
  wPrimeScale?: number;
  /** W1.5: the field's typical behaviour (behaviour.ts TYPICAL), in part or whole. */
  typical?: Partial<Record<string, number | number[]>>;
  /** W1.6: with any group this close to the line, m, each second is ridden in this many steps. */
  subStepM?: number;
  subSteps?: number;
  /** W2: the Ladder HUD's drop and sprint models decide the climbs and the sprints (w2.ts). */
  w2?: boolean;
  /** W2: false rides the sim alone, without its share of runs in vELO's order (for the bench). */
  w2Velo?: boolean;
  /** W2: that share by race share, [share, weight] points (default W2_VELO_WEIGHT, w2.ts). */
  veloWeight?: [number, number][];
  /**
   * R1: how rivals answer a move, fitted to real moves ridden again in the sim (scripts/attack-replay.ts).
   * letGo: a rider letting a move go still pays up to this share above their own pace for the wheel
   * (0: their pace and no more); chase: how much harder a group chases opponents up the road (default
   * 0.15); bridge: with the group ahead this close, s, they chase this much harder instead (chase and
   * bridge times the rider's readiness to close gaps, letGo times the team's reaction level only).
   * R2 (TASK-25): fightS, the fight for the wheel falls by e every fightS seconds of the move.
   */
  react?: { letGo?: number; chase?: number; bridgeS?: number; bridge?: number; fightS?: number };
  /**
   * Regroup (TASK-24): a group within reachS seconds of the one ahead rides at the speed that closes
   * the gap in closeS seconds, as far as W′ lets it (riders sitting in for a teammate ahead don't).
   * R2 (TASK-25): onMoveS, the closing time instead when a move is under way in the group ahead.
   */
  regroup?: { reachS: number; closeS: number; onMoveS?: number };
}

import { W1 } from './w1';

/**
 * R1 (4 Nov): rivals answer moves as real races do. Real first moves ridden again from the race as
 * it stood (scripts/attack-replay.ts, 150 training races): clear of every opponent from the group
 * at +60 / +180 / +300 s in 5.6 / 5.5 / 5.4 % of them, the sim with W2's reactions 15.7 / 11.9 /
 * 10.3 %, with these 5.8 / 6.2 / 5.9 % (250 other races: real 6.2 / 5.6 / 6.0 %, these 6.4 / 6.6 / 6.3 %).
 */
export const R1: NonNullable<SimOptions['react']> = { letGo: 1, bridgeS: 20, bridge: 1.5 };

/**
 * W3's share of runs in vELO's order, refitted on its own runs (TASK-23): the weight with the
 * smallest Brier of (1 − w) · W3 alone + w · vELO's forecast per checkpoint on the training races
 * (scripts/winchance-bench.py w3-velo-weight). Higher than W2's (0.38 at the start): W3 alone ranks
 * the teams less well at the start (AUC 0.79 against W2's 0.83), and a wider form spread doesn't help.
 */
export const W3_VELO_WEIGHT: [number, number][] = [[0, 0.62], [0.25, 0.41], [0.5, 0.24], [0.75, 0.1], [0.9, 0.02], [1, 0.02]];

/** W3: W2 with R1, and its own vELO weight. */
export const W3: SimOptions = { ...W1, w2: true, react: R1, veloWeight: W3_VELO_WEIGHT };

let opts: SimOptions = { ...W3 };

export const simOptions = (): SimOptions => opts;
export function setSimOptions(o: SimOptions): void { opts = { ...o }; }

const binOf = (x: number, e: number[]) => { let k = 0; while (k < e.length && x >= e[k]) k++; return k; };

/** A table's value at a point (one coordinate per axis). */
export function lookup(t: BinTable, xs: number[]): number {
  let k = 0;
  for (let a = 0; a < t.edges.length; a++) k = k * (t.edges[a].length + 1) + binOf(xs[a], t.edges[a]);
  return t.values[k];
}

/** The fitted drag share in a group of n on a grade (fraction), or null without the switch. */
export function aeroFitted(n: number, grade: number): number | null {
  const a = opts.aeroTable;
  if (!a) return null;
  const row = a.byN[Math.min(a.byN.length, Math.max(1, n)) - 1];
  return row[binOf(grade, a.gradeEdges)];
}

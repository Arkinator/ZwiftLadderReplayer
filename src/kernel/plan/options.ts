// Switches for the sim's W1 experiments (2 Nov), scored on the yardstick (scripts/sim-yardstick.ts).
// The default is W1 (w1.ts: the pace table and the fitted form spread); {} is W0. Set once, before riding.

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
}

import { W1 } from './w1';

let opts: SimOptions = { ...W1 };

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

import type { SimCourse } from './course';
import { aeroShare, speedAt } from './engine';
import { lookup, simOptions } from './options';
import type { SimRider } from './rider';

// TASK-67 (doc-6): how hard the listed climbs are ridden. The pace table (pace.ts) sets the power ÷ CP by
// grade, race share and group size, the same for a 40 s ramp and a 10 min climb of the same grade. Real
// riders ride a listed climb by how long it is: on training races the front block rides climbs under a minute
// at 1.31 × CP, 1–3 min at 1.13 and longer ones at 1.04 (in the last 1.5 km 1.51 / 1.16 / 1.05), the groups
// behind and the riders it drops alike, whatever W′ they reach the foot with. On a listed climb every rider's
// pace is the table's × CLIMB_K for the climb's class, fitted so that the sim, read through the same code as
// real streams, rides each class as real riders do.

/** A listed climb's intensity against the pace table's, by its duration (< 60 s, 60–180 s, 180 s+), before the finale and in it. */
export const CLIMB_K = { main: [1.267, 1.062, 0.991], fin: [1.213, 1.016, 0.901] };
/** A climb topping out this close to the line is the finale's. */
export const CLIMB_FIN_M = 1500;
/** The duration classes' edges, s. */
export const CLIMB_EDGES = [60, 180];

const classOf = (s: number) => (s < CLIMB_EDGES[0] ? 0 : s < CLIMB_EDGES[1] ? 1 : 2);

const memo = new WeakMap<SimRider[], { course: SimCourse; k: Float64Array; s: Float64Array }>();

/**
 * Per listed climb of a run (the riders on the day): its factor on the pace table, CLIMB_K for its class, and its
 * duration for the field's median rider (by CP/kg) riding it at the table's pace × that factor, s.
 */
export function climbFactors(course: SimCourse, riders: SimRider[]): { k: Float64Array; s: Float64Array } {
  const m = memo.get(riders);
  if (m && m.course === course) return m;
  const cs = course.climbs ?? [], k = new Float64Array(cs.length).fill(1), S = new Float64Array(cs.length).fill(NaN), t = simOptions().paceTable;
  if (riders.length && t) {
    const mid = [...riders].sort((a, b) => a.cp / a.weightKg - b.cp / b.weightKg)[riders.length >> 1], n = riders.length;
    cs.forEach((c, j) => {
      const len = Math.max(25, c.toM - c.fromM), grade = gainOf(course, c.fromM, c.toM) / len, f0 = lookup(t, [grade, (c.fromM + c.toM) / 2 / course.lengthM, n]);
      const ks = course.lengthM - c.toM <= CLIMB_FIN_M ? CLIMB_K.fin : CLIMB_K.main;
      let kk = ks[1];
      for (let it = 0; it < 3; it++) { S[j] = len / speedAt(mid, f0 * kk * mid.cp, grade, aeroShare(n, f0 * kk)); kk = ks[classOf(S[j])]; }
      k[j] = kk;
    });
  }
  const out = { course, k, s: S };
  memo.set(riders, out);
  return out;
}

/** The factor on the pace table at a point (1 off the listed climbs). */
export function climbFactorAt(course: SimCourse, riders: SimRider[], pos: number): number {
  const cs = course.climbs;
  if (!cs?.length) return 1;
  for (let j = 0; j < cs.length; j++) if (pos >= cs[j].fromM && pos < cs[j].toM) return climbFactors(course, riders).k[j];
  return 1;
}

/** Elevation gained from a to b, m. */
function gainOf(c: SimCourse, a: number, b: number): number {
  let g = 0;
  for (let m = a; m < b; m += c.stepM) g += c.grade[Math.min(c.grade.length - 1, Math.floor(m / c.stepM))] * Math.min(c.stepM, b - m);
  return g;
}

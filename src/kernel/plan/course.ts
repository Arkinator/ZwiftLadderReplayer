import { interp } from '../model/course';
import type { RaceCourse } from '../scout/course';

// The race's course as the simulation rides it: the grade every 25 m from the start to the line,
// laps unrolled. From the scouting report's profile (a few hundred points), so short ramps come
// out smoothed.

export interface SimCourse {
  lengthM: number;
  stepM: number;
  /** Grade as a fraction (0.05 = 5 %) over each step. */
  grade: Float64Array;
  /** The climbs, m from the start, and the route's name (W2's models: how often each is raced hard there). */
  climbs?: { fromM: number; toM: number }[];
  route?: string | null;
}

const STEP_M = 25;

export function simCourse(c: Pick<RaceCourse, 'km' | 'alt' | 'distanceKm'> & Partial<Pick<RaceCourse, 'climbs'>>, route: string | null = null): SimCourse {
  const lengthM = c.distanceKm * 1000, n = Math.max(1, Math.ceil(lengthM / STEP_M));
  const xs = c.km.map((k) => k * 1000), grade = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = i * STEP_M, b = Math.min(lengthM, a + STEP_M);
    grade[i] = b > a ? (interp(xs, c.alt, b) - interp(xs, c.alt, a)) / (b - a) : 0;
  }
  return { lengthM, stepM: STEP_M, grade, climbs: (c.climbs ?? []).map((x) => ({ fromM: x.fromKm * 1000, toM: x.toKm * 1000 })), route };
}

/** A flat course of the given length, or one built from (length m, grade) stretches; for tests and courses without a profile. */
export function stretches(parts: [number, number][]): SimCourse {
  const lengthM = parts.reduce((s, [m]) => s + m, 0), n = Math.max(1, Math.ceil(lengthM / STEP_M)), grade = new Float64Array(n);
  let at = 0;
  for (const [m, g] of parts) {
    for (let i = Math.floor(at / STEP_M); i < Math.min(n, Math.ceil((at + m) / STEP_M)); i++) grade[i] = g;
    at += m;
  }
  return { lengthM, stepM: STEP_M, grade };
}

export const gradeAt = (c: SimCourse, m: number) => c.grade[Math.min(c.grade.length - 1, Math.max(0, Math.floor(m / c.stepM)))];

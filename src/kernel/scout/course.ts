import { findClimbs, interp } from '../model/course';
import type { Course } from '../model/types';

// A fixture's race as the ladder's fixture page draws it: the route's lead-in, then whole laps
// while they fit in the race distance, then the part of a lap that is left (a race may end
// mid-lap). From the ladder's /path/<routeId> (lead-in and lap, lat/lng/altitude). Kept small
// enough to go along with a shared scouting report.

type Pt = [number, number, number];

export interface RaceCourse {
  /** The profile: km from the start and altitude in m, a few hundred points. */
  km: number[];
  alt: number[];
  distanceKm: number;
  /** Climbing over the whole race, m. */
  climbM: number;
  leadInKm: number;
  lapKm: number;
  /** Whole laps, and the km ridden of the one after them (0: the race ends on the line). */
  laps: number;
  partialKm: number;
  /** The climbs in it: km from the start, gain in m, average grade %. */
  climbs: { fromKm: number; toKm: number; gain: number; grade: number }[];
  /** The steepest 200 m, %, and where it starts, km. */
  steepest: { grade: number; atKm: number } | null;
}

const POINTS = 240;
const STEEP_M = 200;

function haversine([lat1, lon1]: Pt, [lat2, lon2]: Pt): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const lengthOf = (pts: Pt[]) => pts.reduce((s, p, i) => (i ? s + haversine(pts[i - 1], p) : 0), 0);

const isPts = (v: unknown): v is Pt[] => Array.isArray(v) && v.every((p) => Array.isArray(p) && p.length >= 3 && p.every((x) => typeof x === 'number'));

/** The race's course from the ladder's route JSON, the fixture's distance in m or else its laps; null if the JSON isn't a route. */
export function raceCourse(json: string, distanceM: number | null, laps: number | null): RaceCourse | null {
  let raw: { leadIn?: unknown; lap?: unknown };
  try { raw = JSON.parse(json); } catch { return null; }
  const leadIn = isPts(raw?.leadIn) ? raw.leadIn : [], lap = isPts(raw?.lap) ? raw.lap : [];
  if (lap.length < 2) return null;
  const leadInM = lengthOf(leadIn), lapM = lengthOf(lap);
  if (!lapM) return null;
  const total = distanceM && distanceM > leadInM ? distanceM : leadInM + Math.max(1, laps ?? 1) * lapM;

  // Distance and altitude along the race, point by point.
  const d: number[] = [], e: number[] = [];
  let at = 0, last: Pt | null = null;
  /** Adds the points, up to `upTo` m from the start: false where it stopped there. */
  const add = (pts: Pt[], upTo = Infinity) => {
    // A lap ends where it starts: no distance from one polyline's end to the next one's start, as in a lap's length.
    for (const [i, p] of pts.entries()) {
      const step = last && i ? haversine(last, p) : 0;
      if (at + step > upTo && last && step) {
        const f = (upTo - at) / step;
        d.push(upTo);
        e.push(last[2] + f * (p[2] - last[2]));
        at = upTo;
        return false;
      }
      at += step;
      d.push(at);
      e.push(p[2]);
      last = p;
    }
    return true;
  };
  add(leadIn);
  let whole = 0;
  while (at + lapM <= total + 1) { add(lap); whole++; }
  if (at < total - 1) add(lap, total);
  // Repeated points where one polyline meets the next would make the distance stand still.
  const D = new Float64Array(d.length), E = new Float64Array(e.length);
  let n = 0;
  for (let i = 0; i < d.length; i++) if (!n || d[i] > D[n - 1]) { D[n] = d[i]; E[n] = e[i]; n++; }
  return summary(D.subarray(0, n), E.subarray(0, n), leadInM, lapM, whole);
}

/**
 * A course kept in a report shared before the climbs were found as they are now: climbs found in
 * its profile now that overlap none it has, added (the profile is coarser than the route it was
 * found on, so the climbs it has are kept as they are).
 */
export function withNewClimbs(c: RaceCourse): RaceCourse {
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const more = findClimbs(Float64Array.from(c.km, (k) => k * 1000), Float64Array.from(c.alt))
    .map((x) => ({ fromKm: x.from / 1000, toKm: x.to / 1000, gain: Math.round(x.gain), grade: r1(x.grade) }))
    .filter((x) => !c.climbs.some((y) => x.fromKm < y.toKm && y.fromKm < x.toKm));
  return more.length ? { ...c, climbs: [...c.climbs, ...more].sort((a, b) => a.fromKm - b.fromKm) } : c;
}

/** A replay's course (a finisher's track) the same way: the route card and the planner work on either. */
export function courseOfRace(c: Course, lapM: number | null): RaceCourse | null {
  if (c.d.length < 2) return null;
  const leadInM = c.lapStarts[0] ?? 0;
  const lap = c.lapStarts.length > 1 ? c.lapStarts[1] - c.lapStarts[0] : lapM ?? c.total - leadInM;
  // The track measures a lap a little short or long: within 5 % of whole laps, it is whole laps.
  const laps = (c.total - leadInM) / lap, whole = Math.max(0, Math.floor(laps + 0.05));
  return summary(c.d, c.ele, leadInM, Math.abs(laps - Math.round(laps)) < 0.05 && whole ? (c.total - leadInM) / whole : lap, whole);
}

/** The profile, climbing, climbs and steepest stretch from distance and altitude along the race. */
function summary(dd: Float64Array, ee: Float64Array, leadInM: number, lapM: number, whole: number): RaceCourse {
  const n = dd.length, end = dd[n - 1];

  // Climbing: every rise between the route's points, as Zwift counts it (Scotland Smash: 166 m to Zwift's 167).
  let climbM = 0;
  for (let i = 1; i < n; i++) if (ee[i] > ee[i - 1]) climbM += ee[i] - ee[i - 1];
  // The steepest stretch from the altitude every 25 m, smoothed over 100 m.
  const step = 25, m = Math.floor(end / step) + 1;
  const sampled = Array.from({ length: m }, (_, i) => interp(dd, ee, i * step));
  const smooth = sampled.map((_, i) => { const w = sampled.slice(Math.max(0, i - 2), i + 3); return w.reduce((a, b) => a + b, 0) / w.length; });
  let steepest: RaceCourse['steepest'] = null;
  const k = STEEP_M / step;
  for (let i = 0; i + k < m; i++) {
    const g = ((smooth[i + k] - smooth[i]) / STEEP_M) * 100;
    if (!steepest || g > steepest.grade) steepest = { grade: g, atKm: (i * step) / 1000 };
  }

  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    km: Array.from({ length: POINTS }, (_, i) => Math.round((end * i) / (POINTS - 1)) / 1000),
    alt: Array.from({ length: POINTS }, (_, i) => r1(interp(dd, ee, (end * i) / (POINTS - 1)))),
    distanceKm: end / 1000,
    climbM: Math.round(climbM),
    leadInKm: leadInM / 1000,
    lapKm: lapM / 1000,
    laps: whole,
    partialKm: Math.max(0, end - leadInM - whole * lapM) / 1000,
    climbs: findClimbs(dd, ee).map((c) => ({ fromKm: c.from / 1000, toKm: c.to / 1000, gain: Math.round(c.gain), grade: r1(c.grade) })),
    steepest: steepest && steepest.grade > 0 ? { grade: r1(steepest.grade), atKm: steepest.atKm } : null,
  };
}

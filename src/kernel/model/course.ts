import type { Climb, Course, CourseMark } from './types';

const EARTH_M_PER_DEG = 111_320;

export interface Projection {
  (lat: number, lng: number): [number, number];
}

/** Equirectangular projection to local metres around a centre; y points down (SVG). */
export function makeProjection(lat0: number, lng0: number): Projection {
  const kx = EARTH_M_PER_DEG * Math.cos((lat0 * Math.PI) / 180);
  return (lat, lng) => [(lng - lng0) * kx, -(lat - lat0) * EARTH_M_PER_DEG];
}

export interface RawRoute {
  leadIn: [number, number, number][]; // lat, lng, elevation m
  lap: [number, number, number][];
  segments?: {
    leadIn?: RawSegment[];
    lap?: RawSegment[];
  };
}

interface RawSegment {
  id: string;
  type: string; // "fwd" | "rev" | "banner"
  distance: number; // m from the start of its polyline
}

/** Merge marks closer than this; the higher-priority one wins. */
const MARK_MERGE_M = 150;
/** The reference track counts as passing a point when it comes this close. */
const PASS_RADIUS_M = 30;

/** A rider's track used as the course: positions in map coords, Zwift distance and altitude. */
export interface ReferenceTrack {
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  d: ArrayLike<number>; // m
  ele: ArrayLike<number>; // m
}

/**
 * Builds the course from a finisher's actual track rather than from the route metadata. Routes
 * differ in where the pens sit relative to the lead-in, whether the finish is on the lap line and
 * whether the lap polyline is open or overshoots, so lead-in + laps × lap is unreliable (Glasgow
 * Crit starts on the line and finishes ~600 m past it). The route still supplies the lap line,
 * banner positions and the clean polyline drawn on the map.
 */
export function buildCourse(route: RawRoute, laps: number, project: Projection, ref: ReferenceTrack, length?: number, exact = false): Course {
  const lapPts = trimLap(route.lap, project);
  const lapXY = lapPts.map((p) => project(p[0], p[1]));
  // The finish line: the stated race length, or the last banner just before it. The replay data
  // runs on past the line to the official finish time, and riders sit up right at that banner
  // (analysis.md), so it's the arch they race to. `exact`: the length is the line, found from the riders.
  let course = assemble(route, laps, project, ref, lapXY, lapPts, length);
  const arch = exact ? undefined : bannerPasses(route, course, project, lapXY)
    .filter((b) => b.d < course.total - 1 && b.d >= course.total - FINISH_BANNER_M)
    .sort((p, q) => q.d - p.d)[0];
  if (arch) course = assemble(route, laps, project, ref, lapXY, lapPts, arch.d);
  course.marks = buildMarks(course, bannerPasses(route, course, project, lapXY), arch?.at);
  return course;
}

/** A banner this close before the stated race length is taken as the finish line, m. */
const FINISH_BANNER_M = 200;

function assemble(route: RawRoute, laps: number, project: Projection, ref: ReferenceTrack, lapXY: [number, number][], lapPts: [number, number, number][], length?: number): Course {
  // Keep only samples that move forward, so d is strictly increasing.
  const keep: number[] = [];
  for (let i = 0; i < ref.d.length; i++) if (!keep.length || ref.d[i] > ref.d[keep[keep.length - 1]]) keep.push(i);
  const d0 = ref.d[keep[0]];
  // Cut the track at the finish line; the reference rider rode on past it.
  let n = keep.length;
  let cut: number | null = null;
  if (length && ref.d[keep[n - 1]] - d0 > length) {
    n = keep.findIndex((i) => ref.d[i] - d0 >= length);
    cut = length;
  }
  const at = (a: ArrayLike<number>, k: number) => {
    if (cut === null || k < n) return a[keep[k]];
    const i0 = keep[n - 1], i1 = keep[n];
    const f = (cut - (ref.d[i0] - d0)) / (ref.d[i1] - ref.d[i0]);
    return a[i0] + (a[i1] - a[i0]) * f;
  };
  const len = cut === null ? n : n + 1;
  const pick = (a: ArrayLike<number>) => Float64Array.from({ length: len }, (_, k) => at(a, k));
  const x = pick(ref.x), y = pick(ref.y), ele = pick(ref.ele);
  const d = Float64Array.from({ length: len }, (_, k) => (cut !== null && k === n ? cut : ref.d[keep[k]] - d0));
  const total = d[d.length - 1];

  const lapStarts = passes(x, y, d, lapXY[0][0], lapXY[0][1]).filter((pd) => pd < total - MARK_MERGE_M).slice(0, laps);
  if (!lapStarts.length) lapStarts.push(0);

  const mapPts = [...route.leadIn, ...lapPts, lapPts[0]].map((p) => project(p[0], p[1]));
  return {
    laps,
    lapStarts,
    total,
    x, y, d, ele,
    mapX: Float64Array.from(mapPts, (p) => p[0]),
    mapY: Float64Array.from(mapPts, (p) => p[1]),
    marks: [],
    climbs: findClimbs(d, ele),
  };
}

/** Course distances where the track passes within PASS_RADIUS_M of (px, py), one per pass. */
function passes(x: Float64Array, y: Float64Array, d: Float64Array, px: number, py: number): number[] {
  const out: number[] = [];
  let best = Infinity, bestD = 0;
  for (let i = 0; i < x.length; i++) {
    const dist = Math.hypot(x[i] - px, y[i] - py);
    if (dist < PASS_RADIUS_M) {
      if (dist < best) { best = dist; bestD = d[i]; }
    } else if (best < Infinity) {
      out.push(bestD);
      best = Infinity;
    }
  }
  if (best < Infinity) out.push(bestD);
  return out;
}

/** Point at distance `at` along a polyline. */
function alongPolyline(xy: [number, number][], at: number): [number, number] {
  let acc = 0;
  for (let i = 1; i < xy.length; i++) {
    const seg = Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
    if (acc + seg >= at) {
      const u = seg > 0 ? (at - acc) / seg : 0;
      return [xy[i - 1][0] + (xy[i][0] - xy[i - 1][0]) * u, xy[i - 1][1] + (xy[i][1] - xy[i - 1][1]) * u];
    }
    acc += seg;
  }
  return xy[xy.length - 1];
}

/** A lap polyline returning this close to its start has completed the lap. */
const LAP_CLOSE_M = 40;

/**
 * Some lap polylines stop short of the line, others run on past it into the next lap (Glasgow
 * Crit's overshoots by ~420 m). Cut the lap where it first comes back to its start after covering
 * at least half its length.
 */
function trimLap(lap: [number, number, number][], project: Projection): [number, number, number][] {
  const xy = lap.map((p) => project(p[0], p[1]));
  let len = 0;
  const cum = [0];
  for (let i = 1; i < xy.length; i++) cum.push((len += Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1])));
  let best = -1, bestDist = LAP_CLOSE_M;
  for (let i = 1; i < xy.length; i++) {
    if (cum[i] < len / 2) continue;
    const dist = Math.hypot(xy[i][0] - xy[0][0], xy[i][1] - xy[0][1]);
    if (dist < bestDist) { bestDist = dist; best = i; }
    else if (best >= 0 && dist > LAP_CLOSE_M) break; // left the line again: that was the first return
  }
  return best >= 0 ? lap.slice(0, best) : lap;
}

/** Every place the course passes a route banner. */
function bannerPasses(route: RawRoute, c: Course, project: Projection, lapXY: [number, number][]): CourseMark[] {
  // Banners sit at a distance along their polyline; place them wherever the race track passes them.
  const leadInXY = route.leadIn.map((p) => project(p[0], p[1]));
  const bannerName = (id: string) => id.replace(/\s+Reverse$/i, '').toUpperCase();
  const banners: CourseMark[] = [];
  const addBanner = (xy: [number, number][], seg: RawSegment) => {
    if (seg.type !== 'banner' || xy.length < 2) return;
    const [px, py] = alongPolyline(xy, seg.distance);
    for (const d of passes(c.x, c.y, c.d, px, py)) banners.push({ d, label: bannerName(seg.id), kind: 'banner', at: [px, py] });
  };
  for (const seg of route.segments?.leadIn ?? []) addBanner(leadInXY, seg);
  for (const seg of route.segments?.lap ?? []) addBanner(lapXY, seg);

  return banners;
}

/** `finishAt`: the banner the finish line is, where the route data puts it. */
function buildMarks(c: Course, banners: CourseMark[], finishAt?: [number, number]): CourseMark[] {
  const fixed: CourseMark[] = [{ d: 0, label: 'START', kind: 'start' }];
  c.lapStarts.forEach((d, k) => { if (k > 0) fixed.push({ d, label: `LAP ${k + 1}`, kind: 'lap' }); });
  fixed.push({ d: c.total, label: 'FINISH', kind: 'finish', ...(finishAt && { at: finishAt }) });
  const out = [...fixed];
  for (const b of banners.sort((p, q) => p.d - q.d)) {
    if (out.every((m) => Math.abs(m.d - b.d) > MARK_MERGE_M)) out.push(b);
  }
  return out.sort((a, b) => a.d - b.d);
}

/** Valley-to-peak rises of at least this much count as climbs. */
const CLIMB_MIN_GAIN_M = 12;
const CLIMB_MIN_GRADE = 2; // %
/** Shorter rises count too when steeper: a crit's kicker, like the ramp to Crit City's Downtown Dolphin sprint (7 m at 2.7 %). */
const KICKER_MIN_GAIN_M = 6;
const KICKER_MIN_GRADE = 2.5; // %
/** Elevation wiggles smaller than this don't end a climb. */
const CLIMB_HYSTERESIS_M = 4;
const RESAMPLE_M = 25;
const SMOOTH_M = 100;
/** A climb's ends are trimmed to where the next 100 m rise at CLIMB_MIN_GRADE or more. */
const TRIM_STEPS = 4;

export function findClimbs(d: Float64Array, ele: Float64Array): Climb[] {
  const total = d[d.length - 1];
  const n = Math.floor(total / RESAMPLE_M) + 1;
  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) raw[i] = interp(d, ele, i * RESAMPLE_M);
  const half = Math.round(SMOOTH_M / RESAMPLE_M / 2);
  const sm = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = Math.max(0, i - half); k <= Math.min(n - 1, i + half); k++) { s += raw[k]; c++; }
    sm[i] = s / c;
  }

  // Alternating valleys and peaks, ignoring wiggles under the hysteresis.
  const turns: { i: number; peak: boolean }[] = [];
  let lo = 0, hi = 0, rising: boolean | null = null;
  for (let i = 1; i < n; i++) {
    if (sm[i] > sm[hi]) hi = i;
    if (sm[i] < sm[lo]) lo = i;
    if (rising !== true && sm[i] - sm[lo] >= CLIMB_HYSTERESIS_M) {
      turns.push({ i: lo, peak: false });
      rising = true;
      hi = i;
    } else if (rising !== false && sm[hi] - sm[i] >= CLIMB_HYSTERESIS_M) {
      if (rising) turns.push({ i: hi, peak: true });
      rising = false;
      lo = i;
    }
  }
  if (rising) turns.push({ i: hi, peak: true });

  const climbs: Climb[] = [];
  for (let k = 0; k + 1 < turns.length; k++) {
    if (turns[k].peak || !turns[k + 1].peak) continue;
    let a = turns[k].i, b = turns[k + 1].i;
    // Trim the false flat before and after: the climb runs where the road actually rises.
    const steep = (i: number) => ((sm[i + TRIM_STEPS] - sm[i]) / (TRIM_STEPS * RESAMPLE_M)) * 100 >= CLIMB_MIN_GRADE;
    while (a + TRIM_STEPS < b && !steep(a)) a++;
    while (b - TRIM_STEPS > a && !steep(b - TRIM_STEPS)) b--;
    const gain = sm[b] - sm[a];
    const len = (b - a) * RESAMPLE_M;
    const grade = (gain / len) * 100;
    if ((gain >= CLIMB_MIN_GAIN_M && grade >= CLIMB_MIN_GRADE) || (gain >= KICKER_MIN_GAIN_M && grade >= KICKER_MIN_GRADE)) {
      climbs.push({ from: a * RESAMPLE_M, to: b * RESAMPLE_M, gain, grade });
    }
  }
  return climbs;
}

/** Linear interpolation of ys at xv over ascending xs. */
export function interp(xs: ArrayLike<number>, ys: ArrayLike<number>, xv: number): number {
  const n = xs.length;
  if (xv <= xs[0]) return ys[0];
  if (xv >= xs[n - 1]) return ys[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= xv) lo = mid; else hi = mid;
  }
  const span = xs[hi] - xs[lo];
  const u = span > 0 ? (xv - xs[lo]) / span : 0;
  return ys[lo] + (ys[hi] - ys[lo]) * u;
}

/** Half-width of the window the gradient is averaged over; the polyline's elevation is ~10 m apart. */
const GRADE_HALF_M = 25;

/** Course gradient at distance dv, %. */
export function gradeAt(c: Course, dv: number): number {
  const a = Math.max(0, dv - GRADE_HALF_M), b = Math.min(c.total, dv + GRADE_HALF_M);
  return b > a ? ((interp(c.d, c.ele, b) - interp(c.d, c.ele, a)) / (b - a)) * 100 : 0;
}

/** Point on the course at distance dv. */
export function pointAt(c: Course, dv: number): [number, number] {
  return [interp(c.d, c.x, dv), interp(c.d, c.y, dv)];
}

/** Course polyline between two distances as an SVG path. */
export function pathBetween(c: Course, from: number, to: number): string {
  const a = pointAt(c, from);
  let s = `M${a[0].toFixed(1)} ${a[1].toFixed(1)}`;
  for (let i = 0; i < c.d.length; i++) {
    if (c.d[i] > from && c.d[i] < to) s += `L${c.x[i].toFixed(1)} ${c.y[i].toFixed(1)}`;
  }
  const b = pointAt(c, to);
  return s + `L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
}

/** How far along the course from the predicted position a match may land. */
const MATCH_WINDOW_M = 150;
/** Metres of off-road distance one metre of along-course mismatch with the prediction costs. */
const MATCH_ALONG_WEIGHT = 0.3;

/**
 * Map-matches positions onto the course. Raw Zwift distance drifts tens of metres between riders
 * (lane changes), which is several seconds at race pace, so we project each position onto the
 * course polyline. Where the course reuses a road (laps, out-and-back climbs) several stretches
 * pass through the same point, so each sample is predicted from the previous match plus the raw
 * distance step and candidates far from that prediction are penalised.
 */
export function matchToCourse(c: Course, xs: Float64Array, ys: Float64Array, rawD: Float64Array, scale: number): Float64Array {
  const out = new Float64Array(xs.length);
  const segs = c.d.length - 1;
  for (let i = 0; i < xs.length; i++) {
    const pred = i === 0 ? rawD[0] * scale : out[i - 1] + Math.max(0, rawD[i] - rawD[i - 1]) * scale;
    const lo = Math.max(0, lowerIndex(c.d, pred - MATCH_WINDOW_M));
    const hi = Math.min(segs - 1, lowerIndex(c.d, pred + MATCH_WINDOW_M));
    let best = Infinity, bestD = pred;
    for (let s = lo; s <= hi; s++) {
      const ax = c.x[s], ay = c.y[s], bx = c.x[s + 1], by = c.y[s + 1];
      const vx = bx - ax, vy = by - ay;
      const len2 = vx * vx + vy * vy;
      const u = len2 > 0 ? Math.max(0, Math.min(1, ((xs[i] - ax) * vx + (ys[i] - ay) * vy) / len2)) : 0;
      const cand = c.d[s] + (c.d[s + 1] - c.d[s]) * u;
      const cost = Math.hypot(ax + vx * u - xs[i], ay + vy * u - ys[i]) + MATCH_ALONG_WEIGHT * Math.abs(cand - pred);
      if (cost < best) { best = cost; bestD = cand; }
    }
    out[i] = Math.min(c.total, Math.max(i > 0 ? out[i - 1] : 0, bestD));
  }
  return out;
}

/** Largest index with xs[i] <= v (0 if none). */
function lowerIndex(xs: Float64Array, v: number): number {
  let lo = 0, hi = xs.length - 1;
  if (v <= xs[0]) return 0;
  if (v >= xs[hi]) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= v) lo = mid; else hi = mid;
  }
  return lo;
}

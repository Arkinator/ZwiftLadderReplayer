import type { Bests } from '../model/types';
import type { RaceCourse } from './course';
import { simCourse, type SimCourse } from '../plan/course';
import { LINEUP, lineupCourse } from './lineup';
import type { SimRider } from '../plan/rider';
import pool from './routePool.json';

// Route mode's screen (TASK-100): when we pick the route, every route of the ladder's pool ranked by
// our expected ladder points, in milliseconds, so the full sim only rides the best few
// (SHORTLIST_K). Each rider's strength on a course is a weighted sum of their traits (CP and
// W′ per kg, sprint per kg and per drag, CP per drag, the ~40 s best of 90 days and of all time,
// vELO), the weights a linear function of the course's features (hill and flat as the line-up
// guess reads them, the biggest climb, the last 500 m and 2 km, length). The finish order is Plackett–Luce on those strengths
// (strength plus Gumbel noise), so a rider's expected place is 1 + the sum of their pairwise
// chances to be beaten, exact by linearity. The weights are fitted to the full sim's expected
// points on training fixtures × the pool's routes (scripts/route-screen-bench.ts).

/** A route of the ladder's pool: its usual race distance and profile (240 points, evenly spaced). */
export interface PoolRoute {
  routeId: number;
  name: string;
  world: string;
  /** Fixtures on it in the year to the pool's date. */
  uses: number;
  distanceKm: number;
  leadInKm: number;
  lapKm: number;
  laps: number;
  climbM: number;
  climbs: RaceCourse['climbs'];
  alt: number[];
}

export const ROUTE_POOL: { from: string; to: string; routes: PoolRoute[] } = pool as typeof ROUTE_POOL;

/** The route's race course as the scouting and the sim take it. */
export function poolCourse(r: PoolRoute): RaceCourse {
  const n = r.alt.length, end = r.distanceKm * 1000;
  return {
    km: r.alt.map((_, i) => Math.round((end * i) / (n - 1)) / 1000), alt: r.alt, distanceKm: r.distanceKm, climbM: r.climbM,
    leadInKm: r.leadInKm, lapKm: r.lapKm, laps: r.laps, partialKm: Math.max(0, r.distanceKm - r.leadInKm - r.laps * r.lapKm), climbs: r.climbs, steepest: null,
  };
}

/** The route as the full sim rides it. */
export const poolSimCourse = (r: PoolRoute): SimCourse => simCourse(poolCourse(r), r.name);

// ── The course's features ──────────────────────────────────────────────────────────────────────

export const COURSE_FEATURES = ['hill', 'bigClimb', 'fin500', 'fin2k', 'km', 'flat'] as const;
export type CourseFeatures = Record<(typeof COURSE_FEATURES)[number], number>;

/**
 * Raw features: hill and flat as the line-up guess reads the course (lineup.ts lineupCourse, TASK-99: log(1 + m up
 * per km), flat or crit 0/1); √ of the biggest climb's gain in m; the last 500 m's grade % (0 if downhill); √ of
 * the last 2 km's rise in m (0 if down); km. `sc`: the course as the sim rides it, if built already.
 */
export function courseFeatures(c: RaceCourse, sc: SimCourse = simCourse(c)): CourseFeatures {
  const step = sc.stepM, n = sc.grade.length, lc = lineupCourse(c);
  const rise = (fromM: number, toM: number) => {
    let s = 0;
    for (let i = Math.max(0, Math.floor(fromM / step)); i < Math.min(n, Math.ceil(toM / step)); i++) s += sc.grade[i] * step;
    return s;
  };
  const L = sc.lengthM;
  return {
    hill: Math.log1p(lc.upPerKm),
    bigClimb: Math.sqrt(Math.max(0, ...c.climbs.map((x) => x.gain))),
    fin500: Math.max(0, (rise(L - 500, L) / 500) * 100),
    fin2k: Math.sqrt(Math.max(0, rise(L - 2000, L))),
    km: L / 1000,
    flat: lc.flat ? 1 : 0,
  };
}

/** Each feature's centre and scale (the pool's), so the weights compare. */
const FEATURE_SCALE: Record<keyof CourseFeatures, [number, number]> = {
  hill: [LINEUP.hillMean, LINEUP.hillSd], bigClimb: [6, 3.8], fin500: [1, 1.5], fin2k: [2.3, 3], km: [22, 4], flat: [0, 1],
};

/** The features centred and scaled, COURSE_FEATURES order. */
export const scaledFeatures = (f: CourseFeatures) => COURSE_FEATURES.map((k) => (f[k] - FEATURE_SCALE[k][0]) / FEATURE_SCALE[k][1]);

// ── The rider's traits ─────────────────────────────────────────────────────────────────────────

export const TRAITS = ['cpkg', 'wpkg', 'p15kg', 'p5cda', 'cpcda', 's40', 's40all', 'velo'] as const;

/** A rider for the screen: their traits (TRAITS order; NaN: unknown, the race's average stands in), or null for a rider nobody knows (their team's average). */
export interface ScreenRider {
  id: number;
  side: 0 | 1;
  traits: number[] | null;
}

/** The ~40 s best, W/kg: the geometric mean of the 30 s and 60 s bests; null without both. */
const best40 = (b: Bests | undefined) => (b?.wkg[30] && b.wkg[60] ? Math.sqrt(b.wkg[30] * b.wkg[60]) : null);

/** A rider's traits from the sim's rider (and their all-time bests, which the sim doesn't keep), logs so they scale. */
export function riderTraits(r: SimRider, allTime?: Bests): number[] {
  const kg = r.weightKg, cp = r.cp, at = (s: number) => r.curve?.[[5, 15, 30, 60, 120, 300, 600, 1200].indexOf(s)] ?? 0;
  const s40 = at(30) && at(60) ? Math.sqrt(at(30) * at(60)) / kg : (cp + r.wPrime / 40) / kg;
  const all = best40(allTime);
  return [
    Math.log(cp / kg),
    Math.log(r.wPrime / kg / 100),
    Math.log(r.p15 / kg),
    Math.log(r.p5 / r.cda / 1000),
    Math.log(cp / r.cda / 1000),
    Math.log(s40),
    Math.log(all && all >= s40 ? all : s40),
    r.velo ? r.velo / 400 : NaN,
  ];
}

export const screenRider = (r: SimRider, side: 0 | 1, allTime?: Bests): ScreenRider => ({ id: r.id, side, traits: r.noData ? null : riderTraits(r, allTime) });

// ── The weights ────────────────────────────────────────────────────────────────────────────────

/** Per trait: the weight on an average course, then its change per scaled course feature (COURSE_FEATURES order). */
export type ScreenCoef = Record<(typeof TRAITS)[number], number[]>;

/**
 * Fitted (scripts/route-screen-fit.py, least squares on the sim's per-rider mean points, L2 1e-3) on 84 training
 * fixtures × the pool's 178 routes × 8 line-ups of theirs, 25 runs each. Columns: average course, then per SD of
 * hill, biggest climb, last 500 m, last 2 km, km, flat. CP per kg counts more on hills and big climbs, CP per drag on
 * long flat races and less on uphill finishes; the ~40 s bests barely move with the finish (the sim doesn't sort finales
 * by them, TASK-45).
 */
export const SCREEN_COEF: ScreenCoef = {
  cpkg: [2.2085, 0.5527, 0.6991, 0.1192, 0.1769, 0.1606, -0.1121],
  wpkg: [0.8203, 0.0439, -0.0375, -0.0066, -0.02, -0.0001, -0.118],
  p15kg: [0.3031, 0.0016, -0.005, 0.0034, 0.0133, -0.0381, 0.0019],
  p5cda: [0.0034, -0.0216, -0.0839, 0.0175, -0.0146, 0.0071, -0.0264],
  cpcda: [3.7136, 0.1223, 0.0766, -0.1267, -0.132, 0.2183, 0.0041],
  s40: [0.4566, -0.0618, -0.09, 0.0319, 0.0282, -0.003, 0.0236],
  s40all: [0.5368, -0.0426, -0.0308, 0.0144, 0.0173, -0.0104, -0.0174],
  velo: [1.1143, -0.0166, -0.0017, 0.0054, 0.0038, -0.0083, 0.01],
};

/**
 * Routes for the full sim, the screen's best first (TASK-100's check, 4-fold CV on training fixtures): the top 10 hold
 * a route within one sim SE of the sim's best in 69 % of fixtures and lose 0.17 points to it on average, less than the
 * sim's own noise per route at 200 runs (0.24); more routes gain little (0.13 at 15).
 */
export const SHORTLIST_K = 10;

/** Per trait, its weight on a course with these features. */
export function traitWeights(f: CourseFeatures, coef: ScreenCoef = SCREEN_COEF): number[] {
  const g = scaledFeatures(f);
  return TRAITS.map((t) => coef[t].reduce((s, b, j) => s + b * (j ? g[j - 1] : 1), 0));
}

/** The riders' traits with the gaps filled: a rider nobody knows gets their side's average, a missing trait the race's. */
export function filled(riders: ScreenRider[]): number[][] {
  const T = TRAITS.length;
  const mean = (rs: ScreenRider[], t: number) => {
    const xs = rs.flatMap((r) => (r.traits && Number.isFinite(r.traits[t]) ? [r.traits[t]] : []));
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
  };
  const race = Array.from({ length: T }, (_, t) => mean(riders, t));
  const side = [0, 1].map((s) => Array.from({ length: T }, (_, t) => mean(riders.filter((r) => r.side === s), t)));
  return riders.map((r) => Array.from({ length: T }, (_, t) => {
    const v = r.traits ? r.traits[t] : side[r.side][t];
    return Number.isFinite(v) ? v : Number.isFinite(race[t]) ? race[t] : 0;
  }));
}

const sigma = (x: number) => 1 / (1 + Math.exp(-x));

/**
 * Expected ladder points per rider from their strengths: with Gumbel noise, j beats i with σ(s_j − s_i);
 * the number who beat i is taken as independent draws of those (exact for 10 riders or fewer, where
 * points are 10 minus it), 11 − place points down to 0.
 */
export function expectedPoints(s: number[]): number[] {
  const n = s.length;
  return s.map((si, i) => {
    if (n <= 10) {
      let beaten = 0;
      for (let j = 0; j < n; j++) if (j !== i) beaten += sigma(s[j] - si);
      return 10 - beaten;
    }
    // Poisson-binomial: the chance k riders beat i.
    let pk = [1];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const p = sigma(s[j] - si), next = new Array<number>(pk.length + 1).fill(0);
      pk.forEach((v, k) => { next[k] += v * (1 - p); next[k + 1] += v * p; });
      pk = next;
    }
    return pk.reduce((a, v, k) => a + v * Math.max(0, 10 - k), 0);
  });
}

/** Each rider's strength on a course with these trait weights. */
export const strengths = (x: number[][], w: number[]) => x.map((xi) => xi.reduce((s, v, t) => s + v * w[t], 0));

export interface RouteScore {
  route: PoolRoute;
  features: CourseFeatures;
  /** Expected ladder points of our side and theirs, averaged over the line-ups. */
  ours: number;
  theirs: number;
  /** Standard deviation of our expected points over their line-ups. */
  spread: number;
}

/** Our line-up(s) against theirs: line-up pairs, ours cycled if fewer (one line-up of ours: against each of theirs). */
function pairs(ours: ScreenRider[][], theirs: ScreenRider[][]): ScreenRider[][] {
  const n = Math.max(ours.length, theirs.length);
  return Array.from({ length: n }, (_, k) => [...ours[k % ours.length].map((r) => ({ ...r, side: 0 as const })), ...theirs[k % theirs.length].map((r) => ({ ...r, side: 1 as const }))]);
}

/** Our and their expected points on one course, averaged over the line-up pairs, and our points' spread over them (all 0 without a line-up on a side). */
export function screenCourse(f: CourseFeatures, ours: ScreenRider[][], theirs: ScreenRider[][], coef: ScreenCoef = SCREEN_COEF): { ours: number; theirs: number; spread: number } {
  if (!ours.length || !theirs.length) return { ours: 0, theirs: 0, spread: 0 };
  const w = traitWeights(f, coef), ps = pairs(ours, theirs);
  const per = ps.map((rs) => {
    const pts = expectedPoints(strengths(filled(rs), w));
    let a = 0, b = 0;
    rs.forEach((r, i) => { if (r.side === 0) a += pts[i]; else b += pts[i]; });
    return [a, b];
  });
  const a = per.reduce((s, p) => s + p[0], 0) / per.length, b = per.reduce((s, p) => s + p[1], 0) / per.length;
  const sd = Math.sqrt(per.reduce((s, p) => s + (p[0] - a) ** 2, 0) / per.length);
  return { ours: a, theirs: b, spread: sd };
}

const featureCache = new WeakMap<PoolRoute, CourseFeatures>();
/** A pool route's features (cached: the sim course takes a few ms to build). */
export function routeFeatures(r: PoolRoute): CourseFeatures {
  let f = featureCache.get(r);
  if (!f) { const c = poolCourse(r); featureCache.set(r, (f = courseFeatures(c, simCourse(c, r.name)))); }
  return f;
}

/**
 * Every route of the pool ranked for us: our line-up(s) (side 0) against theirs (side 1, e.g.
 * lineup.ts samples), best first by our expected points. Line-ups are lists of riders; side is set here.
 * Their line-ups may depend on the route (lineup.ts guessLineup with the route's `course`): pass a
 * function, and best keep the samples' seed the same on every route.
 */
export function screenRoutes(ours: ScreenRider[][], theirs: ScreenRider[][] | ((route: PoolRoute) => ScreenRider[][]), routes: PoolRoute[] = ROUTE_POOL.routes, coef: ScreenCoef = SCREEN_COEF): RouteScore[] {
  const theirsOn = typeof theirs === 'function' ? theirs : () => theirs;
  return routes
    .map((route) => {
      const features = routeFeatures(route), th = theirsOn(route);
      return ours.length && th.length ? { route, features, ...screenCourse(features, ours, th, coef) } : null;
    })
    .filter((x): x is RouteScore => x !== null)
    .sort((a, b) => b.ours - a.ours || a.route.routeId - b.route.routeId);
}

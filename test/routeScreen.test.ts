import { describe, expect, it } from 'vitest';
import type { RaceCourse } from '../src/kernel/scout/course';
import { mulberry32 } from '../src/kernel/plan/random';
import {
  courseFeatures, expectedPoints, filled, poolSimCourse, ROUTE_POOL, screenCourse, screenRoutes, SCREEN_COEF, SHORTLIST_K, TRAITS, traitWeights,
  type ScreenCoef, type ScreenRider,
} from '../src/kernel/scout/routeScreen';

/** A course from (length m, grade) stretches, with its climbs as given. */
function course(parts: [number, number][], climbs: RaceCourse['climbs'] = []): RaceCourse {
  const km = [0], alt = [0];
  for (const [m, g] of parts) { km.push(km[km.length - 1] + m / 1000); alt.push(alt[alt.length - 1] + m * g); }
  const distanceKm = km[km.length - 1];
  return { km, alt, distanceKm, climbM: 0, leadInKm: 0, lapKm: distanceKm, laps: 1, partialKm: 0, climbs, steepest: null };
}
const flat = courseFeatures(course([[20000, 0]]));
const hilly = courseFeatures(course([[8000, 0], [3000, 0.07], [9000, 0]], [{ fromKm: 8, toKm: 11, gain: 210, grade: 7 }]));
const kicker = courseFeatures(course([[19500, 0], [500, 0.08]]));

/** A rider whose traits are all `v`, but CP per kg `cp`. */
const rider = (id: number, side: 0 | 1, cp: number, v = 1): ScreenRider => ({ id, side, traits: TRAITS.map((t) => (t === 'cpkg' ? cp : v)) });

describe('route screen', () => {
  it('reads a course: climbing, the biggest climb, the finish', () => {
    expect(flat.hill).toBeCloseTo(0, 5);
    expect(hilly.hill).toBeCloseTo(Math.log1p(10.5), 1);
    expect([flat.flat, hilly.flat]).toEqual([1, 0]);
    expect(hilly.bigClimb).toBeCloseTo(Math.sqrt(210), 5);
    expect(hilly.fin500).toBe(0);
    expect(kicker.fin500).toBeCloseTo(8, 1);
    expect(kicker.fin2k).toBeCloseTo(Math.sqrt(40), 1);
    expect(flat.km).toBeCloseTo(20, 5);
  });

  it('gives exact expected points for ten riders or fewer, and keeps the total', () => {
    const even = expectedPoints([0, 0, 0, 0]);
    even.forEach((p) => expect(p).toBeCloseTo(8.5, 10));
    const s = [1.2, 0.3, -0.5, 0, 2, -1, 0.7, 0.1, -0.2, 0.4];
    expect(expectedPoints(s).reduce((a, b) => a + b, 0)).toBeCloseTo(55, 10);
    // Plackett–Luce by Monte Carlo: strength plus Gumbel noise.
    const rnd = mulberry32(3), runs = 40000, mc = new Float64Array(4), st = [1, 0, -0.5, 0.5];
    for (let k = 0; k < runs; k++) {
      const perf = st.map((x) => x - Math.log(-Math.log(rnd() || 1e-12)));
      const order = [0, 1, 2, 3].sort((a, b) => perf[b] - perf[a]);
      order.forEach((i, at) => { mc[i] += (10 - at) / runs; });
    }
    expectedPoints(st).forEach((p, i) => expect(p).toBeCloseTo(mc[i], 1));
  });

  it('counts no points past tenth place with more than ten riders (pairwise chances taken as independent: close)', () => {
    const p = expectedPoints(Array.from({ length: 12 }, () => 0));
    p.forEach((x) => expect(Math.abs(x - 55 / 12)).toBeLessThan(0.1));
  });

  it("fills a rider nobody knows with their side's average", () => {
    const x = filled([rider(1, 0, 1), rider(2, 0, 3), { id: -1, side: 0, traits: null }, rider(3, 1, 9)]);
    expect(x[2][0]).toBeCloseTo(2, 10);
  });

  it('ranks the hilly route first for a team that climbs better, the flat one for its rival', () => {
    // A toy weight: CP per kg counts for more the more the course climbs.
    const coef = Object.fromEntries(TRAITS.map((t) => [t, [0, 0, 0, 0, 0, 0, 0]])) as ScreenCoef;
    coef.cpkg = [2, 3, 0, 0, 0, 0, 0];
    coef.p5cda = [2, -3, 0, 0, 0, 0, 0];
    expect(traitWeights(hilly, coef)[0]).toBeGreaterThan(traitWeights(flat, coef)[0]);
    const climbers = [1, 2, 3].map((id) => rider(id, 0, 1.6, 1));
    const sprinters = [4, 5, 6].map((id) => rider(id, 1, 1.4, 1.3));
    const h = screenCourse(hilly, [climbers], [sprinters], coef), f = screenCourse(flat, [climbers], [sprinters], coef);
    expect(h.ours).toBeGreaterThan(f.ours);
    expect(h.ours + h.theirs).toBeCloseTo(45, 8);
    // Their line-ups as samples: the spread says how far ours swings.
    const two = screenCourse(hilly, [climbers], [sprinters, [4, 5, 6].map((id) => rider(id, 1, 1.0, 1))], coef);
    expect(two.spread).toBeGreaterThan(0);
    expect(screenCourse(hilly, [], [sprinters], coef)).toMatchObject({ ours: 0 });
  });

  it('ranks every route of the pool, best for us first', () => {
    expect(ROUTE_POOL.routes.length).toBeGreaterThan(100);
    const r = ROUTE_POOL.routes[0];
    expect(r.alt).toHaveLength(240);
    expect(poolSimCourse(r).lengthM).toBeCloseTo(r.distanceKm * 1000, 0);
    const ours = [1, 2, 3, 4, 5].map((id) => rider(id, 0, 1.5 + id / 50, 1 + id / 20));
    const theirs = [[6, 7, 8, 9, 10].map((id) => rider(id, 1, 1.55, 1.1))];
    const t0 = performance.now();
    const ranked = screenRoutes([ours], theirs);
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(ranked).toHaveLength(ROUTE_POOL.routes.length);
    for (let i = 1; i < ranked.length; i++) expect(ranked[i - 1].ours).toBeGreaterThanOrEqual(ranked[i].ours);
    expect(SHORTLIST_K).toBeGreaterThan(0);
    expect(Object.keys(SCREEN_COEF)).toEqual([...TRAITS]);
  });
});

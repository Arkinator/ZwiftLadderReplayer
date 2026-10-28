import { describe, expect, it } from 'vitest';
import { raceCourse, withNewClimbs } from '../src/kernel/scout/course';

// A straight road north: 0.001° of latitude is about 111 m.
const road = (from: number, n: number, alt: (i: number) => number) => Array.from({ length: n }, (_, i) => [from + i * 0.001, 0, alt(i)]);
// Lead-in ~1.1 km flat; the lap ~11 km: 2.2 km up 100 m (4.5 %), then slowly back down.
const leadIn = road(0, 11, () => 10);
const lap = road(0.01, 101, (i) => (i <= 20 ? 10 + 5 * i : 110 - (100 * (i - 20)) / 80));
const json = JSON.stringify({ leadIn, lap });

describe('race course', () => {
  it('rides the lead-in, whole laps, then the part of a lap left', () => {
    const c = raceCourse(json, 26000, null)!;
    expect(c.leadInKm).toBeCloseTo(1.11, 1);
    expect(c.lapKm).toBeCloseTo(11.1, 1);
    expect(c.laps).toBe(2);
    expect(c.partialKm).toBeGreaterThan(2.5);
    expect(c.distanceKm).toBeCloseTo(26, 1);
    expect(c.km.at(-1)).toBeCloseTo(26, 1);
    // Two whole climbs of 100 m and part of a third.
    expect(c.climbM).toBeGreaterThan(280);
    expect(c.climbM).toBeLessThan(310);
    expect(c.climbs.length).toBe(3);
    expect(c.climbs[1].grade).toBeCloseTo(4.3, 0);
    expect(c.steepest!.grade).toBeCloseTo(4.5, 0);
  });

  it('goes by laps when there is no distance', () => {
    const c = raceCourse(json, null, 3)!;
    expect(c.laps).toBe(3);
    expect(c.partialKm).toBeLessThan(0.05);
  });

  it('is null for anything but a route', () => {
    expect(raceCourse('<html>sign in</html>', 20000, null)).toBeNull();
    expect(raceCourse('{"leadIn":[],"lap":[]}', 20000, null)).toBeNull();
  });
});

describe('climbs', () => {
  it('finds a short steep climb after a long false flat, from where it steepens', async () => {
    const { findClimbs } = await import('../src/kernel/model/course');
    // Innsbruckring's Leg Snapper: 2 km rising 5 m, then 30 m in 450 m, then down.
    const d = Float64Array.from({ length: 401 }, (_, i) => i * 10);
    const ele = Float64Array.from(d, (m) => (m < 2000 ? 280 : m < 2500 ? 280 + ((m - 2000) / 500) * 5 : m < 2950 ? 285 + ((m - 2500) / 450) * 30 : Math.max(285, 315 - (m - 2950) / 20)));
    const c = findClimbs(d, ele);
    expect(c).toHaveLength(1);
    expect(c[0].from).toBeGreaterThan(2400);
    expect(c[0].to).toBeLessThan(3050);
    expect(c[0].grade).toBeGreaterThan(5);
  });

  // A crit's lap: 1.8 km flat but for a short ramp up to the sprint and back down (Crit City's Downtown Dolphin: 7 m at 2.7 %).
  // Points 111 m apart: flat, a ramp of `rise` m over `pts` points, 3 points on top, then straight back down.
  const crit = (rise: number, pts: number) => JSON.stringify({ leadIn: [], lap: road(0, 18, (i) => (i < 6 ? 0 : i <= 6 + pts ? ((i - 6) / pts) * rise : i <= 9 + pts ? rise : 0)) });

  it('counts a short steep ramp as a climb, not a gentle one', () => {
    const kicker = raceCourse(crit(10, 3), null, 3)!;
    expect(kicker.climbs.length).toBe(3);
    expect(kicker.climbs[0].gain).toBeGreaterThanOrEqual(6);
    expect(raceCourse(crit(7, 3), null, 3)!.climbs.length).toBe(0);
  });

  it('finds the ramps in a report shared before they counted, keeping its climbs', () => {
    const c = raceCourse(crit(10, 3), null, 3)!;
    const old = { ...c, climbs: [c.climbs[1]] };
    const now = withNewClimbs(old);
    expect(now.climbs.length).toBe(3);
    expect(now.climbs[1]).toBe(old.climbs[0]);
    expect(withNewClimbs(c)).toBe(c);
  });
});

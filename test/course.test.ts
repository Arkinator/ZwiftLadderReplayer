import { describe, expect, it } from 'vitest';
import { raceCourse } from '../src/kernel/scout/course';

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

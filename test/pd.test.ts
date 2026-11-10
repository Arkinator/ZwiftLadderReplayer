import { describe, expect, it } from 'vitest';
import { ceiling, fitPmax, holdFor, lasts, mortonThrough } from '../src/kernel/model/pd';
import { capacity, holdPower, startRace } from '../src/kernel/plan/engine';
import type { SimRider } from '../src/kernel/plan/rider';

const m = { cp: 250, wPrime: 15000, pmax: 1000 };

describe("Morton's power-duration model (TASK-47)", () => {
  it('holds P(t) = CP + W′ / (t + k) from full, and that power lasts t', () => {
    const k = 15000 / 750;
    for (const t of [5, 40, 300]) {
      expect(holdFor(m, t)).toBeCloseTo(250 + 15000 / (t + k));
      expect(lasts(m, holdFor(m, t))).toBeCloseTo(t);
    }
    expect(lasts(m, 250)).toBe(Infinity);
  });

  it('with half its W′ left a rider reaches only half way to Pmax, and holds what that W′ gives', () => {
    expect(ceiling(m, 15000)).toBeCloseTo(1000);
    expect(ceiling(m, 7500)).toBeCloseTo(625);
    expect(ceiling(m, 0)).toBe(250);
    expect(holdFor(m, 30, 7500)).toBeCloseTo(250 + 7500 / (30 + 20));
  });

  it('recovers Pmax from an ideal curve, CP and W′ held', () => {
    const pts = [5, 15, 30, 60, 120, 300, 1200].map((t) => ({ t, p: holdFor(m, t) }));
    expect(fitPmax(250, 15000, pts)).toBeCloseTo(1000, 0);
    expect(fitPmax(250, 15000, pts.filter((q) => q.t >= 60))).toBeNull();
  });

  it('through a 5 s best', () => {
    expect(holdFor(mortonThrough(250, 15000, 900), 5)).toBeCloseTo(900);
  });

  it('in the engine: the most a rider puts out falls with W′, and a lead-out holds what the curve gives', () => {
    const r = { cp: 250, wPrime: 15000, pmax: 1000, p5: 950, weightKg: 70 } as SimRider;
    const race = startRace({ lengthM: 1000, stepM: 10, grade: [0] } as never, [r]);
    expect(capacity(race, 0)).toBeCloseTo(950);
    race.wbal[0] = 7500;
    expect(capacity(race, 0)).toBeCloseTo(625);
    expect(holdPower(r, 30, 7500)).toBeCloseTo(400);
    // Without Pmax: CP + W′ / t, up to the 5 s best.
    const q = { ...r, pmax: undefined };
    race.riders[0] = q;
    expect(capacity(race, 0)).toBeCloseTo(950);
    expect(holdPower(q, 30, 7500)).toBeCloseTo(500);
  });
});

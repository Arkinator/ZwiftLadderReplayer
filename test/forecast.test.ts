import { describe, expect, it } from 'vitest';
import { forecast, pointsFor } from '../src/kernel/scout/forecast';

describe('forecast', () => {
  it('gives 11 − place points', () => {
    expect([1, 2, 10, 11, 12].map(pointsFor)).toEqual([10, 9, 1, 0, 0]);
  });

  it('splits evenly matched teams and shares all the points', () => {
    const f = forecast([0, 1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, side: (id % 2) as 0 | 1, rating: 1500 })))!;
    expect(f.a + f.b).toBeCloseTo(52, 5);
    expect(Math.abs(f.a - f.b)).toBeLessThan(1);
    expect(f.win).toBeCloseTo(f.loss, 1);
  });

  it('favours the stronger team and fills a missing rating with the team average', () => {
    const f = forecast([
      { id: 1, side: 0, rating: 1800 }, { id: 2, side: 0, rating: null },
      { id: 3, side: 1, rating: 1400 }, { id: 4, side: 1, rating: 1400 },
    ])!;
    expect(f.a).toBeGreaterThan(f.b + 2.5);
    expect(f.win).toBeGreaterThan(0.8);
    expect(f.riders.find((r) => r.id === 2)).toMatchObject({ guessed: true });
    expect(f.riders.find((r) => r.id === 1)!.place).toBeLessThan(2.6);
  });

  it('needs a rating on each side', () => {
    expect(forecast([{ id: 1, side: 0, rating: 1500 }, { id: 2, side: 1, rating: null }])).toBeNull();
  });
});

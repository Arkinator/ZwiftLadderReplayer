import { describe, expect, it } from 'vitest';
import { mlBasis, newTracker, push, stateRow, w2Finish, w2VeloOrder, type W2Draw, type W2Run } from '../src/kernel/plan/w2';
import type { RiderProfile } from '../src/kernel/model/types';

// W2 (w2.ts): the Ladder HUD's models in the sim. Their scores against real races are the win-chance
// bench's (scripts/winchance-bench.py); here, the pieces.

const race = (date: string, w: Record<number, number>) => ({ resultId: 1, eventId: null, date, team: '', opponent: '', route: '', world: '', result: null, teamScore: null, opponentScore: null, position: null, points: null, avgWkg: 3.2, avgHr: 160, curveWkg: {}, curveW: w });
const profile = (races: ReturnType<typeof race>[]): RiderProfile => ({ id: 1, name: 'A', category: 'B', categoryWomen: null, country: null, heightCm: null, racingAge: null, weightKg: [{ date: '2026-01-01', value: 75 }], ftp: [], zftp: [], zmap: [], vo2max: [], racingScore: [], velo1: [{ date: '2026-10-01', value: 1500 }, { date: '2026-11-04', value: 9999 }], velo2: [], wkg5min: [], races });

describe('plan: W2', () => {
  it('knows a rider from the races before the race day only, and not at all without a 90-day CP fit', () => {
    const p = profile([race('2026-10-20', { 120: 400, 300: 330, 600: 300, 1200: 280 }), race('2026-11-04', { 120: 900, 300: 800, 600: 700, 1200: 600 })]);
    const b = mlBasis(p, '2026-11-04', 75)!;
    expect(b.cp0).toBeGreaterThan(250);
    expect(b.cp0).toBeLessThan(290);
    expect(b.ability.pr_velo1).toBe(1500);
    expect(mlBasis(profile([]), '2026-11-04', 75)).toBeNull();
  });

  it('tracks the state second by second: W′ spent above CP, work over the thresholds', () => {
    const b = mlBasis(profile([race('2026-10-20', { 120: 400, 300: 330, 600: 300, 1200: 280 })]), '2026-11-04', 75)!;
    const x = newTracker(b);
    for (let t = 0; t < 120; t++) push(x, b, b.cp0 * 1.5);
    const r = stateRow(x, b, {});
    expect(r.wbal_frac as number).toBeLessThan(0.5);
    expect(r.p120_cp as number).toBeCloseTo(1.5, 5);
    expect(r['b1.2_inf'] as number).toBeGreaterThan(0);
    expect(r.elapsed_s).toBe(120);
  });

  const draw = (n: number): W2Draw => ({ hardU: new Float64Array(0), dropU: new Float64Array(0), at: new Float64Array(0), gumbel: new Float64Array(n), veloU: 0, veloGumbel: new Float64Array(n) });

  it('places a group that sprints together by score, on its own times', () => {
    const known = { cp0: 1 } as never;
    const st = { basis: [known, known, null, known], block: Int32Array.from([0, 0, 0, 1]), score: Float64Array.from([0, 2, 1, 0]), d: draw(4) } as unknown as W2Run;
    const finish = Float64Array.from([100, 100.5, 101, 130]);
    w2Finish(st, finish);
    expect([...finish]).toEqual([101, 100, 100.5, 130]);
  });

  it('a vELO run: the riders still racing in vELO order, on the run’s times; those over the line stay', () => {
    const riders = [{ velo: 1200, side: 'home' }, { velo: 1800, side: 'away' }, { velo: 1500, side: 'home' }, { velo: null, side: 'away' }];
    const finish = Float64Array.from([10, 20, 30, 5]);
    w2VeloOrder(riders, finish, draw(4), Float64Array.from([NaN, NaN, NaN, 5]));
    expect([...finish]).toEqual([30, 10, 20, 5]);
  });
});

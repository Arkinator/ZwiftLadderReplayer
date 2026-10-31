import { describe, expect, it } from 'vitest';
import { bundledMoveModel, loadMoveModel, predict, readMoves, type MoveInput } from '../src/kernel/moves';
import { runs, smooth } from '../src/kernel/moves/segments';

// The move model (TASK-17) without Ladder Buddy's data; parity with it is test/move-parity.test.ts.

/** Three riders in a line at 10 m/s on the flat, 200 W; the first goes to 450 W for 20 s at 10:00. */
function race(): MoveInput {
  const T = 1200, R = 3;
  const g = (f: (i: number, t: number) => number) => Array.from({ length: R }, (_, i) => Float64Array.from({ length: T }, (_, t) => f(i, t)));
  return {
    event: 1, date: '2026-10-01', ids: [11, 22, 33], cp: [250, 250, 250], kg: [75, 75, 75], T,
    d: g((i, t) => 10 * t - 4 * i), v: g((_, t) => (t ? 10 : 0)), power: g((i, t) => (i === 0 && t >= 600 && t < 620 ? 450 : 200)),
    grade: g(() => 0), surges: [],
  };
}

describe('the move model', () => {
  const m = bundledMoveModel();

  it('ships a model that loads, with its version and classes', () => {
    expect(m.version).toMatch(/^classifier-/);
    expect(m.heads.form.classes).toContain('jump');
    expect(m.heads.tactic.classes).toContain('escape');
    expect(m.features).toHaveLength(m.norm.mu.length);
  });

  it("refuses a file it can't run", () => {
    expect(() => loadMoveModel({ ...m, schema: 'wattson-move-model/2' })).toThrow(/schema/);
    expect(() => loadMoveModel({ ...m, features: m.features.slice(1) })).toThrow(/normalisation/);
    const head = { ...m.heads.form, classes: m.heads.form.classes.slice(1) };
    expect(() => loadMoveModel({ ...m, heads: { ...m.heads, form: head } })).toThrow(/head/);
  });

  it('gives probabilities, and reads a missing feature as the average', () => {
    const p = predict(m, m.norm.mu);
    expect(p.formProbs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(p.tacticProbs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(predict(m, m.norm.mu.map(() => NaN))).toEqual(p);
  });

  it('smooths centred or trailing, leaving missing seconds out', () => {
    const x = Float64Array.from([1, 2, NaN, 4, 5]);
    expect([...smooth(x, 3)]).toEqual([1.5, 1.5, 3, 4.5, 4.5]);
    expect([...smooth(x, 2, false)]).toEqual([1, 1.5, 2, 4, 4.5]);
    expect(runs([false, true, true, false, true])).toEqual([[1, 2], [4, 4]]);
  });

  it('finds the effort, with the rider it came from and where in the group, and reads it', () => {
    const r = readMoves(race())!;
    expect(r.model).toBe(m.version);
    const e = r.readings.find((s) => s.rider === 11 && s.src === 'effort')!;
    expect(e.t0).toBeLessThanOrEqual(600);
    expect(e.t1).toBeGreaterThanOrEqual(619);
    const f = (name: string) => e.features[m.features.indexOf(name)];
    expect(f('peak1')).toBeCloseTo(1.8);
    expect(f('size')).toBe(3);
    expect(f('rank')).toBe(1);
    expect(f('role_front')).toBe(1);
    expect(m.heads.form.classes).toContain(e.form);
    expect(e.formP).toBeGreaterThan(0);
    // Nobody else went hard; the quiet riding gives steady samples (the negatives).
    expect(r.readings.filter((s) => s.src === 'effort').map((s) => s.rider)).toEqual([11]);
    expect(r.readings.some((s) => s.src === 'steady')).toBe(true);
  });

  it("can't read a race with fewer than two riders it can fit", () => {
    const one = race();
    for (const k of ['d', 'v', 'power', 'grade'] as const) one[k] = one[k].slice(0, 1);
    expect(readMoves({ ...one, ids: [11], cp: [250], kg: [75] })).toBeNull();
  });
});

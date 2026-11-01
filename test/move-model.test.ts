import { describe, expect, it } from 'vitest';
import { bundledMoveModel, loadMoveModel, onePerMove, predict, proposerScore, readMoves, type MoveInput } from '../src/kernel/moves';
import { runs, smooth } from '../src/kernel/moves/segments';
import { scoutCp } from '../src/kernel/moves/input';
import type { Rider } from '../src/kernel/model/types';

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

  const C = m.file.classifier;

  it("ships Ladder Buddy's export, with its version, classes and proposer", () => {
    expect(m.version).toMatch(/^classifier-.*\+proposer-/);
    expect(m.form.classes).toContain('jump');
    expect(m.tactic.classes).toContain('escape');
    expect(m.proposer).not.toBeNull();
    expect(m.file.proposer.threshold).toBeGreaterThan(0);
  });

  it("refuses a file it can't run", () => {
    expect(() => loadMoveModel({ ...m.file, format: 2 })).toThrow(/format/);
    expect(() => loadMoveModel({ ...m.file, classifier: { ...C, features: C.features.slice(1) } })).toThrow(/normalisation/);
    const head = { ...C.heads.form, classes: C.heads.form.classes.slice(1) };
    expect(() => loadMoveModel({ ...m.file, classifier: { ...C, heads: { ...C.heads, form: head } } })).toThrow(/head/);
  });

  it('gives probabilities, and reads a missing feature as the average', () => {
    const p = predict(m, C.mu);
    expect(p.formProbs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(p.tacticProbs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(predict(m, C.mu.map(() => NaN))).toEqual(p);
    const q = proposerScore(m, m.file.proposer.mu);
    expect(q).toBeGreaterThan(0);
    expect(q).toBeLessThan(1);
  });

  it('keeps the surest reading where windows overlap, and every move apart', () => {
    const r = (t0: number, t1: number, tactic: string, tacticP: number) => ({ rider: 1, t0, t1, form: 'push', formP: 0.9, tactic, tacticP });
    const kept = onePerMove([r(10, 40, 'escape', 0.6), r(12, 30, 'follow', 0.9), r(100, 120, 'pull', 0.7), r(200, 220, 'none', 0.99)]);
    expect(kept.map((k) => k.tactic)).toEqual(['follow', 'pull', 'none']);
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
    const f = (name: string) => e.features[C.features.indexOf(name)];
    expect(f('peak1')).toBeCloseTo(1.8);
    expect(f('size')).toBe(3);
    expect(f('rank')).toBe(1);
    expect(f('role_front')).toBe(1);
    expect(m.form.classes).toContain(e.form);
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

  it('fits the CP on their ZwiftPower races too, of the 90 days before only', () => {
    // 2, 5 and 20 min of a rider with CP 250 and W′ 20 kJ: P = CP + W′/t.
    const curve = (k: number) => ({ 120: k * (250 + 20000 / 120), 300: k * (250 + 20000 / 300), 1200: k * (250 + 20000 / 1200) });
    const ladder = { date: '2026-09-10', curveW: curve(0.9), curveWkg: {} };
    const r = { profile: { races: [ladder] } } as unknown as Rider;
    expect(scoutCp(r, '2026-10-01', 75)).toBe(225);
    expect(scoutCp(r, '2026-10-01', 75, [{ date: '2026-09-20', curveW: curve(1), curveWkg: {} }])).toBe(250);
    // Their ladder 10 min (ZwiftPower has none) under the ZwiftPower 20 min: left out of the fit.
    expect(scoutCp({ profile: { races: [{ ...ladder, curveW: { 600: 0.9 * (250 + 20000 / 600) } }] } } as unknown as Rider, '2026-10-01', 75, [{ date: '2026-09-20', curveW: curve(1), curveWkg: {} }])).toBe(250);
    // The race itself (that day) and those over 90 days before don't count.
    expect(scoutCp(r, '2026-10-01', 75, [{ date: '2026-10-01', curveW: curve(1.2), curveWkg: {} }, { date: '2026-06-01', curveW: curve(1.2), curveWkg: {} }])).toBe(225);
  });
});

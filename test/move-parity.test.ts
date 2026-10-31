import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeRace } from '../src/kernel/analysis';
import { bundledMoveModel, moveInput, predict, readMoves } from '../src/kernel/moves';
import { readRace } from '../src/kernel/race';
import { unpackShare } from '../src/kernel/share/gist';
import type { MoveInput } from '../src/kernel/moves/physics';
import { physics } from '../src/kernel/moves/physics';
import { segments } from '../src/kernel/moves/segments';

// Parity with Ladder Buddy's move pipeline on its own inputs (TASK-17 #2, #3): test/moves/<event>.json,
// written by scripts/move-fixtures.py from Ladder Buddy's data (gitignored: other riders' data).
// Skipped where they aren't there. Steady segments are drawn at random there and are left out.
// With the race's share beside it (<event>.zra), also end to end from Wattson's own reading.

const DIR = new URL('./moves/', import.meta.url).pathname;
const FILES = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith('.json')) : [];

interface Fixture {
  version: string; event: number; date: string | null; ids: number[]; cp: number[]; kg: number[]; T: number;
  input: Record<'d' | 'v' | 'power' | 'grade', (number | null)[][]>;
  surges: { rider: number; t0: number; t1: number }[];
  physics: { share: (number | null)[][]; x: (number | null)[][]; role: number[][]; c: number[]; heightScale: number };
  segments: { rider: number; t0: number; t1: number; onset: number; src: string; features: (number | null)[]; form: number[]; tactic: number[] }[];
}

const g = (a: (number | null)[][]) => a.map((r) => Float64Array.from(r, (x) => (x === null ? NaN : x)));
const load = (f: string): Fixture => JSON.parse(readFileSync(DIR + f, 'utf8'));
const input = (fx: Fixture): MoveInput => ({
  event: fx.event, date: fx.date, ids: fx.ids, cp: fx.cp, kg: fx.kg, T: fx.T,
  d: g(fx.input.d), v: g(fx.input.v), power: g(fx.input.power), grade: g(fx.input.grade), surges: fx.surges,
});
const argmax = (p: number[]) => p.reduce((k, v, i) => (v > p[k] ? i : k), 0);
/** Same within 1e-3 relative (or 1e-3 absolute near 0); both missing counts as the same. */
const close = (a: number, b: number | null, tol = 1e-3) => (b === null ? !Number.isFinite(a) : Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)));

describe.skipIf(!FILES.length)("the move model against Ladder Buddy's pipeline", () => {
  const m = bundledMoveModel();

  it.each(FILES)('runs the same network: %s', (f) => {
    const fx = load(f);
    expect(fx.version).toBe(m.version);
    for (const s of fx.segments) {
      const p = predict(m, s.features.map((x) => (x === null ? NaN : x)));
      p.formProbs.forEach((q, k) => expect(q).toBeCloseTo(s.form[k], 4));
      p.tacticProbs.forEach((q, k) => expect(q).toBeCloseTo(s.tactic[k], 4));
    }
  });

  it.each(FILES)('works out the same physics: %s', (f) => {
    const fx = load(f);
    const ph = physics(input(fx), m)!;
    expect(ph.heightScale).toBe(fx.physics.heightScale);
    ph.c.forEach((c, i) => expect(c).toBeCloseTo(fx.physics.c[i], 6));
    let n = 0, share = 0, role = 0, x = 0;
    fx.physics.role.forEach((row, i) => row.forEach((r, t) => {
      n++;
      if (r === ph.role[i][t]) role++;
      // Saved as float16 there.
      if (close(ph.share[i][t], fx.physics.share[i][t], 2e-3)) share++;
      if (close(ph.x[i][t], fx.physics.x[i][t], 2e-3)) x++;
    }));
    expect(role / n).toBeGreaterThan(0.999);
    expect(share / n).toBeGreaterThan(0.999);
    expect(x / n).toBeGreaterThan(0.999);
  });

  it.each(FILES)('finds the same segments with the same features and reads them the same: %s', (f) => {
    const fx = load(f);
    const ours = segments(input(fx), m)!.filter((s) => s.src !== 'steady');
    const theirs = fx.segments.filter((s) => s.src !== 'steady');
    const key = (s: { rider: number; t0: number; t1: number; src: string }) => `${s.rider}:${s.t0}:${s.t1}:${s.src}`;
    expect(ours.map(key).sort()).toEqual(theirs.map(key).sort());
    const by = new Map(ours.map((s) => [key(s), s]));
    const off = new Map<string, number>();
    let same = 0, form = 0, tactic = 0;
    for (const s of theirs) {
      const o = by.get(key(s))!;
      expect(o.onset).toBe(s.onset);
      m.features.forEach((name, k) => { if (!close(o.features[k], s.features[k])) off.set(name, (off.get(name) ?? 0) + 1); });
      const p = predict(m, o.features);
      if (argmax(p.formProbs) === argmax(s.form)) form++;
      if (argmax(p.tacticProbs) === argmax(s.tactic)) tactic++;
      same++;
    }
    expect(Object.fromEntries(off)).toEqual({});
    expect(form / same).toBeGreaterThanOrEqual(0.99);
    expect(tactic / same).toBeGreaterThanOrEqual(0.99);
  });

  const SHARES = FILES.filter((f) => existsSync(DIR + f.replace(/json$/, 'zra')));
  it.each(SHARES)("reads the same from Wattson's own reading of the race, in well under a second: %s", async (f) => {
    const fx = load(f);
    const sh = await unpackShare(readFileSync(DIR + f.replace(/json$/, 'zra'), 'utf8'));
    const race = readRace(sh.replay, sh.profiles);
    const a = analyzeRace(race);
    const t0 = performance.now();
    const inp = moveInput(race, a);
    const r = readMoves(inp)!;
    const ms = performance.now() - t0;
    expect(inp.ids).toEqual(fx.ids);
    expect(inp.cp).toEqual(fx.cp);
    expect(r.model).toBe(fx.version);
    expect(ms).toBeLessThan(1000);
    // Ladder Buddy keeps power over CP as float32. Power is whole watts, so a window's mean lands
    // exactly on a threshold now and then (0.85 × 228 W × 15 s = 2907 W), and there float32 decides:
    // an edge moves, or a run breaks elsewhere (5744291: 97.8 %, all one rider). Wattson keeps it exact.
    const key = (s: { rider: number; t0: number; t1: number; src: string }) => `${s.rider}:${s.t0}:${s.t1}:${s.src}`;
    const ours = new Map(r.readings.filter((s) => s.src !== 'steady').map((s) => [key(s), s]));
    const theirs = fx.segments.filter((s) => s.src !== 'steady');
    const found = theirs.filter((s) => ours.has(key(s)));
    expect(found.length / theirs.length).toBeGreaterThanOrEqual(0.97);
    expect(ours.size).toBeLessThanOrEqual(theirs.length * 1.03);
    let form = 0, tactic = 0;
    for (const s of found) {
      const o = ours.get(key(s))!;
      if (argmax(o.formProbs) === argmax(s.form)) form++;
      if (argmax(o.tacticProbs) === argmax(s.tactic)) tactic++;
    }
    expect(form / found.length).toBeGreaterThanOrEqual(0.99);
    expect(tactic / found.length).toBeGreaterThanOrEqual(0.99);
  });
});

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeRace } from '../src/kernel/analysis';
import { bundledMoveModel, moveInput, onePerMove, predict, readMoves } from '../src/kernel/moves';
import { physics, type MoveInput } from '../src/kernel/moves/physics';
import { proposerScores, secondFeatures } from '../src/kernel/moves/proposer';
import { raceArrays, segments } from '../src/kernel/moves/segments';
import { readRace } from '../src/kernel/race';
import { unpackShare } from '../src/kernel/share/gist';

// Parity with Ladder Buddy's move model, stage by stage, on its export's fixtures (TASK-17 #2, #3):
// test/moves/<event>.json and the race's share <event>.zra, copied by scripts/move-model-sync.sh
// (gitignored: other riders' data). Skipped where they aren't there.
// The fixtures round their inputs (distance to 1 cm, power to 0.1 W, speed to 1 mm/s) and keep x and
// the draft share as float16, so the bounds below leave room for that, not for differences in method.

const DIR = new URL('./moves/', import.meta.url).pathname;
const FILES = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith('.json') && existsSync(DIR + f.replace(/json$/, 'zra'))) : [];
/**
 * 5721590: Ladder Buddy's stored physics doesn't fit the fixture's own inputs (x off by a constant
 * for two riders, the air drag in the 4th digit), as if worked out on older inputs; segments and
 * classes match all the same.
 */
const STALE = new Set([5721590]);

type Cell = number | null;
interface Fixture {
  version: string; event: number; date: string | null; riders: number[]; cp: number[]; kg: number[]; T: number;
  inputs: Record<'d' | 'v' | 'power' | 'grade', Cell[][]>;
  physics: { height_scale: number; c: number[]; share: Cell[][]; role: number[][]; x: Cell[][] };
  groups: { gid: number[][]; rank: number[][]; size: number[][] };
  gaps: { ahead_s: Cell[][]; behind_s: Cell[][] };
  proposer: { rider: number; features: Cell[][]; scores: number[][] };
  candidates: Record<string, [number, number, string][]>;
  segments: (Record<string, Cell> & { rider: number; t0: number; t1: number; onset: number; src: string; form: string; tactic: string; form_p: number; tactic_p: number })[];
  probabilities: { form: number[][]; tactic: number[][] };
  moves: { rider: number; t0: number; t1: number }[];
}

const g = (a: Cell[][]) => a.map((r) => Float64Array.from(r, (x) => (x === null ? NaN : x)));
const load = (f: string): Fixture => JSON.parse(readFileSync(DIR + f, 'utf8'));
const argmax = (p: ArrayLike<number>) => { let k = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[k]) k = i; return k; };
/** Within tol absolute, or tol relative for big values; both missing counts as the same. */
const near = (a: number, b: Cell | undefined, tol: number) => (b === null || b === undefined ? !Number.isFinite(a) : Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)));
const share = (n: number, of: number) => n / Math.max(of, 1);
const key = (r: number, a: number, b: number, s: string) => `${r}:${a}:${b}:${s}`;

/** The fixture's inputs, with Wattson's surges and sprints from its own reading of the share. */
async function setup(f: string) {
  const fx = load(f);
  const sh = await unpackShare(readFileSync(DIR + f.replace(/json$/, 'zra'), 'utf8'));
  const race = readRace(sh.replay, sh.profiles);
  const a = analyzeRace(race);
  const surges = a.events.filter((e) => e.type === 'surge' || e.type === 'sprint').map((e) => ({ rider: e.rider, t0: e.t0, t1: e.t1 }));
  const inp: MoveInput = { event: fx.event, date: fx.date, ids: fx.riders, cp: fx.cp, kg: fx.kg, T: fx.T, d: g(fx.inputs.d), v: g(fx.inputs.v), power: g(fx.inputs.power), grade: g(fx.inputs.grade), surges };
  return { fx, race, a, inp };
}

describe.skipIf(!FILES.length)("the move model against Ladder Buddy's export", () => {
  const m = bundledMoveModel();

  it.each(FILES)('is the exported version, and runs the same classifier: %s', (f) => {
    const fx = load(f);
    expect(fx.version).toBe(m.version);
    let worst = 0;
    fx.segments.forEach((s, k) => {
      const p = predict(m, m.file.classifier.features.map((n) => s[n] ?? NaN));
      p.formProbs.forEach((q, j) => (worst = Math.max(worst, Math.abs(q - fx.probabilities.form[k][j]))));
      p.tacticProbs.forEach((q, j) => (worst = Math.max(worst, Math.abs(q - fx.probabilities.tactic[k][j]))));
    });
    expect(worst).toBeLessThan(1e-3);
  });

  it.each(FILES)('works out the same physics, groups and gaps: %s', async (f) => {
    const { fx, inp } = await setup(f);
    const ph = physics(inp, m)!;
    expect(ph.heightScale).toBe(fx.physics.height_scale);
    // Kept to 5 decimals there.
    if (!STALE.has(fx.event)) ph.c.forEach((c, i) => expect(Math.abs(c - fx.physics.c[i])).toBeLessThan(2e-4));
    const c = raceArrays(inp, ph);
    let n = 0, role = 0, dr = 0, x = 0, grp = 0, ga = 0;
    fx.physics.role.forEach((row, i) => row.forEach((r, t) => {
      n++;
      if (r === ph.role[i][t]) role++;
      if (near(ph.share[i][t], fx.physics.share[i][t], 2e-3)) dr++;
      if (near(ph.x[i][t], fx.physics.x[i][t], 5e-3)) x++;
      if (fx.groups.gid[i][t] === c.gid[i][t] && fx.groups.rank[i][t] === c.rank[i][t] && fx.groups.size[i][t] === c.size[i][t]) grp++;
      if (near(c.ga[i][t], fx.gaps.ahead_s[i][t], 2e-3)) ga++;
    }));
    expect(share(role, n)).toBeGreaterThan(0.995);
    expect(share(dr, n)).toBeGreaterThan(0.995);
    if (!STALE.has(fx.event)) expect(share(x, n)).toBeGreaterThan(0.995);
    expect(share(grp, n)).toBeGreaterThan(0.995);
    expect(share(ga, n)).toBeGreaterThan(0.97);
  });

  it.each(FILES)('scores every rider-second as the learned proposer does: %s', async (f) => {
    const { fx, inp } = await setup(f);
    const c = raceArrays(inp, physics(inp, m)!);
    const feats = secondFeatures(c);
    let n = 0, same = 0, side = 0;
    fx.riders.forEach((_, i) => proposerScores(c, m, feats, i).forEach((p, t) => {
      const q = fx.proposer.scores[i][t];
      n++;
      if (Math.abs(p - q) < 1e-3) same++;
      if ((p >= m.file.proposer.threshold) === (q >= m.file.proposer.threshold)) side++;
    }));
    expect(share(same, n)).toBeGreaterThan(0.995);
    expect(share(side, n)).toBeGreaterThan(0.999);
  });

  it.each(FILES)('finds the same candidates with the same features, and reads them the same: %s', async (f) => {
    const { fx, inp } = await setup(f);
    const segs = segments(inp, m)!;
    const ours = new Map(segs.filter((s) => s.src !== 'steady').map((s) => [key(s.rider, s.t0, s.t1, s.src), s]));
    const theirs = Object.entries(fx.candidates).flatMap(([r, l]) => l.map(([a, b, s]) => key(Number(r), a, b, s)));
    expect(share(theirs.filter((k) => ours.has(k)).length, theirs.length)).toBeGreaterThan(0.985);
    expect(ours.size).toBeLessThan(theirs.length * 1.01);
    let n = 0, feat = 0, form = 0, tactic = 0;
    fx.segments.forEach((s, k) => {
      const o = ours.get(key(s.rider, s.t0, s.t1, s.src));
      if (!o) return;
      n++;
      // Distances to 1 cm and x as float16 there: gains and x within 5 cm / 0.05 CP.
      if (m.file.classifier.features.every((name, j) => near(o.features[j], s[name], /^(gain|clear|gap|x_|share)/.test(name) ? 0.05 : 1e-3))) feat++;
      const p = predict(m, o.features);
      if (argmax(p.formProbs) === argmax(fx.probabilities.form[k])) form++;
      if (argmax(p.tacticProbs) === argmax(fx.probabilities.tactic[k])) tactic++;
    });
    expect(share(feat, n)).toBeGreaterThan(0.97);
    expect(share(form, n)).toBeGreaterThan(0.995);
    expect(share(tactic, n)).toBeGreaterThan(0.995);
  });

  it.each(FILES)('keeps one reading per move as Ladder Buddy does, ties aside: %s', (f) => {
    const fx = load(f);
    // On the fixture's own probabilities. About 40 % of segments tie at 100 % sure, and Ladder Buddy
    // sorts them with pandas' default (unstable) sort, so which of them goes first isn't reproducible
    // (not even by its own code on the fixture); here ties keep the segments' order.
    const rs = fx.segments.map((s) => ({ rider: s.rider, t0: s.t0, t1: s.t1, form: s.form, tactic: s.tactic, formP: s.form_p, tacticP: s.tactic_p }));
    const ours = new Set(onePerMove(rs).map((r) => `${r.rider}:${r.t0}:${r.t1}`));
    const theirs = fx.moves.map((r) => `${r.rider}:${r.t0}:${r.t1}`);
    expect(share(theirs.filter((k) => ours.has(k)).length, theirs.length)).toBeGreaterThan(0.8);
    expect(Math.abs(ours.size - theirs.length)).toBeLessThan(0.1 * theirs.length);
  });

  it.each(FILES)("reads the same from Wattson's own reading of the race, in about a second: %s", async (f) => {
    const { fx, race, a } = await setup(f);
    const t0 = performance.now();
    // The riders Ladder Buddy reads (it trains on them only); Wattson reads every rider.
    const inp = moveInput(race, a, 'scouted');
    const r = readMoves(inp)!;
    const ms = performance.now() - t0;
    expect(inp.ids).toEqual(fx.riders);
    expect(inp.cp).toEqual(fx.cp);
    expect(r.model).toBe(fx.version);
    expect(ms).toBeLessThan(1500);
    const ours = new Map(r.readings.filter((s) => s.src !== 'steady').map((s) => [key(s.rider, s.t0, s.t1, s.src), s]));
    const found = fx.segments.map((s, k) => [s, k] as const).filter(([s]) => ours.has(key(s.rider, s.t0, s.t1, s.src)));
    expect(share(found.length, fx.segments.length)).toBeGreaterThan(0.97);
    const same = found.filter(([s, k]) => argmax(ours.get(key(s.rider, s.t0, s.t1, s.src))!.tacticProbs) === argmax(fx.probabilities.tactic[k])).length;
    expect(share(same, found.length)).toBeGreaterThan(0.99);
  });
});

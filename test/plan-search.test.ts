import { describe, expect, it } from 'vitest';
import { typicalBehaviour } from '../src/kernel/plan/behaviour';
import { stretches } from '../src/kernel/plan/course';
import { compile, type Plan } from '../src/kernel/plan/plan';
import { mulberry32 } from '../src/kernel/plan/random';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';
import { cross, localRider, mutate, randomPlan, scoreRange, search, SEARCH_DEFAULTS, spaceOf, type GenReport, type SearchConfig } from '../src/kernel/plan/search';
import { inThread, SimClient } from '../src/features/plan/simClient';

// Find a plan (search.ts): a genetic search over plans for the win chance, on a course where one
// move wins it: home's best climber away up the climb, with their sprinter beaten in a sprint.

const rider = (id: number, side: 'home' | 'away', cp: number, p15: number): SimRider => ({
  id, name: `R${id}`, side, weightKg: 75, cp: cp * 75, wPrime: 15000, p5: 900, p15, cda: CDA_75, from: 'bests', noData: false,
});
const course = { ...stretches([[6000, 0], [700, 0.05], [2000, 0]]), climbs: [{ fromM: 6000, toM: 6700 }] };
const riders = [rider(1, 'home', 3.9, 600), rider(2, 'away', 3.7, 800), rider(3, 'home', 3.5, 700), rider(4, 'away', 3.7, 750)];
const bs = riders.map((r) => typicalBehaviour(r.id));
const cfg: SearchConfig = { ...SEARCH_DEFAULTS, riders: [], spread: 0.04, population: 10, depth: 40, rungs: 2, minutes: null, contenders: 3, checkRuns: 200 };
const none: Plan = { side: 'home', moves: [] };

describe('plan: find a plan', () => {
  it('finds a plan that wins more, and rides its contenders again on fresh draws', async () => {
    const gens: GenReport[] = [];
    const r = (await search(cfg, spaceOf(course, riders, 'home', cfg), none, { ride: localRider(course, riders, bs), stopped: () => gens.length >= 4, onGen: (g) => gens.push(g) }))!;
    expect(gens.map((g) => g.gen)).toEqual([0, 1, 2, 3]);
    // The best only gets better (the population keeps it), and is ridden more than a new plan.
    for (let k = 1; k < gens.length; k++) expect(gens[k].best.dWin).toBeGreaterThanOrEqual(gens[k - 1].best.dWin - 1e-9);
    expect(gens.at(-1)!.best.n).toBe(2 * cfg.depth);
    const top = r.contenders[0];
    expect(r.baseWin).toBeLessThan(0.25);
    expect(top.runs).toBe(cfg.checkRuns);
    expect(top.dWin).toBeGreaterThan(0.3);
    expect(top.dWin - 2 * top.dWinSe).toBeGreaterThan(0);
    expect(top.win).toBeCloseTo(r.baseWin + top.dWin, 9);
    // Best first, at most one of each kind of plan.
    expect(r.contenders.map((c) => c.dWin)).toEqual([...r.contenders.map((c) => c.dWin)].sort((a, b) => b - a));
    expect(r.contenders.length).toBeLessThanOrEqual(cfg.contenders);
  }, 60000);

  it('keeps every plan it makes rideable, within what it may change', () => {
    // Sprint plans are off unless asked for (TASK-30: launch and lead-out change no places in real races).
    expect(SEARCH_DEFAULTS.sprint).toBe(false);
    const s = spaceOf(course, riders, 'home', { ...cfg, riders: [1], maxAttacks: 2, orders: true, sprint: false });
    const rnd = mulberry32(3);
    let a = randomPlan(s, rnd), b = randomPlan(s, rnd);
    for (let k = 0; k < 300; k++) {
      const c = k % 2 ? mutate(s, a, rnd, 2) : cross(s, a, b, rnd);
      expect(() => compile(c, riders, course.lengthM)).not.toThrow();
      const attacks = c.moves.filter((m) => m.type === 'attack');
      expect(attacks.length).toBeLessThanOrEqual(2);
      expect(c.moves.some((m) => m.type === 'sprint')).toBe(false);
      for (const m of c.moves) {
        if (m.type === 'attack') expect([...m.riders, ...(m.followers ?? [])].every((id) => id === 1)).toBe(true);
        if (m.type === 'orders') expect(m.orders.every((o) => o.rider === 1)).toBe(true);
      }
      [a, b] = [b, c];
    }
  });

  it('counts runs in vELO order as no plan rode them, without riding them', () => {
    const base = scoreRange(course, riders, bs, { plan: null, rivals: null, side: 'home', spread: 0.04, seed: 1, k0: 0, k1: 10 });
    const plan = (s: SearchConfig) => randomPlan(spaceOf(course, riders, 'home', s), mulberry32(1));
    const velo = new Uint8Array(10).fill(1);
    const r = scoreRange(course, riders, bs, { plan: plan(cfg), rivals: null, side: 'home', spread: 0.04, seed: 1, k0: 0, k1: 10, base: base.out, velo });
    expect([...r.out]).toEqual([...base.out]);
    expect(r.rode).toBe(0);
  });

  it('in the worker gives what it gives here, helpers or not; a stop rides the contenders, a cancel gives nothing', async () => {
    const sim = new SimClient(() => inThread(2));
    sim.race(course, riders, bs);
    const gens: GenReport[] = [];
    const checks: number[] = [];
    const p = sim.search(none, cfg, (g) => { gens.push(g); if (g.gen === 2) sim.stopSearch(); }, (d) => checks.push(d));
    const r = (await p)!.result;
    expect(gens.map((g) => g.gen)).toEqual([0, 1, 2]);
    expect(r.gens).toBe(2);
    expect(checks.at(-1)).toBe(cfg.checkRuns * (r.contenders.length + 1));
    const local = (await search(cfg, spaceOf(course, riders, 'home', cfg), none, { ride: localRider(course, riders, bs), stopped: () => gensL >= 2, onGen: (g) => { gensL = g.gen; } }))!;
    expect(r.contenders).toEqual(local.contenders);
    const q = sim.search(none, cfg);
    sim.cancel();
    expect(await q).toBeNull();
    sim.dispose();
  }, 60000);
});
let gensL = 0;

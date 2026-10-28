import { describe, expect, it } from 'vitest';
import { baseline } from '../src/kernel/plan/baseline';
import { typicalBehaviour } from '../src/kernel/plan/behaviour';
import { stretches } from '../src/kernel/plan/course';
import { runPlan, type Plan } from '../src/kernel/plan/plan';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';
import { inThread, SimClient } from '../src/features/plan/simClient';
import { liveRange, type LiveJob } from '../src/kernel/plan/live';
import type { Start } from '../src/kernel/plan/racing';

const rider = (id: number, side: 'home' | 'away', cp = 3.6): SimRider => ({
  id, name: `R${id}`, side, weightKg: 75, cp: cp * 75, wPrime: 15000, p5: 900, p15: 700, cda: CDA_75, from: 'bests', noData: false,
});
const course = stretches([[6000, 0], [700, 0.04], [2000, 0]]);
const riders = [rider(1, 'home', 3.85), rider(2, 'away', 3.7), rider(3, 'home'), rider(4, 'away', 3.7)];
const bs = riders.map((r) => typicalBehaviour(r.id));
const attack = (fromM: number): Plan => ({ side: 'home', focus: 1, moves: [{ type: 'attack', riders: [1], fromM, intensity: { cp: 1.9 }, shape: 'steady', until: { m: 6700 } }] });

describe('plan: the sim off the page', () => {
  it('gives what the sim on the page gives, with progress on the way', async () => {
    const sim = new SimClient(inThread);
    sim.race(course, riders, bs);
    const seen: number[] = [];
    const b = await sim.baseline(60, 0.04, 1, (done) => seen.push(done));
    expect(b!.result).toEqual(baseline(course, riders, 60, 0.04, 1, bs));
    expect(seen).toEqual([20, 40]);
    const p = await sim.plan(attack(6000), 60, 0.04);
    expect(p!.result).toEqual(runPlan(course, riders, bs, attack(6000), 60, 0.04));
    sim.dispose();
  });

  it('keeps the baseline runs while the plan is edited, and drops them for another race', async () => {
    const sim = new SimClient(inThread);
    sim.race(course, riders, bs);
    expect((await sim.plan(attack(6000), 40, 0.04))!.reused).toBe(false);
    // Same key point (the top), another launch: the baseline half is reused, and gives the same.
    const again = await sim.plan(attack(6200), 40, 0.04);
    expect(again!.reused).toBe(true);
    expect(again!.result).toEqual(runPlan(course, riders, bs, attack(6200), 40, 0.04));
    sim.race(course, riders.map((r) => ({ ...r, cp: r.cp * 1.01 })), bs);
    expect((await sim.plan(attack(6200), 40, 0.04))!.reused).toBe(false);
    sim.dispose();
  });

  it('a newer request, or a cancel, stops the one running', async () => {
    const sim = new SimClient(inThread);
    sim.race(course, riders, bs);
    const progress: number[] = [];
    const first = sim.plan(attack(6000), 200, 0.04, 1, (d) => progress.push(d));
    const second = sim.plan(attack(6100), 40, 0.04);
    expect(await first).toBeNull();
    expect((await second)!.result.runs).toBe(40);
    // The first got through one step at most.
    expect(progress.length).toBeLessThanOrEqual(1);
    const third = sim.baseline(200, 0.04);
    sim.cancel();
    expect(await third).toBeNull();
    sim.dispose();
  });

  it('shared out to helpers, gives the same, run for run; a newer request still stops the one running', async () => {
    const sim = new SimClient(() => inThread(3));
    sim.race(course, riders, bs);
    const seen: number[] = [];
    const b = await sim.baseline(60, 0.04, 1, (done) => seen.push(done));
    expect(b!.result).toEqual(baseline(course, riders, 60, 0.04, 1, bs));
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.every((d) => d < 60)).toBe(true);
    const first = sim.plan(attack(6000), 200, 0.04);
    const p = sim.plan(attack(6000), 70, 0.04);
    expect(await first).toBeNull();
    expect((await p)!.result).toEqual(runPlan(course, riders, bs, attack(6000), 70, 0.04));
    const again = await sim.plan(attack(6200), 70, 0.04);
    expect(again!.reused).toBe(true);
    expect(again!.result).toEqual(runPlan(course, riders, bs, attack(6200), 70, 0.04));
    await expect(sim.plan({ side: 'home', moves: [{ type: 'sprint', sprinter: 99, leadOut: [], launchM: 250 }] }, 20, 0.04)).rejects.toThrow(/99/);
    sim.dispose();
  });

  it('reports a plan it can\'t ride', async () => {
    const sim = new SimClient(inThread);
    sim.race(course, riders, bs);
    await expect(sim.plan({ side: 'home', moves: [{ type: 'sprint', sprinter: 99, leadOut: [], launchM: 250 }] }, 20, 0.04)).rejects.toThrow(/99/);
    sim.dispose();
  });

  it('rides a race on from where it stood, shared out or not, run for run; a forced attack pairs with the same draws', async () => {
    // Km 5: rider 1 alone 40 m up the road with half their W′ left, the rest together.
    const at: Start = { t: 500, groups: [{ pos: 5040, v: 11, members: [0] }, { pos: 5000, v: 11, members: [1, 2, 3] }], wbal: Float64Array.from([0.5, 1, 1, 1]), finish: new Float64Array(4).fill(NaN) };
    const jobs: LiveJob[] = [
      { start: 0, plan: null },
      { start: 0, plan: { side: 'home', attacks: [{ riders: [2], with: [], fromM: 5000, power: [1.8 * riders[2].cp], ramp: false, untilM: null, durS: 30 }], orders: riders.map(() => null), sprint: null, key: 0 } },
    ];
    const want = liveRange(course, riders, bs, [at], jobs, 30, 0.04, 1, 0, 60);
    for (const helpers of [0, 3]) {
      const sim = new SimClient(() => inThread(helpers));
      sim.race(course, riders, bs);
      const got = await sim.live([at], jobs, 30, 0.04);
      expect(Array.from(got!.result)).toEqual(Array.from(want));
      sim.dispose();
    }
    // Every run is a whole race from there: 10 + 9 + 8 + 7 points.
    for (let u = 0; u < 60; u++) {
      expect(want[6 * u] + want[6 * u + 1]).toBe(34);
      // And the riders' own, adding up to their team's.
      expect(want[6 * u + 2] + want[6 * u + 4]).toBe(want[6 * u]);
    }
  });
});


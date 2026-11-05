import { describe, expect, it } from 'vitest';
import { typicalBehaviour } from '../src/kernel/plan/behaviour';
import { stretches } from '../src/kernel/plan/course';
import { masterOf } from '../src/kernel/plan/baseline';
import { compile, type Plan } from '../src/kernel/plan/plan';
import { drawRun, raceRun } from '../src/kernel/plan/racing';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';

// The search's light runs (TASK-31): no checkpoints recorded, the same race to the line.
const rider = (id: number, side: 'home' | 'away', cp: number, p15: number): SimRider => ({
  id, name: `R${id}`, side, weightKg: 75, cp: cp * 75, wPrime: 15000, p5: 900, p15, cda: CDA_75, from: 'bests', noData: false,
});
const course = { ...stretches([[6000, 0], [700, 0.05], [2000, 0]]), climbs: [{ fromM: 6000, toM: 6700 }] };
const riders = [rider(1, 'home', 3.9, 600), rider(2, 'away', 3.7, 800), rider(3, 'home', 3.5, 700), rider(4, 'away', 3.7, 750), rider(5, 'home', 3.6, 720), rider(6, 'away', 3.4, 690)];
const bs = riders.map((r) => typicalBehaviour(r.id));
const plan: Plan = { side: 'home', moves: [{ type: 'attack', riders: [1], fromM: 6000, intensity: { cp: 1.4 }, shape: 'steady', until: { m: 6700 }, followers: [3] }] };

describe('plan: light runs', () => {
  it('finish as the full runs do, with and without a plan, recording no checkpoints', () => {
    for (const p of [null, compile(plan, riders, course.lengthM)]) {
      const m1 = masterOf(riders, 3), m2 = masterOf(riders, 3);
      for (let k = 0; k < 30; k++) {
        const full = raceRun(course, drawRun(course, riders, bs, 0.04, m1), bs, p, null);
        const light = raceRun(course, drawRun(course, riders, bs, 0.04, m2), bs, p, null, null, undefined, true);
        expect([...light.finish]).toEqual([...full.finish]);
        expect(light.velo).toBe(full.velo);
        expect(light.rec.cross).toEqual([]);
        expect(full.rec.cross.length).toBeGreaterThan(0);
      }
    }
  });
});

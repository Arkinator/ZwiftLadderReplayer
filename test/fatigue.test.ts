import { afterEach, describe, expect, it } from 'vitest';
import { stretches } from '../src/kernel/plan/course';
import { capacity, cpNow, rideTo, startRace, type Policy } from '../src/kernel/plan/engine';
import { setSimOptions, simOptions } from '../src/kernel/plan/options';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';

const rider = (id: number): SimRider => ({ id, name: `R${id}`, side: 'home', weightKg: 75, cp: 300, wPrime: 20000, p5: 1000, p15: 800, cda: CDA_75, from: 'bests', noData: false });
/** Rider 0 rides hard (W′ down and back), rider 1 easy, each alone. */
const ride = () => {
  const race = startRace(stretches([[30000, 0]]), [rider(0), rider(1)]);
  race.groups = [{ pos: 0, v: 10, members: [0] }, { pos: 0, v: 10, members: [1] }];
  const policy: Policy = (r, i) => ({ power: i === 0 ? (Math.floor(r.t / 60) % 2 ? 250 : 400) : 250, hold: Infinity });
  return rideTo(race, policy, 20000, 1200);
};
const before = simOptions();
afterEach(() => setSimOptions(before));

describe('fatigue (TASK-29)', () => {
  it('off: CP stays as scouted, the work above CP is counted', () => {
    setSimOptions({ ...before, fatigue: undefined });
    const race = ride();
    expect(race.spent[0]).toBeGreaterThan(40000);
    expect(race.spent[1]).toBe(0);
    expect(cpNow(race, 0)).toBe(300);
  });

  it('on: the rider who worked has a lower CP and less to give, down to the floor', () => {
    setSimOptions({ ...before, fatigue: { k: 0.04 } });
    const race = ride();
    expect(cpNow(race, 0)).toBeCloseTo(300 * Math.max(0.8, 1 - (0.04 * race.spent[0]) / 20000), 6);
    expect(cpNow(race, 0)).toBeLessThan(295);
    expect(cpNow(race, 1)).toBe(300);
    race.wbal[0] = 0; race.wbal[1] = 0;
    expect(capacity(race, 0)).toBeLessThan(capacity(race, 1));
    setSimOptions({ ...before, fatigue: { k: 10, floor: 0.9 } });
    expect(cpNow(race, 0)).toBeCloseTo(270, 6);
  });
});

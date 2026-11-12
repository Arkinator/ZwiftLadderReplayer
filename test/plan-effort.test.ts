import { describe, expect, it } from 'vitest';
import { stretches } from '../src/kernel/plan/course';
import { newNoise, rideTo, startRace, WORK, type Policy } from '../src/kernel/plan/engine';
import { CLIMB_K, climbFactors } from '../src/kernel/plan/effort';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';

// TASK-67 (doc-6): the effort model. Power varies second to second around what the race costs (the same mean, more
// W′ spent), the stronger riders of a group do more of its work, and listed climbs are ridden by their duration.

const rider = (id: number, cpWkg = 4): SimRider => ({ id, name: `R${id}`, side: 'home', weightKg: 75, cp: cpWkg * 75, wPrime: 20000, p5: 1000, p15: 800, cda: CDA_75, from: 'bests', noData: false });

/** Four riders in one group on the flat at 0.85 × CP, `noisy` or not, for 20 min: their mean power and W′ left (shares). */
const ride = (noisy: boolean) => {
  const rs = [0, 1, 2, 3].map((i) => rider(i));
  const race = startRace(stretches([[40000, 0]]), rs);
  if (noisy) race.noise = newNoise(7, rs.length);
  let sum = 0, n = 0;
  const policy: Policy = (r, i) => ({ power: 0.85 * r.riders[i].cp, hold: Infinity });
  while (race.t < 1200) { rideTo(race, policy, 40000, race.t + 1); for (let i = 0; i < 4; i++) { sum += race.power[i]; n++; } }
  return { p: sum / n / rs[0].cp, w: [...race.wbal].map((w, i) => w / rs[i].wPrime) };
};

describe('effort model (TASK-67)', () => {
  it('second-to-second power: the same mean, W′ spent where smooth power spends none', () => {
    const smooth = ride(false), noisy = ride(true);
    expect(noisy.p).toBeCloseTo(smooth.p, 1);
    smooth.w.forEach((w) => expect(w).toBeCloseTo(1, 6));
    noisy.w.forEach((w) => expect(w).toBeLessThan(0.97));
    // The same draw in a plan and its baseline: the noise is a function of the seed, rider and second only.
    expect(ride(true).w).toEqual(noisy.w);
  });

  it('a group\'s work falls to the stronger', () => {
    expect(WORK).toBeGreaterThan(0);
    const rs = [rider(0, 4.5), rider(1, 3.5)];
    const race = startRace(stretches([[20000, 0]]), rs);
    const policy: Policy = () => ({ power: 250, hold: Infinity });
    let a = 0, b = 0;
    while (race.t < 300) { rideTo(race, policy, 20000, race.t + 1); a += race.power[0]; b += race.power[1]; }
    expect(race.groups).toHaveLength(1);
    expect(a).toBeGreaterThan(b * 1.03);
  });

  it('listed climbs are ridden by their duration: short ones harder, long ones easier, the finale\'s by its own', () => {
    const course = { ...stretches([[3000, 0], [200, 0.06], [3000, 0], [3000, 0.05], [3000, 0], [250, 0.06], [400, 0]]), climbs: [{ fromM: 3000, toM: 3200 }, { fromM: 6200, toM: 9200 }, { fromM: 12200, toM: 12450 }] };
    const { k, s } = climbFactors(course, [0, 1, 2, 3, 4, 5].map((i) => rider(i)));
    expect(s[0]).toBeLessThan(60);
    expect(s[1]).toBeGreaterThan(180);
    expect([...k]).toEqual([CLIMB_K.main[0], CLIMB_K.main[2], CLIMB_K.fin[0]]);
    expect(k[0]).toBeGreaterThan(k[1]);
  });
});

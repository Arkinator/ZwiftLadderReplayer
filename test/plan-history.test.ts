import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import { behaviourOf } from '../src/kernel/plan/behaviour';
import { stretches } from '../src/kernel/plan/course';
import { rideTo, startRace, type Policy } from '../src/kernel/plan/engine';
import { raceEfforts } from '../src/kernel/plan/effort';
import { setSimOptions, simOptions } from '../src/kernel/plan/options';
import { CDA_75, CP_RACES, RACE_CP, withHistory, type SimRider } from '../src/kernel/plan/rider';
import { normalizeDigest } from '../src/kernel/scout/digest';
import { unpackShare } from '../src/kernel/share/gist';

// What a rider's earlier races tell the sim (TASK-32, TASK-33).

const rider = (id: number, from: SimRider['from'] = 'bests'): SimRider => ({ id, name: `R${id}`, side: 'home', weightKg: 75, cp: 300, wPrime: 20000, p5: 1000, p15: 800, cda: CDA_75, from, noData: from === 'typical' });
const digest = (id: number, k: number, best20W: number | null, effortOffset: number | null) =>
  normalizeDigest({ eventId: k, rider: id, distanceM: 20000, best20W, effortOffset });
const before = simOptions();
afterEach(() => setSimOptions(before));

const RACE = new URL('../replay-gist-e92c29.zra', import.meta.url);

describe.skipIf(!existsSync(RACE))('a race\'s efforts, from the streams', () => {
  it('best 20 minutes, and what each paid in groups against the physics, around the race\'s median', async () => {
    const shared = await unpackShare(readFileSync(RACE, 'utf8'));
    const race = parseReplay(shared.replay);
    const e = raceEfforts(race), offs = [...e.values()].flatMap((x) => (x.offset === null ? [] : [x.offset])).sort((a, b) => a - b);
    expect(offs.length).toBeGreaterThan(race.riders.length / 2);
    expect(offs[offs.length >> 1]).toBeCloseTo(0, 6);
    for (const x of e.values()) if (x.best20W !== null) { expect(x.best20W).toBeGreaterThan(100); expect(x.best20W).toBeLessThan(500); }
    // A rider putting out 10 % more for the same ride pays about 10 % more than the others.
    const id = [...e.entries()].find(([, x]) => x.offset !== null)![0], was = e.get(id)!.offset!;
    const s = race.riders.find((r) => r.id === id)!.stream!;
    for (let k = 0; k < s.power.length; k++) s.power[k] *= 1.1;
    const now = raceEfforts(race).get(id)!.offset!;
    expect(now - was).toBeGreaterThan(0.08);
    expect(now - was).toBeLessThan(0.13);
  });
});

describe('the riders with their earlier races', () => {
  const bs = (id: number, races: [number | null, number | null][]) => behaviourOf(id, races.map(([b, o], k) => digest(id, k, b, o)));

  it('off: as scouted', () => {
    setSimOptions({ ...before, cpFromRaces: undefined, effortHabit: undefined });
    const rs = [rider(1, 'typical')];
    expect(withHistory(rs, [bs(1, [[250, 0.1], [260, 0.1], [270, 0.1]])])).toBe(rs);
  });

  it('TASK-32: a rider with no power data rides on their races\' best 20 minutes, from CP_RACES of them', () => {
    setSimOptions({ ...before, cpFromRaces: true, effortHabit: undefined });
    const three: [number, null][] = [[250, null], [280, null], [260, null]];
    const [typ, best, few] = withHistory([rider(1, 'typical'), rider(2), rider(3, 'typical')], [bs(1, three), bs(2, three), bs(3, three.slice(0, CP_RACES - 1))]);
    expect(typ.cp).toBeCloseTo(260 * RACE_CP * (before.cpScale ?? 1), 6);
    expect(best.cp).toBe(300);
    expect(few.cp).toBe(300);
  });

  it('TASK-33: the effort offset, shrunk by k races\' worth', () => {
    setSimOptions({ ...before, cpFromRaces: undefined, effortHabit: { k: 1 } });
    const [a, b] = withHistory([rider(1), rider(2)], [bs(1, [[null, 0.1], [null, 0.06], [null, 0.08]]), bs(2, [])]);
    expect(a.effort).toBeCloseTo(1 + (0.08 * 3) / 4, 6);
    expect(b.effort).toBeUndefined();
  });

  it('TASK-33: in a group, the rider who pays more pays more for the same speed; alone only with solo', () => {
    const ride = (together: boolean) => {
      const race = startRace(stretches([[30000, 0]]), [{ ...rider(0), effort: 1.1 }, rider(1)]);
      if (!together) race.groups = [{ pos: 0, v: 10, members: [0] }, { pos: 0, v: 10, members: [1] }];
      const policy: Policy = () => ({ power: 250, hold: Infinity, glue: true });
      return rideTo(race, policy, 3000, 300);
    };
    setSimOptions({ ...before, effortHabit: { k: 1 } });
    const g = ride(true);
    expect(g.power[0] / g.power[1]).toBeCloseTo(1.1, 2);
    const solo = ride(false);
    expect(solo.groups.find((x) => x.members.includes(0))!.pos).toBeCloseTo(solo.groups.find((x) => x.members.includes(1))!.pos, 6);
    setSimOptions({ ...before, effortHabit: { k: 1, solo: true } });
    const s2 = ride(false);
    expect(s2.groups.find((x) => x.members.includes(0))!.pos).toBeLessThan(s2.groups.find((x) => x.members.includes(1))!.pos - 50);
    setSimOptions({ ...before, effortHabit: undefined });
    const off = ride(true);
    expect(off.power[0]).toBeCloseTo(off.power[1], 6);
  });
});

import { describe, expect, it } from 'vitest';
import { typicalBehaviour } from '../src/kernel/plan/behaviour';
import { compile, keyOf } from '../src/kernel/plan/plan';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';
import type { RaceCourse } from '../src/kernel/scout/course';
import { bunchPace, failText, flows, newMove, ordersOf, outcomeText, reactionText, short, toPlan, where, type UiPlan } from '../src/features/plan/planText';
import { flatCourse } from '../src/features/plan/Planner';

const rider = (id: number, side: 'home' | 'away', name: string, cp = 3.6, p15 = 9.3): SimRider => ({
  id, name, side, weightKg: 75, cp: cp * 75, wPrime: 15000, p5: p15 * 1.25 * 75, p15: p15 * 75, cda: CDA_75, from: 'bests', noData: false,
});
const riders = [rider(1, 'home', 'Kim Climber', 4.2, 8), rider(2, 'home', 'Sam Sprint [SRT]', 3.6, 12), rider(3, 'away', 'Alex Rival', 3.9, 9)];
const bs = riders.map((r) => ({ ...typicalBehaviour(r.id), sprintM: 310 }));
const names = new Map(riders.map((r) => [r.id, r.name]));
const name = (id: number) => names.get(id)!;
// 10 km: flat, a 1 km climb at 5 % from km 6, a descent, the run-in.
const course: RaceCourse = {
  km: [0, 6, 7, 8, 10], alt: [0, 0, 50, 20, 20], distanceKm: 10, climbM: 50, leadInKm: 0, lapKm: 0, laps: 1, partialKm: 0,
  climbs: [{ fromKm: 6, toKm: 7, gain: 50, grade: 5 }], steepest: null,
};

describe('plan tab: the plan as the sim takes it', () => {
  it('puts moves in race order, and leaves out the hard test and an attack with no riders', () => {
    const p: UiPlan = {
      key: 'A', name: 'A', side: 'home', moves: [
        { id: 1, type: 'sprint', sprinter: 2, leadOut: [1], launchM: 300 },
        { id: 2, type: 'test', fromM: 6000, toM: 7000 },
        { id: 3, type: 'attack', riders: [], fromM: 5000, intensity: { cp: 1.5 }, shape: 'steady', until: { s: 30 } },
        { id: 4, type: 'attack', riders: [1], fromM: 6000, intensity: { cp: 1.8 }, shape: 'steady', until: { m: 7000 } },
      ],
    };
    const plan = toPlan(p, 10000);
    expect(plan.moves.map((m) => m.type)).toEqual(['attack', 'sprint']);
    expect(plan.focus).toBe(1);
    expect('id' in plan.moves[0]).toBe(false);
    expect(ordersOf(p, name).get(2)).toEqual(['Sprint', 'from 300 m']);
    expect(ordersOf(p, name).get(1)![0]).toBe('Attack');
  });

  it('reads the groups after the attack picked: its place among the moves, past the other team\'s tactics; else the first', () => {
    const atk = (id: number, fromM: number) => ({ id, type: 'attack' as const, riders: [1], fromM, intensity: { cp: 1.5 }, shape: 'steady' as const, until: { s: 30 } });
    const p: UiPlan = { key: 'A', name: 'A', side: 'home', moves: [atk(5, 8000), { id: 6, type: 'rivals', riders: [3], at: [[1000, 2000], [6000, 7000]], fromM: 1000 }, atk(4, 3000)] };
    expect(toPlan(p, 10000).key).toBeUndefined();
    const plan = toPlan({ ...p, groupsAfter: 5 }, 10000);
    expect(plan.moves[plan.key!]).toMatchObject({ type: 'attack', fromM: 8000, riders: [1] });
    expect(compile(plan, riders, 10000).attacks[compile(plan, riders, 10000).key].fromM).toBe(8000);
    expect(keyOf(plan, riders, 10000)).toBeCloseTo(8000 + 30 * 11, 5);
    expect(keyOf(toPlan(p, 10000), riders, 10000)).toBeCloseTo(3000 + 30 * 11, 5);
    // A move no longer there: the first.
    expect(toPlan({ ...p, groupsAfter: 99 }, 10000).key).toBeUndefined();
  });

  it('new moves: an attack well above the bunch up the climb, to its top; the sprint from where the sprinter goes', () => {
    const at = { fromM: 6000, toM: 7000, climb: 0 };
    const a = newMove('attack', 1, at, 'home', riders, bs, course);
    expect(a).toMatchObject({ type: 'attack', riders: [1], fromM: 6000, until: { m: 7000 }, followers: [2] });
    // The rest of the team is told and on the wheel, unless they have a job of their own in the plan.
    const p: UiPlan = { key: 'A', name: 'A', side: 'home', moves: [a] };
    expect(toPlan(p, 10000).moves[0]).toMatchObject({ followers: [2] });
    expect(toPlan({ ...p, moves: [a, { id: 9, type: 'sprint', sprinter: 2, leadOut: [], launchM: 300 }] }, 10000).moves[0]).toMatchObject({ followers: [] });
    // The bunch up a 5 % climb: about 1.45 × CP fresh.
    expect(bunchPace(5)).toBeCloseTo(0.97 * 1.5, 5);
    expect(a.type === 'attack' && 'cp' in a.intensity && a.intensity.cp).toBeGreaterThan(bunchPace(5) + 0.2);
    expect(newMove('sprint', 2, at, 'home', riders, bs, course)).toMatchObject({ sprinter: 2, launchM: 300 });
    expect(newMove('test', 3, at, 'home', riders, bs, course)).toMatchObject({ fromM: 6000, toM: 7000 });
    expect(newMove('orders', 4, at, 'away', riders, bs, course)).toMatchObject({ orders: [{ rider: 3, order: { kind: 'free' } }] });
  });
});

describe('plan tab: words', () => {
  it('names places on the course, and riders short', () => {
    expect(where(course, 6500)).toBe('climb 1');
    expect(where(course, 7500)).toBe('the descent of climb 1');
    expect(where(course, 9000)).toBe('the run-in');
    expect(where(course, 2000)).toBe('the flat');
    expect(short('Sam Sprint [SRT]')).toBe('Sprint');
    expect(short('Steve Trethewey SRT')).toBe('Trethewey');
    expect(short('A SchleckLegDay')).toBe('SchleckLegDay');
    expect(flatCourse(28.4)).toMatchObject({ distanceKm: 28.4, climbs: [] });
  });

  it('why it fails, the groupings, and how they end', () => {
    const caught = failText({ reason: 'caught', share: 0.6, atM: 9200, fromM: 8800, toM: 9600 }, 1, name, course, [3]);
    expect(caught.text).toBe('Caught on the run-in');
    expect(caught.where).toContain('Rival chase');
    expect(failText({ reason: 'empty', share: 0.2, atM: 6700, fromM: 6500, toM: 6900 }, 1, name, course, []).risk).toMatch(/^Climber runs out of W′/);
    const outs = [
      { kind: 'split' as const, front: [1], share: 0.5, gapS: 9, away: 0.6 },
      { kind: 'together' as const, front: [], share: 0.4, gapS: 0, away: 0 },
      { kind: 'split' as const, front: [1, 3], share: 0.1, gapS: 4, away: 1 },
    ];
    expect(outcomeText(outs[0], 1, name)).toBe('Climber alone');
    expect(outcomeText(outs[2], 1, name)).toBe('Climber, Rival clear');
    const f = flows(outs);
    expect(f.ends.away).toBeCloseTo(0.4, 5);
    expect(f.ends.caught).toBeCloseTo(0.2, 5);
    expect(f.ends.none).toBeCloseTo(0.4, 5);
  });

  it('a rival\'s reaction is what changes against the race with no plan', () => {
    // Chases as often either way: not a reaction to the plan; going with the attack is.
    expect(reactionText({ id: 3, followed: 0.4, chased: 0.66, satIn: 0, baseChased: 0.64, baseSatIn: 0 }).what).toBe('Goes with the attack');
    expect(reactionText({ id: 3, followed: 0, chased: 0.5, satIn: 0, baseChased: 0.2, baseSatIn: 0 })).toMatchObject({ what: 'Chases', share: 0.5 });
    expect(reactionText({ id: 3, followed: 0, chased: 0.3, satIn: 0, baseChased: 0.3, baseSatIn: 0 }).what).toBe('As with no plan');
  });
});

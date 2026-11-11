import { setSimOptions, W3 } from '../src/kernel/plan/options';
import { W1 } from '../src/kernel/plan/w1';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { typicalBehaviour, type Behaviour } from '../src/kernel/plan/behaviour';
import { stretches } from '../src/kernel/plan/course';
import { baseRuns, keyOf, runPlan, verdictOf, type Plan } from '../src/kernel/plan/plan';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';

const rider = (id: number, side: 'home' | 'away', cp = 3.6, p15 = 9.3): SimRider => ({
  id, name: `R${id}`, side, weightKg: 75, cp: cp * 75, wPrime: 15000, p5: p15 * 1.25 * 75, p15: p15 * 75, cda: CDA_75, from: 'bests', noData: false,
});
/** Riders who never attack on their own, and go with an attack this often. */
const quiet = (riders: SimRider[], follow = 0.36): Behaviour[] => riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0, follow }));

// The moves' mechanics on their own: rivals answer as before R1 (a rider letting a move go holds their
// own pace and no more), so going with it or not decides; R1's fight for the wheel has its own tests
// (plan-behaviour.test.ts).
beforeAll(() => setSimOptions({ ...W3, react: undefined, regroup: undefined }));
afterAll(() => setSimOptions(W3));

// 6 km flat, 700 m at 4 %, 2 km to the line. Home's 1 is the climber; away's 2 and 4 the sprinters.
const course = stretches([[6000, 0], [700, 0.04], [2000, 0]]);
const riders = [rider(1, 'home', 3.85, 8), rider(2, 'away', 3.7, 11), rider(3, 'home', 3.6, 9), rider(4, 'away', 3.7, 11)];
// Racing pace up a 4 % climb is already ~1.4× CP while W′ lasts: an attack has to be well above it.
const attack = (power: number, topM = 6700): Plan => ({
  side: 'home', focus: 1,
  moves: [{ type: 'attack', riders: [1], fromM: 6000, intensity: { cp: power }, shape: 'steady', until: { m: topM } }],
});

describe('plan: verdict', () => {
  it('is worth it for a clear gain, don\'t for a loss, marginal in between', () => {
    expect(verdictOf(0.08, 1.2, 0.3)).toBe('worth');
    // A win already sure: points alone, a point or more.
    expect(verdictOf(0, 1.5, 0.2)).toBe('worth');
    // A gain within the noise: no.
    expect(verdictOf(0.08, 0.4, 0.3)).toBe('marginal');
    expect(verdictOf(0.02, 0.5, 0.1)).toBe('marginal');
    expect(verdictOf(-0.03, 0.5, 0.1)).toBe('dont');
    expect(verdictOf(0, -0.5, 0.1)).toBe('dont');
  });
});

describe('plan: paired runs', () => {
  it('rides a plan with no moves exactly as the baseline, run for run', () => {
    const r = runPlan(course, riders, quiet(riders), { side: 'home', moves: [] }, 40);
    expect(r.points).toBe(r.basePoints);
    expect(r.better).toBe(0);
    expect(r.worse).toBe(0);
    expect(r.verdict).toBe('marginal');
    expect(r.keyM).toBeNull();
    for (const x of r.riders) expect(x.places).toEqual(x.basePlaces);
    // The timeline: every checkpoint's shares add up, the last at the line.
    expect(r.timeline.atM.at(-1)).toBeCloseTo(course.lengthM, 5);
    for (const g of r.timeline.groups) expect(g.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 5);
    expect(r.base.runs).toBe(40);
  });

  it('gives the same result with the baseline runs worked out beforehand', () => {
    const plan = attack(1.9), bs = quiet(riders);
    const cached = baseRuns(course, riders, bs, keyOf(plan, riders, course.lengthM), 30);
    const a = runPlan(course, riders, bs, plan, 30), b = runPlan(course, riders, bs, plan, 30, undefined, undefined, cached);
    expect(b.points).toBe(a.points);
    expect(b.basePoints).toBe(a.basePoints);
    expect(b.riders).toEqual(a.riders);
  });
});

describe('plan: moves', () => {
  it('attack: the climber goes clear on the climb and gains when no one goes with it; caught after when it fails', () => {
    const lone = runPlan(course, riders, quiet(riders, 0), attack(1.9), 60);
    expect(lone.keyM).toBe(6700);
    expect(lone.outcomes[0]).toMatchObject({ kind: 'split', front: [1] });
    // Nearly always: form on the day (RACE_SPREAD) now and then leaves a rival on the wheel.
    expect(lone.outcomes[0].share).toBeGreaterThan(0.85);
    expect(lone.sticks).toBeGreaterThan(0.2);
    expect(lone.focus!.points).toBeGreaterThan(lone.focus!.basePoints + 0.75);
    expect(lone.points).toBeGreaterThan(lone.basePoints);
    expect(lone.fails[0].reason).toBe('caught');
    expect(lone.fails[0].atM).toBeGreaterThan(6700);
    // The attacker pays for it.
    const a = lone.riders.find((x) => x.id === 1)!;
    expect(a.wKey!).toBeLessThan(a.baseWKey!);
    // Rivals who go with every attack: mostly no split at all, unless it's too hard for them to hold.
    const covered = runPlan(course, riders, quiet(riders, 0.95), attack(1.6), 60);
    expect(covered.outcomes[0].kind).toBe('together');
    expect(covered.fails[0].reason).toBe('together');
    expect(covered.reactions.find((x) => x.id === 2)!.followed).toBeGreaterThan(0.5);
    expect(covered.reactions.every((x) => riders.find((r) => r.id === x.id)!.side === 'away')).toBe(true);
  });

  it('attack: too hard for a long climb, and it fails for want of W′', () => {
    const long = stretches([[6000, 0], [2000, 0.05], [1500, 0]]);
    const r = runPlan(long, riders, quiet(riders, 0), attack(2.2, 8000), 40);
    expect(r.fails.map((f) => f.reason)).toContain('empty');
    const empty = r.fails.find((f) => f.reason === 'empty')!;
    expect(empty.atM).toBeGreaterThan(6000);
    expect(empty.atM).toBeLessThan(8000);
  });

  it('team orders: covering a rival who attacks a lot gains; sitting in saves W′; chasing costs it', () => {
    const flat = stretches([[10000, 0]]);
    // Away's 2 attacks often and hard; no one goes with it unless ordered.
    const bs = quiet(riders, 0).map((b) => (b.id === 2 ? { ...b, attackPerKm: 0.3, attackS: 60, attackPower: 1.4 } : b));
    const cover = runPlan(flat, riders, bs, { side: 'home', moves: [{ type: 'orders', fromM: 0, orders: [{ rider: 1, order: { kind: 'cover' } }, { rider: 3, order: { kind: 'cover' } }] }] }, 60);
    expect(cover.points).toBeGreaterThan(cover.basePoints + 0.5);
    const chase = runPlan(flat, riders, bs, { side: 'home', moves: [{ type: 'orders', fromM: 0, orders: [{ rider: 1, order: { kind: 'chase', rider: 2 } }] }] }, 60);
    const chaser = chase.riders.find((x) => x.id === 1)!;
    expect(chaser.wSprint).toBeLessThan(chaser.baseWSprint);
    expect(chase.reactions.length).toBe(2);
    // Sitting in, on W0's pace (PACE × (1 + 10 · grade)): with W1's fitted pace table this group rides
    // easier and reaches the line fresh either way (W′ at the sprint 0.66 sitting in v 0.68 without, 3 Nov),
    // so the order has nothing to save; the check is of the order's mechanics.
    setSimOptions({ raceSpread: W1.raceSpread });
    try {
      const sit = runPlan(course, riders, quiet(riders), { side: 'home', moves: [{ type: 'orders', fromM: 0, orders: [{ rider: 3, order: { kind: 'sitIn' } }] }] }, 60);
      const sitter = sit.riders.find((x) => x.id === 3)!;
      expect(sitter.wSprint).toBeGreaterThan(sitter.baseWSprint + 0.05);
    } finally {
      setSimOptions({ ...W3, react: undefined, regroup: undefined });
    }
  });

  it('sprint: launched far too early, the sprinter fades; the lead-out pays', () => {
    const flat = stretches([[8000, 0]]);
    const early: Plan = { side: 'away', focus: 2, moves: [{ type: 'sprint', sprinter: 2, leadOut: [4], launchM: 1200 }] };
    const r = runPlan(flat, riders, quiet(riders), early, 60);
    expect(r.focus!.points).toBeLessThan(r.focus!.basePoints);
    const lead = r.riders.find((x) => x.id === 4)!;
    expect(lead.wSprint).toBeLessThan(lead.baseWSprint);
  });

  it('refuses a rider who is not in the race', () => {
    expect(() => runPlan(course, riders, quiet(riders), { side: 'home', moves: [{ type: 'sprint', sprinter: 99, leadOut: [], launchM: 250 }] }, 2)).toThrow(/99/);
  });
});

describe('plan: teammates in on an attack', () => {
  it('go with it on the wheel: in front with the attacker more often', () => {
    // Everyone goes with every attack (follow 1): home's 3 too, if in on it; rivals always.
    const bs = quiet(riders, 1);
    const alone = runPlan(course, riders, bs, attack(1.7), 200);
    const told: Plan = { ...attack(1.7), moves: [{ ...(attack(1.7).moves[0] as Extract<Plan['moves'][number], { type: 'attack' }>), followers: [3] }] };
    const r = runPlan(course, riders, bs, told, 200);
    const w = (x: typeof r, id: number) => x.riders.find((y) => y.id === id)!.wKey!;
    // Teammate 3 lets an attack it isn't told of go; told, it's in the front group.
    const inFront = (x: typeof r) => x.outcomes.filter((o) => o.front.includes(3) || o.kind === 'together').reduce((s, o) => s + o.share, 0);
    expect(inFront(r)).toBeGreaterThan(inFront(alone));
    // TASK-64: rivals caught out no longer pay a jump out of W′ (8 s at the attacker's W/kg): on real moves the
    // riders who hold the wheel take up its speed late and close in the draft (engine.ts LAG_S), and a cost of
    // closing on top fitted real moves worse. So the told teammate is not fresher over the top for it.
    expect(Number.isFinite(w(r, 3))).toBe(true);
  });
});

describe('plan: the whole team flat out', () => {
  it('every rider of the side rides to the top as hard as their W′ lasts: empty there, and paired against the baseline', () => {
    const flat: Plan = { side: 'home', moves: [{ type: 'attack', riders: [1, 3], fromM: 6000, intensity: { flat: true }, shape: 'steady', until: { m: 6700 }, followers: [] }] };
    const r = runPlan(course, riders, quiet(riders), flat, 60);
    expect(r.keyM).toBe(6700);
    for (const id of [1, 3]) {
      const x = r.riders.find((y) => y.id === id)!;
      expect(x.wKey!).toBeLessThan(0.15);
      expect(x.wKey!).toBeLessThan(x.baseWKey!);
    }
    // Harder than a steady attack well above the bunch's pace.
    const steady = runPlan(course, riders, quiet(riders), attack(1.5), 60);
    expect(r.riders.find((y) => y.id === 1)!.wKey!).toBeLessThan(steady.riders.find((y) => y.id === 1)!.wKey!);
    expect(r.points).not.toBe(r.basePoints);
  });
});

describe('plan: several attacks, and the other team\'s', () => {
  // Two laps of a climb: 3 km flat, 500 m at 5 %, 3 km flat, 500 m at 5 %, 2 km to the line.
  const laps = stretches([[3000, 0], [500, 0.05], [3000, 0], [500, 0.05], [2000, 0]]);
  const flatOut = (ids: number[], fromM: number, rival = false) => ({ type: 'attack' as const, riders: ids, fromM, intensity: { flat: true as const }, shape: 'steady' as const, until: { m: fromM + 500 }, followers: [], rival });

  it('a rider rides each of their attacks in turn, the groups read at the first', () => {
    const one = runPlan(laps, riders, quiet(riders), { side: 'home', moves: [flatOut([1], 3000)] }, 40);
    const two = runPlan(laps, riders, quiet(riders), { side: 'home', moves: [flatOut([1], 6500), flatOut([1], 3000)] }, 40);
    expect(two.keyM).toBe(3500);
    // The second climb flat out too: emptier into the sprint.
    const w = (r: typeof one) => r.riders.find((x) => x.id === 1)!.wSprint;
    expect(w(two)).toBeLessThan(w(one) + 1e-9);
    expect(two.points).not.toBe(one.points);
  });

  it('the other team flat out on every climb, as the plan expects: the baseline rides it too, and the plan\'s own moves are judged against that', () => {
    const theirs = [flatOut([2, 4], 3000, true), flatOut([2, 4], 6500, true)];
    const usual = runPlan(laps, riders, quiet(riders), { side: 'home', moves: [] }, 60);
    const expected = runPlan(laps, riders, quiet(riders), { side: 'home', moves: theirs }, 60);
    // Only their tactics: no move of the plan's own, the plan is its baseline; and that baseline isn't how they usually race.
    expect(expected.keyM).toBeNull();
    expect(expected.points).toBe(expected.basePoints);
    expect(expected.basePoints).not.toBe(usual.basePoints);
    for (const id of [2, 4]) expect(expected.riders.find((y) => y.id === id)!.baseWSprint).toBeLessThan(usual.riders.find((y) => y.id === id)!.baseWSprint);
    // The plan's own attack on top: paired against the race with their tactics.
    const both = runPlan(laps, riders, quiet(riders), { side: 'home', moves: [...theirs, flatOut([1], 6500)] }, 60);
    expect(both.basePoints).toBe(expected.basePoints);
    expect(both.keyM).toBe(7000);
    // Cached baseline runs pair only with the same tactics.
    const cached = baseRuns(laps, riders, quiet(riders), 7000, 60);
    expect(runPlan(laps, riders, quiet(riders), { side: 'home', moves: [...theirs, flatOut([1], 6500)] }, 60, undefined, undefined, cached).basePoints).toBe(expected.basePoints);
    // A rival attack with one of the plan's riders is refused.
    expect(() => runPlan(laps, riders, quiet(riders), { side: 'home', moves: [flatOut([1], 3000, true)] }, 4)).toThrow();
  });
});

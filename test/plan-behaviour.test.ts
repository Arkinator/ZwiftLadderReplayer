import { describe, expect, it } from 'vitest';
import { baseline, masterOf } from '../src/kernel/plan/baseline';
import { drawRun, EASE, MOVE_LEN, NEAR, raceRun } from '../src/kernel/plan/racing';
import { MOVERS, R1, setSimOptions, X5, X4, X1, type SimOptions } from '../src/kernel/plan/options';
import { behaviourOf, behaviours, GUESS_RACES, TYPICAL, typicalBehaviour, withReaction, type Behaviour } from '../src/kernel/plan/behaviour';
import { stretches } from '../src/kernel/plan/course';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';
import { normalizeDigest, type AttackMark, type RaceDigest } from '../src/kernel/scout/digest';

// TASK-67: X5 rides the field's typical moves as retuned (options.ts TYPICAL_67 over behaviour.ts TYPICAL).
const TYP = { ...TYPICAL, ...(X5.typical as Partial<typeof TYPICAL>) };

const attack = (frac: number, gradePct = 0): AttackMark => ({ t: 0, frac, gradePct, durS: 60, avgWkg: null, pctRef: 150, stuck: true, followers: 0 });

/** A 20 km race of rider `id`: two attacks late on a climb, every opponent's attack followed, the sprint from 500 m, 3 gaps closed. */
const race = (id: number, k: number): RaceDigest => normalizeDigest({
  eventId: k, rider: id, distanceM: 20000,
  attacks: [attack(0.7, 5), attack(0.95, 4)],
  oppAttacksSeen: 3, oppAttacksFollowed: 3,
  closes: [0, 1, 2].map((t) => ({ t, frac: 0.5, towed: 0 })),
  sprint: { t: 0, toLineM: 500, peakW: 900, peakWkg: 12, place: 1, groupSize: 3, forWin: true, windM: 500 },
});

const rider = (id: number, side: 'home' | 'away'): SimRider => ({
  id, name: `R${id}`, side, weightKg: 75, cp: 3.6 * 75, wPrime: 15000, p5: 900, p15: 700, cda: CDA_75, from: 'bests', noData: false,
});

describe('plan: how riders race', () => {
  it('gives a rider never scouted the field’s typical racing, guessed', () => {
    const b = behaviourOf(7, []);
    expect(b).toMatchObject({ races: 0, guessed: true });
    for (const key of ['follow', 'sprintM', 'attackPerKm', 'attackS', 'attackPower', 'latencyS'] as const) expect(b[key]).toBeCloseTo(TYP[key], 6);
    expect(b.chase).toBeCloseTo(1, 6);
    expect(b.attackWhere.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 5);
  });

  it('moves from the typical to their own numbers as their races add up', () => {
    const few = behaviourOf(1, [race(1, 1), race(1, 2)]);
    const many = behaviourOf(1, Array.from({ length: 12 }, (_, k) => race(1, k)));
    expect(few.guessed).toBe(true);
    expect(many.guessed).toBe(false);
    expect(GUESS_RACES).toBe(10);
    // Own: 0.1 attacks per km, all opponents' attacks followed, the sprint from 500 m.
    for (const [key, own] of [['attackPerKm', 0.1], ['follow', 1], ['sprintM', 500], ['attackClimb', 1]] as const) {
      expect(Math.abs(many[key] - own)).toBeLessThan(Math.abs(few[key] - own));
      expect(Math.abs(few[key] - own)).toBeLessThan(Math.abs(TYP[key] - own));
    }
    expect(many.chase).toBeGreaterThan(3);
    expect(many.attackWhere[3]).toBeGreaterThan(TYP.attackWhere[3]);
    // Other riders' races don't count.
    expect(behaviourOf(2, [race(1, 1)])).toEqual(typicalBehaviour(2));
  });

  it('scales the rivals’ readiness to follow and chase by the reaction level', () => {
    const b = behaviourOf(1, []);
    expect(withReaction(b, 'passive').follow).toBeCloseTo(b.follow / 2, 5);
    expect(withReaction(b, 'aggressive').chase).toBeCloseTo(1.5, 5);
    expect(withReaction({ ...b, follow: 0.9 }, 'aggressive').follow).toBeLessThan(1);
    const [home, away] = behaviours([{ id: 1, side: 'home' }, { id: 2, side: 'away' }], [], 'passive', 'away');
    expect(home.follow).toBeCloseTo(TYP.follow, 5);
    expect(away.follow).toBeCloseTo(TYP.follow / 2, 5);
  });

  it('races the plan’s team passive (defensive) or aggressive: its attacks and its readiness to follow and chase', () => {
    const team = [{ id: 1, side: 'home' as const }, { id: 2, side: 'away' as const }];
    const [home, away] = behaviours(team, [], 'realistic', 'away', 'passive');
    expect(home.attackPerKm).toBeCloseTo(TYP.attackPerKm / 4, 5);
    expect(home.follow).toBeCloseTo(TYP.follow / 2, 5);
    expect(home.chase).toBeCloseTo(0.5, 5);
    expect(away).toEqual({ ...behaviourOf(2, []), fight: 1 });
    expect(behaviours(team, [], 'realistic', 'away', 'aggressive')[0].attackPerKm).toBeCloseTo(TYP.attackPerKm * 1.5, 5);
    expect(behaviours(team, [], 'realistic', 'away')[0]).toEqual(behaviourOf(1, []));
  });

  it('lets an attack late in a flat race stay away when no one goes with it or chases, and not when they do', () => {
    // Four equals; R0 attacks hard in the last third; the others only differ in their readiness.
    const riders = [rider(0, 'home'), rider(1, 'away'), rider(2, 'away'), rider(3, 'away')];
    const attacker: Behaviour = { ...typicalBehaviour(0), attackPerKm: 0.5, attackWhere: [0, 0, 1, 0], attackS: 60, attackPower: 1.5 };
    const others = (follow: number, chase: number) => [1, 2, 3].map((id) => ({ ...typicalBehaviour(id), attackPerKm: 0, follow, chase }));
    const course = stretches([[12000, 0]]);
    const wins = (follow: number, chase: number) => baseline(course, riders, 60, 0.03, 1, [attacker, ...others(follow, chase)]).riders[0].places[0];
    // As before R1 (letting it go: their own pace, no more), so readiness alone decides.
    setSimOptions({ ...X5, react: undefined, regroup: undefined });
    try {
      const passive = wins(0, 0), keen = wins(0.95, 2);
      expect(passive).toBeGreaterThan(keen + 0.2);
      // Without behaviour no one attacks: the sprint decides, each wins about a quarter.
      expect(baseline(course, riders, 60).riders[0].places[0]).toBeLessThan(passive);
    } finally {
      setSimOptions(X5);
    }
  });

  it('R1: a rider who lets a move go still fights for its wheel, as hard as their team reacts', () => {
    // As the late flat attack above, rivals who never go with it: with R1 it mostly comes back (real
    // moves are clear of the group a minute on in about 6 % of cases); passive rivals fight less for the wheel.
    // X5 as first shipped (R1, no regroup).
    expect(X1.react).toEqual(R1);
    const riders = [rider(0, 'home'), rider(1, 'away'), rider(2, 'away'), rider(3, 'away')];
    const attacker: Behaviour = { ...typicalBehaviour(0), attackPerKm: 0.5, attackWhere: [0, 0, 1, 0], attackS: 60, attackPower: 1.5 };
    const others = (fight: number) => [1, 2, 3].map((id) => ({ ...typicalBehaviour(id), attackPerKm: 0, follow: 0, fight }));
    const course = stretches([[12000, 0]]);
    const wins = (fight: number, o: SimOptions = X1) => {
      setSimOptions(o);
      try { return baseline(course, riders, 60, 0.03, 1, [attacker, ...others(fight)]).riders[0].places[0]; } finally { setSimOptions(X5); }
    };
    const before = wins(1, { ...X1, react: undefined });
    const r1 = wins(1), passive = wins(0.5);
    // TASK-67: with power varying second to second the rivals reach the move with less W′, and what they can hold
    // falls with it: R1 brings the move back less often than on smooth power (0.37 → 0.23, was 0.42 → 0.08).
    expect(r1).toBeLessThan(before - 0.1);
    expect(passive).toBeGreaterThan(r1);
    expect(withReaction(typicalBehaviour(1), 'passive').fight).toBe(0.5);
  });

  it('R2: rivals fight less for the wheel as a move drags on, and don’t regroup with a move under way', () => {
    // A 2-minute move at 160 % of CP on the flat, rivals never going with it: the attacker's lead and the rivals' W′ a minute in.
    const riders = [rider(0, 'home'), rider(1, 'away'), rider(2, 'away'), rider(3, 'away')];
    const course = stretches([[12000, 0]]);
    // A 2-minute move: off the climbs a rider's moves are MOVE_LEN.off of their own length (TASK-75).
    const attacker: Behaviour = { ...typicalBehaviour(0), attackPerKm: 0.5, attackWhere: [0, 0, 1, 0], attackS: 120 / MOVE_LEN.off, attackPower: 1.6 };
    const bs = [attacker, ...[1, 2, 3].map((id) => ({ ...typicalBehaviour(id), attackPerKm: 0, follow: 0 }))];
    // On X4's pace (W1's table). With TASK-37's calibrated pace the rivals' own pace on the flat is 12 % lower, the fight for the wheel (a share above it) no longer reaches a 160 % move: they let it go at once, fading or not (lead 11.0 s, W′ 0.995 either way).
    // The move ridden at its power throughout: a lone attacker clear of the rivals would ease (TASK-77, EASE), and this is about the rivals.
    const minuteIn = (o: object) => {
      setSimOptions({ ...X4, ...o });
      const was = EASE.clearS;
      EASE.clearS = Infinity;
      try {
        const master = masterOf(riders, 1);
        let lead = 0, wbal = 0, n = 0;
        for (let k = 0; k < 20; k++) {
          // The move's start: the attacker's 20 s mean over 1.4 × CP (TASK-67: power varies second to second, and a
          // single second over 1.5 × CP no longer marks the move), dated to the window's start.
          let t0 = -1;
          const last: number[] = [];
          raceRun(course, drawRun(course, riders, bs, 0.03, master), bs, null, null, null, (rc) => {
            const a = rc.groups.find((g) => g.members.includes(0)), b = rc.groups.find((g) => g.members.includes(1));
            if (!a || !b) return;
            last.push(rc.power[0]);
            if (last.length > 20) last.shift();
            if (t0 < 0 && last.length === 20 && last.reduce((x, y) => x + y, 0) / 20 > 1.4 * riders[0].cp) t0 = rc.t - 19;
            if (t0 >= 0 && rc.t === t0 + 60) { lead += (a.pos - b.pos) / b.v; wbal += rc.wbal[1] / riders[1].wPrime; n++; }
          });
        }
        return { lead: lead / n, wbal: wbal / n };
      } finally { setSimOptions(X5); EASE.clearS = was; }
    };
    const fights = minuteIn({ react: { letGo: 1 } }), fades = minuteIn({ react: { letGo: 1, fightS: 20 } });
    // TASK-64: riders letting a move go stay in the attacker's draft while near it (draft.ts gapAir), so the lead grows a little slower (+2.0 s, was more).
    expect(fades.lead).toBeGreaterThan(fights.lead + 1.5);
    expect(fades.wbal).toBeGreaterThan(fights.wbal + 0.1);
    const regroup = { reachS: [20], closeS: [60] };
    // Regrouping holds the attacker's speed and so holds the move; letting moves go, it gets away as without regroup.
    const closes = minuteIn({ react: { letGo: 0 }, regroup }), lets = minuteIn({ react: { letGo: 0 }, regroup: { ...regroup, letMovesGo: true } });
    expect(lets.lead).toBeGreaterThan(closes.lead + 4);
  });

  it('TASK-77: a lone attacker clear of the group behind rides the rest of the move eased', () => {
    // A 4-minute move at 160 % of CP on the flat (its length drawn around it), rivals letting it go at once: the attacker’s mean power ÷ CP 1–3 min in.
    const riders = [rider(0, 'home'), rider(1, 'away'), rider(2, 'away'), rider(3, 'away')];
    const course = stretches([[12000, 0]]);
    const attacker: Behaviour = { ...typicalBehaviour(0), attackPerKm: 0.5, attackWhere: [0, 0, 1, 0], attackS: 240 / MOVE_LEN.off, attackPower: 1.6 };
    const bs = [attacker, ...[1, 2, 3].map((id) => ({ ...typicalBehaviour(id), attackPerKm: 0, follow: 0 }))];
    const mid = (clearS: number) => {
      const was = EASE.clearS;
      EASE.clearS = clearS;
      // Rider 0's own move (TASK-78's movers would hand it to whoever of the group a real move comes from).
      setSimOptions({ ...X5, react: { ...X5.react, letGo: 0 }, movers: undefined });
      try {
        const master = masterOf(riders, 1);
        let sum = 0, n = 0;
        for (let k = 0; k < 10; k++) {
          // The move's start: the attacker's 10 s mean over 1.4 × CP (power varies second to second), dated to the window's start.
          let t0 = -1;
          const last: number[] = [];
          raceRun(course, drawRun(course, riders, bs, 0.03, master), bs, null, null, null, (rc) => {
            last.push(rc.power[0]);
            if (last.length > 10) last.shift();
            if (t0 < 0 && last.length === 10 && last.reduce((x, y) => x + y, 0) / 10 > 1.4 * riders[0].cp) t0 = rc.t - 9;
            if (t0 >= 0 && rc.t >= t0 + 60 && rc.t < t0 + 180) { sum += rc.power[0] / riders[0].cp; n++; }
          });
        }
        return sum / n;
      } finally { EASE.clearS = was; setSimOptions(X5); }
    };
    const eased = mid(EASE.clearS), never = mid(1e9);
    expect(eased).toBeLessThan(never - 0.1);
    expect(eased).toBeLessThan(EASE.f + 0.1);
  });

  it('regroup (TASK-74): who rides back up to the group ahead is decided by why they are apart', () => {
    // TASK-67: the pace table, calibrated with riders climbing whatever W′ they have, rides this 5 % climb at about 1.1 × CP
    // (was 1.2): a rider 17 % weaker than the others holds on; one 22 % weaker is dropped on their legs. Whether they ride back up
    // is the regroup's chance for riders apart on their legs (TASK-71: never; TASK-74: by why and how far, as real riders do).
    const riders = [rider(0, 'home'), rider(1, 'away'), rider(2, 'home'), { ...rider(3, 'away'), cp: 2.8 * 75 }];
    const course = stretches([[2000, 0], [1500, 0.05], [6000, 0]]);
    const quiet = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
    const gap = (regroup: SimOptions['regroup']) => {
      setSimOptions({ ...X5, regroup });
      try { return baseline(course, riders, 40, 0.01, 1, quiet).riders[3].gapS; } finally { setSimOptions(X5); }
    };
    const without = gap(undefined), never = gap({ reachS: [30], closeS: [60], p: { legs: [0], move: [0], climb: [0], other: [0], again: [0] } }), always = gap({ reachS: [30], closeS: [60], p: { legs: [1] } });
    expect(without).toBeGreaterThan(40);
    expect(never).toBeCloseTo(without, 6);
    expect(always).toBeLessThan(without - 10);
  });

  it('TASK-81: the chase behind a lone leader is its own pace near the group ahead, no gap held (5–15 s: no ride-up drawn)', () => {
    // A lone leader 100 m (about 9 s) ahead of three chasers on the flat, no moves: how far ahead three minutes on (5 runs).
    const course = stretches([[12000, 0]]);
    const from = { t: 0, groups: [{ pos: 3100, v: 11, members: [0] }, { pos: 3000, v: 11, members: [1, 2, 3] }], wbal: new Float64Array(4).fill(1), finish: new Float64Array(4).fill(NaN) };
    const gapIn3 = (riders: SimRider[], o: SimOptions) => {
      const bs = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
      setSimOptions({ ...X5, ...o });
      try {
        const master = masterOf(riders, 1);
        return Array.from({ length: 5 }, () => {
          let gap = NaN;
          raceRun(course, drawRun(course, riders, bs, 0.03, master), bs, null, null, from, (rc) => {
            if (rc.t !== 180) return;
            const a = rc.groups.find((g) => g.members.includes(0)), b = rc.groups.find((g) => g.members.includes(2));
            gap = !a || !b || a === b ? 0 : (a.pos - b.pos) / b.v;
          });
          return gap;
        });
      } finally { setSimOptions(X5); }
    };
    const equal = [rider(0, 'home'), rider(1, 'home'), rider(2, 'away'), rider(3, 'away')];
    const x5 = gapIn3(equal, {});
    // No regroup decision acts on the chase: the same runs as without a regroup at all.
    expect(x5).toEqual(gapIn3(equal, { regroup: undefined }));
    // The gap isn't held at the leader's speed: it moves with the paces, a stronger chase closing it.
    expect(Math.max(...x5.map((g) => Math.abs(g - 9.1)))).toBeGreaterThan(1);
    const strong = gapIn3(equal.map((r, i) => (i ? { ...r, cp: r.cp * 1.15 } : r)), {});
    expect(strong.reduce((x, y) => x + y, 0) / 5).toBeLessThan(x5.reduce((x, y) => x + y, 0) / 5 - 3);
  });

  it('R3 and REGROUP_5 (TASK-34): no harder chase for rivals up the road; riders with a teammate up the road ride up to them', () => {
    const course = stretches([[2000, 0], [1500, 0.05], [12000, 0]]);
    const gapOf = (riders: SimRider[], o: SimOptions) => {
      const quiet = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
      setSimOptions({ ...X5, ...o });
      try { return baseline(course, riders, 40, 0.01, 1, quiet).riders[1].gapS; } finally { setSimOptions(X5); }
    };
    expect(X5.react?.chase).toBe(0);
    expect(X5.regroup).toMatchObject({ letMovesGo: true, sitters: true });
    // A rival dropped on the climb: chasing for having only rivals up the road no longer closes the gap.
    const chased = [rider(0, 'home'), { ...rider(1, 'away'), cp: 3 * 75 }];
    expect(gapOf(chased, { react: { ...X5.react, chase: 0 }, regroup: undefined })).toBeGreaterThan(gapOf(chased, { react: { ...X5.react, chase: 0.15 }, regroup: undefined }) + 20);
    // A teammate dropped on the climb: sitting in they lose time; riding on at their own pace much less (TASK-71: on their legs, not the regroup's speed).
    const mates = [rider(0, 'home'), { ...rider(1, 'home'), cp: 3 * 75 }];
    const reach = { reachS: [30], closeS: [60], letMovesGo: true };
    expect(gapOf(mates, { regroup: { ...reach, sitters: true } })).toBeLessThan(gapOf(mates, { regroup: reach }) - 10);
  });

  it('TASK-82: a chase of riders with only rivals up the road rides its pace near the group ahead (NEAR)', () => {
    // A lone home leader 100 m (about 9 s) ahead of three away chasers on the flat, no moves: how far ahead three minutes on (5 runs),
    // with NEAR's cell for a chase of 2–3 riders 5–15 s behind as fitted and raised by 0.1 (R3's chase 0 had dropped NEAR there).
    const course = stretches([[12000, 0]]);
    const riders = [rider(0, 'home'), rider(1, 'away'), rider(2, 'away'), rider(3, 'away')];
    const from = { t: 0, groups: [{ pos: 3100, v: 11, members: [0] }, { pos: 3000, v: 11, members: [1, 2, 3] }], wbal: new Float64Array(4).fill(1), finish: new Float64Array(4).fill(NaN) };
    const bs = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
    const gapIn3 = () => {
      setSimOptions({ ...X5, regroup: undefined });
      try {
        const master = masterOf(riders, 1);
        return Array.from({ length: 5 }, () => {
          let gap = NaN;
          raceRun(course, drawRun(course, riders, bs, 0.03, master), bs, null, null, from, (rc) => {
            if (rc.t !== 180) return;
            const a = rc.groups.find((g) => g.members.includes(0)), b = rc.groups.find((g) => g.members.includes(2));
            gap = !a || !b || a === b ? 0 : (a.pos - b.pos) / b.v;
          });
          return gap;
        }).reduce((x, y) => x + y, 0) / 5;
      } finally { setSimOptions(X5); }
    };
    const fitted = gapIn3(), cell = NEAR.ahead[1][2];
    NEAR.ahead[1][2] = cell + 0.1;
    let harder: number;
    try { harder = gapIn3(); } finally { NEAR.ahead[1][2] = cell; }
    expect(harder).toBeLessThan(fitted - 3);
  });

  it('TASK-82 (REGROUP_82): a group falling within 5 s of the group ahead rides up to it with chance 0.6, the first time', () => {
    expect(X5.regroup).toMatchObject({ reachS: [5, 15], closeS: [30, 60], p: { legs: [0.6, 0], again: [0, 0] } });
    // Two riders 40 m (about 4 s) behind two others on the flat, no moves: how far behind a minute on, riding up always or never.
    const course = stretches([[12000, 0]]);
    const riders = [rider(0, 'home'), rider(1, 'away'), rider(2, 'home'), rider(3, 'away')];
    const from = { t: 0, groups: [{ pos: 3040, v: 11, members: [0, 1] }, { pos: 3000, v: 11, members: [2, 3] }], wbal: new Float64Array(4).fill(1), finish: new Float64Array(4).fill(NaN) };
    const bs = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
    const gapIn1 = (p: number) => {
      const why = [p, 0];
      setSimOptions({ ...X5, regroup: { ...X5.regroup!, p: { move: why, climb: why, legs: why, other: why, again: [0, 0] } } });
      try {
        const master = masterOf(riders, 1);
        let gap = NaN;
        raceRun(course, drawRun(course, riders, bs, 0.03, master), bs, null, null, from, (rc) => {
          if (rc.t !== 60) return;
          const a = rc.groups.find((g) => g.members.includes(0)), b = rc.groups.find((g) => g.members.includes(2));
          gap = !a || !b || a === b ? 0 : (a.pos - b.pos) / b.v;
        });
        return gap;
      } finally { setSimOptions(X5); }
    };
    expect(gapIn1(1)).toBe(0);
    expect(gapIn1(0)).toBeGreaterThan(2);
  });

  it('keeps a group closer on a climb when no one attacks', () => {
    // Without behaviour everyone climbs at their own pace and the strongest rides clear; racing, the group rides it together until it can't.
    const riders = [rider(0, 'home'), { ...rider(1, 'away'), cp: 4 * 75 }, rider(2, 'home'), rider(3, 'away')];
    const course = stretches([[3000, 0], [2000, 0.04], [3000, 0]]);
    const quiet = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
    const racing = baseline(course, riders, 40, 0.01, 1, quiet), ownPace = baseline(course, riders, 40, 0.01);
    // TASK-93's draft (the front pays a little more, the wheels less) puts one rider at 0.51 of their own pace's gap.
    for (const id of [0, 2, 3]) expect(racing.riders[id].gapS).toBeLessThan(ownPace.riders[id].gapS * 0.55);
  });
  it('TASK-78: a plan’s move is launched by the group’s mover, drawn as real movers are', () => {
    // Four riders of the same CP racing the field's moves, two of them punchier (a higher 1-min and 5-min best), one of each team;
    // no one follows a move. Who is the first to ride away alone, run by run: by the plans anyone, with the movers the punchy more.
    const punchy = (id: number, side: 'home' | 'away'): SimRider => ({ ...rider(id, side), curve: [1400, 1100, 1000, 900, 650, 450, 360, 310] });
    const riders = [rider(0, 'home'), punchy(1, 'home'), punchy(2, 'away'), rider(3, 'away')];
    const course = stretches([[20000, 0]]);
    const bs = riders.map((r) => ({ ...typicalBehaviour(r.id), follow: 0 }));
    const punchyFirst = (o: SimOptions) => {
      setSimOptions({ ...o, react: { ...X5.react, letGo: 0 } });
      try {
        const master = masterOf(riders, 1);
        let p = 0, n = 0;
        for (let k = 0; k < 100; k++) {
          let who = -1;
          raceRun(course, drawRun(course, riders, bs, 0.03, master), bs, null, null, null, (rc) => {
            const g = rc.groups[0];
            if (who < 0 && g && rc.groups.length > 1 && g.members.length === 1 && (g.pos - rc.groups[1].pos) / rc.groups[1].v >= 2) who = g.members[0];
          });
          if (who >= 0) { n++; if (who === 1 || who === 2) p++; }
        }
        return p / n;
      } finally { setSimOptions(X5); }
    };
    const own = punchyFirst({ ...X5, movers: undefined }), group = punchyFirst(X5);
    expect(own).toBeGreaterThan(0.35);
    expect(own).toBeLessThan(0.65);
    expect(group).toBeGreaterThan(own + 0.1);
  });

  it('TASK-78: the front lets its stronger riders roll off', () => {
    // A front of four on the flat, no moves: with roll-offs (here 0.5 per km) a rider rides alone ahead at times, the strongest most.
    const riders = [rider(0, 'home'), rider(1, 'away'), rider(2, 'home'), { ...rider(3, 'away'), cp: 4.0 * 75 }];
    const course = stretches([[20000, 0]]);
    const quiet = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
    const alone = (roll: typeof MOVERS.roll) => {
      setSimOptions({ ...X5, movers: { ...MOVERS, roll } });
      try {
        const master = masterOf(riders, 1), n = [0, 0, 0, 0];
        for (let k = 0; k < 10; k++) raceRun(course, drawRun(course, riders, quiet, 0.03, master), quiet, null, null, null, (rc) => {
          const g = rc.groups[0];
          if (rc.groups.length > 1 && g.members.length === 1 && (g.pos - rc.groups[1].pos) / rc.groups[1].v >= 2) n[g.members[0]]++;
        });
        return n;
      } finally { setSimOptions(X5); }
    };
    const none = alone(undefined), rolls = alone({ ...MOVERS.roll!, perKm: [0.5, 0.5, 0.5] });
    expect(none.reduce((a, b) => a + b, 0)).toBe(0);
    expect(rolls[3]).toBeGreaterThan(Math.max(rolls[0], rolls[1], rolls[2]));
  });

  it('TASK-80: on a crit the front lets small groups go too', () => {
    // A front of six on a flat crit, no moves: with the crit's small share at 1 every roll-off takes two or three riders, who ride
    // ahead together; off a crit (no flag) the same options let riders go alone only (since TASK-81 no ride-up brings the field back to a
    // roller, and a rider left between them in the roller's draft may bridge to it: fronts of two, but far fewer than fronts of one).
    const riders = [0, 1, 2, 3, 4, 5].map((k) => rider(k, k % 2 ? 'away' : 'home'));
    const flat = stretches([[20000, 0]]), crit = { ...flat, crit: true };
    const quiet = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
    const roll = { ...MOVERS.roll!, perKm: [0.5, 0.5, 0.5], crit: { perKm: [0.5, 0.5, 0.5], small: 1, third: 0.5 } };
    const ahead = (course: typeof flat) => {
      setSimOptions({ ...X5, movers: { ...MOVERS, roll } });
      try {
        const master = masterOf(riders, 1), n = [0, 0, 0, 0];
        for (let k = 0; k < 10; k++) raceRun(course, drawRun(course, riders, quiet, 0.03, master), quiet, null, null, null, (rc) => {
          const g = rc.groups[0];
          if (rc.groups.length > 1 && g.members.length <= 3 && (g.pos - rc.groups[1].pos) / rc.groups[1].v >= 2) n[g.members.length]++;
        });
        return n;
      } finally { setSimOptions(X5); }
    };
    const off = ahead(flat), on = ahead(crit);
    expect(off[1]).toBeGreaterThan(2 * (off[2] + off[3]));
    expect(off[1]).toBeGreaterThan(0);
    expect(on[2] + on[3]).toBeGreaterThan(on[1]);
  });
});

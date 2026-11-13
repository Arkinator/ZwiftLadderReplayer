import { describe, expect, it } from 'vitest';
import { baseline, masterOf } from '../src/kernel/plan/baseline';
import { drawRun, raceRun } from '../src/kernel/plan/racing';
import { R1, setSimOptions, W3, W3_Q5, W3_R1, type SimOptions } from '../src/kernel/plan/options';
import { behaviourOf, behaviours, GUESS_RACES, TYPICAL, typicalBehaviour, withReaction, type Behaviour } from '../src/kernel/plan/behaviour';
import { stretches } from '../src/kernel/plan/course';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';
import { normalizeDigest, type AttackMark, type RaceDigest } from '../src/kernel/scout/digest';

// TASK-67: W3 rides the field's typical moves as retuned (options.ts TYPICAL_67 over behaviour.ts TYPICAL).
const TYP = { ...TYPICAL, ...(W3.typical as Partial<typeof TYPICAL>) };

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
    setSimOptions({ ...W3, react: undefined, regroup: undefined });
    try {
      const passive = wins(0, 0), keen = wins(0.95, 2);
      expect(passive).toBeGreaterThan(keen + 0.2);
      // Without behaviour no one attacks: the sprint decides, each wins about a quarter.
      expect(baseline(course, riders, 60).riders[0].places[0]).toBeLessThan(passive);
    } finally {
      setSimOptions(W3);
    }
  });

  it('R1: a rider who lets a move go still fights for its wheel, as hard as their team reacts', () => {
    // As the late flat attack above, rivals who never go with it: with R1 it mostly comes back (real
    // moves are clear of the group a minute on in about 6 % of cases); passive rivals fight less for the wheel.
    // W3 as first shipped (R1, no regroup).
    expect(W3_R1.react).toEqual(R1);
    const riders = [rider(0, 'home'), rider(1, 'away'), rider(2, 'away'), rider(3, 'away')];
    const attacker: Behaviour = { ...typicalBehaviour(0), attackPerKm: 0.5, attackWhere: [0, 0, 1, 0], attackS: 60, attackPower: 1.5 };
    const others = (fight: number) => [1, 2, 3].map((id) => ({ ...typicalBehaviour(id), attackPerKm: 0, follow: 0, fight }));
    const course = stretches([[12000, 0]]);
    const wins = (fight: number, o: SimOptions = W3_R1) => {
      setSimOptions(o);
      try { return baseline(course, riders, 60, 0.03, 1, [attacker, ...others(fight)]).riders[0].places[0]; } finally { setSimOptions(W3); }
    };
    const before = wins(1, { ...W3_R1, react: undefined });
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
    const attacker: Behaviour = { ...typicalBehaviour(0), attackPerKm: 0.5, attackWhere: [0, 0, 1, 0], attackS: 120, attackPower: 1.6 };
    const bs = [attacker, ...[1, 2, 3].map((id) => ({ ...typicalBehaviour(id), attackPerKm: 0, follow: 0 }))];
    // On W3_Q5's pace (W1's table). With TASK-37's calibrated pace the rivals' own pace on the flat is 12 % lower, the fight for the wheel (a share above it) no longer reaches a 160 % move: they let it go at once, fading or not (lead 11.0 s, W′ 0.995 either way).
    const minuteIn = (o: object) => {
      setSimOptions({ ...W3_Q5, ...o });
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
      } finally { setSimOptions(W3); }
    };
    const fights = minuteIn({ react: { letGo: 1 } }), fades = minuteIn({ react: { letGo: 1, fightS: 20 } });
    // TASK-64: riders letting a move go stay in the attacker's draft while near it (draft.ts gapAir), so the lead grows a little slower (+2.0 s, was more).
    expect(fades.lead).toBeGreaterThan(fights.lead + 1.5);
    expect(fades.wbal).toBeGreaterThan(fights.wbal + 0.1);
    const regroup = { reachS: 20, closeS: 60 };
    // Regrouping holds the attacker's speed and so holds the move; letting moves go, it gets away as without regroup.
    const closes = minuteIn({ react: { letGo: 0 }, regroup }), lets = minuteIn({ react: { letGo: 0 }, regroup: { ...regroup, letMovesGo: true } });
    expect(lets.lead).toBeGreaterThan(closes.lead + 4);
  });

  it('regroup (TASK-71): a rider dropped on a climb on their legs doesn’t ride back up by themselves on the flat after it', () => {
    // TASK-67: the pace table, calibrated with riders climbing whatever W′ they have, rides this 5 % climb at about 1.1 × CP
    // (was 1.2): a rider 17 % weaker than the others holds on; one 22 % weaker is dropped, as before. Real riders dropped come back
    // as often as the race brings them (the regroup brought back half again as many as real races do): the regroup is for those
    // who let a move go (R2 above), and a front that sits up over a top brings them back (sitUp below).
    const riders = [rider(0, 'home'), rider(1, 'away'), rider(2, 'home'), { ...rider(3, 'away'), cp: 2.8 * 75 }];
    const course = stretches([[2000, 0], [1500, 0.05], [6000, 0]]);
    const quiet = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
    const gap = () => baseline(course, riders, 40, 0.01, 1, quiet).riders[3].gapS;
    setSimOptions({ ...W3, regroup: undefined });
    let without: number;
    try { without = gap(); } finally { setSimOptions(W3); }
    setSimOptions({ ...W3, regroup: { reachS: 30, closeS: 60 } });
    let withRegroup: number;
    try { withRegroup = gap(); } finally { setSimOptions(W3); }
    expect(without).toBeGreaterThan(40);
    expect(withRegroup).toBeCloseTo(without, 6);
  });

  it('R3 and REGROUP_5 (TASK-34): no harder chase for rivals up the road; riders with a teammate up the road ride up to them', () => {
    const course = stretches([[2000, 0], [1500, 0.05], [12000, 0]]);
    const gapOf = (riders: SimRider[], o: SimOptions) => {
      const quiet = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
      setSimOptions({ ...W3, ...o });
      try { return baseline(course, riders, 40, 0.01, 1, quiet).riders[1].gapS; } finally { setSimOptions(W3); }
    };
    expect(W3.react?.chase).toBe(0);
    expect(W3.regroup).toMatchObject({ reachS: 5, sitters: true });
    // A rival dropped on the climb: chasing for having only rivals up the road no longer closes the gap.
    const chased = [rider(0, 'home'), { ...rider(1, 'away'), cp: 3 * 75 }];
    expect(gapOf(chased, { react: { ...W3.react, chase: 0 }, regroup: undefined })).toBeGreaterThan(gapOf(chased, { react: { ...W3.react, chase: 0.15 }, regroup: undefined }) + 20);
    // A teammate dropped on the climb: sitting in they lose time; riding on at their own pace much less (TASK-71: on their legs, not the regroup's speed).
    const mates = [rider(0, 'home'), { ...rider(1, 'home'), cp: 3 * 75 }];
    const reach = { reachS: 30, closeS: 60, letMovesGo: true };
    expect(gapOf(mates, { regroup: { ...reach, sitters: true } })).toBeLessThan(gapOf(mates, { regroup: reach }) - 10);
  });

  it('sitUp (TASK-57): over the top a front of both teams eases and a rider a few seconds behind rides back up to it', () => {
    const riders = [rider(0, 'home'), rider(1, 'away'), { ...rider(2, 'home'), cp: 2.8 * 75, wPrime: 8000 }];
    const course = { ...stretches([[2000, 0], [600, 0.06], [3000, -0.01], [3000, 0]]), climbs: [{ fromM: 2000, toM: 2600 }] };
    const quiet = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
    const gapOf = (o: SimOptions) => {
      setSimOptions({ ...W3, ...o });
      try { return baseline(course, riders, 40, 0.01, 1, quiet).riders[2].gapS; } finally { setSimOptions(W3); }
    };
    expect(W3.sitUp).toMatchObject({ q: 0.3, reachS: 6, ease: 0.85 });
    // Dropped on the climb; with the front sitting up over every top (and a reach wide enough for this race) back on, else not.
    const never = gapOf({ sitUp: undefined }), always = gapOf({ sitUp: { ...W3.sitUp!, q: 1, reachS: 60, afterM: 3000 } });
    expect(never).toBeGreaterThan(30);
    expect(always).toBeLessThan(10);
    // Of one team the front doesn't wait.
    const mates = riders.map((r) => ({ ...r, side: 'home' as const }));
    setSimOptions({ ...W3, sitUp: { ...W3.sitUp!, q: 1, reachS: 60, afterM: 3000 } });
    let oneTeam: number;
    try { oneTeam = baseline(course, mates, 40, 0.01, 1, quiet).riders[2].gapS; } finally { setSimOptions(W3); }
    setSimOptions({ ...W3, sitUp: undefined });
    let oneTeamNever: number;
    try { oneTeamNever = baseline(course, mates, 40, 0.01, 1, quiet).riders[2].gapS; } finally { setSimOptions(W3); }
    expect(oneTeam).toBeCloseTo(oneTeamNever, 6);
  });

  it('keeps a group closer on a climb when no one attacks', () => {
    // Without behaviour everyone climbs at their own pace and the strongest rides clear; racing, the group rides it together until it can't.
    const riders = [rider(0, 'home'), { ...rider(1, 'away'), cp: 4 * 75 }, rider(2, 'home'), rider(3, 'away')];
    const course = stretches([[3000, 0], [2000, 0.04], [3000, 0]]);
    const quiet = riders.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0 }));
    const racing = baseline(course, riders, 40, 0.01, 1, quiet), ownPace = baseline(course, riders, 40, 0.01);
    for (const id of [0, 2, 3]) expect(racing.riders[id].gapS).toBeLessThan(ownPace.riders[id].gapS / 2);
  });
});

import { describe, expect, it } from 'vitest';
import { bestFor, CLIMB_MOVE, DROP_68, DROP_SHIFT, LONG_S, w2Move, mlBasis, needChances, needDrop, newTracker, push, SHORT_FINALE, shortFinale, sprintFrom, stateRow, w2Climbs, w2Finish, w2Spent, w2VeloOrder, type W2Draw, type W2Run } from '../src/kernel/plan/w2';
import { lookup, setSimOptions, X5, X4 } from '../src/kernel/plan/options';
import { CLIMB_AT, drawRun, raceRun } from '../src/kernel/plan/racing';
import { typicalBehaviour } from '../src/kernel/plan/behaviour';
import { CDA_75 } from '../src/kernel/plan/rider';
import { masterOf } from '../src/kernel/plan/baseline';
import { stretches } from '../src/kernel/plan/course';
import { PACE_67 } from '../src/kernel/plan/pace';
import { W1 } from '../src/kernel/plan/w1';
import type { SimRider } from '../src/kernel/plan/rider';
import type { RiderProfile } from '../src/kernel/model/types';

// W2 (w2.ts): the Ladder HUD's models in the sim. Their scores against real races are the win-chance
// bench's (scripts/winchance-bench.py); here, the pieces.

const race = (date: string, w: Record<number, number>) => ({ resultId: 1, eventId: null, date, team: '', opponent: '', route: '', world: '', result: null, teamScore: null, opponentScore: null, position: null, points: null, avgWkg: 3.2, avgHr: 160, curveWkg: {}, curveW: w });
const profile = (races: ReturnType<typeof race>[]): RiderProfile => ({ id: 1, name: 'A', category: 'B', categoryWomen: null, country: null, heightCm: null, racingAge: null, weightKg: [{ date: '2026-01-01', value: 75 }], ftp: [], zftp: [], zmap: [], vo2max: [], racingScore: [], velo1: [{ date: '2026-10-01', value: 1500 }, { date: '2026-11-04', value: 9999 }], velo2: [], wkg5min: [], races });

describe('plan: W2', () => {
  it('knows a rider from the races before the race day only, and not at all without a 90-day CP fit', () => {
    const p = profile([race('2026-10-20', { 120: 400, 300: 330, 600: 300, 1200: 280 }), race('2026-11-04', { 120: 900, 300: 800, 600: 700, 1200: 600 })]);
    const b = mlBasis(p, '2026-11-04', 75)!;
    expect(b.cp0).toBeGreaterThan(250);
    expect(b.cp0).toBeLessThan(290);
    expect(b.ability.pr_velo1).toBe(1500);
    expect(mlBasis(profile([]), '2026-11-04', 75)).toBeNull();
  });

  it('tracks the state second by second: W′ spent above CP, work over the thresholds', () => {
    const b = mlBasis(profile([race('2026-10-20', { 120: 400, 300: 330, 600: 300, 1200: 280 })]), '2026-11-04', 75)!;
    const x = newTracker(b);
    for (let t = 0; t < 120; t++) push(x, b, b.cp0 * 1.5);
    const r = stateRow(x, b, {});
    expect(r.wbal_frac as number).toBeLessThan(0.5);
    expect(r.p120_cp as number).toBeCloseTo(1.5, 5);
    expect(r['b1.2_inf'] as number).toBeGreaterThan(0);
    expect(r.elapsed_s).toBe(120);
  });

  const draw = (n: number): W2Draw => ({ dropU: new Float64Array(0), at: new Float64Array(0), gumbel: new Float64Array(n), veloU: 0, veloGumbel: new Float64Array(n), climbZ: new Float64Array(0) });

  it('places a group that sprints together by score, on its own times', () => {
    const known = { cp0: 1 } as never;
    const st = { basis: [known, known, null, known], block: Int32Array.from([0, 0, 0, 1]), score: Float64Array.from([0, 2, 1, 0]), d: draw(4), dropTop: new Float64Array(4).fill(NaN), lengthM: 10000 } as unknown as W2Run;
    const finish = Float64Array.from([100, 100.5, 101, 130]);
    w2Finish(st, finish);
    expect([...finish]).toEqual([101, 100, 100.5, 130]);
  });

  it('a vELO run: the riders still racing in vELO order, on the run’s times; those over the line stay', () => {
    const riders = [{ velo: 1200, side: 'home' }, { velo: 1800, side: 'away' }, { velo: 1500, side: 'home' }, { velo: null, side: 'away' }];
    const finish = Float64Array.from([10, 20, 30, 5]);
    w2VeloOrder(riders, finish, draw(4), Float64Array.from([NaN, NaN, NaN, 5]));
    expect([...finish]).toEqual([30, 10, 20, 5]);
  });

  it('TASK-75: moves take a short listed climb at its foot and a long one all the way up (CLIMB_AT)', () => {
    // 300 m at 6 % (under a minute) and 2.5 km at 5 % (over 3 min), every move on a climb.
    const course = { ...stretches([[3000, 0], [300, 0.06], [3000, 0], [2500, 0.05], [3000, 0]]), climbs: [{ fromM: 3000, toM: 3300 }, { fromM: 6300, toM: 8800 }] };
    const rs = Array.from({ length: 8 }, (_, i) => ({ id: i, name: `R${i}`, side: i % 2 ? 'away' : 'home', weightKg: 75, cp: 270, wPrime: 15000, p5: 900, p15: 700, cda: CDA_75, from: 'bests', noData: false }) as SimRider);
    const bs = rs.map((r) => ({ ...typicalBehaviour(r.id), attackPerKm: 0.5, attackClimb: 1 }));
    const fifths = (from: number, to: number) => { const h = [0, 0, 0, 0, 0]; const m = masterOf(rs, 7); for (let k = 0; k < 40; k++) for (const a of drawRun(course, rs, bs, 0.03, m).attacks.flat()) if (a >= from && a < to) h[Math.min(4, Math.floor(((a - from) / (to - from)) * 5))]++; const n = h.reduce((x, y) => x + y, 0); return h.map((x) => x / n); };
    const short = fifths(3000, 3300), long = fifths(6300, 8800);
    expect(short[0]).toBeGreaterThan(0.4);
    expect(short[4]).toBeLessThan(0.05);
    expect(long[4]).toBeGreaterThan(long[0]);
    expect(CLIMB_AT[0][0]).toBeGreaterThan(CLIMB_AT[0][4]);
  });

  it('TASK-75: a move on a climb redraws its block at the foot’s draw plus the move’s effect: more go, those drawn for later go now', () => {
    // One climb, four riders: 0 attacks; 1 drawn at the foot for later up; 2 not drawn but under the move's chance; 3 above it.
    const lp = -2, pm = 1 / (1 + Math.exp(-(lp + CLIMB_MOVE.mv + CLIMB_MOVE.shift))), p0 = 1 / (1 + Math.exp(-lp));
    const st = {
      climbs: [{ fromM: 1000, toM: 2000 }], basis: [{}, {}, {}, {}], lp: Float64Array.from([lp, lp, lp, lp]), climbF: Float64Array.from([0.9]),
      d: { dropU: Float64Array.from([0, p0 / 2, (p0 + pm) / 2, (pm + 1) / 2]) }, dropAt: Float64Array.from([NaN, 1800, NaN, NaN]),
      dropTop: Float64Array.from([NaN, 2000, NaN, NaN]), dropF: new Float64Array(4).fill(NaN),
    } as unknown as W2Run;
    w2Move(st, 0, [0, 1, 2, 3], 0, 1200);
    expect([...st.dropAt]).toEqual([NaN, 1200, 1200, NaN]);
    expect(st.dropF[2]).toBe(0.9);
    // Off the climb: nothing.
    w2Move(st, 0, [3], 0, 2500);
    expect(st.dropAt[3]).toBeNaN();
  });

  it('TASK-68: drops by required power: likelier the more the pace asks of a rider, on longer climbs, at the back, on a hard day, and as doc-6 fitted it', () => {
    // A 60 s climb before halfway, mid-group, bests at the group's: b0 + shift + W′ + place × ½ (the need and duration terms are 0).
    const d = DROP_68;
    expect(needDrop(1, 1, 60)).toBeCloseTo(1 / (1 + Math.exp(-(d.b0 + DROP_SHIFT[1][0] + d.w + d.place * 0.5))), 6);
    expect(needDrop(1.1, 0.8, 120)).toBeGreaterThan(needDrop(0.9, 0.8, 120));
    expect(needDrop(0.7, 0.8, 120)).toBeLessThan(0.1);
    // TASK-75: the draw at the foot is the climb without a move (CLIMB_MOVE.base); with one on it, a need 30 % over the best goes more often than not.
    expect(needDrop(1.3, 0.8, 120, { extra: CLIMB_MOVE.base })).toBeLessThan(needDrop(1.3, 0.8, 120));
    expect(needDrop(1.3, 0.8, 120, { extra: CLIMB_MOVE.base + CLIMB_MOVE.mv + CLIMB_MOVE.shift })).toBeGreaterThan(0.5);
    expect(needDrop(1, 0.8, 300)).toBeGreaterThan(needDrop(1, 0.8, 30));
    expect(needDrop(0.9, 0.8, 90, { place: 1 })).toBeGreaterThan(needDrop(0.9, 0.8, 90, { place: 0 }));
    expect(needDrop(0.9, 0.8, 90, { fin: true })).toBeGreaterThan(needDrop(0.9, 0.8, 90));
    expect(needDrop(0.9, 0.8, 90, { l300: -0.1 })).toBeGreaterThan(needDrop(0.9, 0.8, 90));
    // The group's shock: a hard climb drops more, in the same order.
    expect(needDrop(0.9, 0.8, 90, { z: 1 })).toBeGreaterThan(needDrop(0.9, 0.8, 90));
  });

  it('TASK-37: a rider\'s best for a duration, log-interpolated on their curve; CP + W′/s without one', () => {
    const r = { curve: [0, 0, 0, 600, 0, 400, 0, 0], cp: 300, wPrime: 20000 };
    expect(bestFor(r, 60)).toBe(600);
    expect(bestFor(r, 300)).toBe(400);
    expect(bestFor(r, 134.16)).toBeCloseTo(500, 0);
    expect(bestFor(r, 20)).toBe(600);
    expect(bestFor(r, 1200)).toBe(400);
    expect(bestFor({ curve: [], cp: 300, wPrime: 20000 }, 100)).toBe(500);
  });

  it('TASK-37: on a climb, the weaker uphill and the drained are the likelier dropped', () => {
    const rider = (id: number, best: number, kg = 75): SimRider => ({ id, name: '', side: 'home', weightKg: kg, cp: 4 * kg, wPrime: 20000, p5: 900, p15: 800, cda: 0.265, from: 'bests', noData: false, curve: [5, 15, 30, 60, 120, 300, 600, 1200].map(() => best * kg) });
    const rs = [rider(0, 6), rider(1, 4.6), rider(2, 4.6), rider(3, 5)];
    const p = needChances(rs, [20000, 20000, 4000, 20000], [0, 1, 2, 3], 0.06, 1000, 0.5);
    expect(p[1]).toBeGreaterThan(p[0]);
    expect(p[3]).toBeLessThan(p[1]);
    expect(p[2]).not.toBe(p[1]);
    for (const x of p) { expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(1); }
  });

  it('TASK-69: one selection: every rider of a sprint block takes the block\'s times by score, dropped on a finale climb or not', () => {
    const finish = Float64Array.from([100, 100.5, 104, 104.8, 110]);
    // One sprint block of five; rider 4 was dropped on a climb topping out 500 m from the line, rider 2 on one 3 km out.
    // The drops keep their times in the block (how many lose time); who takes them is the score's order.
    const dropTop = Float64Array.from([NaN, NaN, 7000, NaN, 9500]);
    const st = { basis: [], block: Int32Array.from([0, 0, 0, 0, 0]), score: Float64Array.from([0, 1, -1, 2, 5]), d: draw(5), dropTop, lengthM: 10000 } as unknown as W2Run;
    w2Finish(st, finish);
    expect([...finish]).toEqual([104.8, 104, 110, 100.5, 100]);
  });

  it('TASK-69: the sprint is read at the foot of a last climb topping out inside the last km, within 3 km of the line', () => {
    const at = (legs: [number, number][], climbs: { fromM: number; toM: number }[]) => sprintFrom({ ...stretches(legs), climbs });
    expect(at([[8500, 0], [1300, 0.06], [200, 0]], [{ fromM: 8500, toM: 9800 }])).toBe(8500);
    expect(at([[9300, 0], [500, 0.06], [200, 0]], [{ fromM: 9300, toM: 9800 }])).toBe(9000);
    expect(at([[6000, 0], [3800, 0.06], [200, 0]], [{ fromM: 6000, toM: 9800 }])).toBe(9000);
    expect(at([[5000, 0], [1000, 0.06], [4000, 0]], [{ fromM: 5000, toM: 6000 }])).toBe(9000);
    expect(at([[10000, 0]], [])).toBe(9000);
  });

  it('TASK-45: a short finale climb: the 40 s best counts on top of the sprint score; long, early or no climbs leave the sprint alone', () => {
    const kg = 75, rider = (id: number, b40: number): SimRider => ({ id, name: '', side: 'home', weightKg: kg, cp: 3.5 * kg, wPrime: 20000, p5: 900, p15: 800, cda: 0.265, from: 'bests', noData: false, curve: [12, 10, b40, b40, 5, 4.2, 3.9, 3.7].map((w) => w * kg) });
    const rs = [rider(0, 6), rider(1, 8), rider(2, 7)];
    const beta = (legs: [number, number][], climbs: { fromM: number; toM: number }[]) => { const c = { ...stretches(legs), climbs }; return shortFinale(c, rs, w2Climbs(c)); };
    expect(beta([[10000, 0], [300, 0.08]], [{ fromM: 10000, toM: 10300 }])).toBe(SHORT_FINALE.uphill);
    expect(beta([[9000, 0], [300, 0.08], [700, 0]], [{ fromM: 9000, toM: 9300 }])).toBe(SHORT_FINALE.finale);
    expect(beta([[8000, 0], [2000, 0.06]], [{ fromM: 8000, toM: 10000 }])).toBe(0);
    expect(beta([[5000, 0], [300, 0.08], [5000, 0]], [{ fromM: 5000, toM: 5300 }])).toBe(0);
    expect(beta([[10000, 0]], [])).toBe(0);
    // One block, equal scores: the order follows the 40 s best; without the weight, the score (all 0, so the riders' own times).
    const st = (b40: number) => ({ basis: [], block: Int32Array.from([0, 0, 0]), score: new Float64Array(3), d: draw(3), dropTop: new Float64Array(3).fill(NaN), lengthM: 10000, riders: rs, b40 } as unknown as W2Run);
    const f1 = Float64Array.from([100, 100.2, 100.4]);
    w2Finish(st(SHORT_FINALE.uphill), f1);
    expect([...f1]).toEqual([100.4, 100, 100.2]);
    const f0 = Float64Array.from([100, 100.2, 100.4]);
    w2Finish(st(0), f0);
    expect([...f0]).toEqual([100, 100.2, 100.4]);
  });

  // TASK-67: PACE_37 recalibrated with the effort model as PACE_67, with two more axes (an early race-share edge and
  // whether the group is the front one); W1's grade and size bins, its share edges with 0.12 added.
  it('TASK-37/67: the calibrated pace table: easier on the flat and down, harder up steep climbs than W1\'s', () => {
    const at = (t: typeof PACE_67, g: number) => lookup(t, [g, 0.5, 8, 0]);
    expect(at(PACE_67, 0)).toBeLessThan(at(W1.paceTable!, 0) * 0.95);
    expect(at(PACE_67, -0.03)).toBeLessThan(at(W1.paceTable!, -0.03));
    expect(at(PACE_67, 0.07)).toBeGreaterThan(at(W1.paceTable!, 0.07));
    const [grade, share, size] = W1.paceTable!.edges;
    expect(PACE_67.edges).toEqual([grade, [0.12, ...share], size, [0.5]]);
    expect(PACE_67.values).toHaveLength((grade.length + 1) * (share.length + 2) * (size.length + 1) * 2);
  });

  it('TASK-38: a climb set to an intensity (climbPace) is ridden at it, and drops by required power at it', () => {
    const rider = (id: number, best: number): SimRider => ({ id, name: '', side: id % 2 ? 'away' : 'home', weightKg: 75, cp: 4 * 75, wPrime: 20000, p5: 1100, p15: 900, cda: 0.265, from: 'bests', noData: false, curve: [5, 15, 30, 60, 120, 300, 600, 1200].map(() => best * 75) });
    const rs = [rider(0, 6), rider(1, 5), rider(2, 4.6), rider(3, 5.5)];
    // Drops: the set intensity in place of the table's; harder asks more of everyone.
    const table = needChances(rs, [20000, 20000, 20000, 20000], [0, 1, 2, 3], 0.06, 1000, 0.5);
    const easy = needChances(rs, [20000, 20000, 20000, 20000], [0, 1, 2, 3], 0.06, 1000, 0.5, 1.0);
    const hard = needChances(rs, [20000, 20000, 20000, 20000], [0, 1, 2, 3], 0.06, 1000, 0.5, 1.4);
    rs.forEach((_, k) => { expect(hard[k]).toBeGreaterThan(easy[k]); });
    expect(needChances(rs, [20000, 20000, 20000, 20000], [0, 1, 2, 3], 0.06, 1000, 0.5, null)).toEqual(table);
    // Riding: the group's power ÷ CP on the climb, set to 1.0 and to 1.3 (X5, no behaviour: the pace alone).
    const course = { ...stretches([[2000, 0], [1500, 0.05], [3000, 0]]), climbs: [{ fromM: 2000, toM: 3500 }] };
    const onClimb = (f: number | null) => {
      setSimOptions(f === null ? X5 : { ...X5, climbPace: [{ fromM: 2000, toM: 3500, f }] });
      let p = 0, c = 0;
      raceRun(course, drawRun(course, rs, null, 0, masterOf(rs, 1)), null, null, null, null, (rc) => {
        const g = rc.groups[0];
        if (g && g.members.length === rs.length && g.pos > 2100 && g.pos < 3400) for (const i of g.members) { p += rc.power[i] / rs[i].cp; c++; }
      });
      setSimOptions(X5);
      return p / c;
    };
    expect(onClimb(1.0)).toBeCloseTo(1.0, 1);
    expect(onClimb(1.3)).toBeGreaterThan(1.2);
    expect(onClimb(1.3)).toBeGreaterThan(onClimb(null));
  });
  it('climbDebt (TASK-42): lets a rider go only on a climb of 3 min+ with W′ in full debt', () => {
    const riders = [{ wPrime: 20000 }, { wPrime: 20000 }] as SimRider[];
    const climbs = [{ fromM: 1000, toM: 2000, seg: {} }, { fromM: 3000, toM: 3500, seg: {} }];
    const st = { climbs, riders, wbal: Float64Array.from([-20000, -19000]), climbS: Float64Array.from([LONG_S + 60, 90]) } as unknown as W2Run;
    setSimOptions(X5);
    expect(w2Spent(st, 0, 1500)).toBe(true);
    expect(w2Spent(st, 1, 1500)).toBe(false);
    expect(w2Spent(st, 0, 3200)).toBe(false);
    expect(w2Spent(st, 0, 2500)).toBe(false);
    setSimOptions(X4);
    expect(w2Spent(st, 0, 1500)).toBe(false);
    setSimOptions(X5);
  });
});

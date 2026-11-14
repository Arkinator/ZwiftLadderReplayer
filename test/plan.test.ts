import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LineupRider } from '../src/kernel/model/lineup';
import type { RiderProfile } from '../src/kernel/model/types';
import { simCourse, stretches } from '../src/kernel/plan/course';
import { aeroShare, layOut, rideTo, riderPos, spacingS, speedAt, startRace, step, tailOf, WHY_CHOICE, WHY_LEGS, type Policy } from '../src/kernel/plan/engine';
import { CDA_75, onTheDay, simRider, type SimRider } from '../src/kernel/plan/rider';
import { mulberry32 } from '../src/kernel/plan/random';
import { GROUP_GAP_S, hardTest } from '../src/kernel/plan/hardtest';
import { setSimOptions, simOptions } from '../src/kernel/plan/options';

const rider = (id: number, kg: number, cpWkg: number, wPrime = 18000): SimRider => ({
  id, name: `R${id}`, side: id % 2 ? 'away' : 'home', weightKg: kg, cp: cpWkg * kg, wPrime,
  p5: cpWkg * kg * 3.5, p15: cpWkg * kg * 2.8, cda: CDA_75 * (kg / 75) ** 0.425, from: 'bests', noData: false,
});

/** Everyone at a share of their CP at the front, holding the wheel with all they have. */
const steady = (share: number): Policy => (race, i) => ({ power: race.riders[i].cp * share, hold: Infinity });
/** Flat out: as hard as the rider can for the rest of a `secs` effort. */
const flatOut = (secs: number): Policy => (race, i) => {
  const r = race.riders[i];
  return { power: r.cp + race.wbal[i] / Math.max(10, secs - race.t), hold: Infinity };
};

const lineupRider = (bests: Partial<LineupRider['bests']['d90']>, extra: Partial<LineupRider> = {}): LineupRider => ({
  id: 1, name: 'A', side: 'home', notRacing: false, racesPlayed: 12,
  bests: { d30: { wkg: {}, w: {} }, d90: { wkg: {}, w: {}, ...bests }, all: { wkg: {}, w: {} } }, ...extra,
});

describe('plan: riders', () => {
  // The scouted numbers, without X5's CP and W′ scales.
  const before = simOptions();
  beforeEach(() => setSimOptions({ ...before, cpScale: undefined, wPrimeScale: undefined }));
  afterEach(() => setSimOptions(before));

  it('fits CP and W′ from the 90-day bests, with the weight from W over W/kg', () => {
    const r = simRider(lineupRider({
      w: { 5: 1000, 15: 800, 120: 400, 300: 330, 600: 300, 1200: 285 },
      wkg: { 5: 12.5, 15: 10, 120: 5, 300: 4.125, 600: 3.75, 1200: 3.5625 },
    }));
    expect(r.weightKg).toBeCloseTo(80, 5);
    expect(r.cp).toBeGreaterThan(260);
    expect(r.cp).toBeLessThan(290);
    expect(r.wPrime).toBeGreaterThan(10000);
    expect(r).toMatchObject({ p5: 1000, p15: 800, noData: false });
  });

  it('gives a rider without bests their category’s typical numbers', () => {
    const r = simRider(lineupRider({}, { roster: { category: 'C', weightKg: 70 } as LineupRider['roster'] }));
    expect(r).toMatchObject({ noData: true, weightKg: 70 });
    expect(r.cp / 70).toBeCloseTo(2.9, 5);
  });

  it('without bests takes Zwift’s estimates as they stood before the race, and the profile’s category', () => {
    const d = (date: string, value: number) => ({ date, value });
    const p = { id: 1, category: 'D', weightKg: [d('2026-09-01', 70)], zftp: [d('2026-09-01', 180), d('2026-11-01', 250)], zmap: [d('2026-09-01', 215)] } as unknown as RiderProfile;
    const r = simRider(lineupRider({}), p, '2026-10-10');
    expect(r).toMatchObject({ from: 'zwift', noData: false, weightKg: 70, cp: 180 });
    // (215 − 180) × 300 s, under D's typical 130 J/kg.
    expect(r.wPrime).toBeCloseTo(9100, 0);
    const none = simRider(lineupRider({}), { ...p, zftp: [], zmap: [] }, '2026-10-10');
    expect(none).toMatchObject({ from: 'typical', noData: true });
    expect(none.cp / 70).toBeCloseTo(2.3, 5);
  });

  it('scales CP and W′ for every rider, however scouted (W1.4)', () => {
    const d = (date: string, value: number) => ({ date, value });
    const p = { id: 1, category: 'D', weightKg: [d('2026-09-01', 70)], zftp: [d('2026-09-01', 180)], zmap: [d('2026-09-01', 215)] } as unknown as RiderProfile;
    const fitted = () => lineupRider({ w: { 5: 1000, 15: 800, 120: 400, 300: 330, 600: 300, 1200: 285 }, wkg: { 5: 12.5, 15: 10, 120: 5, 300: 4.125, 600: 3.75, 1200: 3.5625 } });
    const all = () => [simRider(fitted()), simRider(lineupRider({}), p, '2026-10-10'), simRider(lineupRider({}, { roster: { category: 'C', weightKg: 70 } as LineupRider['roster'] }))];
    const plain = all();
    setSimOptions({ ...before, cpScale: 1.1, wPrimeScale: 1.2 });
    all().forEach((r, k) => { expect(r.cp).toBeCloseTo(plain[k].cp * 1.1, 6); expect(r.wPrime).toBeCloseTo(plain[k].wPrime * 1.2, 6); });
  });

  it('holds W′ to what the 1-minute best allows', () => {
    const r = simRider(lineupRider({ w: { 60: 400, 120: 360, 300: 330, 600: 300, 1200: 285 }, wkg: { 60: 5, 120: 4.5, 300: 4.125, 600: 3.75, 1200: 3.5625 } }));
    expect(r.cp + r.wPrime / 60).toBeLessThanOrEqual(400.5);
  });

  it('varies form on the day around the rider’s numbers', () => {
    const base = Array.from({ length: 400 }, (_, i) => rider(i, 75, 4));
    const day = onTheDay(base, mulberry32(1), 0.03).map((r) => r.cp / 300);
    const mean = day.reduce((a, b) => a + b, 0) / day.length;
    expect(mean).toBeCloseTo(1, 1);
    expect(Math.max(...day)).toBeGreaterThan(1.05);
  });
});

describe('plan: course', () => {
  it('takes the grade from the profile', () => {
    const c = simCourse({ km: [0, 1, 2], alt: [0, 0, 50], distanceKm: 2 });
    expect(c.lengthM).toBe(2000);
    expect(c.grade[10]).toBeCloseTo(0, 5);
    expect(c.grade[60]).toBeCloseTo(0.05, 5);
  });
});

describe('plan: engine', () => {
  it('rides at a Zwift-like speed: 250 W solo on the flat about 39 km/h', () => {
    const v = speedAt(rider(1, 75, 4), 250, 0) * 3.6;
    expect(v).toBeGreaterThan(38);
    expect(v).toBeLessThan(41);
  });

  it('keeps equal riders together, strung out over the group\'s length', () => {
    const race = rideTo(startRace(stretches([[5000, 0], [2000, 0.06], [5000, 0]]), [1, 2, 3, 4].map((id) => rider(id, 75, 3.5))), steady(0.9));
    expect(race.groups).toHaveLength(0);
    const times = [...race.finish].sort((a, b) => a - b);
    // One group over the line, its riders in its order a few tenths of a second apart (TASK-70: real groups of four are 1.5 s long).
    expect(times[3] - times[0]).toBeGreaterThan(0.5);
    expect(times[3] - times[0]).toBeLessThan(2.5);
    for (let k = 1; k < 4; k++) expect(times[k] - times[k - 1]).toBeLessThan(1);
  });

  it('gives a group a length: its riders behind its head at the real spacing, in its order', () => {
    // Real chains (TASK-70): a pair 0.65 s apart at 32 km/h, the gaps tighter in a bigger group, longer up a climb at the same speed.
    expect(spacingS(0, 2, 9, 0)).toBeCloseTo(0.61, 1);
    expect(spacingS(4, 10, 9, 0)).toBeLessThan(spacingS(0, 10, 9, 0));
    expect(spacingS(4, 10, 9, 0)).toBeLessThan(0.25);
    expect(spacingS(0, 4, 6, 0.06)).toBeGreaterThan(spacingS(0, 4, 6, 0));
    expect(spacingS(3, 4, 9, 0)).toBe(0);
    const race = startRace(stretches([[8000, 0]]), [1, 2, 3, 4, 5, 6, 7, 8].map((id) => rider(id, 75, 3.5)), 1000, 11);
    race.groups[0].members = [3, 1, 0, 2, 7, 6, 5, 4];
    const len = layOut(race, race.groups[0]), g = race.groups[0];
    expect(len / 11).toBeGreaterThan(1.2);
    expect(len / 11).toBeLessThan(2.5);
    expect(riderPos(race, g, 3)).toBe(1000);
    expect(tailOf(race, g)).toBeCloseTo(1000 - len, 6);
    for (let k = 1; k < 8; k++) expect(riderPos(race, g, g.members[k])).toBeLessThan(riderPos(race, g, g.members[k - 1]));
  });

  it('drops a rider from their place in the group', () => {
    const race = startRace(stretches([[8000, 0]]), [1, 2, 3, 4, 5, 6].map((id) => rider(id, 75, 3.5)), 1000, 10);
    layOut(race, race.groups[0]);
    const at = riderPos(race, race.groups[0], 5);
    // The last rider can't hold the wheel: they leave from where they rode, behind the head.
    step(race, (r, i) => ({ power: r.riders[i].cp * 0.9, hold: i === 5 ? 0 : Infinity }));
    const g = race.groups.find((x) => x.members.includes(5))!;
    expect(g.members).toEqual([5]);
    expect(g.pos).toBeLessThan(race.groups[0].pos - 5);
    expect(Math.abs(g.pos - (at + g.v))).toBeLessThan(2 * g.v);
  });

  it('marks why a rider left their group, on their legs or by choice, until their group catches one (TASK-71, TASK-74)', () => {
    const race = startRace(stretches([[8000, 0]]), [rider(1, 75, 4.5), rider(2, 75, 4.5), rider(3, 75, 3), rider(4, 75, 4.5)], 1000, 11);
    layOut(race, race.groups[0]);
    race.wbal[2] = 0;
    // The group rides hard: the weak rider, W′ empty, can't pay it; the fourth lets it go.
    step(race, (_, i) => ({ power: 4.5 * 75 * 1.2, hold: i === 3 ? 0 : Infinity }));
    expect(race.groups.find((g) => g.members.includes(2))!.members).not.toContain(0);
    expect(race.groups.find((g) => g.members.includes(3))!.members).not.toContain(0);
    expect([...race.why]).toEqual([0, 0, WHY_LEGS, WHY_CHOICE]);
    // Rested, they ride back up to the two ahead and are theirs again.
    race.wbal[2] = 15000;
    race.groups = [{ pos: 1300, v: 9, members: [0, 1] }, { pos: 1280, v: 10, members: [2] }];
    rideTo(race, (r, i) => ({ power: i === 2 ? 600 : r.riders[i].cp * 0.7, hold: Infinity }), 2500);
    expect(race.groups.find((g) => g.members.includes(2))!.members).toContain(0);
    expect(race.why[2]).toBe(0);
  });

  it('lets the stronger rider go on a climb ridden flat out', () => {
    const race = startRace(stretches([[3000, 0.07]]), [rider(1, 70, 4.5), rider(2, 70, 3.5)], 0, 5);
    rideTo(race, flatOut(600));
    expect(race.finish[0]).toBeLessThan(race.finish[1] - 20);
  });

  it('is faster in a group than alone at the same power', () => {
    expect(aeroShare(1)).toBe(1);
    expect(aeroShare(2)).toBeLessThan(1);
    expect(aeroShare(8)).toBeLessThan(aeroShare(2));
    const ride = (n: number) => rideTo(startRace(stretches([[10000, 0]]), Array.from({ length: n }, (_, i) => rider(i, 75, 3.5))), steady(0.8)).finish[0];
    expect(ride(4)).toBeLessThan(ride(1) - 15);
  });

  it('drops a rider who can’t hold the pace, and the gap grows', () => {
    const race = startRace(stretches([[4000, 0.06], [3000, 0]]), [rider(1, 70, 4.6), rider(2, 70, 4.4), rider(3, 70, 3.2)], 0, 6);
    rideTo(race, flatOut(500), 3500);
    expect(race.groups.length).toBeGreaterThanOrEqual(2);
    expect(race.groups.at(-1)!.members).toContain(2);
    expect(race.groups[0].pos - race.groups.at(-1)!.pos).toBeGreaterThan(100);
  });

  it('merges a group that rides up to the one ahead', () => {
    const race = startRace(stretches([[8000, 0]]), [rider(1, 75, 3), rider(2, 75, 4.5), rider(3, 75, 4.5)]);
    race.groups = [{ pos: 200, v: 9, members: [0] }, { pos: 0, v: 10, members: [1, 2] }];
    // The leader rides easy; the two behind chase hard and catch them.
    rideTo(race, (r, i) => ({ power: r.riders[i].cp * (i === 0 ? 0.7 : 0.95), hold: Infinity }), 3000);
    expect(race.groups).toHaveLength(1);
    expect(race.groups[0].members.sort()).toEqual([0, 1, 2]);
  });

  it('is the same run for the same seed', () => {
    const run = (seed: number) => {
      const riders = onTheDay([1, 2, 3, 4, 5, 6].map((id) => rider(id, 72, 3.8)), mulberry32(seed), 0.04);
      return [...rideTo(startRace(stretches([[2000, 0], [1500, 0.08], [2000, 0]]), riders), flatOut(400)).finish];
    };
    expect(run(7)).toEqual(run(7));
    expect(run(7)).not.toEqual(run(8));
  });
});

describe('plan: hard test', () => {
  // 3 km flat, a 2 km climb at 6 %, 3 km flat.
  const course = stretches([[3000, 0], [2000, 0.06], [3000, 0]]);

  it('puts the strongest climbers in front at the top, and counts the teams', () => {
    const riders = [rider(0, 65, 4.6), rider(1, 70, 4.5), rider(2, 75, 3.6), rider(3, 80, 3.3), rider(4, 72, 3.4), rider(5, 68, 3.5)];
    const h = hardTest(course, riders, 3000, 5000, 100);
    expect(h.afterM).toBe(7000);
    const top = Object.fromEntries(h.riders.map((r) => [r.id, r.top]));
    // The two climbers are close: whoever is weaker on the day empties W′ in the wheel and loses a few seconds.
    expect(top[0]).toBeGreaterThan(0.6);
    expect(top[0] + top[1]).toBeGreaterThan(1);
    for (const id of [2, 3, 4, 5]) expect(top[id]).toBe(0);
    expect(h.sizes.top.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    expect(h.sizes.top[0] + h.sizes.top[1]).toBe(1);
    expect(h.perTeam.top.home).toBeCloseTo(top[0], 5);
    expect(h.gapTop).toBeGreaterThan(GROUP_GAP_S);
    // Whoever was dropped spent all their W′ trying to hold on.
    expect(h.riders.find((r) => r.id === 3)!.wbalTop).toBeLessThan(0.1);
  });

  it('gives climb times, the watts to hold the front, solo pacing and points', () => {
    const riders = [rider(0, 65, 4.6), rider(1, 70, 4.5), rider(2, 75, 3.6), rider(3, 80, 3.3)];
    const h = hardTest(course, riders, 3000, 5000, 100);
    const by = Object.fromEntries(h.riders.map((r) => [r.id, r]));
    // 2 km at 6 % at 5–6 W/kg (CP and W′ spent): four to seven minutes.
    expect(h.frontS).toBeGreaterThan(240);
    expect(h.frontS).toBeLessThan(450);
    expect(by[3].climbS).toBeGreaterThan(h.frontS);
    expect(by[3].gapS).toBeGreaterThan(GROUP_GAP_S);
    // Dropped riders would need more than they can ride steady; the climbers what they paid.
    expect(by[3].needW).toBeGreaterThan(by[3].soloW);
    expect(by[0].frontW!).toBeGreaterThan(riders[0].cp);
    expect(by[3].frontW).toBeNull();
    // Pacing alone empties W′ at the top: CP + W′ / time.
    expect(by[2].soloW).toBeCloseTo(riders[2].cp + riders[2].wPrime / by[2].soloS, 0);
    // 4 riders: 10 + 9 + 8 + 7 points a run.
    expect(h.points.home + h.points.away).toBeCloseTo(34, 5);
    expect(by[0].points).toBeGreaterThan(by[3].points);
  });

  it('keeps equal riders together over the top', () => {
    const h = hardTest(course, [0, 1, 2, 3].map((id) => rider(id, 72, 3.8)), 3000, 5000, 50, 0);
    expect(h.together).toBe(1);
    expect(h.sizes.top[2]).toBe(1);
  });

  it('measures "after" at the line on a summit finish', () => {
    const h = hardTest(stretches([[1000, 0], [1500, 0.08]]), [rider(0, 65, 4.5), rider(1, 75, 3.2)], 1000, 2500, 20);
    expect(h.afterM).toBe(2500);
    expect(h.riders[0].top).toBe(1);
    expect(h.riders[1].top).toBe(0);
    expect(h.riders[1].after).toBe(0);
  });
});

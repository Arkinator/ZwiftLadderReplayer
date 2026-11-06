import { describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import { result } from '../src/kernel/plan/baseline';
import { typicalBehaviour, type Behaviour } from '../src/kernel/plan/behaviour';
import { simCourse } from '../src/kernel/plan/course';
import { rideRange, runPlan, type Plan } from '../src/kernel/plan/plan';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';
import { replayPage, watchRun } from '../src/kernel/plan/watch';
import { raceCourse, slimTrack } from '../src/kernel/scout/course';

const rider = (id: number, side: 'home' | 'away', cp = 3.6, p15 = 9.3): SimRider => ({
  id, name: `R${id}`, side, weightKg: 75, cp: cp * 75, wPrime: 15000, p5: p15 * 1.25 * 75, p15: p15 * 75, cda: CDA_75, from: 'bests', noData: false,
});
const riders = [rider(1, 'home', 3.85, 8), rider(2, 'away', 3.7, 11), rider(3, 'home', 3.6, 9), rider(4, 'away', 3.7, 11)];
const bs: Behaviour[] = riders.map((r) => typicalBehaviour(r.id));

// A lap that goes round: 0.5 km east, a climb north, back west and down south (about 2.2 km), a 300 m lead-in from the south.
const lapPts = (): [number, number, number][] => {
  const out: [number, number, number][] = [];
  const leg = (n: number, f: (u: number) => [number, number, number]) => { for (let i = 0; i < n; i++) out.push(f(i / n)); };
  leg(20, (u) => [0, 0.0045 * u, 10]);
  leg(20, (u) => [0.0054 * u, 0.0045, 10 + 30 * u]);
  leg(20, (u) => [0.0054, 0.0045 * (1 - u), 40]);
  leg(20, (u) => [0.0054 * (1 - u), 0, 40 - 30 * u]);
  out.push([0, 0, 10]);
  return out;
};
const leadIn: [number, number, number][] = Array.from({ length: 4 }, (_, i) => [-0.0027 + i * 0.0009, 0, 10]);
const rc = raceCourse(JSON.stringify({ leadIn, lap: lapPts() }), null, 3)!;
const course = simCourse(rc);
const plan: Plan = { side: 'home', focus: 1, moves: [{ type: 'attack', riders: [1], fromM: rc.leadInKm * 1000 + 1000, intensity: { cp: 1.8 }, shape: 'steady', until: { m: rc.leadInKm * 1000 + 1700 } }] };
const meta = { title: 'Plan A · a typical run', teams: { home: 'Home', away: 'Away' }, date: '2026-10-28T18:00:00Z', world: 'Watopia', route: 'Test loop' };

describe('watching a run', () => {
  it('rides run k again exactly as the planner rode it', () => {
    const k = 7, r = rideRange(course, riders, bs, plan, null, 0.06, 1, k, k + 1, true);
    const mine = watchRun(course, riders, bs, plan, 0.06, 1, k, true), base = watchRun(course, riders, bs, plan, 0.06, 1, k, false);
    expect([...mine.finish]).toEqual([...r.mine![0].finish]);
    expect([...base.finish]).toEqual([...r.base![0].finish]);
    // A second of the ride for every second of the race, up to the line.
    for (let i = 0; i < riders.length; i++) expect(mine.pos[i].length).toBe(Math.ceil(mine.finish[i]));
  });

  it('names a run for each result, the commonest first', () => {
    const r = runPlan(course, riders, bs, plan, 60, 0.06, 1);
    expect(r.typical.length).toBeGreaterThan(0);
    expect(r.typical.reduce((s, t) => s + t.share, 0)).toBeCloseTo(1, 5);
    for (let j = 1; j < r.typical.length; j++) expect(r.typical[j].share).toBeLessThanOrEqual(r.typical[j - 1].share);
    // The run named has the result it stands for.
    const t = r.typical[0], tr = watchRun(course, riders, bs, plan, 0.06, 1, t.k, true);
    expect(result(riders, tr.finish).team).toEqual(t.points);
    expect(r.base.typical.length).toBeGreaterThan(0);
  });

  it('writes a replay page the replay viewer reads: the course, the order, the scores', () => {
    const tr = watchRun(course, riders, bs, plan, 0.06, 1, 3, true);
    const race = parseReplay(replayPage(tr, riders, rc, rc.track!, meta));
    expect(race.course.total).toBeGreaterThan(course.lengthM - 30);
    expect(race.course.total).toBeLessThan(course.lengthM + 30);
    expect(race.course.laps).toBe(3);
    const { order, team } = result(riders, tr.finish);
    const byPlace = race.riders.filter((r) => r.finishPos !== null).sort((a, b) => a.finishPos! - b.finishPos!).map((r) => r.id);
    expect(byPlace).toEqual(order.filter((i) => !Number.isNaN(tr.finish[i])).map((i) => riders[i].id));
    expect(race.teams.home.score).toBe(team.home);
    expect(race.eventName).toBe(meta.title);
    // Every rider's matched distance follows the sim's, lap after lap.
    for (const r of race.riders) {
      const i = riders.findIndex((x) => x.id === r.id), s = r.stream!;
      for (const at of [60, 300, 600]) if (at < tr.pos[i].length) expect(Math.abs(s.d[at] - tr.pos[i][at])).toBeLessThan(15);
    }
    // Over the line at the sim's time.
    for (const r of race.riders) {
      const i = riders.findIndex((x) => x.id === r.id);
      expect(Math.abs(r.lineTime! - tr.finish[i])).toBeLessThan(2);
    }
  });

  it('draws a group as a line, the freshest at the front, closed up at the line', () => {
    const tr = watchRun(course, riders, bs, null, 0.06, 1, 0, false), at = 120;
    // Two minutes in, the four still ride together: in a line, about 2 m apart, none on another's spot.
    const ps = riders.map((_, i) => tr.pos[i][at]).sort((a, b) => b - a);
    expect(ps[0] - ps[3]).toBeGreaterThan(4);
    expect(ps[0] - ps[3]).toBeLessThan(10);
    for (let k = 1; k < 4; k++) expect(ps[k - 1] - ps[k]).toBeGreaterThan(0.5);
    const front = riders.findIndex((_, i) => tr.pos[i][at] === ps[0]), back = riders.findIndex((_, i) => tr.pos[i][at] === ps[3]);
    expect(tr.wbal[front][at] / riders[front].wPrime).toBeGreaterThanOrEqual(tr.wbal[back][at] / riders[back].wPrime);
  });

  it('goes round a circle on no map without the route\'s track', () => {
    const tr = watchRun(course, riders, bs, null, 0.06, 1, 0, false);
    const race = parseReplay(replayPage(tr, riders, { ...rc, track: undefined }, null, meta));
    expect(race.world).toBe('Simulated');
    expect(Math.abs(race.course.total - course.lengthM)).toBeLessThan(30);
    expect(race.riders.every((r) => r.finishPos !== null)).toBe(true);
  });
});

describe('a route\'s track, thinned', () => {
  it('keeps corners and crests, drops points on a straight', () => {
    const straight: [number, number, number][] = Array.from({ length: 50 }, (_, i) => [i * 0.0001, 0, 5]);
    expect(slimTrack(straight)).toHaveLength(2);
    const kinked: [number, number, number][] = [...straight, ...Array.from({ length: 50 }, (_, i): [number, number, number] => [0.0049, (i + 1) * 0.0001, 5])];
    expect(slimTrack(kinked)).toHaveLength(3);
    const crest: [number, number, number][] = straight.map(([a, b], i) => [a, b, i === 25 ? 9 : 5]);
    expect(slimTrack(crest).length).toBeGreaterThan(2);
  });
});

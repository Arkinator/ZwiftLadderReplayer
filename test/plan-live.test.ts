import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeRace } from '../src/kernel/analysis';
import { parseReplay } from '../src/kernel/ladder/replay';
import { behaviours } from '../src/kernel/plan/behaviour';
import { simCourse } from '../src/kernel/plan/course';
import { winChance } from '../src/kernel/plan/options';
import { chanceOf, gunStart, liveRange, livePlan, pairedOf, simOfRace, startAt, strideOf } from '../src/kernel/plan/live';
import { drawRun, raceRun } from '../src/kernel/plan/racing';
import { masterOf, result } from '../src/kernel/plan/baseline';
import { FORM_SPREAD } from '../src/kernel/plan/hardtest';
import { simRider } from '../src/kernel/plan/rider';
import { withBests } from '../src/kernel/scout/bests';
import { lineupOfRace } from '../src/kernel/scout/fromRace';
import { unpackShare } from '../src/kernel/share/gist';

// Races already ridden, judged as they went (shared races kept out of git; skipped without them).
const RACES = ['e92c29', '417494', '5aba12', 'c21333', 'ff2d64', 'bde943', '61298a', '7b219e'].map((g) => `replay-gist-${g}.zra`)
  .map((f) => new URL(`../${f}`, import.meta.url)).filter((u) => existsSync(u));

async function load(file: URL) {
  const shared = await unpackShare(readFileSync(file, 'utf8'));
  const race = parseReplay(shared.replay);
  const lineup = lineupOfRace(race), day = lineup.date!;
  const profile = (id: number) => shared.profiles.find((p) => p.id === id);
  const riders = lineup.riders.map((r) => simRider(withBests(r, profile(r.id), Date.now(), day), profile(r.id), day));
  const course = simCourse(lineup.course!);
  return { race, riders, course, bs: behaviours(riders, []), analysis: analyzeRace(race) };
}

describe.skipIf(!RACES.length)('plan: a race ridden, judged as it went', () => {
  it('reads the race as it stood: groups front first, W′ spent, riders over the line', async () => {
    const { race, riders, course } = await load(RACES[0]);
    const mid = startAt(race, riders, course.lengthM, 600);
    expect(mid.groups.length).toBeGreaterThan(0);
    for (let g = 1; g < mid.groups.length; g++) expect(mid.groups[g].pos).toBeLessThan(mid.groups[g - 1].pos);
    expect(mid.groups.flatMap((g) => g.members).length).toBeLessThanOrEqual(riders.length);
    const end = Math.max(...race.riders.map((r) => r.lineTime ?? 0));
    const over = startAt(race, riders, course.lengthM, end + 1);
    expect(over.groups.length).toBe(0);
  });

  it('races at the gun only the riders who start (TASK-55): one with no data is in no group and scores nothing', async () => {
    const { race, riders, course, bs } = await load(RACES[0]);
    expect(gunStart(race, riders, course)).toBeNull();
    const out = race.riders.find((r) => r.id === riders[0].id)!;
    out.stream = null;
    const gun = gunStart(race, riders, course)!;
    expect(gun.t).toBe(0);
    expect(gun.groups.flatMap((g) => g.members).sort((a, b) => a - b)).toEqual(riders.map((_, i) => i).slice(1));
    const master = masterOf(riders, 1);
    for (let k = 0; k < 5; k++) {
      const { pts } = result(riders, raceRun(course, drawRun(course, riders, bs, FORM_SPREAD, master), bs, null, null, gun).finish);
      expect(pts[0]).toBe(0);
    }
  });

  it('rides on from every moment: the curve, and each move before, after and forced', async () => {
    // All eight with PLAN_FIT (a minute or so, printed); two otherwise.
    for (const file of process.env.PLAN_FIT ? RACES : RACES.slice(0, 2)) {
      const { race, riders, course, bs, analysis } = await load(file);
      const lp = livePlan(race, analysis, riders, course.lengthM, process.env.PLAN_FIT ? 10 : 4);
      const runs = process.env.PLAN_FIT ? 100 : 20;
      const pts = liveRange(course, riders, bs, lp.starts, lp.jobs, runs, FORM_SPREAD, 1, 0, lp.jobs.length * runs);
      const real = race.riders.filter((r) => r.finishPos && !r.dq).sort((x, y) => x.finishPos! - y.finishPos!);
      const score = { home: 0, away: 0 };
      real.forEach((r, i) => { score[r.side] += Math.max(0, 10 - i); });
      const S = strideOf(riders.length);
      const curve = lp.curve.map((c) => chanceOf(pts, S, c.job, runs, 'home').win);
      if (process.env.PLAN_FIT) {
        console.log(`${race.routeName}: real ${score.home}–${score.away}; home win ${curve.map((w) => Math.round(w * 100)).join(' ')}`);
        for (const m of lp.moves) {
          const i = riders.findIndex((r) => r.id === m.move.rider);
          const b = chanceOf(pts, S, m.before, runs, m.move.side, i), a = chanceOf(pts, S, m.after, runs, m.move.side, i), p = pairedOf(pts, S, m.forced, m.before, runs, m.move.side, i);
          const name = race.riders.find((r) => r.id === m.move.rider)!.name;
          console.log(`  ${Math.floor(m.move.t0 / 60)}:${String(m.move.t0 % 60).padStart(2, '0')} ${name} (${m.move.side}) ${m.move.kind} ${m.move.t1 - m.move.t0 + 1}s ${Math.round(m.move.power)}W: ${Math.round(b.win * 100)}% → ${Math.round(a.win * 100)}%, own ${b.own.toFixed(1)} → ${a.own.toFixed(1)}, team ${b.points.toFixed(1)} → ${a.points.toFixed(1)}; forced own ${p.dOwn.toFixed(2)}, team ${p.dPoints.toFixed(2)}`);
        }
      }
      expect(curve.every((w) => w >= 0 && w <= 1)).toBe(true);
      expect(lp.jobs.length).toBe(lp.curve.length + 3 * lp.moves.length);
      // A move forced from a moment rides the same draws as that moment without it.
      for (const m of lp.moves) expect(lp.jobs[m.forced].start).toBe(lp.jobs[m.before].start);
    }
  }, 300_000);
});

describe.skipIf(!RACES.length)('plan: the race for the sim, with their ZwiftPower races', () => {
  it('takes bests from ZwiftPower races before the race day, not from that day', async () => {
    const shared = await unpackShare(readFileSync(RACES[0], 'utf8'));
    const race = parseReplay(shared.replay);
    for (const r of race.riders) r.profile = shared.profiles.find((p) => p.id === r.id) ?? null;
    const base = simOfRace(race)!;
    expect(simOfRace(race, new Map())!.riders).toEqual(base.riders);
    const me = base.riders[0], before = new Date(Date.parse(base.day) - 5 * 86_400_000).toISOString().slice(0, 10);
    // A ZwiftPower race far above anything they rode: 1.5 × their CP for 20 min, and so on.
    const strong = (date: string) => ({ date, curveW: Object.fromEntries([5, 15, 60, 120, 300, 600, 1200].map((d) => [d, Math.round(me.cp * 1.5 * (1 + 60 / d))])), curveWkg: {} });
    const on = simOfRace(race, new Map([[me.id, [strong(base.day)]]]))!;
    expect(on.riders[0]).toEqual(me);
    const got = simOfRace(race, new Map([[me.id, [strong(before)]]]))!;
    expect(got.riders[0].cp).toBeGreaterThan(me.cp * 1.3);
    expect(got.riders[0].from).toBe('bests');
    expect(got.riders.slice(1)).toEqual(base.riders.slice(1));
  });
});

describe('the win chance as shown (TASK-48 winChance)', () => {
  it('takes the counted chance to σ(k · logit p) by race share, the draws kept, the same for either side', () => {
    const pts: [number, number][] = [[0, 1.2], [0.5, 1.1], [0.75, 1], [1, 1]];
    const c = winChance({ win: 0.6, draw: 0.1, loss: 0.3 }, 0, pts);
    const p = 0.65, q = 1 / (1 + ((1 - p) / p) ** 1.2);
    expect(c.win + c.draw / 2).toBeCloseTo(q, 9);
    expect(c.draw).toBe(0.1);
    expect(c.win + c.draw + c.loss).toBeCloseTo(1, 9);
    // The other side's chance is the complement.
    const o = winChance({ win: 0.3, draw: 0.1, loss: 0.6 }, 0, pts);
    expect(o.win + o.draw / 2).toBeCloseTo(1 - q, 9);
    // Halfway between points, k halfway; from 75 % on as counted; 0, ½ and 1 stay.
    const m = winChance({ win: 0.7, draw: 0, loss: 0.3 }, 0.25, pts);
    expect(m.win).toBeCloseTo(1 / (1 + (0.3 / 0.7) ** 1.15), 9);
    expect(winChance({ win: 0.7, draw: 0, loss: 0.3 }, 0.9, pts).win).toBeCloseTo(0.7, 12);
    for (const w of [0, 0.5, 1]) expect(winChance({ win: w, draw: 0, loss: 1 - w }, 0, pts).win).toBeCloseTo(w, 12);
    expect(winChance({ win: 0.7, draw: 0, loss: 0.3 }, 0, []).win).toBe(0.7);
  });
});

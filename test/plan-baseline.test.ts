import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import { valueAt } from '../src/kernel/ladder/profile';
import { baseline } from '../src/kernel/plan/baseline';
import { behaviours } from '../src/kernel/plan/behaviour';
import { simCourse, stretches } from '../src/kernel/plan/course';
import { CDA_75, simRider, type SimRider } from '../src/kernel/plan/rider';
import { withBests } from '../src/kernel/scout/bests';
import { forecast } from '../src/kernel/scout/forecast';
import { lineupOfRace } from '../src/kernel/scout/fromRace';
import { unpackShare } from '../src/kernel/share/gist';

const rider = (id: number, kg: number, cpWkg: number, p15Wkg = 9, wPrime = 15000): SimRider => ({
  id, name: `R${id}`, side: id % 2 ? 'away' : 'home', weightKg: kg, cp: cpWkg * kg, wPrime,
  p5: p15Wkg * kg * 1.2, p15: p15Wkg * kg, cda: CDA_75 * (kg / 75) ** 0.425, from: 'bests', noData: false,
});

describe('plan: baseline race', () => {
  it('ranks the stronger riders ahead on a hilly course, and adds up the points', () => {
    const course = stretches([[4000, 0], [1500, 0.06], [4000, 0], [1500, 0.06], [3000, 0]]);
    const riders = [rider(0, 70, 4.2), rider(1, 72, 3.9), rider(2, 75, 3.5), rider(3, 80, 3.1)];
    const b = baseline(course, riders, 60);
    const place = Object.fromEntries(b.riders.map((r) => [r.id, r.place]));
    expect(place[0]).toBeLessThan(place[2]);
    expect(place[2]).toBeLessThan(place[3]);
    // 4 riders: 10 + 9 + 8 + 7 a run; every run has one of each place.
    expect(b.points.home + b.points.away).toBeCloseTo(34, 5);
    for (const r of b.riders) expect(r.places.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 5);
    expect(b.win + b.draw + b.loss).toBeCloseTo(1, 5);
    expect(b.riders.find((r) => r.id === 3)!.gapS).toBeGreaterThan(10);
  });

  it('settles a flat race between equals in the sprint, by their 15 s power', () => {
    const riders = [rider(0, 75, 3.6, 11), rider(1, 75, 3.6, 9), rider(2, 75, 3.6, 9), rider(3, 75, 3.6, 9)];
    const b = baseline(stretches([[15000, 0]]), riders, 100);
    expect(b.frontSize).toBe(4);
    const sprinter = b.riders.find((r) => r.id === 0)!;
    expect(sprinter.places[0]).toBeGreaterThan(0.6);
    // Together to the end: no one is behind by more than the sprint.
    for (const r of b.riders) expect(r.gapS).toBeLessThan(5);
  });

  it('lets a rider with W′ spent lose the sprint', () => {
    // Same sprint, but one has a tiny W′: they fade once it is gone.
    const riders = [rider(0, 75, 3.6, 10, 3000), rider(1, 75, 3.6, 10, 15000)];
    const b = baseline(stretches([[10000, 0]]), riders, 100);
    expect(b.riders[1].places[0]).toBeGreaterThan(0.8);
  });
});

// The baseline against ladder races already ridden, and against the vELO forecast, with each rider
// as they stood before the race: shared races (gist content, with the riders' profiles; kept out of
// git, skipped without them). Eight races, 7–10 riders, flat to hilly; results from 1 to 15 points apart.
const RACES = ['e92c29', '417494', '5aba12', 'c21333', 'ff2d64', 'bde943', '61298a', '7b219e'].map((g) => `replay-gist-${g}.zra`)
  .map((f) => new URL(`../${f}`, import.meta.url)).filter((u) => existsSync(u));

describe.skipIf(!RACES.length)('plan: baseline against races ridden', () => {
  it('favours the team that won, and orders the riders about as well as vELO; racing as riders race, no worse', async () => {
    const rhos: { base: number; elo: number; racing: number }[] = [], wins: boolean[] = [], winsRacing: boolean[] = [], err = { base: 0, elo: 0, racing: 0 };
    for (const file of RACES) {
      const shared = await unpackShare(readFileSync(file, 'utf8'));
      const race = parseReplay(shared.replay);
      const lineup = lineupOfRace(race), day = lineup.date!;
      const profile = (id: number) => shared.profiles.find((p) => p.id === id);
      const riders = lineup.riders.map((r) => simRider(withBests(r, profile(r.id), Date.now(), day), profile(r.id), day, day));
      const b = baseline(simCourse(lineup.course!, lineup.route), riders);
      // Racing: everyone with the field's typical behaviour (the shared races carry no earlier races to scout).
      const br = baseline(simCourse(lineup.course!, lineup.route), riders, undefined, undefined, 1, behaviours(riders, []));
      const f = forecast(riders.map((r) => {
        const p = profile(r.id), v = p ? valueAt(p.velo1, `${day}T00:00:00Z`) : null;
        return { id: r.id, side: r.side === 'home' ? 0 : 1, rating: v || null };
      }))!;

      const real = race.riders.filter((r) => r.finishPos && !r.dq).sort((x, y) => x.finishPos! - y.finishPos!);
      const pts = { home: 0, away: 0 };
      real.forEach((r, i) => { pts[r.side] += Math.max(0, 10 - i); });
      // Spearman's rank correlation of expected places with what happened.
      const rho = (place: (id: number) => number) => {
        const order = [...real].sort((x, y) => place(x.id) - place(y.id)).map((r) => r.id), n = real.length;
        return 1 - (6 * real.reduce((s, r, i) => s + (i - order.indexOf(r.id)) ** 2, 0)) / (n * (n * n - 1));
      };
      const r = {
        base: rho((id) => b.riders.find((x) => x.id === id)!.place), elo: rho((id) => f.riders.find((x) => x.id === id)!.place),
        racing: rho((id) => br.riders.find((x) => x.id === id)!.place),
      };
      rhos.push(r);
      err.base += Math.abs(b.points.home - pts.home) / RACES.length;
      err.elo += Math.abs(f.a - pts.home) / RACES.length;
      err.racing += Math.abs(br.points.home - pts.home) / RACES.length;
      if (process.env.PLAN_FIT) console.log(`${lineup.route}: real ${pts.home}–${pts.away}; baseline ${b.points.home.toFixed(1)}–${b.points.away.toFixed(1)} (ρ ${r.base.toFixed(2)}); racing ${br.points.home.toFixed(1)}–${br.points.away.toFixed(1)} (ρ ${r.racing.toFixed(2)}); vELO ${f.a.toFixed(1)}–${f.b.toFixed(1)} (ρ ${r.elo.toFixed(2)})`);
      if (process.env.PLAN_FIT) console.log(`   ${lineup.riders.length} riders, ${lineup.course!.distanceKm.toFixed(1)} km, ${lineup.course!.climbM} m up; from ${riders.map((x) => x.from[0]).join("")}; win ${b.win.toFixed(2)}`);
      wins.push(Math.sign(b.points.home - b.points.away) === Math.sign(pts.home - pts.away));
      winsRacing.push(Math.sign(br.points.home - br.points.away) === Math.sign(pts.home - pts.away));
    }
    const mean = (k: 'base' | 'elo' | 'racing') => rhos.reduce((s, r) => s + r[k], 0) / rhos.length;
    if (process.env.PLAN_FIT) console.log(`winner ${wins.filter(Boolean).length}/${wins.length}; rank ρ ${mean('base').toFixed(2)} (vELO ${mean('elo').toFixed(2)}); score off by ${err.base.toFixed(1)} (vELO ${err.elo.toFixed(1)}); racing: winner ${winsRacing.filter(Boolean).length}, ρ ${mean('racing').toFixed(2)}, off by ${err.racing.toFixed(1)}`);
    // All eight, W2 (4 Nov): the winning team in 4 (vELO 4; the second Innsbruckring a coin toss, 27.4–27.6), the score off by 4.3 points (vELO 4.6),
    // rank ρ 0.43 (vELO 0.44). W1 had 6, 3.3 and 0.37 here; eight races are too few to rank engines: on the win-chance bench's 303 held races
    // W2 beats W1 by 0.037 Brier (backlog doc-3).
    expect(wins.filter(Boolean).length / wins.length).toBeGreaterThanOrEqual(0.5);
    expect(err.base).toBeLessThan(err.elo + 1);
    expect(mean('base')).toBeGreaterThan(mean('elo') - 0.2);
    // Racing with the field's typical behaviour: the winning team in 5, off by 3.8, ρ 0.54.
    expect(winsRacing.filter(Boolean).length).toBeGreaterThanOrEqual(wins.filter(Boolean).length - 1);
    expect(err.racing).toBeLessThan(err.base + 0.5);
    // TASK-70 (groups with a length): ρ 0.46, racing 0.43 (was 0.44 / 0.49): eight races move by a few hundredths; on TASK-63's
    // training folds (1,400 races each) the riders' order from the start was unchanged (place Spearman +0.000 to +0.007).
    expect(mean('racing')).toBeGreaterThan(mean('base') - 0.05);
    // 120 s (was 60 s): ~60 s on the shared machine, sim-w1-default as well; TASK-74's regroup adds a few seconds.
  }, 120_000);
});

import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import { valueAt } from '../src/kernel/ladder/profile';
import { baseline } from '../src/kernel/plan/baseline';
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

// The baseline against a ladder race already ridden, and against the vELO forecast: Innsbruckring,
// 2 laps, 10 riders, with each rider as they stood before it (shared race with the profiles; kept
// out of git, skipped without it). Real result: the away team 32–23.
const FILE = new URL('../replay-gist-e92c29.zra', import.meta.url);

describe.skipIf(!existsSync(FILE))('plan: baseline against Innsbruckring, raced', () => {
  it('has the winning team, the score within a few points, and the two first riders on top', async () => {
    const shared = await unpackShare(readFileSync(FILE, 'utf8'));
    const race = parseReplay(shared.replay);
    const lineup = lineupOfRace(race), day = lineup.date!;
    const profile = (id: number) => shared.profiles.find((p) => p.id === id);
    const riders = lineup.riders.map((r) => simRider(withBests(r, profile(r.id), Date.now(), day), profile(r.id), day));
    const b = baseline(simCourse(lineup.course!), riders);
    const f = forecast(riders.map((r) => {
      const p = profile(r.id), v = p ? valueAt(p.velo1, `${day}T00:00:00Z`) : null;
      return { id: r.id, side: r.side === 'home' ? 0 : 1, rating: v || null };
    }))!;

    const real = race.riders.filter((r) => r.finishPos).sort((x, y) => x.finishPos! - y.finishPos!);
    const realPts = { home: 0, away: 0 };
    real.forEach((r, i) => { realPts[r.side] += Math.max(0, 10 - i); });
    // Spearman's rank correlation of expected places with what happened.
    const rho = (place: (id: number) => number) => {
      const order = [...real].sort((x, y) => place(x.id) - place(y.id)).map((r) => r.id), n = real.length;
      return 1 - (6 * real.reduce((s, r, i) => s + (i - order.indexOf(r.id)) ** 2, 0)) / (n * (n * n - 1));
    };
    const simRho = rho((id) => b.riders.find((r) => r.id === id)!.place), eloRho = rho((id) => f.riders.find((r) => r.id === id)!.place);
    if (process.env.PLAN_FIT) console.log(`Innsbruckring: real ${realPts.home}–${realPts.away}; baseline ${b.points.home.toFixed(1)}–${b.points.away.toFixed(1)} (rank ρ ${simRho.toFixed(2)}); vELO ${f.a.toFixed(1)}–${f.b.toFixed(1)} (ρ ${eloRho.toFixed(2)})`);

    expect(realPts).toEqual({ home: 23, away: 32 });
    expect(b.loss).toBeGreaterThan(0.7);
    expect(Math.abs(b.points.home - realPts.home)).toBeLessThan(4);
    const top2 = [...b.riders].sort((x, y) => x.place - y.place).slice(0, 2).map((r) => r.id).sort();
    expect(top2).toEqual(real.slice(0, 2).map((r) => r.id).sort());
    // vELO orders this race better (ρ 0.53 against 0.27): the two the baseline has furthest off rode well under their numbers
    // (Close at 86 % of his CP; Budenaers on Zwift's estimates, 9 % under). See the overview doc.
    expect(simRho).toBeGreaterThan(0.2);
  });
});

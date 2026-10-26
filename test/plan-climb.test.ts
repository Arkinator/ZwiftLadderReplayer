import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import { simCourse } from '../src/kernel/plan/course';
import { hardTest } from '../src/kernel/plan/hardtest';
import { simRider } from '../src/kernel/plan/rider';
import { withBests } from '../src/kernel/scout/bests';
import { lineupOfRace } from '../src/kernel/scout/fromRace';
import { unpackShare } from '../src/kernel/share/gist';

// The hard test against a climb raced flat out: Innsbruckring's Leg Snapper on lap 1 of a ladder
// race, the ten riders together at the foot. The riders as they stood before it (bests from their
// earlier races, else Zwift's estimates), against who crossed the top first and each one's time up.
// The shared race (gist content, with the riders' profiles) holds personal data: kept out of git, skipped without it.

const FILE = new URL('../replay-gist-e92c29.zra', import.meta.url);

describe.skipIf(!existsSync(FILE))('plan: hard test against the Leg Snapper, raced', () => {
  it('has the two riders who crested first in front, and climb times within ten seconds on average', async () => {
    const shared = await unpackShare(readFileSync(FILE, 'utf8'));
    const race = parseReplay(shared.replay);
    const lineup = lineupOfRace(race), day = lineup.date!;
    const profile = (id: number) => shared.profiles.find((p) => p.id === id);
    const riders = lineup.riders.map((r) => simRider(withBests(r, profile(r.id), Date.now(), day), profile(r.id), day));
    const climb = lineup.course!.climbs.find((c) => c.gain > 20)!;
    const from = climb.fromKm * 1000, to = climb.toKm * 1000;
    const h = hardTest(simCourse(lineup.course!), riders, from, to, 200);

    // What happened: each rider's time from the foot to the top.
    const cross = (s: NonNullable<typeof race.riders[0]['stream']>, m: number) => {
      const i = s.d.findIndex((d) => d >= m);
      return s.t[i - 1] + (m - s.d[i - 1]) / Math.max(0.1, s.d[i] - s.d[i - 1]);
    };
    const real = new Map(race.riders.filter((r) => r.stream).map((r) => [r.id, { climb: cross(r.stream!, to) - cross(r.stream!, from), top: cross(r.stream!, to) }]));
    const first = Math.min(...[...real.values()].map((x) => x.top));
    const crested = [...real].filter(([, x]) => x.top - first < 2).map(([id]) => id);
    expect(crested).toHaveLength(2);
    for (const id of crested) expect(h.riders.find((r) => r.id === id)!.top).toBeGreaterThan(0.5);

    const err = h.riders.reduce((s, r) => s + Math.abs(r.climbS - real.get(r.id)!.climb), 0) / h.riders.length;
    if (process.env.PLAN_FIT) console.log(`Leg Snapper: mean |climb time error| ${err.toFixed(1)} s`);
    expect(err).toBeLessThan(10);
  });
});

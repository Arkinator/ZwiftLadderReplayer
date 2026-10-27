import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BASE_WHEEL, BASELINE, frameStages, plus, ROAD_FRAMES, ROAD_WHEELS, secondsSaved, wheelSetup } from '../src/kernel/gear/fit';
import { gearRide, rideOn } from '../src/kernel/gear/race';
import { parseReplay } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';

describe('gear: Zwift Insider tests as physics', () => {
  it('has the road frames and wheels, every frame with its upgrade stages', () => {
    expect(ROAD_FRAMES.length).toBeGreaterThan(80);
    expect(ROAD_WHEELS.length).toBeGreaterThan(50);
    expect(BASE_WHEEL).not.toBeNull();
    for (const f of ROAD_FRAMES) expect(f.stages.length).toBe(f.upgrades.length + 1);
  });

  it('gives back the tested seconds: stage 0 and wheels exactly, upgrade stages mostly within a second', () => {
    // Upgrades change one thing (a drivetrain both), so a stage need not land exactly; a few of the
    // site's numbers are slips (Liv Langma SL Advanced Disc, stage 5 climb: 7.4 s after 70.5).
    const errs: number[] = [];
    for (const f of ROAD_FRAMES) {
      frameStages(f).forEach((s, k) => {
        const got = secondsSaved(s);
        for (const i of [0, 1]) {
          if (k === 0) expect(Math.abs(got[i] - f.stages[0][i]), `${f.name} stage 0`).toBeLessThan(0.01);
          else errs.push(Math.abs(got[i] - f.stages[k][i]));
        }
      });
    }
    errs.sort((a, b) => a - b);
    expect(errs[Math.floor(errs.length * 0.95)]).toBeLessThan(1.5);
    for (const w of ROAD_WHEELS) {
      const [flat, climb] = secondsSaved(wheelSetup(w));
      expect(Math.abs(flat - w.road[0])).toBeLessThan(0.01);
      expect(Math.abs(climb - w.road[1])).toBeLessThan(0.01);
    }
  });

  it('changes only what an upgrade upgrades, the right way', () => {
    const aeroad = ROAD_FRAMES.find((f) => f.slug === 'canyon-aeroad')!;
    const st = frameStages(aeroad);
    aeroad.upgrades.forEach((u, k) => {
      const a = st[k], b = st[k + 1];
      if (u === 'Aero') { expect(b.cda).toBeLessThan(a.cda); expect(b.kg).toBe(a.kg); }
      else if (u === 'Weight') { expect(b.kg).toBeLessThan(a.kg); expect(b.cda).toBe(a.cda); }
      else if (u === 'Drivetrain') { expect(secondsSaved(b)[0]).toBeGreaterThan(secondsSaved(a)[0]); expect(secondsSaved(b)[1]).toBeGreaterThan(secondsSaved(a)[1]); }
      else expect(b).toEqual(a);
    });
  });
});

const RACE = new URL('../replay-gist-e92c29.zra', import.meta.url);
describe.skipIf(!existsSync(RACE))('gear: a race on another bike', () => {
  it('the same bike changes nothing; a lighter one saves most climbing, a slicker one most in the wind', async () => {
    const race = parseReplay((await unpackShare(readFileSync(RACE, 'utf8'))).replay);
    const ride = gearRide(race, race.riders.find((r) => r.lineTime !== null && r.stream)!.id)!;
    const own = plus(frameStages(ROAD_FRAMES.find((f) => f.slug === 'zwift-carbon')!)[0], BASELINE);
    const same = rideOn(ride, own, own);
    expect(same.watts).toBe(0);
    expect(same.low).toBe(0);
    expect(same.sprint).toBe(0);
    const [wind, draft, climb] = [0, 1, 2];
    const light = rideOn(ride, own, { ...own, kg: own.kg - 1 });
    expect(light.watts).toBeLessThan(0);
    expect(light.terrain[climb]).toBeLessThan(light.terrain[wind]);
    expect(light.low).toBeGreaterThanOrEqual(0);
    const slick = rideOn(ride, own, { ...own, cda: own.cda - 0.02 });
    expect(slick.terrain[wind]).toBeLessThan(slick.terrain[draft]);
    expect(slick.terrain[wind]).toBeLessThan(slick.terrain[climb]);
  });
});

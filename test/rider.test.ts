import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseProfile } from '../src/kernel/ladder/profile';
import type { RiderProfile } from '../src/kernel/model/types';
import { racesOf } from '../src/kernel/pages/preload';
import { knownRiders, rememberRiders } from '../src/kernel/pages/riders';
import { aggregate } from '../src/kernel/scout/aggregate';
import { analyseReplay, digestRace, type RaceDigest } from '../src/kernel/scout/digest';
import {
  attackBins, bestsSince, fieldAverage, fieldScouts, ftpWkgSeries, insights, lateShare, METRICS, racePlan, raceTags, sinceDays, terrainSplit, typeScores, veloDelta,
} from '../src/kernel/scout/rider';

const root = new URL('../', import.meta.url);
const REPLAYS = ['replay1.html', 'replay3.html', 'replayOld1.html'].filter((f) => existsSync(new URL(f, root)));
const PROFILES = existsSync(root) ? readdirSync(root).filter((f) => /^rider\d+\.html$/.test(f)) : [];

function profile(over: Partial<RiderProfile> = {}): RiderProfile {
  return {
    id: 1, name: 'Test Rider [TT]', category: 'C', categoryWomen: null, country: 'deu', heightCm: 180, racingAge: null,
    weightKg: [{ date: '2026-01-01T00:00:00Z', value: 80 }], ftp: [], zftp: [], zmap: [], vo2max: [], racingScore: [], velo1: [], velo2: [], wkg5min: [], races: [],
    ...over,
  };
}

describe('rider page helpers', () => {
  it('reads the vELO change of a race from the ratings either side of its day', () => {
    const p = profile({ velo1: [
      { date: '2026-09-30T06:00:00Z', value: 1100 },
      { date: '2026-10-01T06:00:00Z', value: 1110 },
      { date: '2026-10-02T06:00:00Z', value: 1125 },
    ] });
    // Raced on the evening of 1 Oct: rated 1110 that morning, 1125 the next.
    expect(veloDelta(p, '2026-10-01')).toBe(15);
    // Not rated yet after the last race.
    expect(veloDelta(p, '2026-10-02')).toBeNull();
  });

  it('turns estimated FTP into W/kg with the weight at the time', () => {
    const p = profile({ zftp: [{ date: '2026-02-01T00:00:00Z', value: 240 }, { date: '2026-03-01T00:00:00Z', value: 260 }], weightKg: [{ date: '2026-01-01T00:00:00Z', value: 80 }, { date: '2026-02-15T00:00:00Z', value: 78 }] });
    expect(ftpWkgSeries(p).map((e) => +e.value.toFixed(3))).toEqual([3, 3.333]);
  });

  it('scores rider types as percentiles, higher for higher power', () => {
    const low = typeScores({ wkg: { 5: 8, 15: 7, 30: 6, 60: 4.5, 120: 3.8, 300: 3.2, 1200: 2.8 }, w: { 1200: 220 } }, 'male');
    const high = typeScores({ wkg: { 5: 16, 15: 13, 30: 10, 60: 8, 120: 6.5, 300: 5.5, 1200: 4.8 }, w: { 1200: 380 } }, 'male');
    expect(low.map((t) => t.type)).toEqual(['Sprinter', 'Puncheur', 'Pursuiter', 'Climber', 'Time trialist']);
    low.forEach((t, k) => {
      expect(t.score).toBeGreaterThanOrEqual(0);
      expect(high[k].score!).toBeGreaterThan(t.score!);
      expect(high[k].score!).toBeLessThanOrEqual(100);
    });
  });

  it('takes power bests from the ladder races in the window', () => {
    const race = (date: string, w5: number) => ({ resultId: 1, eventId: 1, date, team: 'A', opponent: 'B', route: '', world: '', result: null, teamScore: null, opponentScore: null, position: 1, points: null, avgWkg: null, avgHr: null, curveWkg: { 5: w5 }, curveW: { 5: w5 * 80 } });
    const p = profile({ races: [race('2026-10-01', 9), race('2026-05-01', 12)] });
    expect(bestsSince(p, sinceDays(90, Date.parse('2026-10-07'))).wkg[5]).toBe(9);
    expect(bestsSince(p, '').wkg[5]).toBe(12);
  });

  it('keeps known riders without localStorage (Node) quietly', () => {
    expect(() => rememberRiders([{ id: 1, name: 'x' }])).not.toThrow();
    expect(knownRiders()).toEqual([]);
  });
});

describe.skipIf(REPLAYS.length < 2 || !PROFILES.length)('a rider against their field, from saved replays', () => {
  const profiles = PROFILES.map((f) => parseProfile(readFileSync(new URL(f, root), 'utf8')));
  const digests: RaceDigest[] = [];
  for (const f of REPLAYS) {
    const { race, analysis } = analyseReplay(readFileSync(new URL(f, root), 'utf8'), profiles);
    digests.push(...digestRace(race, analysis, race.riders.map((r) => r.id)));
  }
  // The rider in the most races.
  const counts = new Map<number, number>();
  for (const d of digests) counts.set(d.rider, (counts.get(d.rider) ?? 0) + 1);
  const id = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const s = aggregate(id, digests);
  const field = fieldScouts(digests, [id]);

  it('makes the field of everyone else in those races', () => {
    expect(field.length).toBeGreaterThan(5);
    expect(field.some((f) => f.rider === id)).toBe(false);
  });

  it('reads every tactics row for the rider and the field', () => {
    for (const m of METRICS) {
      const v = m.get(s), avg = fieldAverage(field, m.get);
      if (v !== null) expect(Number.isFinite(v)).toBe(true);
      if (avg !== null) expect(Number.isFinite(avg)).toBe(true);
      expect(m.f(1.5)).toMatch(/\d/);
    }
  });

  it('splits attacks by distance and terrain', () => {
    const bins = attackBins(s);
    expect(bins.reduce((a, b) => a + b, 0)).toBe(s.attacks.total);
    const t = terrainSplit(s);
    if (s.attacks.total) {
      expect(t!.flat + t!.rolling + t!.climb).toBeCloseTo(100, 6);
      expect(lateShare(s)).toBeGreaterThanOrEqual(0);
    } else expect(t).toBeNull();
  });

  it('writes a report and a plan that name numbers', () => {
    const ins = insights(s, field);
    expect(ins.length).toBeGreaterThan(0);
    for (const x of ins) {
      expect(x.title.length).toBeGreaterThan(3);
      expect(x.stat).toMatch(/\d/);
      expect(x.text).not.toMatch(/undefined|NaN/);
    }
    for (let k = 1; k < ins.length; k++) expect(ins[k - 1].weight).toBeGreaterThanOrEqual(ins[k].weight);
    const plan = racePlan(s, field);
    expect(plan.length).toBeLessThanOrEqual(3);
    for (const p of plan) expect(p).not.toMatch(/undefined|NaN/);
  });

  it('tags each race', () => {
    for (const d of s.races) for (const t of raceTags(d)) expect(t.text).toMatch(/^[A-Z]/);
  });
});

describe('preloading', () => {
  it("takes each rider's latest race first, then the next, once each", () => {
    const race = (eventId: number | null) => ({ resultId: 1, eventId, date: '2026-10-01', team: '', opponent: '', route: '', world: '', result: null, teamScore: null, opponentScore: null, position: null, points: null, avgWkg: null, avgHr: null, curveWkg: {}, curveW: {} });
    const a = profile({ id: 1, races: [race(10), race(null), race(11), race(12)] });
    const b = profile({ id: 2, races: [race(10), race(20)] });
    expect(racesOf([a, b], 2)).toEqual([10, 11, 20]);
    expect(racesOf([a, b], 10, [10])).toEqual([11, 20, 12]);
  });
});

import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/kernel/plan/random';
import { drawSet, guessLineup, inclusion, LINEUP_COEF, lineupCourse, lineupFeatures, riderPower, setLogLik, type PastRace, type RiderPower } from '../src/kernel/scout/lineup';

const DAY = 24 * 3600 * 1000;
const START = '2026-11-20T18:00:00.000Z';
const ago = (days: number, hour = 18) => new Date(Date.parse(START) - days * DAY + (hour - 18) * 3600 * 1000).toISOString();

/** The team's races: each a list of riders, `every` days apart going back, at `hour` UTC. */
function history(races: { days: number; riders: number[]; team?: string; hour?: number }[]): Map<number, PastRace[]> {
  const h = new Map<number, PastRace[]>();
  races.forEach((r, i) => {
    for (const id of r.riders) h.set(id, [...(h.get(id) ?? []), { key: `e${i}`, at: ago(r.days, r.hour), team: r.team ?? 'SZ Måne' }]);
  });
  return h;
}

/** Every k-subset of 0..n−1. */
function subsets(n: number, k: number): number[][] {
  if (k === 0) return [[]];
  if (n < k) return [];
  return [...subsets(n - 1, k), ...subsets(n - 1, k - 1).map((s) => [...s, n - 1])];
}

describe('fixed-size sets (conditional Poisson)', () => {
  const score = [0.3, -1.2, 1.5, 0, -0.4, 0.9];

  it('gives each item its chance to be in, as summing over every set does', () => {
    const k = 3;
    const sets = subsets(score.length, k);
    const wt = sets.map((s) => Math.exp(s.reduce((a, i) => a + score[i], 0)));
    const z = wt.reduce((a, b) => a + b, 0);
    const brute = score.map((_, i) => sets.reduce((a, s, j) => a + (s.includes(i) ? wt[j] : 0), 0) / z);
    const p = inclusion(score, k);
    p.forEach((x, i) => expect(x).toBeCloseTo(brute[i], 10));
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(k, 10);
    // The set's log-likelihood is its share of the total.
    expect(setLogLik(score, [true, false, true, false, false, true]).ll).toBeCloseTo(Math.log(wt[sets.findIndex((s) => s.join() === '0,2,5')] / z), 10);
  });

  it('draws whole sets of k at those chances', () => {
    const rnd = mulberry32(7), n = 20000, seen = score.map(() => 0);
    for (let i = 0; i < n; i++) {
      const s = drawSet(score, 3, rnd);
      expect(new Set(s).size).toBe(3);
      s.forEach((j) => seen[j]++);
    }
    inclusion(score, 3).forEach((p, i) => expect(seen[i] / n).toBeCloseTo(p, 1));
  });

  it('handles all or nothing', () => {
    expect(inclusion(score, 0)).toEqual(score.map(() => 0));
    expect(inclusion(score, 6)).toEqual(score.map(() => 1));
    expect(drawSet(score, 9, mulberry32(1))).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('lineupFeatures', () => {
  // Riders 1–5 ride every week; 6 rode a while back; 7 moved to another team; 8 raced yesterday.
  const races = [
    ...[7, 14, 21, 28, 35, 42].map((d) => ({ days: d, riders: [1, 2, 3, 4, d === 7 ? 7 : 5] })),
    { days: 120, riders: [6, 7, 8, 1, 2] },
    { days: 3, riders: [7], team: 'Other Team' },
    { days: 1, riders: [8], team: 'Other Team' },
  ];
  const f = lineupFeatures({ team: 'SZ Måne', at: START, candidates: [1, 2, 3, 4, 5, 6, 7, 8], history: history(races) });

  it('reads turnout, the year, the last race and other teams', () => {
    expect(f.features.get(1)!.share).toBeCloseTo(1, 10);
    expect(f.features.get(5)!.share).toBeGreaterThan(0.5);
    expect(f.features.get(6)!.share).toBe(0);
    expect(f.features.get(6)!.shareYear).toBeGreaterThan(0);
    expect(f.features.get(6)!.daysSince).toBeCloseTo(120, 6);
    expect(f.features.get(7)!.moved).toBe(true);
    expect(f.features.get(1)!.moved).toBe(false);
    expect(f.features.get(8)!.justRaced).toBe(true);
    expect(f.features.get(7)!.justRaced).toBe(false);
    expect(f.usualSize).toBe(5);
  });

  it('ignores races at or after the start', () => {
    const later = history([...races, { days: -1, riders: [6] }, { days: 0, riders: [6] }]);
    expect(lineupFeatures({ team: 'SZ Måne', at: START, candidates: [6], history: later }).features.get(6)!.share).toBe(0);
  });

  it('sees who rides at this time of day', () => {
    // Rider 1 rides the evening races, rider 2 the morning ones; the fixture is in the evening.
    const h = history([0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ days: 3 + i * 4, riders: i % 2 ? [2, 3] : [1, 3], hour: i % 2 ? 8 : 18 })));
    const x = lineupFeatures({ team: 'SZ Måne', at: START, candidates: [1, 2, 3], history: h }).features;
    expect(x.get(1)!.slot).toBeGreaterThan(0.2);
    expect(x.get(2)!.slot).toBeLessThan(-0.2);
    expect(Math.abs(x.get(3)!.slot)).toBeLessThan(0.05);
    // Without the hour (profile race lists give the day only), no time-of-day feature.
    const days = new Map([...h].map(([id, rs]) => [id, rs.map((r) => ({ ...r, at: r.at.slice(0, 10) }))]));
    expect(lineupFeatures({ team: 'SZ Måne', at: START, candidates: [1, 2], history: days }).features.get(2)!.slot).toBe(0);
  });
});

describe('guessLineup', () => {
  const regulars = [1, 2, 3, 4, 5], subs = [6, 7, 8, 9];
  const races = [7, 14, 21, 28, 35, 42, 49].map((d, i) => ({ days: d, riders: [...regulars.slice(0, 3), subs[i % 4], subs[(i + 1) % 4]] }));
  races[0].riders.push(4);
  const q = { team: 'SZ Måne', at: START, candidates: [...regulars, ...subs, 10], history: history(races) };

  it('gives chances that add up to the line-up', () => {
    const g = guessLineup(q);
    expect(g.size).toBe(5);
    // Riders 5 and 10 never rode: they and the anonymous slots make up the new riders.
    const known = [...g.p].filter(([id]) => g.features.get(id)!.daysSince !== null).reduce((a, [, p]) => a + p, 0);
    expect(known + g.pNew).toBeCloseTo(5, 6);
    expect(g.p.get(5)).toBeCloseTo(g.p.get(10)!, 10);
    expect(g.p.get(1)!).toBeGreaterThan(g.p.get(6)!);
    expect(g.p.get(6)!).toBeGreaterThan(g.p.get(10)!);
  });

  it('keeps declared riders and draws only the open slots', () => {
    const g = guessLineup({ ...q, declared: [6, 9, 10], size: 5 });
    expect(g.p.get(6)).toBe(1);
    expect(g.p.get(10)).toBe(1);
    const open = [...g.p].filter(([id]) => ![6, 9, 10].includes(id) && g.features.get(id)!.daysSince !== null).reduce((a, [, p]) => a + p, 0);
    expect(open + g.pNew).toBeCloseTo(2, 6);
    const samples = g.samples(500, 3);
    for (const s of samples) {
      expect(s).toHaveLength(5);
      expect(new Set(s).size).toBe(5);
      expect(s.slice(0, 3)).toEqual([6, 9, 10]);
    }
    // Samples follow the chances, and substitutes compete: two riders for one slot rarely both ride.
    const freq = (id: number) => samples.filter((s) => s.includes(id)).length / samples.length;
    expect(freq(1)).toBeCloseTo(g.p.get(1)!, 1);
    expect(g.samples(500, 3)).toEqual(samples);
  });

  it('keeps the chance of someone new when many roster riders never rode', () => {
    const few = guessLineup(q).pNew;
    const many = guessLineup({ ...q, candidates: [...q.candidates, ...Array.from({ length: 20 }, (_, i) => 100 + i)] });
    expect(many.pNew).toBeCloseTo(few, 1);
    expect(many.p.get(100)!).toBeLessThan(0.1);
  });

  it('takes more declared riders than the size as the line-up', () => {
    const g = guessLineup({ ...q, declared: [1, 2, 3, 4, 5, 6], size: 5 });
    expect(g.size).toBe(6);
    expect([...g.p.values()].filter((p) => p === 1)).toHaveLength(6);
    expect(g.samples(3).every((s) => s.length === 6)).toBe(true);
  });

  it('scores with the fitted weights', () => {
    expect(LINEUP_COEF.share).toBeGreaterThan(0);
    expect(LINEUP_COEF.moved).toBeLessThan(0);
  });
});

describe('route fit', () => {
  const race = (date: string, w15: number, w60: number, w1200: number, kg = 70) => ({
    date, curveWkg: { 15: w15, 60: w60, 1200: w1200 }, curveW: { 15: w15 * kg, 60: w60 * kg, 1200: w1200 * kg },
  });

  it("takes a rider's bests and weight from the year's races before the day", () => {
    const p = riderPower({ races: [race('2026-11-20', 20, 9, 6), race('2026-11-01', 12, 7, 4.2, 72), race('2026-10-01', 13, 6.5, 4, 68), race('2025-10-01', 18, 9, 5)] }, START);
    expect(p).toEqual({ wkg15: 13, wkg60: 7, wkg1200: 4.2, kg: 72 });
    expect(riderPower({ races: [race('2026-11-20', 12, 7, 4)] }, START)).toBeNull();
  });

  it('types the course as courseBench does', () => {
    const flat = { km: [0, 10, 20], alt: [0, 5, 0], distanceKm: 20, climbs: [], lapKm: 20, laps: 1 };
    expect(lineupCourse(flat)).toEqual({ upPerKm: expect.closeTo(0.25, 6), flat: true });
    const hilly = { ...flat, alt: [0, 200, 0], climbs: [{ fromKm: 0, toKm: 10, gain: 200, grade: 2 }] };
    expect(lineupCourse(hilly)).toEqual({ upPerKm: expect.closeTo(10, 6), flat: false });
    // A crit: short laps, no big climb.
    expect(lineupCourse({ ...flat, alt: [0, 30, 0], climbs: [{ fromKm: 0, toKm: 1, gain: 30, grade: 3 }], lapKm: 2, laps: 10 }).flat).toBe(true);
  });

  it('brings the light climber to the hilly course and the heavier sprinter to the flat one', () => {
    // Two riders who ride equally often; 1 is light with a strong 20 min, 2 heavier with a sprint.
    const h = history([7, 14, 21, 28, 35, 42].map((d, i) => ({ days: d, riders: [3, 4, 5, 6, i % 2 ? 1 : 2] })));
    const power = new Map<number, RiderPower>([
      [1, { wkg15: 11, wkg60: 6.5, wkg1200: 4.4, kg: 62 }],
      [2, { wkg15: 15, wkg60: 7.5, wkg1200: 3.9, kg: 82 }],
      ...[3, 4, 5, 6].map((id) => [id, { wkg15: 13, wkg60: 7, wkg1200: 4.1, kg: 72 }] as [number, RiderPower]),
    ]);
    const q = { team: 'SZ Måne', at: START, candidates: [1, 2, 3, 4, 5, 6], history: h, power };
    const hilly = guessLineup({ ...q, course: { upPerKm: 20, flat: false } }), flat = guessLineup({ ...q, course: { upPerKm: 2, flat: true } });
    expect(hilly.p.get(1)! / hilly.p.get(2)!).toBeGreaterThan(flat.p.get(1)! / flat.p.get(2)!);
    expect(hilly.features.get(1)!.power!.kg).toBeLessThan(0);
    expect(hilly.features.get(1)!.hill).toBeGreaterThan(0);
    // Without power or a course, no route fit.
    const none = guessLineup({ ...q, power: undefined });
    expect(none.features.get(1)!.power).toBeNull();
    expect(lineupFeatures({ ...q }).features.get(1)!.hill).toBe(0);
  });
});

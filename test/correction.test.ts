import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { attachProfiles, parseProfile } from '../src/kernel/ladder/profile';
import { parseReplay } from '../src/kernel/ladder/replay';
import { correctionModel, distanceAt, positions, standingWith, type CorrectionModel } from '../src/kernel/model/correction';
import { computeFrame, raceDuration } from '../src/kernel/model/frame';
import type { RaceData, Rider, Side, Stream } from '../src/kernel/model/types';
import { withEnergy } from '../src/kernel/model/wbal';

// A 10 km course, flat but for a 5 % climb from 4 to 6 km.
const TOTAL = 10000;
const N = TOTAL + 1;
const course = {
  laps: 1, lapStarts: [0], total: TOTAL,
  x: Float64Array.from({ length: N }, (_, i) => i), y: new Float64Array(N),
  d: Float64Array.from({ length: N }, (_, i) => i),
  ele: Float64Array.from({ length: N }, (_, i) => (i < 4000 ? 0 : i < 6000 ? (i - 4000) * 0.05 : 100)),
  mapX: new Float64Array(2), mapY: new Float64Array(2), marks: [], climbs: [{ from: 4000, to: 6000, gain: 100, grade: 5 }],
};

/** A rider at `speed` m/s (half that on the climb), starting `ahead` m up the road, pushing `watts`. */
function rider(id: number, side: Side, speed: number, ahead: number, watts: number, finishTime: number | null = null): Rider {
  const t: number[] = [], d: number[] = [];
  let x = ahead, k = 0;
  while (x < TOTAL + 50) { t.push(k); d.push(x); x += x >= 4000 && x < 6000 ? speed / 2 : speed; k++; }
  const n = t.length;
  const f = (v: number[] | number) => (Array.isArray(v) ? Float64Array.from(v) : new Float64Array(n).fill(v));
  const stream: Stream = { t: f(t), d: f(d), rawD: f(d), x: f(d), y: f(0), power: f(watts), hr: f(150), cad: f(90), speed: f(speed), alt: f(0), climbed: f(0), work: f(0) };
  const line = (() => { for (let i = 1; i < n; i++) if (d[i] >= TOTAL) return t[i - 1] + (TOTAL - d[i - 1]) / (d[i] - d[i - 1]); return null; })();
  return {
    id, name: `R${id}`, fullName: `R${id}`, side, isViewer: false, gender: 'MALE', weightKg: 70, heightCm: 180, finishPos: null, finishTime: finishTime ?? (line === null ? null : line + 20), lineTime: line,
    dq: false, points: 0, critical: null, avgWatts: null, avgHr: null, racingScore: null, powerType: null, ftp: null, profile: null,
    energy: { cp: 240, wPrime: 15000, cpRaised: false, history: [], balance: new Float64Array(n) }, stream,
  };
}

function race(riders: Rider[]): RaceData {
  return {
    eventId: 1, eventName: 'Test', date: '2026-10-04T18:00:00Z', world: 'Watopia', routeName: 'Test', laps: 1, distance: TOTAL,
    teams: { home: { id: 1, name: 'Home', tag: 'HOM', score: 0 }, away: { id: 2, name: 'Away', tag: 'AWY', score: 0 } },
    riders, course,
  };
}

const maxDiff = (a: Float64Array, b: Float64Array) => a.reduce((m, x, k) => Math.max(m, Math.abs(x - b[k])), 0);
const ones = (m: CorrectionModel) => new Array(m.K).fill(1);

describe('power correction physics', () => {
  const solo = race([rider(1, 'home', 10, 0, 260)]);
  const m = correctionModel(solo, 1)!;

  it('replays the race exactly when nothing is changed', () => {
    expect(m.K).toBe(10);
    expect(maxDiff(m.ride(ones(m)).t, m.tRaced)).toBeLessThan(1e-6);
    expect(m.ride(ones(m)).t.at(-1)).toBeCloseTo(solo.riders[0].lineTime!, 6);
  });

  it('arrives earlier with more power, later with less, and gains more per watt on the climb', () => {
    const asRaced = m.tRaced.at(-1)!;
    const flat = ones(m); flat[1] = 1.1;
    const climb = ones(m); climb[4] = 1.1;
    const easy = ones(m); easy[1] = 0.8;
    const tFlat = m.ride(flat).t.at(-1)!, tClimb = m.ride(climb).t.at(-1)!, tEasy = m.ride(easy).t.at(-1)!;
    expect(tFlat).toBeLessThan(asRaced);
    expect(tEasy).toBeGreaterThan(asRaced);
    // 10 % more for a kilometre buys more time uphill, where the rider is slower and drag matters less.
    expect(asRaced - tClimb).toBeGreaterThan(asRaced - tFlat);
    // Nothing changes before the edited kilometre.
    const before = m.ride(climb).t;
    for (let k = 0; m.xs[k] <= 4000; k++) expect(before[k]).toBeCloseTo(m.tRaced[k], 6);
  });

  it('caps a kilometre at the power curve and the race at its W′ budget', () => {
    expect(m.budget).toBeCloseTo(20 * (solo.riders[0].lineTime! - 0), -3); // 20 W above CP for the whole race
    const r = ones(m);
    const capped = m.setSegment(r, 2, 2000);
    expect(capped).not.toBeNull();
    expect(m.base[2] * r[2]).toBeLessThanOrEqual(m.cap[2] + 1e-6);
    expect(m.spent(r)).toBeLessThanOrEqual(m.budget + 1e-6);
    // The budget is all used by km 2 now: raising another km is refused for budget…
    const before = r[5];
    const more = m.setSegment(r, 5, m.base[5] * 1.5);
    expect(more?.why).toBe('budget');
    expect(r[5]).toBe(before);
    // …until one is lowered.
    m.setSegment(r, 2, m.base[2]);
    m.setSegment(r, 7, m.base[7] * 0.7);
    expect(m.setSegment(r, 5, m.base[5] * 1.01)).toBeNull();
    expect(m.spent(r)).toBeLessThanOrEqual(m.budget + 1e-6);
  });

  it('loses the draft when it drops off the wheel', () => {
    // R1 rides 2 m behind R2, at the same speed.
    const pair = race([rider(1, 'home', 10, 0, 260), rider(2, 'away', 10, 2, 260)]);
    const p = correctionModel(pair, 1)!;
    expect(p.draftRaced).toBeGreaterThan(0.95);
    expect(maxDiff(p.ride(ones(p)).t, p.tRaced)).toBeLessThan(1e-6);
    const easy = ones(p); easy[1] = 0.8;
    const alone = correctionModel(race([rider(1, 'home', 10, 0, 260)]), 1)!;
    const lossPair = p.ride(easy).t.at(-1)! - p.tRaced.at(-1)!;
    const lossAlone = alone.ride(easy).t.at(-1)! - alone.tRaced.at(-1)!;
    expect(p.ride(easy).draft).toBeLessThan(p.draftRaced);
    // Easing off in the draft costs time twice: the watts, then the wind once the wheel is gone.
    expect(lossPair).toBeGreaterThan(lossAlone);
  });

  it('says where the corrected rider is at any moment', () => {
    const t = m.tRaced;
    expect(distanceAt(m.xs, t, 0)).toBe(0);
    expect(distanceAt(m.xs, t, 100)).toBeCloseTo(1000, 0);
    expect(distanceAt(m.xs, t, 1e9)).toBe(TOTAL);
  });

  it('reorders the finish and the ladder score', () => {
    const three = race([rider(1, 'home', 10, 0, 260), rider(2, 'away', 10, 30, 260), rider(3, 'away', 10, 60, 260)]);
    const as = standingWith(three, 1);
    expect(as.place).toBe(3);
    expect(as.score).toEqual({ home: 8, away: 19 });
    const faster = standingWith(three, 1, -4);
    expect(faster.place).toBe(2);
    expect(faster.score).toEqual({ home: 9, away: 18 });
  });

  it('cannot correct a rider who never reached the line', () => {
    const r = rider(1, 'home', 10, 0, 260);
    expect(correctionModel(race([{ ...r, lineTime: null }]), 1)).toBeNull();
  });
});

const root = new URL('../', import.meta.url);
const saved = ['replay1.html', 'replay3.html'].filter((f) => existsSync(new URL(f, root)));

describe.skipIf(!saved.length)('power correction on saved replays', () => {
  const profiles = readdirSync(root).filter((f) => /^rider\d.*\.html$/.test(f)).map((f) => parseProfile(readFileSync(new URL(f, root), 'utf8')));
  for (const f of saved) {
    const p = parseReplay(readFileSync(new URL(f, root), 'utf8'));
    const r: RaceData = { ...p, riders: withEnergy(attachProfiles(p.riders, profiles, p.date), p.date) };
    const pos = positions(r);

    it(`${f}: every finisher's unchanged ride is the race`, () => {
      for (const rd of r.riders.filter((x) => x.lineTime !== null && x.stream)) {
        const m = correctionModel(r, rd.id, pos)!;
        expect(maxDiff(m.ride(ones(m)).t, m.tRaced)).toBeLessThan(1e-3);
        expect(m.spent(ones(m))).toBeCloseTo(m.budget, 6);
        for (let k = 0; k < m.K; k++) expect(m.cap[k]).toBeGreaterThanOrEqual(m.base[k]);
      }
    });

    it(`${f}: the standings as raced match the replay's final frame`, () => {
      const fr = computeFrame(r, raceDuration(r) + 1);
      for (const rd of r.riders.filter((x) => x.lineTime !== null)) expect(standingWith(r, rd.id).score).toEqual(fr.score);
    });

    it(`${f}: the race's W′ is spent, so going harder needs easing off first`, () => {
      const fin = r.riders.filter((x) => x.lineTime !== null && !x.dq).sort((a, b) => a.finishTime! - b.finishTime!);
      const m = correctionModel(r, fin[1].id, pos)!;
      const k = m.K - 1;
      const ratios = ones(m);
      expect(m.setSegment(ratios, k, m.base[k] * 1.2)?.why).toBe('budget');
      expect(ratios[k]).toBe(1);
      // Easing off in the last km moves the arrival by seconds, not minutes; it can even help,
      // when it drops a rider from the front onto a wheel.
      m.setSegment(ratios, k, m.base[k] * 0.9);
      expect(Math.abs(m.ride(ratios).t.at(-1)! - m.tRaced.at(-1)!)).toBeLessThan(30);
      // Easing off everywhere arrives later.
      const easy = ones(m).map(() => 0.9);
      expect(m.ride(easy).t.at(-1)!).toBeGreaterThan(m.tRaced.at(-1)!);
    });
  }
});

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { attachProfiles, parseProfile } from '../src/kernel/ladder/profile';
import { parseReplay } from '../src/kernel/ladder/replay';
import { BAR_S, correctionModel, distanceAt, positions, standingWith, type CorrectionModel, type Edit } from '../src/kernel/model/correction';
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

/** A rider at `speed` m/s (half that on the climb), starting `ahead` m up the road, pushing `watts` (a burst of 700 W at 1000–1009 s). */
function rider(id: number, side: Side, speed: number, ahead: number, watts: number, finishTime: number | null = null): Rider {
  const t: number[] = [], d: number[] = [];
  let x = ahead, k = 0;
  while (x < TOTAL + 50) { t.push(k); d.push(x); x += x >= 4000 && x < 6000 ? speed / 2 : speed; k++; }
  const n = t.length;
  const f = (v: number[] | number) => (Array.isArray(v) ? Float64Array.from(v) : new Float64Array(n).fill(v));
  const stream: Stream = { t: f(t), d: f(d), rawD: f(d), x: f(d), y: f(0), power: Float64Array.from(t, (x) => (x >= 1000 && x < 1010 ? 700 : watts)), hr: f(150), cad: f(90), speed: f(speed), alt: f(0), climbed: f(0), work: f(0) };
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
/** The 2:30 from `start`, as raced, with bars from `from` on scaled by `f`. */
const edit = (m: CorrectionModel, start: number, f = 1, from = 0): Edit => {
  const e = m.asRaced(start, 150);
  e.watts = e.watts.map((w, k) => (k >= from ? w * f : w));
  return e;
};

describe('power correction physics', () => {
  const solo = race([rider(1, 'home', 10, 0, 230)]);
  const m = correctionModel(solo, 1)!;
  const line = solo.riders[0].lineTime!;

  it('replays the race exactly when nothing is changed', () => {
    expect(maxDiff(m.ride(edit(m, 100)).t, m.tRaced)).toBeLessThan(1e-6);
    expect(m.ride(edit(m, 100)).t.at(-1)).toBeCloseTo(line, 6);
  });

  it('keeps the window inside the race, in whole bars', () => {
    expect(m.clampStart(-50, 150)).toBe(0);
    expect(m.clampStart(1e6, 150) + 150).toBeLessThanOrEqual(Math.ceil(line));
    const e = m.asRaced(100, 150);
    expect(e.watts).toHaveLength(150 / BAR_S);
    expect(e.watts[0]).toBeCloseTo(230, 6);
  });

  it('arrives earlier with more power, later with less, and gains more per watt on the climb', () => {
    // Flat from 0 to 400 s, then the climb (at 5 m/s) from 400 to 800 s.
    const flat = edit(m, 100, 1.1), climb = edit(m, 500, 1.1), easy = edit(m, 100, 0.8);
    const tFlat = m.ride(flat).t.at(-1)!, tClimb = m.ride(climb).t.at(-1)!, tEasy = m.ride(easy).t.at(-1)!;
    expect(tFlat).toBeLessThan(line);
    expect(tEasy).toBeGreaterThan(line);
    // 10 % more for 2:30 buys more time uphill, where the rider is slower and drag matters less.
    expect(line - tClimb).toBeGreaterThan(line - tFlat);
    // Nothing changes before the window.
    const r = m.ride(climb).t;
    for (let k = 0; m.xs[k] <= 4000; k++) expect(r[k]).toBeCloseTo(m.tRaced[k], 6);
  });

  it('caps a bar at the power curve and the race at an empty W′', () => {
    const e = edit(m, 100);
    const c1 = m.setBar(e, 3, 5000);
    expect(c1?.why).toBe('curve');
    expect(e.watts[3]).toBeLessThanOrEqual(m.curve(BAR_S) + 1e-6);
    // A whole minute hard: the curve for 60 s, or W′ running out, stops it.
    const e2 = edit(m, 100);
    for (let k = 0; k < 12; k++) m.setBar(e2, k, 2000);
    const avg = e2.watts.slice(0, 12).reduce((a, b) => a + b, 0) / 12;
    expect(avg).toBeLessThanOrEqual(m.curve(60) + 1e-6);
    expect(m.balance(e2).lowest).toBeGreaterThanOrEqual(m.floor - 1e-6);
    // Easing off is always allowed.
    expect(m.setBar(e2, 5, 0)).toBeNull();
    expect(e2.watts[5]).toBe(0);
  });

  it('runs W′ down in the window and counts it against the rest of the race', () => {
    const asRaced = m.balance(edit(m, 100));
    const hard = edit(m, 100);
    for (let k = 0; k < 6; k++) m.setBar(hard, k, 500);
    const b = m.balance(hard);
    expect(b.window[29]).toBeLessThan(asRaced.window[29]);
    expect(b.lowest).toBeLessThan(asRaced.lowest);
    expect(b.lowestAt).toBeGreaterThanOrEqual(100);
  });

  it('loses the draft when it drops off the wheel', () => {
    // R1 rides 2 m behind R2, at the same speed.
    const pair = race([rider(1, 'home', 10, 0, 260), rider(2, 'away', 10, 2, 260)]);
    const p = correctionModel(pair, 1)!;
    expect(p.draftRaced).toBeGreaterThan(0.95);
    expect(maxDiff(p.ride(edit(p, 100)).t, p.tRaced)).toBeLessThan(1e-6);
    const alone = correctionModel(race([rider(1, 'home', 10, 0, 260)]), 1)!;
    const lossPair = p.ride(edit(p, 100, 0.8)).t.at(-1)! - p.tRaced.at(-1)!;
    const lossAlone = alone.ride(edit(alone, 100, 0.8)).t.at(-1)! - alone.tRaced.at(-1)!;
    expect(p.ride(edit(p, 100, 0.8)).draft).toBeLessThan(p.draftRaced);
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

    it(`${f}: every finisher's unchanged ride is the race, and within its limits`, () => {
      for (const rd of r.riders.filter((x) => x.lineTime !== null && x.stream)) {
        const m = correctionModel(r, rd.id, pos)!;
        const e = m.asRaced((m.t0 + m.tLine) / 2, 150);
        expect(maxDiff(m.ride(e).t, m.tRaced)).toBeLessThan(1e-3);
        expect(m.balance(e).lowest).toBeGreaterThanOrEqual(m.floor - 1e-6);
        for (const w of e.watts) expect(w).toBeLessThanOrEqual(m.curve(BAR_S) + 1e-6);
      }
    });

    it(`${f}: the standings as raced match the replay's final frame`, () => {
      const fr = computeFrame(r, raceDuration(r) + 1);
      for (const rd of r.riders.filter((x) => x.lineTime !== null)) expect(standingWith(r, rd.id).score).toEqual(fr.score);
    });

    it(`${f}: going harder early leaves less W′ for the finish`, () => {
      const fin = r.riders.filter((x) => x.lineTime !== null && !x.dq).sort((a, b) => a.finishTime! - b.finishTime!);
      const m = correctionModel(r, fin[1].id, pos)!;
      const e = m.asRaced(m.t0 + 600, 150);
      const before = m.balance(e).lowest;
      for (let k = 0; k < e.watts.length; k++) m.setBar(e, k, e.watts[k] * 1.5);
      const after = m.balance(e);
      expect(after.lowest).toBeLessThanOrEqual(before + 1e-6);
      expect(after.lowest).toBeGreaterThanOrEqual(m.floor - 1e-6);
      // Easing off over 2:30 arrives later: the bunch doesn't wait.
      const easy = m.asRaced(m.t0 + 600, 150);
      easy.watts = easy.watts.map((w) => w * 0.9);
      expect(m.ride(easy).t.at(-1)!).toBeGreaterThan(m.tRaced.at(-1)!);
    });
  }
});

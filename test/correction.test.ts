import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { attachProfiles, parseProfile } from '../src/kernel/ladder/profile';
import { parseReplay } from '../src/kernel/ladder/replay';
import { BARS, correctionModel, distanceAt, positions, standingWith, WINDOW_S, type CorrectionModel, type Edit } from '../src/kernel/model/correction';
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
/** The window from `start`, as raced, with bars from `from` on scaled by `f`. */
const edit = (m: CorrectionModel, start: number, f = 1, from = 0): Edit => {
  const e = m.asRaced(start);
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

  it('keeps the window inside the race', () => {
    expect(m.clampStart(-50)).toBe(0);
    expect(m.clampStart(1e6)).toBe(m.lastStart);
    expect(m.lastStart + WINDOW_S).toBeLessThanOrEqual(Math.ceil(line));
    const e = m.asRaced(100);
    expect(e.watts).toHaveLength(BARS);
    expect(e.watts[0]).toBeCloseTo(230, 6);
  });

  it('arrives earlier with more power, later with less, and gains more per watt on the climb', () => {
    // Flat from 0 to 400 s, then the climb (at 5 m/s) from 400 to 800 s.
    const flat = edit(m, 100, 1.1), climb = edit(m, 500, 1.1), easy = edit(m, 100, 0.8);
    const tFlat = m.ride(flat).t.at(-1)!, tClimb = m.ride(climb).t.at(-1)!, tEasy = m.ride(easy).t.at(-1)!;
    expect(tFlat).toBeLessThan(line);
    expect(tEasy).toBeGreaterThan(line);
    expect(line - tClimb).toBeGreaterThan(line - tFlat);
    // Nothing changes before the window.
    const r = m.ride(climb).t;
    for (let k = 0; m.xs[k] <= 4000; k++) expect(r[k]).toBeCloseTo(m.tRaced[k], 6);
  });

  it('chases back after easing off, so the loss is smaller than riding the rest at raced power alone', () => {
    // Easing off for 2:30 loses ground; chasing at up to CP afterwards wins some back.
    const easy = edit(m, 100, 0.8);
    const r = m.ride(easy);
    const atEnd = r.t[Math.round(((100 + WINDOW_S) * 10) / 100)] - m.tRaced[Math.round(((100 + WINDOW_S) * 10) / 100)];
    expect(atEnd).toBeGreaterThan(0);
    expect(r.t.at(-1)! - line).toBeLessThan(atEnd + 1e-6);
  });

  it('caps at the peak, the W′ spent in the window as raced, and an empty W′', () => {
    // Raced at 230 W, under CP 240: nothing was spent above CP in this window, so no bar may go above CP.
    const e = edit(m, 100);
    const c1 = m.setBar(e, 3, 5000);
    expect(c1?.why).toBe('budget');
    expect(m.evaluate(e).spent).toBeLessThanOrEqual(1);
    expect(e.watts[3]).toBeLessThanOrEqual(m.cp + 1);
    // The window with the 700 W burst at 1000 s has W′ to spend: shifting it is fine…
    const b = edit(m, 950);
    const info = m.window(950);
    expect(info.budget).toBeGreaterThan(4000);
    const burst = Math.round((1000 - 950) / 2);
    m.setBar(b, burst, 0);
    m.setBar(b, burst + 1, 0);
    expect(m.setBar(b, 5, 700)).toBeNull();
    expect(m.evaluate(b).spent).toBeLessThanOrEqual(info.budget + 1);
    // …above the race's peak is not.
    expect(m.setBar(b, 6, 2000)?.why).toBe('peak');
    expect(b.watts[6]).toBeLessThanOrEqual(m.peak);
    // Easing off is always allowed.
    expect(m.setBar(b, 7, 0)).toBeNull();
    expect(b.watts[7]).toBe(0);
  });

  it('draws the window\'s W′ balance, raced and edited', () => {
    const info = m.window(950);
    expect(info.raced.series).toHaveLength(WINDOW_S + 1);
    expect(info.raced.low).toBeLessThan(info.wb0);
    const e = edit(m, 950);
    m.setBar(e, 25, 0);
    expect(m.evaluate(e).low).toBeGreaterThan(info.raced.low);
  });

  it('loses the draft when it drops off the wheel', () => {
    // R1 rides 2 m behind R2, at the same speed.
    const pair = race([rider(1, 'home', 10, 0, 230), rider(2, 'away', 10, 2, 230)]);
    const p = correctionModel(pair, 1)!;
    expect(maxDiff(p.ride(edit(p, 100)).t, p.tRaced)).toBeLessThan(1e-6);
    const eased = p.ride(edit(p, 100, 0.8));
    expect(eased.draft).toBeLessThan(eased.draftRaced);
    expect(eased.t.at(-1)!).toBeGreaterThan(p.tRaced.at(-1)!);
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
        const e = m.asRaced((m.t0 + m.tLine) / 2);
        expect(maxDiff(m.ride(e).t, m.tRaced)).toBeLessThan(1e-3);
        for (const w of e.watts) expect(w).toBeLessThanOrEqual(m.peak + 1e-6);
      }
    });

    it(`${f}: the standings as raced match the replay's final frame`, () => {
      const fr = computeFrame(r, raceDuration(r) + 1);
      for (const rd of r.riders.filter((x) => x.lineTime !== null)) expect(standingWith(r, rd.id).score).toEqual(fr.score);
    });

    it(`${f}: going harder in a window is capped by what was spent there`, () => {
      const fin = r.riders.filter((x) => x.lineTime !== null && !x.dq).sort((a, b) => a.finishTime! - b.finishTime!);
      const m = correctionModel(r, fin[1].id, pos)!;
      const e = m.asRaced(m.t0 + 600);
      const info = m.window(e.start);
      for (let k = 0; k < e.watts.length; k++) m.setBar(e, k, e.watts[k] * 1.5);
      const ev = m.evaluate(e);
      expect(ev.spent).toBeLessThanOrEqual(info.budget + 1);
      expect(ev.low).toBeGreaterThanOrEqual(info.floor - 1);
      // Easing off for 2:30 loses ground in the window; the chase back at up to CP afterwards keeps
      // the finish within seconds of the race.
      const easy = m.asRaced(m.t0 + 600);
      easy.watts = easy.watts.map((w) => w * 0.9);
      const ridden = m.ride(easy);
      const kEnd = m.xs.findIndex((x) => x >= m.racedAt(easy.start + WINDOW_S));
      expect(ridden.t[kEnd]).toBeGreaterThan(m.tRaced[kEnd]);
      expect(Math.abs(ridden.t.at(-1)! - m.tRaced.at(-1)!)).toBeLessThan(60);
    });
  }
});

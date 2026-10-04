import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { attachProfiles, parseProfile } from '../src/kernel/ladder/profile';
import { parseReplay } from '../src/kernel/ladder/replay';
import { BAR_S, BARS, correctionModel, distanceAt, positions, standingWith, WINDOW_S, type Changes, type CorrectionModel } from '../src/kernel/model/correction';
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
/** The window from `start` with its bars scaled by `f` (nothing changed for f = 1). */
const edit = (m: CorrectionModel, start: number, f = 1): Changes => {
  const ch: Changes = {};
  if (f === 1) return ch;
  const k0 = m.barAt(m.clampStart(start));
  for (let k = k0; k < k0 + BARS; k++) ch[k] = m.raced(k) * f;
  return ch;
};

describe('power correction physics', () => {
  const solo = race([rider(1, 'home', 10, 0, 230)]);
  const m = correctionModel(solo, 1)!;
  const line = solo.riders[0].lineTime!;

  it('replays the race exactly when nothing is changed', () => {
    expect(maxDiff(m.ride({}).t, m.tRaced)).toBeLessThan(1e-6);
    // A bar set back to its raced power is the race too.
    const ch: Changes = {};
    m.setBar(ch, 60, 300, 100);
    m.setBar(ch, 60, m.raced(60), 100);
    expect(maxDiff(m.ride(ch).t, m.tRaced)).toBeLessThan(1e-6);
  });

  it('keeps the window inside the race, on the bar grid', () => {
    expect(m.clampStart(-50)).toBe(0);
    expect(m.clampStart(1e6)).toBe(m.lastStart);
    expect(m.lastStart + WINDOW_S).toBeLessThanOrEqual(Math.ceil(line));
    expect(m.clampStart(101) % BAR_S).toBe(0);
    expect(m.raced(m.barAt(100))).toBeCloseTo(230, 6);
    expect(m.changed({})).toBeNull();
  });

  it('arrives earlier with more power, later with less, and gains more per watt on the climb', () => {
    // Flat from 0 to 400 s, then the climb (at 5 m/s) from 400 to 800 s.
    const tFlat = m.ride(edit(m, 100, 1.1)).t.at(-1)!, tClimb = m.ride(edit(m, 500, 1.1)).t.at(-1)!, tEasy = m.ride(edit(m, 100, 0.8)).t.at(-1)!;
    expect(tFlat).toBeLessThan(line);
    expect(tEasy).toBeGreaterThan(line);
    expect(line - tClimb).toBeGreaterThan(line - tFlat);
    // Nothing changes before the first changed bar.
    const r = m.ride(edit(m, 500, 1.1)).t;
    for (let k = 0; m.xs[k] <= 4000; k++) expect(r[k]).toBeCloseTo(m.tRaced[k], 6);
  });

  it('chases back after easing off, so the loss shrinks after the changes', () => {
    const r = m.ride(edit(m, 100, 0.8));
    const kEnd = Math.round(((100 + WINDOW_S) * 10) / 100);
    const atEnd = r.t[kEnd] - m.tRaced[kEnd];
    expect(atEnd).toBeGreaterThan(0);
    expect(r.t.at(-1)! - line).toBeLessThan(atEnd + 1e-6);
  });

  it('caps at the peak, the W′ spent over the stretch as raced, and an empty W′', () => {
    // Raced at 230 W, under CP 240: nothing was spent above CP here, so no bar may go above CP.
    const ch: Changes = {};
    const k = m.barAt(100) + 3;
    expect(m.setBar(ch, k, 5000, 100)?.why).toBe('budget');
    expect(m.stretch(ch, 100).spent).toBeLessThanOrEqual(1);
    expect(m.watts(ch, k)).toBeLessThanOrEqual(m.cp + 1);
    // The window with the 700 W burst at 1000 s has W′ to spend: shifting it is fine…
    const b: Changes = {};
    const st = m.stretch(b, 950);
    expect(st.budget).toBeGreaterThan(4000);
    const burst = m.barAt(1000);
    m.setBar(b, burst, 0, 950);
    m.setBar(b, burst + 1, 0, 950);
    expect(m.setBar(b, burst - 10, 700, 950)).toBeNull();
    const after = m.stretch(b, 950);
    expect(after.spent).toBeLessThanOrEqual(after.budget + 1);
    // …above the race's peak is not.
    expect(m.setBar(b, burst - 9, 2000, 950)?.why).toBe('peak');
    expect(m.watts(b, burst - 9)).toBeLessThanOrEqual(m.peak);
    // Easing off is always allowed, and a bar set back to the race is no change at all.
    expect(m.setBar(b, burst - 8, 0, 950)).toBeNull();
    m.setBar(b, burst - 8, m.raced(burst - 8), 950);
    expect(b[burst - 8]).toBeUndefined();
  });

  it('keeps changes outside the window on screen, and counts them in the limits', () => {
    const ch: Changes = {};
    const burst = m.barAt(1000);
    m.setBar(ch, burst, 0, 950);
    m.setBar(ch, burst + 1, 0, 950);
    // The window moves on 2 minutes: the freed W′ before it can still be spent in it.
    const later = 1070;
    const k = m.barAt(later) + 2;
    expect(m.setBar(ch, k, 700, later)).toBeNull();
    expect(ch[burst]).toBe(0);
    expect(m.changed(ch)).toEqual([burst, k]);
    const st = m.stretch(ch, later);
    expect(st.from).toBe(m.barStart(burst));
    expect(st.spent).toBeLessThanOrEqual(st.budget + 1);
  });

  it('shows the whole race at a glance, with the changes in it', () => {
    const raced = m.blocks(15);
    expect(raced[0].w).toBeCloseTo(230, 6);
    const ch: Changes = {};
    // The first 30 s at double power: the first two 15 s blocks, and nothing after.
    for (let k = 0; k < 15; k++) ch[k] = 460;
    const changed = m.blocks(15, ch);
    expect(changed[0].w).toBeCloseTo(460, 6);
    expect(changed[1].w).toBeCloseTo(460, 6);
    expect(changed[2].w).toBeCloseTo(raced[2].w, 6);
  });

  it('draws the window\'s W′ balance, raced and changed', () => {
    const b = m.balance({}, 950);
    expect(b.raced).toHaveLength(WINDOW_S + 1);
    expect(Math.min(...b.raced)).toBeLessThan(b.raced[0]);
    const ch: Changes = {};
    m.setBar(ch, m.barAt(1000), 0, 950);
    expect(Math.min(...m.balance(ch, 950).now)).toBeGreaterThan(Math.min(...b.raced));
  });

  it('loses the draft when it drops off the wheel', () => {
    // R1 rides 2 m behind R2, at the same speed.
    const pair = race([rider(1, 'home', 10, 0, 230), rider(2, 'away', 10, 2, 230)]);
    const p = correctionModel(pair, 1)!;
    expect(maxDiff(p.ride({}).t, p.tRaced)).toBeLessThan(1e-6);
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
        expect(maxDiff(m.ride({}).t, m.tRaced)).toBeLessThan(1e-3);
        // Setting every bar of a window to its raced power is still the race.
        const ch: Changes = {};
        const k0 = m.barAt(m.clampStart((m.t0 + m.tLine) / 2));
        for (let k = k0; k < k0 + BARS; k++) { ch[k] = m.raced(k) + 1; m.setBar(ch, k, m.raced(k), m.barStart(k0)); }
        expect(m.changed(ch)).toBeNull();
        for (let k = k0; k < k0 + BARS; k++) expect(m.raced(k)).toBeLessThanOrEqual(m.peak + 1e-6);
      }
    });

    it(`${f}: the standings as raced match the replay's final frame`, () => {
      const fr = computeFrame(r, raceDuration(r) + 1);
      for (const rd of r.riders.filter((x) => x.lineTime !== null)) expect(standingWith(r, rd.id).score).toEqual(fr.score);
    });

    it(`${f}: going harder is capped by what was spent over the stretch`, () => {
      const fin = r.riders.filter((x) => x.lineTime !== null && !x.dq).sort((a, b) => a.finishTime! - b.finishTime!);
      const m = correctionModel(r, fin[1].id, pos)!;
      const start = m.clampStart(m.t0 + 600), k0 = m.barAt(start);
      const ch: Changes = {};
      for (let k = k0; k < k0 + BARS; k++) m.setBar(ch, k, m.raced(k) * 1.5, start);
      const st = m.stretch(ch, start);
      expect(st.spent).toBeLessThanOrEqual(st.budget + 1);
      expect(st.low).toBeGreaterThanOrEqual(st.floor - 1);
      // Easing off for 2:30 loses ground; the chase afterwards keeps the finish within a minute.
      const easy = edit(m, start, 0.9);
      const ridden = m.ride(easy);
      const kEnd = m.xs.findIndex((x) => x >= m.racedAt(start + WINDOW_S));
      expect(ridden.t[kEnd]).toBeGreaterThan(m.tRaced[kEnd]);
      expect(Math.abs(ridden.t.at(-1)! - m.tRaced.at(-1)!)).toBeLessThan(60);
    });
  }
});

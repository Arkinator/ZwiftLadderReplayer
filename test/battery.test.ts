import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { B_ST } from '../src/kernel/model/battery-constants';
import { batteryOptions, effortBattery, setBatteryOptions, softMin } from '../src/kernel/model/battery';
import { estimateEnergy, shownBattery } from '../src/kernel/model/wbal';
import type { ProfileRace, Rider, Stream } from '../src/kernel/model/types';

function stream(power: number[], t: number[] = power.map((_, i) => i)): Stream {
  const n = power.length;
  const z = () => new Float64Array(n);
  return { t: Float64Array.from(t), d: z(), rawD: z(), x: z(), y: z(), power: Float64Array.from(power), hr: z(), cad: z(), speed: z(), alt: z(), climbed: z(), work: z() };
}

const vec = JSON.parse(readFileSync(new URL('./battery/bst-vectors.json', import.meta.url), 'utf8')) as {
  tau: number; cp_scale: number; wp_scale: number; c1: number; kf: number;
  cases: { kind: string; cp0: number; w0: number; power: number[]; f: number[] }[];
};

// Scouted CP 300 W, W′ 10 kJ: threshold c1·cpScale·300 = 335.540 W, tank wpScale·10000 = 11485.6 J.
const THR = 335.54048569172016, CAP = 11485.633559701559;

describe('effort battery (Bst), hand-computed', () => {
  it('ships the population constants of B-scouted.json "transfer"', () => {
    expect(B_ST).toEqual({ cpScale: vec.cp_scale, wpScale: vec.wp_scale, c1: vec.c1, kf: vec.kf, tau: vec.tau });
  });

  it('soft-min against a full slow tank: x at full, up to τ·ln 2 above x when low', () => {
    expect(softMin(1, 0.05)).toBe(1);
    expect(softMin(0.5, 0.05)).toBeCloseTo(0.5346550890830364, 12);
    expect(softMin(0, 0.05)).toBeCloseTo(0.03465735892493958, 12); // just under τ·ln 2 = 0.0346573590
  });

  it('drains by the excess over the threshold and refills kf times Skiba\'s rate', () => {
    const b = effortBattery(stream([0, ...Array(10).fill(500), 200]), 300, 10000);
    expect(b.thresholdW).toBeCloseTo(THR, 9);
    expect(b.capacityJ).toBeCloseTo(CAP, 9);
    // sample 0 has dt 0: full
    expect(b.fuel[0]).toBeCloseTo(CAP, 9);
    expect(b.frac[0]).toBe(1);
    // 500 W: −(500 − 335.540) = −164.46 J a second
    expect(b.fuel[1]).toBeCloseTo(11321.174045393278, 8);
    expect(b.frac[1]).toBeCloseTo(0.9923298204257356, 12);
    expect(b.fuel[10]).toBeCloseTo(9841.038416618752, 8);
    expect(b.frac[10]).toBeCloseTo(0.888695880684793, 12);
    // 200 W: + kf · 135.54 · (W − F) / W
    expect(b.fuel[11]).toBeCloseTo(9960.227831723698, 8);
    expect(b.frac[11]).toBeCloseTo(0.8984545057309244, 12);
  });

  it('can overdraw: the tank goes below 0 and the battery shows 0', () => {
    const b = effortBattery(stream([0, ...Array(100).fill(500)]), 300, 10000);
    expect(b.fuel[100]).toBeCloseTo(CAP - 100 * (500 - THR), 6);
    expect(b.fuel[100]).toBeLessThan(0);
    expect(b.frac[100]).toBe(0);
  });

  it('skips gaps over 5 s, weights shorter steps by dt, and counts power after the line as 0', () => {
    const one = effortBattery(stream([0, 500, 500]), 300, 10000);
    expect(effortBattery(stream([0, 500], [0, 2]), 300, 10000).fuel[1]).toBeCloseTo(one.fuel[2], 9);
    const gap = effortBattery(stream([0, 500, 500], [0, 1, 8]), 300, 10000);
    expect(gap.fuel[2]).toBeCloseTo(gap.fuel[1], 12);
    const line = effortBattery(stream([0, 500, 500, 500]), 300, 10000, 1);
    for (let i = 2; i < 4; i++) expect(line.fuel[i]).toBeGreaterThan(line.fuel[i - 1]);
    expect(Math.max(...line.frac)).toBeLessThanOrEqual(1);
  });
});

describe('effort battery parity with the Ladder HUD Python (fitB.two_tank as score2.py "Bst")', () => {
  it.each(vec.cases.map((c, k) => [`${k} ${c.kind} CP ${c.cp0} W′ ${c.w0}`, c] as const))('%s', (_, c) => {
    const b = effortBattery(stream(c.power), c.cp0, c.w0);
    // Python's f[t] is the state after samples 1..t−1; Wattson's sample i holds the state after it: f[i + 1].
    let max = 0;
    for (let i = 0; i + 1 < c.power.length; i++) max = Math.max(max, Math.abs(b.frac[i] - Math.min(1, Math.max(0, c.f[i + 1]))));
    expect(max).toBeLessThan(1e-9);
  });
});

describe('the replay battery', () => {
  const race = (date: string) => ({ date, eventId: null, curveW: { 120: 400, 300: 340, 600: 310, 1200: 290 } }) as unknown as ProfileRace;
  // A race far above the history: 20 min at 380 W raises the fitted (and the raised) CP.
  const rider = () => ({ id: 1, stream: stream([...Array(1300).fill(380), ...Array(200).fill(150)]), finishTime: 1500, lineTime: 1500, profile: { races: [race('2026-09-20')] } }) as unknown as Rider;
  afterEach(() => setBatteryOptions({ display: 'wprime' }));

  it('runs on CP / W′ scouted from the earlier races, without this race and without the raise', () => {
    const e = estimateEnergy(rider(), '2026-10-02T18:30:00.000Z')!;
    expect(e.battery.scoutedFrom).toBe('history');
    expect(e.battery.cp0).toBeLessThan(e.cp);
    expect(e.battery.thresholdW).toBeCloseTo(B_ST.c1 * B_ST.cpScale * e.battery.cp0, 9);
    expect(e.battery.capacityJ).toBeCloseTo(B_ST.wpScale * e.battery.w0, 9);
  });

  it('shows Skiba\'s W′ balance by default and the effort battery behind the switch', () => {
    expect(batteryOptions().display).toBe('wprime');
    const e = estimateEnergy(rider(), '2026-10-02T18:30:00.000Z')!;
    expect(shownBattery(e)[1200]).toBeCloseTo(e.balance[1200] / e.wPrime, 9);
    setBatteryOptions({ display: 'effort' });
    expect(shownBattery(e)).toBe(e.battery.frac);
  });
});

import { describe, expect, it } from 'vitest';
import type { ProfileRace, Rider, Stream } from '../src/kernel/model/types';
import { fitCriticalPower, meanMaxPower, wPrimeBalance, estimateEnergy } from '../src/kernel/model/wbal';

function stream(power: number[]): Stream {
  const n = power.length;
  const z = () => new Float64Array(n);
  return { t: Float64Array.from(power, (_, i) => i), d: z(), rawD: z(), x: z(), y: z(), power: Float64Array.from(power), hr: z(), cad: z(), speed: z(), alt: z(), climbed: z(), work: z() };
}

describe("W' model", () => {
  it('recovers CP and W\' from an ideal power-duration curve', () => {
    const fit = fitCriticalPower([120, 300, 600, 1200].map((t) => ({ t, p: 250 + 12000 / t })))!;
    expect(fit.cp).toBeCloseTo(250);
    expect(fit.wPrime).toBeCloseTo(12000);
  });

  it('finds the best average power per duration', () => {
    const s = stream([...Array(100).fill(200), ...Array(10).fill(500), ...Array(100).fill(200)]);
    expect(meanMaxPower(s, [10, 20])).toEqual({ 10: 500, 20: 350 });
  });

  it('drains by the excess over CP and refills below it', () => {
    // 60 s at CP + 100 W drains 6 kJ of 10 kJ, then recovery refills towards full without overshooting
    const s = stream([...Array(61).fill(350), ...Array(600).fill(150)]);
    const b = wPrimeBalance(s, 250, 10000);
    expect(b[60]).toBeCloseTo(4000);
    expect(b[300]).toBeGreaterThan(b[100]);
    expect(Math.max(...b)).toBeLessThanOrEqual(10000);
  });
});

describe('estimateEnergy history', () => {
  const race = (date: string, p120: number) => ({ date, eventId: null, curveW: { 120: p120, 300: 300, 600: 280, 1200: 260 } }) as unknown as ProfileRace;
  const rider = (races: ProfileRace[]) => ({ stream: stream(Array(1500).fill(200)), finishTime: 1500, lineTime: 1500, profile: { races } }) as unknown as Rider;

  it('uses only races from the days before the race', () => {
    const e = estimateEnergy(rider([race('2026-10-03', 600), race('2026-10-02', 400), race('2026-09-01', 350), race('2026-06-01', 500)]), '2026-10-02T18:30:00.000Z');
    expect(e?.history.map((h) => h.date)).toEqual(['2026-09-01']);
  });

  it('gives no estimate without earlier races', () => {
    expect(estimateEnergy(rider([race('2026-10-02', 400)]), '2026-10-02T18:30:00.000Z')).toBeNull();
  });
});

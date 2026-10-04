import { describe, expect, it } from 'vitest';
import type { Bests } from '../src/kernel/model/types';
import { AXES, percentile, phenotype, reference } from '../src/kernel/scout/phenotype';

/** Bests at every radar axis from W/kg values in AXES order, at a given weight. */
function bests(wkg: number[], kg = 70): Bests {
  const out: Bests = { wkg: {}, w: {} };
  AXES.forEach((a, k) => { out.wkg[a.secs] = wkg[k]; out.w[a.secs] = wkg[k] * kg; });
  return out;
}

describe('percentile', () => {
  it('reads the table at its rows and between them', () => {
    const ref = reference('male', 'wkg', 300);
    expect(percentile(4.48, ref)).toBeCloseTo(50, 6);
    expect(percentile((4.48 + 4.74) / 2, ref)).toBeCloseTo(55, 6);
  });

  it('stays within 0–100 past the ends', () => {
    const ref = reference('female', 'w', 5);
    expect(percentile(0, ref)).toBe(0);
    expect(percentile(5000, ref)).toBe(100);
  });

  it('interpolates in-between durations between their neighbours', () => {
    const at5 = reference('male', 'wkg', 5), at60 = reference('male', 'wkg', 60), at15 = reference('male', 'wkg', 15);
    at15.forEach(([p, v], k) => {
      expect(p).toBe(at5[k][0]);
      expect(v).toBeLessThan(at5[k][1]);
      expect(v).toBeGreaterThan(at60[k][1]);
    });
  });

  it('ranks the same W/kg higher for women', () => {
    expect(percentile(4, reference('female', 'wkg', 1200))).toBeGreaterThan(percentile(4, reference('male', 'wkg', 1200)));
  });
});

describe('phenotype', () => {
  // A median man at every duration (50th percentile rows, in-between durations interpolated).
  const median = AXES.map((a) => reference('male', 'wkg', a.secs).find(([p]) => p === 50)![1]);

  it('calls an even profile an all-rounder', () => {
    const t = phenotype(bests(median), 'male')!;
    expect(t.type).toBe('All-rounder');
    expect(t.runnerUp).toBeNull();
  });

  it('names the type after the strongest durations', () => {
    const cases: [number[], string][] = [
      [[1.4, 1.3, 1.2, 1, 1, 1, 1], 'Sprinter'],
      [[1, 1, 1, 1.25, 1.2, 1, 1], 'Puncheur'],
      [[1, 1, 1, 1, 1, 1.2, 1], 'Pursuiter'],
    ];
    for (const [f, type] of cases) {
      expect(phenotype(bests(median.map((v, k) => v * f[k])), 'male')!.type).toBe(type);
      // The same shape at a third of the level: still the same type.
      expect(phenotype(bests(median.map((v, k) => (v * f[k]) / 3)), 'male')!.type).toBe(type);
    }
  });

  it('tells a climber from a time trialist by W/kg against watts', () => {
    const strong20 = median.map((v, k) => (AXES[k].secs === 1200 ? v * 1.2 : v));
    expect(phenotype(bests(strong20, 55), 'male')!.type).toBe('Climber');
    expect(phenotype(bests(strong20, 90), 'male')!.type).toBe('Time trialist');
  });

  it('needs most durations', () => {
    expect(phenotype({ wkg: { 5: 10, 60: 5, 300: 4 }, w: {} }, 'male')).toBeNull();
  });
});

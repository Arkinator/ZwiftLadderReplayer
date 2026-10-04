import { describe, expect, it } from 'vitest';
import { averagePower, normalizedPower } from '../src/kernel/model/power';
import type { Stream } from '../src/kernel/model/types';

function stream(power: number[]): Stream {
  const n = power.length;
  const z = () => new Float64Array(n);
  return { t: Float64Array.from(power, (_, i) => i), d: z(), rawD: z(), x: z(), y: z(), power: Float64Array.from(power), hr: z(), cad: z(), speed: z(), alt: z(), climbed: z(), work: z() };
}

describe('power', () => {
  it('NP equals average for steady power', () => {
    const s = stream(Array(300).fill(250));
    expect(averagePower(s, 100, 250)).toBeCloseTo(250);
    expect(normalizedPower(s, 100, 250)).toBeCloseTo(250);
  });

  it('NP exceeds average for surges', () => {
    // 30 s at 500 W, 30 s at 100 W, repeated: average 300 W, NP well above it
    const s = stream(Array.from({ length: 600 }, (_, i) => (Math.floor(i / 30) % 2 ? 100 : 500)));
    expect(averagePower(s, 0, 599)).toBeCloseTo(300, 0);
    const np = normalizedPower(s, 0, 599);
    expect(np).toBeGreaterThan(330);
    expect(np).toBeLessThan(500);
  });

  it('returns 0 for an empty window', () => {
    expect(averagePower(stream([100, 200]), 5, 10)).toBe(0);
    expect(normalizedPower(stream([100, 200]), 5, 10)).toBe(0);
  });
});

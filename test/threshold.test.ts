import { describe, expect, it } from 'vitest';
import type { Rider, Stream } from '../src/kernel/model/types';
import { zoneThreshold } from '../src/kernel/model/wbal';

// The power zones' 100% for a rider: their FTP, else CP from recent races, else CP from this race.

/** A 40 min race at 240 W with a 2 min effort at 420 W and a 30 s sprint at 900 W at the end. */
function race(): Stream {
  const n = 2400;
  const t = new Float64Array(n), power = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    t[i] = i;
    power[i] = i >= 1500 && i < 1620 ? 420 : i >= n - 30 ? 900 : 240;
  }
  return { t, power } as unknown as Stream;
}

const rider = (o: Partial<Rider>) => ({ ftp: null, energy: null, stream: race(), lineTime: null, ...o }) as unknown as Rider;

describe('zoneThreshold', () => {
  it('uses the profile FTP first', () => {
    expect(zoneThreshold(rider({ ftp: 280 }))).toEqual({ w: 280, from: 'ftp' });
  });

  it('uses CP from recent races without an FTP', () => {
    expect(zoneThreshold(rider({ energy: { cp: 265 } as Rider['energy'] }))).toEqual({ w: 265, from: 'cp' });
  });

  it('fits CP from the race alone otherwise (a zwift.com race)', () => {
    const thr = zoneThreshold(rider({}))!;
    expect(thr.from).toBe('race');
    // Above the steady 240 W the race was ridden at, below the 2 min effort.
    expect(thr.w).toBeGreaterThan(240);
    expect(thr.w).toBeLessThan(420);
  });

  it('has none without ride data', () => {
    expect(zoneThreshold(rider({ stream: null }))).toBeNull();
  });
});

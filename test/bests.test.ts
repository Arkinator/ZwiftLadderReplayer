import { describe, expect, it } from 'vitest';
import { withBests } from '../src/kernel/scout/bests';
import type { LineupRider } from '../src/kernel/model/lineup';
import type { RiderProfile } from '../src/kernel/model/types';

const NOW = Date.parse('2026-10-06T00:00:00Z');
const empty = { wkg: {}, w: {} };
const rider = (bests: LineupRider['bests']) => ({ id: 1, name: 'R', side: 'home', notRacing: false, racesPlayed: 3, bests }) as unknown as LineupRider;
const race = (date: string, wkg: number, w: number) => ({ date, curveWkg: { 300: wkg }, curveW: { 300: w } });
const profile = (races: ReturnType<typeof race>[]) => ({ races }) as unknown as RiderProfile;

describe('bests for riders the page had none for', () => {
  it("keeps the page's own", () => {
    const r = rider({ d30: empty, d90: { wkg: { 300: 3 }, w: { 300: 240 } }, all: empty });
    expect(withBests(r, profile([race('2026-10-01', 4, 300)]), NOW)).toMatchObject({ bests: { d90: { wkg: { 300: 3 } } } });
  });
  it('takes the best of the last 90 days of ladder races', () => {
    const r = rider({ d30: empty, d90: empty, all: { wkg: { 300: 5 }, w: { 300: 400 } } });
    const got = withBests(r, profile([race('2026-10-01', 3.2, 250), race('2026-08-01', 3.5, 270), race('2026-01-01', 4, 300)]), NOW);
    expect(got.bestsFrom).toBe('races');
    expect(got.bests.d90).toEqual({ wkg: { 300: 3.5 }, w: { 300: 270 } });
    expect(got.bests.d30).toEqual({ wkg: { 300: 3.2 }, w: { 300: 250 } });
  });
  it('falls back to all time without a recent race', () => {
    const r = rider({ d30: empty, d90: empty, all: { wkg: { 300: 5 }, w: { 300: 400 } } });
    expect(withBests(r, profile([race('2026-01-01', 4, 300)]), NOW)).toMatchObject({ bestsFrom: 'all', bests: { d90: { wkg: { 300: 5 } }, d30: empty } });
  });
});

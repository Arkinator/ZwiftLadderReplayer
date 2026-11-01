import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseZpProfile, parseZpResults, parseZpRivals, zpBests } from '../src/kernel/zwiftpower/rider';
import { ZP_PATH, ZP_START, zpPath } from '../src/kernel/zwiftpower/routes';
import { powerRaces } from '../src/kernel/zwiftpower/history';

// A results row as ZwiftPower sends it: numbers as [value, flag], many as strings.
const row = (over: Record<string, unknown> = {}) => ({
  DT_RowId: 'x', zid: '5719825', pos: 3, position_in_cat: 2, name: 'A SchleckLegDay [SRT]', category: 'C', tname: 'S R T',
  event_title: 'Club Ladder &amp; friends', event_date: 1759426200, distance: 23, time: [3611.5, 0],
  avg_power: [230, 0], avg_wkg: ['2.9', 0], np: [253, 0], weight: ['79.0', 0], avg_hr: [161, 0],
  w5: ['570', 0], wkg5: ['7.2', 0], w60: ['372', 0], wkg60: ['4.7', 0], w300: ['286', 0], wkg300: ['3.6', 0], w1200: ['254', 0], wkg1200: ['3.2', 0], w15: ['', 0], wkg15: ['0', 0],
  ...over,
});

describe('ZwiftPower', () => {
  it('reads results, newest first, numbers from their pairs', () => {
    const races = parseZpResults(JSON.stringify({ data: [row({ zid: '1', event_date: 1700000000 }), row(), row({ zid: '' })] }));
    expect(races).toHaveLength(2);
    expect(races[0]).toMatchObject({ eventId: 5719825, title: 'Club Ladder & friends', category: 'C', pos: 3, posInCat: 2, avgW: 230, avgWkg: 2.9, np: 253, weightKg: 79, avgHr: 161, team: 'S R T', timeS: 3611.5 });
    expect(races[0].w).toEqual({ 5: 570, 60: 372, 300: 286, 1200: 254 });
    expect(races[0].wkg[300]).toBe(3.6);
    expect(races[0].date.startsWith('2025-10-02')).toBe(true);
    expect(zpBests(races).w[5]).toBe(570);
  });

  it('reads races as power curves, by day, leaving out those without power', () => {
    const none = Object.fromEntries(['w5', 'wkg5', 'w60', 'wkg60', 'w300', 'wkg300', 'w1200', 'wkg1200'].map((k) => [k, ['0', 0]]));
    const races = powerRaces(JSON.stringify({ data: [row(), row({ zid: '2', ...none })] }));
    expect(races).toEqual([{ date: '2025-10-02', curveW: { 5: 570, 60: 372, 300: 286, 1200: 254 }, curveWkg: { 5: 7.2, 60: 4.7, 300: 3.6, 1200: 3.2 } }]);
  });

  it('reads rivals', () => {
    const r = parseZpRivals(JSON.stringify({ data: [{ name: 'Matthias Burkhard [ATGNI]', zwid: 5865814, tname: 'ATGNI', wins: 1, losses: 0, total: 1, margin: '1.0' }, { name: 'x', zwid: 0 }] }));
    expect(r).toEqual([{ id: 5865814, name: 'Matthias Burkhard [ATGNI]', team: 'ATGNI', wins: 1, losses: 0, total: 1, margin: '1.0' }]);
  });

  it('may fetch only what the rider page needs, and starts on profiles and races', () => {
    for (const p of [zpPath.results(1), zpPath.rivals(1), zpPath.profile(1), zpPath.powerProfile(1)]) expect(ZP_PATH.test(p)).toBe(true);
    for (const p of ['/profile.php?z=1&x=2', '/cache3/profile/1_signups.json', '/api3.php?do=activities&z=1', '/logout.php']) expect(ZP_PATH.test(p)).toBe(false);
    expect(ZP_START.test('/profile.php?z=7575529')).toBe(true);
    expect(ZP_START.test('/events.php?zid=5702394')).toBe(true);
    expect(ZP_START.test('/events.php?zid=1&x=1')).toBe(false);
    expect(ZP_START.test('/team.php?id=1')).toBe(false);
  });

  it.skipIf(!existsSync(new URL('../zp-profile.html', import.meta.url)))('reads a saved profile page', () => {
    const i = parseZpProfile(readFileSync(new URL('../zp-profile.html', import.meta.url), 'utf8'));
    expect(i.category).toMatch(/^[A-E]\+?$/);
    expect(i.racingScore).toBeGreaterThan(0);
    expect(i.rank).toBeGreaterThan(0);
    expect(i.rankPoints).toBeGreaterThan(0);
    expect(i.zftp).toBeGreaterThan(100);
    expect(i.weightKg).toBeGreaterThan(30);
    expect(i.name).toBeTruthy();
  });
});

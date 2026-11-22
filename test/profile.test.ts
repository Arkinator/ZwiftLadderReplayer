import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseProfile, ProfileParseError, valueAt } from '../src/kernel/ladder/profile';

// Saved profile pages hold personal data, so they stay out of git; skip without one.
const FIXTURE = new URL('../rider1.html', import.meta.url);

describe.skipIf(!existsSync(FIXTURE))('parseProfile(rider1.html)', () => {
  const p = parseProfile(existsSync(FIXTURE) ? readFileSync(FIXTURE, 'utf8') : '');

  it('reads identity and profile fields', () => {
    expect(p.id).toBeGreaterThan(0);
    expect(p.name).toMatch(/\S/);
    expect(p.category).toMatch(/^[A-E]\+?$/);
    expect(p.country).toMatch(/^[a-z]{3}$/);
    expect(p.heightCm).toBeGreaterThan(120);
    expect(p.heightCm).toBeLessThan(230);
    expect(p.racingAge).toBeGreaterThan(0);
  });

  it('reads the dated series', () => {
    for (const series of [p.ftp, p.zftp, p.weightKg]) {
      expect(series.length).toBeGreaterThan(0);
      for (const e of series) expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}/);
    }
    expect(p.ftp.every((e) => e.value > 50 && e.value < 600)).toBe(true);
    expect(p.weightKg.every((e) => e.value > 30 && e.value < 200)).toBe(true);
    expect(p.velo1.length).toBeGreaterThan(100);
  });

  it('reads the race history with power curves', () => {
    expect(p.races.length).toBeGreaterThan(0);
    const r = p.races.find((x) => x.curveW[5])!;
    expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r.team).toMatch(/\S/);
    expect(r.opponent).toMatch(/\S/);
    expect(r.route).toMatch(/\S/);
    expect(['W', 'L', 'D']).toContain(r.result);
    expect(r.position!).toBeGreaterThan(0);
    expect(r.avgWkg!).toBeGreaterThan(0);
    expect(r.curveWkg[5]).toBeGreaterThan(r.avgWkg!);
    expect(r.curveW[5]).toBeGreaterThan(r.curveWkg[5]);
  });
});

describe('parseProfile', () => {
  it('rejects pages without profile data', () => {
    expect(() => parseProfile('<html>replay</html>')).toThrow(ProfileParseError);
  });
});

describe('valueAt', () => {
  const s = [{ date: '2026-01-01', value: 1 }, { date: '2026-06-01', value: 2 }];
  it('takes the latest value on or before the date', () => {
    expect(valueAt(s, '2026-05-01')).toBe(1);
    expect(valueAt(s, '2026-07-01')).toBe(2);
  });
  it('falls back to the earliest value', () => {
    expect(valueAt(s, '2025-01-01')).toBe(1);
    expect(valueAt([], '2026-01-01')).toBeNull();
  });
});

describe('parseProfile, page as served', () => {
  // A race row as the server sends it: an extra empty column after the date, unrounded power.
  const row = `<tr data-rider-id="295877"
data-is-nonladder="false"
data-riderPlayedYet="0"
class="hoverMe raceFresh"
onclick="locationOpen('/resultForResult/5721590')">
<td class=" sticky-col" data-sticky-col="0"> 01 Oct 2026 </td>
<td class=" sticky-col" data-sticky-col="1">  </td>
<td class=" "> Team A <br><small class="text-muted">vs Team B</small> </td>
<td class=" "> <a class="raceRouteLink" href="/routeHelper/1">Scotland Smash</a><br><small class="text-muted raceWorld">Scotland</small> </td>
<td class="text-center "> <span class="matchResult"><span class="badge bg-danger">L</span> <span class="text-nowrap">22–30</span></span> </td>
<td class="text-center "> 5 </td>
<td class="text-center "> 6 </td>
<td class=" "> <div class="riderRank4elo" data-rider-rank="7">7</div> </td>
<td data-group=power_avg_wkg class=" text-center"> 3.0 </td>
<td class=" text-center"> 143.4 </td>
<td class="d-none" data-format="wkg" data-time="30" data-power-time="5" data-power-isAlt> 5.938517179023508 </td>
<td class="d-none" data-format="w" data-time="30" data-power-time="5" data-power-isAlt> 328.4 </td>
</tr>`;
  const html = `<title>x</title><script>var _ptData = { ftp: [] };</script><table class="table-sm newPowerTable">${row}</table>`;
  const r = parseProfile(html, 1000001).races[0];

  it('finds the columns from the team cell', () => {
    expect(r).toMatchObject({ resultId: 295877, eventId: 5721590, date: '2026-10-01', team: 'Team A', opponent: 'Team B', route: 'Scotland Smash', world: 'Scotland' });
    expect(r).toMatchObject({ result: 'L', teamScore: 22, opponentScore: 30, position: 5, points: 6, avgWkg: 3, avgHr: 143.4 });
    expect(r.curveWkg[5]).toBeCloseTo(5.94, 2);
    expect(r.curveW[5]).toBeCloseTo(328.4, 1);
  });
});

describe('parseProfile profile fields', () => {
  // The "profile changes" table as the page has it: newest row first; the site writes "NaN" for some riders' first name.
  const change = (date: string, field: string, to: string) =>
    `<tr><td>${date}</td><td>\n${field}\n</td><td class="text-muted">—</td><td><strong>${to}</strong></td><td><small>manual</small></td></tr>`;
  const page = (...rows: string[]) =>
    `<title>Rider Title [T] 1000001</title><script>var _ptData = { ftp: [] };</script>` +
    `<table class="table"><thead><tr><th>Date</th><th>Field</th><th>From</th><th>To</th><th>Source</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;

  it('treats a "NaN" first name as missing', () => {
    expect(parseProfile(page(change('6/1/2026 4:00:00 AM', 'firstName', 'NaN'), change('6/1/2026 4:00:00 AM', 'lastName', 'Ann Example [T]')), 1000001).name).toBe('Ann Example [T]');
    expect(parseProfile(page(change('6/1/2026 4:00:00 AM', 'firstName', 'Ann'), change('6/1/2026 4:00:00 AM', 'lastName', 'NaN')), 1000001).name).toBe('Ann');
    expect(parseProfile(page(change('6/1/2026 4:00:00 AM', 'firstName', 'NaN'), change('6/1/2026 4:00:00 AM', 'lastName', 'NaN')), 1000001).name).toBe('Rider Title [T] 1000001');
    expect(parseProfile('<title>undefined undefined 1000001</title><script>var _ptData = { ftp: [] };</script>', 1000001).name).toBe('1000001');
  });

  it('takes the latest value of a field: its first row', () => {
    const p = parseProfile(page(
      change('8/24/2026 6:41:40 AM', 'firstName', 'Ann'), change('8/24/2026 6:41:40 AM', 'category', 'B'), change('8/24/2026 6:41:40 AM', 'heightMm', '1720'),
      change('6/2/2026 4:34:16 AM', 'firstName', 'NaN'), change('6/2/2026 4:34:16 AM', 'category', 'C'), change('6/2/2026 4:34:16 AM', 'heightMm', '1700'),
      change('6/2/2026 4:34:16 AM', 'lastName', 'Example'),
    ), 1000001);
    expect(p).toMatchObject({ name: 'Ann Example', category: 'B', heightCm: 172 });
    // A newer placeholder is no value, not the older one.
    expect(parseProfile(page(change('8/24/2026 6:41:40 AM', 'firstName', 'NaN'), change('6/2/2026 4:34:16 AM', 'firstName', 'Ann'), change('6/2/2026 4:34:16 AM', 'lastName', 'Example')), 1000001).name).toBe('Example');
  });
});

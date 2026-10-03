import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseProfile, ProfileParseError, valueAt } from '../src/parse/profile';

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

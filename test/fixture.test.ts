import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FixtureParseError, isFixturePage, parseFixture, stripTags } from '../src/kernel/ladder/fixture';

// Saved fixture pages hold personal data, so they stay out of git; skip without one.
const FIXTURE = new URL('../upcoming.html', import.meta.url);

describe.skipIf(!existsSync(FIXTURE))('parseFixture(upcoming.html)', () => {
  const html = existsSync(FIXTURE) ? readFileSync(FIXTURE, 'utf8') : '';
  const f = parseFixture(html);

  it('recognises a fixture page', () => {
    expect(isFixturePage(html)).toBe(true);
    expect(f.id).toBeGreaterThan(0);
  });

  it('reads both line-ups once each', () => {
    for (const side of ['home', 'away'] as const) {
      expect(f.teams[side].name).toMatch(/\S/);
      expect(f.riders.filter((r) => r.side === side).length).toBeGreaterThan(0);
    }
    expect(new Set(f.riders.map((r) => r.id)).size).toBe(f.riders.length);
    for (const r of f.riders) {
      expect(r.id).toBeGreaterThan(0);
      expect(r.name).toMatch(/\S/);
      expect(r.name).not.toMatch(/[[(]/);
      expect(r.racesPlayed).toBeGreaterThanOrEqual(0);
    }
  });

  it('reads 30 day, 90 day and all-time bests', () => {
    // Riders new to the ladder have no bests yet.
    const withData = f.riders.filter((r) => Object.keys(r.bests.all.w).length);
    expect(withData.length).toBeGreaterThan(f.riders.length / 2);
    for (const r of withData) {
      for (const b of [r.bests.d30, r.bests.d90, r.bests.all]) {
        expect(b.wkg[5]).toBeGreaterThan(1);
        expect(b.w[300]).toBeGreaterThan(50);
        // Shorter efforts are never weaker than longer ones.
        expect(b.wkg[5]).toBeGreaterThanOrEqual(b.wkg[300]);
      }
      // All time covers the 90 days, which cover the 30.
      expect(r.bests.all.w[60]).toBeGreaterThanOrEqual(r.bests.d90.w[60]);
      expect(r.bests.d90.w[60]).toBeGreaterThanOrEqual(r.bests.d30.w[60]);
    }
  });

  it('reads route, date and distance', () => {
    expect(f.route).toMatch(/\S/);
    expect(f.world).toMatch(/\S/);
    expect(f.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(f.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(f.startsAt!.slice(0, 10)).toBe(f.date);
    expect(f.distanceM).toBeGreaterThan(1000);
  });

  it('reads a fixture nobody has signed up for yet: no riders, the teams from the title', () => {
    const empty = html.replace(/<tr[^>]*data-rider-id="\d+"[\s\S]*?<\/tr>/g, '');
    expect(isFixturePage(empty)).toBe(true);
    const f = parseFixture(empty);
    expect(f.riders).toEqual([]);
    expect(f.id).toBe(parseFixture(html).id);
    expect(f.teams.home.name).toMatch(/\S/);
    expect(f.teams.away.name).toMatch(/\S/);
    expect(f.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('parseFixture', () => {
  it('rejects pages that are no fixture', () => {
    expect(() => parseFixture('<html></html>')).toThrow(FixtureParseError);
    expect(isFixturePage('<html></html>')).toBe(false);
  });

  it('strips team tags from names', () => {
    expect(stripTags('Ann Rider(SZ)')).toBe('Ann Rider');
    expect(stripTags('Bo Rider [SZ] 🌈')).toBe('Bo Rider 🌈');
    expect(stripTags('(SZ)')).toBe('(SZ)');
  });
});

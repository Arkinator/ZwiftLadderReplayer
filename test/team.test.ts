import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProfileRace, RiderProfile } from '../src/kernel/model/types';
import { FixtureParseError } from '../src/kernel/ladder/fixture';
import { isTeamPage, parseTeam } from '../src/kernel/ladder/team';
import { band, norm, turnout, TURNOUT } from '../src/kernel/scout/turnout';

// Saved team pages hold personal data, so they stay out of git; skip without one.
const PAGE = new URL('../club.html', import.meta.url);

describe.skipIf(!existsSync(PAGE))('parseTeam(club.html)', () => {
  const html = existsSync(PAGE) ? readFileSync(PAGE, 'utf8') : '';
  const t = parseTeam(html);

  it('reads the team and its whole roster', () => {
    expect(isTeamPage(html)).toBe(true);
    expect(t.kind).toBe('team');
    expect(t.teams.home.name).toMatch(/\S/);
    expect(t.team!.id).toBe(t.id);
    expect(t.team!.races).toBeGreaterThanOrEqual(t.team!.won!);
    expect(t.riders.length).toBeGreaterThan(5);
    expect(new Set(t.riders.map((r) => r.id)).size).toBe(t.riders.length);
  });

  it('reads activity, gender and bests per rider', () => {
    for (const r of t.riders) {
      expect(r.side).toBe('home');
      expect(r.name).not.toMatch(/\[/);
      expect(['male', 'female']).toContain(r.gender);
      expect(r.roster!.ladderRaces).toBeGreaterThanOrEqual(r.roster!.teamRaces ?? 0);
      if (r.roster!.lastRace) expect(r.roster!.lastRace).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    }
    expect(t.riders.filter((r) => r.bests.d90.wkg[60]).length).toBeGreaterThan(t.riders.length / 2);
  });

  it('reads FTP, weight and ELO per rider', () => {
    for (const r of t.riders) {
      const x = r.roster!;
      expect(x.ftp).toBeGreaterThan(50);
      expect(x.ftp).toBeLessThan(600);
      expect(x.weightKg).toBeGreaterThan(30);
      expect(x.weightKg).toBeLessThan(150);
      expect(x.elo).toBeGreaterThan(0);
      // The category ELO is the best of 90 days, so never below the current rating (bar rounding).
      if (x.eloNow) expect(x.elo!).toBeGreaterThanOrEqual(x.eloNow - 1);
    }
  });

  it('keeps no personal details beyond the scouting fields', () => {
    expect(JSON.stringify(t)).not.toMatch(/@|email/i);
  });
});

describe('parseTeam', () => {
  it('rejects other pages', () => {
    expect(isTeamPage('<html></html>')).toBe(false);
    expect(() => parseTeam('<html></html>')).toThrow(FixtureParseError);
  });
});

describe('turnout', () => {
  const NOW = Date.parse('2026-10-03T12:00:00Z');
  const day = (n: number) => new Date(NOW - n * 86400000).toISOString().slice(0, 10);
  const race = (eventId: number, ago: number, team = 'Team A'): ProfileRace => ({
    resultId: eventId, eventId, date: day(ago), team, opponent: 'X', route: '', world: '', result: 'W',
    teamScore: 1, opponentScore: 0, position: 1, points: 1, avgWkg: 3, avgHr: 150, curveWkg: {}, curveW: {},
  });
  const rider = (id: number, races: ProfileRace[]) => ({ id, races }) as unknown as RiderProfile;

  it('weights recent races more and counts each team race once', () => {
    // Team races 7, 14, 28 and 42 days ago; A rode all, B only the newest, C only the oldest.
    const a = rider(1, [race(1, 7), race(2, 14), race(3, 28), race(4, 42)]);
    const b = rider(2, [race(1, 7)]);
    const c = rider(3, [race(4, 42), race(9, 30, 'Team B')]);
    const t = turnout('team a', [a, b, c], NOW);
    expect(t.get(1)!.pct).toBeCloseTo(100, 6);
    expect(t.get(1)!.teamRaces).toBe(4);
    expect(t.get(2)!.rode).toBe(1);
    expect(t.get(2)!.pct!).toBeGreaterThan(t.get(3)!.pct!);
    expect(t.get(3)!.otherTeams).toEqual(['Team B']);
    expect(t.get(3)!.lastForTeam).toBe(day(42));
    expect(band(t.get(1)!)).toBe('Regular');
  });

  it('ignores races outside the window', () => {
    const old = rider(1, [race(1, TURNOUT.windowDays + 5)]);
    const t = turnout('Team A', [old], NOW).get(1)!;
    expect(t.pct).toBeNull();
    expect(t.lastForTeam).toBe(day(TURNOUT.windowDays + 5));
    expect(band(t)).toBe('Not lately');
  });
});

describe('team name matching', () => {
  it('ignores case, spacing, punctuation and emoji', () => {
    expect(norm('SRT Surfers 🏄')).toBe(norm('srt  surfers'));
    expect(norm('SZ Måne 🏆')).toBe(norm('SZ Måne'));
    expect(norm('ATGNI Alloy')).not.toBe(norm('ATGNI Steel'));
  });
});

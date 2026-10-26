import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import type { LineupRider } from '../src/kernel/model/lineup';
import type { ProfileRace, RiderProfile } from '../src/kernel/model/types';
import { withBests } from '../src/kernel/scout/bests';
import { lineupOfRace } from '../src/kernel/scout/fromRace';

// A race scouted from its replay: its line-ups and course, and bests from the races before it.

const race = (date: string, w1m: number): ProfileRace => ({
  resultId: 1, eventId: 1, date, team: 'A', opponent: 'B', route: 'R', world: 'W', result: null, teamScore: null, opponentScore: null,
  position: null, points: null, avgWkg: null, avgHr: null, curveWkg: { 60: w1m / 70 }, curveW: { 60: w1m },
});

describe('scouting a race from its replay', () => {
  it('takes the bests from the races before it, not that one or later', () => {
    const rider: LineupRider = { id: 1, name: 'A', side: 'home', notRacing: false, racesPlayed: null, bests: { d30: { wkg: {}, w: {} }, d90: { wkg: {}, w: {} }, all: { wkg: {}, w: {} } } };
    const profile = { id: 1, races: [race('2026-10-20', 600), race('2026-10-10', 450), race('2026-09-01', 400), race('2026-05-01', 900)] } as RiderProfile;
    const r = withBests(rider, profile, Date.parse('2026-10-26'), '2026-10-10');
    expect(r.bests.d90.w[60]).toBe(400);
    expect(r.bestsFrom).toBe('races');
  });

  const file = new URL('../replay-gist-e92c29.html', import.meta.url);
  it.skipIf(!existsSync(file))('has both teams, the riders, the day and the course with its climbs', () => {
    const data = parseReplay(readFileSync(file, 'utf8'));
    const l = lineupOfRace(data);
    expect(l).toMatchObject({ kind: 'fixture', route: 'Innsbruckring', date: data.date.slice(0, 10), laps: 2 });
    expect(l.riders).toHaveLength(data.riders.length);
    expect(l.course!.laps).toBe(2);
    // The Leg Snapper, twice.
    expect(l.course!.climbs.filter((c) => c.gain > 20)).toHaveLength(2);
  });
});

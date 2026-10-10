import { describe, expect, it } from 'vitest';
import type { Lineup, LineupRider } from '../src/kernel/model/lineup';
import type { Side } from '../src/kernel/model/types';
import { changed, lineupChange, ridersToUpdate, updatedLineup } from '../src/kernel/scout/update';

const blank = { w: {}, wkg: {} };
const rider = (id: number, side: Side, more: Partial<LineupRider> = {}): LineupRider => ({
  id, name: `R${id}`, side, notRacing: false, racesPlayed: 5, bests: { d30: blank, d90: blank, all: blank }, ...more,
});
const fixture = (riders: LineupRider[]): Lineup => ({
  kind: 'fixture', id: 1, teams: { home: { name: 'H' }, away: { name: 'A' } }, route: null, world: null, date: null, distanceM: null, riders,
});

describe('a shared fixture brought up to date', () => {
  // Shared early: one home rider signed up, the away side guessed from its roster.
  const before = fixture([
    rider(1, 'home'),
    rider(2, 'home'),
    rider(10, 'away', { guess: { teamId: 7 } }),
    rider(11, 'away', { guess: { teamId: 7 } }),
    rider(12, 'away'),
  ]);
  const now = fixture([rider(1, 'home', { notRacing: true }), rider(3, 'home'), rider(10, 'away'), rider(13, 'away')]);
  const c = lineupChange(before, now);

  it('says who signed up, dropped out or stopped racing', () => {
    expect(c.joined.map((r) => r.id).sort()).toEqual([10, 13, 3].sort());
    expect(c.left.map((r) => r.id).sort()).toEqual([12, 2]);
    expect(c.flipped.map((r) => r.id)).toEqual([1]);
    expect(changed(c)).toBe(true);
    expect(changed(lineupChange(now, now))).toBe(false);
  });

  it('keeps every rider the report had, the ones no longer signed up as guesses', () => {
    const l = updatedLineup(before, now);
    expect(l.riders.map((r) => r.id)).toEqual([1, 3, 10, 13, 2, 11, 12]);
    expect(l.riders.find((r) => r.id === 10)!.guess).toBeUndefined();
    expect(l.riders.find((r) => r.id === 11)!.guess).toEqual({ teamId: 7 });
    expect(l.riders.find((r) => r.id === 12)!.guess).toBeDefined();
  });

  it('looks again at the riders it had, plus newcomers on the sides it looked at', () => {
    expect(ridersToUpdate({ lineup: before, scouted: [10, 11, 12] }, c).sort((a, b) => a - b)).toEqual([10, 11, 12, 13]);
  });
});

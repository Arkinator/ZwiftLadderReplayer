import { describe, expect, it } from 'vitest';
import { meetings } from '../src/kernel/scout/history';
import type { ProfileRace, RiderProfile } from '../src/kernel/model/types';

const race = (r: Partial<ProfileRace>): ProfileRace => ({ resultId: 1, eventId: null, date: '2026-01-01', team: '', opponent: '', route: '', world: '', result: null, teamScore: null, opponentScore: null, position: null, points: null, avgWkg: null, avgHr: null, curveWkg: {}, curveW: {}, ...r });
const rider = (races: ProfileRace[], name = 'R') => ({ name, races }) as unknown as RiderProfile;

describe('past meetings', () => {
  it('finds each race once, from either side, oldest first', () => {
    const ms = meetings('SRT Surfers', 'Foudre Comté', [
      rider([race({ eventId: 2, date: '2026-10-01', team: 'Foudre Comté', opponent: 'SRT Surfers', teamScore: 30, opponentScore: 22, position: 2, points: 9 })], 'Anna'),
      rider([
        race({ eventId: 2, date: '2026-10-01', team: 'SRT Surfers', opponent: 'Foudre Comté', teamScore: 22, opponentScore: 30, route: 'Volcano Flat', world: 'Watopia', position: 5, points: 6 }),
        race({ eventId: 1, date: '2024-12-19', team: 'srt  surfers', opponent: 'Foudre Comté', teamScore: 31, opponentScore: 23 }),
        race({ eventId: 3, date: '2025-01-01', team: 'SRT Surfers', opponent: 'Someone else', teamScore: 40, opponentScore: 20 }),
        race({ eventId: 4, date: '2026-10-08', team: 'SRT Surfers', opponent: 'Foudre Comté' }),
      ], 'Ben'),
    ]);
    expect(ms).toEqual([
      { date: '2024-12-19', eventId: 1, a: 31, b: 23, route: '', world: '', riders: [{ name: 'Ben', side: 0, position: null, points: null }] },
      { date: '2026-10-01', eventId: 2, a: 22, b: 30, route: 'Volcano Flat', world: 'Watopia', riders: [{ name: 'Anna', side: 1, position: 2, points: 9 }, { name: 'Ben', side: 0, position: 5, points: 6 }] },
    ]);
  });
});

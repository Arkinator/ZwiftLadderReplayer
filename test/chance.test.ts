import { describe, expect, it } from 'vitest';
import type { ProfileRace, RiderProfile } from '../src/kernel/model/types';
import type { RaceCourse } from '../src/kernel/scout/course';
import { CHANCE_BANDS, chanceBand, teamChances } from '../src/kernel/scout/chance';

const AT = '2026-10-03T18:00:00.000Z';
const NOW = Date.parse(AT);
const day = (n: number) => new Date(NOW - n * 86400000).toISOString().slice(0, 10);
const race = (eventId: number, ago: number, team = 'Team A', wkg20 = 3.5): ProfileRace => ({
  resultId: eventId, eventId, date: day(ago), team, opponent: 'X', route: '', world: '', result: 'W',
  teamScore: 1, opponentScore: 0, position: 1, points: 1, avgWkg: 3, avgHr: 150,
  curveWkg: { 15: 10, 60: 6, 1200: wkg20 }, curveW: { 15: 750, 60: 450, 1200: wkg20 * 75 },
});
const rider = (id: number, races: ProfileRace[]) => ({ id, races }) as unknown as RiderProfile;

// Weekly races for six weeks: riders 1–4 rode all of them, 5 every other week, 6 once over a year ago,
// 7 rode for the team and then moved to Team B.
const weeks = [7, 14, 21, 28, 35, 42];
const profiles = new Map([
  ...[1, 2, 3, 4].map((id) => rider(id, weeks.map((d, i) => race(i + 1, d)))),
  rider(5, weeks.filter((_, i) => i % 2).map((d) => race(weeks.indexOf(d) + 1, d))),
  rider(6, [race(99, 400)]),
  rider(7, [race(6, 42), race(50, 10, 'Team B'), race(51, 3, 'Team B')]),
].map((p) => [p.id, p]));
const roster = [...profiles.keys()].map((id) => ({ id, declared: false, notRacing: false }));

describe('teamChances', () => {
  it('ranks the regulars first and adds up to the line-up size', () => {
    const c = teamChances({ team: 'team a', at: AT, riders: roster, profiles });
    const p = (id: number) => c.riders.get(id)!.p;
    expect(c.size).toBe(4);
    expect(p(1)).toBeGreaterThan(p(5));
    expect(p(5)).toBeGreaterThan(p(7));
    expect(p(5)).toBeGreaterThan(p(6));
    // The chances of the riders it knows and the newcomers it expects (rider 6 among them) add up to the line-up.
    expect([...c.riders.values()].reduce((a, x) => a + (x.unknown ? 0 : x.p), 0) + c.pNew).toBeCloseTo(c.size, 6);
    expect(c.riders.get(7)!.moved).toBe(true);
    expect(c.riders.get(6)!.unknown).toBe(true);
    // Turnout stays the evidence.
    expect(c.teamRaces).toBe(6);
    expect(c.riders.get(5)!.turnout!.rode).toBe(3);
    expect(c.riders.get(7)!.turnout!.otherTeams).toEqual(['Team B']);
    expect(c.riders.get(1)!.band).toBe(chanceBand(c.riders.get(1)!));
  });

  it('counts signed-up riders in for sure and riders marked not racing out', () => {
    const riders = roster.map((r) => ({ ...r, declared: r.id === 5 || r.id === 6, notRacing: r.id === 1 }));
    const c = teamChances({ team: 'Team A', at: AT, riders, profiles });
    expect(c.riders.get(5)!.p).toBe(1);
    expect(c.riders.get(6)!).toMatchObject({ p: 1, band: 'Signed up', declared: true });
    expect(c.riders.get(1)!).toMatchObject({ p: 0, band: 'Not racing', declared: false });
    // Two places left for 2, 3, 4 and 7 (and newcomers): the regulars get most of them.
    const rest = [2, 3, 4, 7].reduce((a, id) => a + c.riders.get(id)!.p, 0) + c.pNew;
    expect(rest).toBeCloseTo(c.size - 2, 6);
    expect(c.riders.get(2)!.p).toBeGreaterThan(c.riders.get(7)!.p);
    expect(c.riders.get(2)!.full).toBe(false);
  });

  it('expects nobody else once the signed-up riders fill the line-up', () => {
    const riders = roster.map((r) => ({ ...r, declared: r.id <= 4 }));
    const c = teamChances({ team: 'Team A', at: AT, riders, profiles });
    expect(c.riders.get(5)!).toMatchObject({ p: 0, full: true, band: 'Long shot' });
  });

  it('works without profiles: the signed-up riders in, the rest as riders it does not know', () => {
    const riders = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, declared: i === 0, notRacing: false }));
    const c = teamChances({ team: 'Team A', at: AT, riders, profiles: new Map() });
    expect(c.size).toBe(5);
    expect(c.riders.get(1)!.p).toBe(1);
    expect(c.riders.get(2)!).toMatchObject({ turnout: null, unknown: true });
    // Eight riders it knows nothing about share the four open places alike.
    expect(c.riders.get(2)!.p).toBeCloseTo(0.5, 6);
  });

  it('takes the course into account where known', () => {
    // Rider 3 is the strongest by 20-min W/kg: a hilly course lifts their chance.
    const strong = new Map(profiles);
    strong.set(3, rider(3, weeks.map((d, i) => race(i + 1, d, 'Team A', 4.5))));
    strong.set(5, rider(5, profiles.get(5)!.races.map((r) => ({ ...r, curveWkg: { ...r.curveWkg, 1200: 2.5 } }))));
    const hill = (upPerKm: number): RaceCourse => ({
      km: [0, 10, 20], alt: [0, upPerKm * 10, upPerKm * 20], distanceKm: 20, climbM: upPerKm * 20, leadInKm: 0, lapKm: 20, laps: 1, partialKm: 0,
      climbs: [{ fromKm: 0, toKm: 20, gain: upPerKm * 20, grade: upPerKm / 10 }], steepest: null,
    });
    const flat = teamChances({ team: 'Team A', at: AT, riders: roster, profiles: strong, course: hill(1) });
    const hilly = teamChances({ team: 'Team A', at: AT, riders: roster, profiles: strong, course: hill(25) });
    expect(hilly.riders.get(3)!.p).toBeGreaterThan(flat.riders.get(3)!.p);
    expect(hilly.riders.get(5)!.p).toBeLessThan(flat.riders.get(5)!.p);
  });
});

describe('chanceBand', () => {
  const b = (p: number) => chanceBand({ p, declared: false, notRacing: false });
  it('cuts the chance into bands', () => {
    expect(b(CHANCE_BANDS.likely)).toBe('Likely');
    expect(b(0.59)).toBe('Maybe');
    expect(b(CHANCE_BANDS.maybe)).toBe('Maybe');
    expect(b(0.2)).toBe('Unlikely');
    expect(b(0.05)).toBe('Long shot');
    expect(chanceBand({ p: 1, declared: true, notRacing: false })).toBe('Signed up');
    expect(chanceBand({ p: 0, declared: false, notRacing: true })).toBe('Not racing');
  });
});

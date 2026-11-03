import { describe, expect, it } from 'vitest';
import { categoryOf, riderBests, toEntrant, upcoming } from '../src/kernel/zwift/scout';
import { parseReplay } from '../src/kernel/ladder/replay';
import { packShare, slimReplay, unpackShare, SHARE_VERSION } from '../src/kernel/share/gist';
import type { ZEntry, ZRideData, ZSubgroup } from '../src/kernel/zwift/api';
import { routeFrom, toReplayPage } from '../src/kernel/zwift/convert';
import { bundledRoute, routeMeta, toMeta, worldMap, worldRoads } from '../src/kernel/zwift/routeData';
import bundled from '../src/kernel/zwift/worlds.json';
import { attachProfiles } from '../src/kernel/ladder/profile';
import { withEnergy } from '../src/kernel/model/wbal';
import { zpProfile } from '../src/kernel/zwiftpower/profiles';
import { bestPowers, historyProfile, pickRides } from '../src/kernel/zwift/history';
import { devZwiftFile, ZWIFT_API_PATH, ZWIFT_START, zwiftPath, zwiftStart } from '../src/kernel/zwift/routes';

/** A straight ride east at 10 m/s from (0, 0), n seconds, climbing 1 % after `climbAt` m. */
function ride(n: number, climbAt = Infinity): ZRideData {
  const r: ZRideData = { timeInSec: [], distanceInCm: [], latlng: [], powerInWatts: [], heartRate: [], cadencePerMin: [], speedInCmPerSec: [], altitudeInCm: [] };
  for (let i = 0; i < n; i++) {
    const d = i * 10;
    r.timeInSec.push(i);
    r.distanceInCm.push(d * 100);
    r.latlng.push([0, d / 111_320]);
    r.powerInWatts.push(250);
    r.heartRate.push(150);
    r.cadencePerMin.push(90);
    r.speedInCmPerSec.push(1000);
    r.altitudeInCm.push(Math.max(0, d - climbAt) * 1);
  }
  return r;
}

const START = '2026-10-06T13:15:00.000Z';
const sg = (id: number, label: string, start = START): ZSubgroup => ({ id, subgroupLabel: label, routeId: 7, laps: 1, eventSubgroupStart: start });
const entry = (id: number, rank: number, s: number, startIso = START): ZEntry => ({
  profileId: id,
  rank,
  activityData: { activityId: String(id), durationInMilliseconds: s * 1000, endDate: new Date(Date.parse(startIso) + s * 1000).toISOString(), segmentDistanceInMeters: 3000 },
  profileData: { firstName: 'Rider', lastName: `${id} [TAG]`, weightInGrams: 70000, gender: 'MALE' },
  criticalP: { criticalP15Seconds: 600, criticalP1Minute: 450, criticalP5Minutes: 350, criticalP20Minutes: 300 },
});

describe('a zwift.com race as a replay page', () => {
  // A in 300 s, B a minute later on the same road. Rider 13's clock is 4 s off Zwift's finish time,
  // 14's 20 s (a late join, say).
  const page = toReplayPage({
    event: { id: 42, name: 'Open race', eventStart: START },
    groups: [
      { sg: sg(1, 'A'), entries: [entry(11, 1, 300), entry(12, 2, 300), entry(13, 3, 304), entry(14, 4, 320)] },
      { sg: sg(2, 'B', '2026-10-06T13:16:00.000Z'), entries: [entry(21, 1, 300, '2026-10-06T13:16:00.000Z')] },
    ],
    rides: { 11: ride(320), 12: ride(320), 13: ride(320), 14: ride(320), 21: ride(330) },
    starts: { 21: '2026-10-06T13:16:00.000Z' },
    route: { name: 'Flat Road', world: 'Watopia', distanceKm: 2.5, leadInKm: 0.5, segments: [{ name: 'Test Sprint', type: 'sprint', fromKm: 1.8, toKm: 2 }] },
  });
  const race = parseReplay(page);

  it('reads as an open race with categories and no teams', () => {
    expect(race.categories).toEqual(['A', 'B']);
    expect(race.eventName).toBe('Open race');
    expect(race.routeName).toBe('Flat Road');
    expect(race.riders.map((r) => [r.id, r.category, r.finishPos])).toEqual([[11, 'A', 1], [12, 'A', 2], [13, 'A', 3], [14, 'A', 4], [21, 'B', 1]]);
    expect(race.teams.home.score + race.teams.away.score).toBe(0);
    expect(race.riders.every((r) => r.points === 0)).toBe(true);
  });

  it('keeps Zwift results data on the riders', () => {
    const r = race.riders[0];
    expect(r.name).toBe('Rider 11');
    expect(r.weightKg).toBe(70);
    expect(r.critical?.p5m).toBe(350);
  });

  it('puts every category on one clock from the first start', () => {
    const b = race.riders.find((r) => r.id === 21)!;
    expect(b.stream!.t[0]).toBe(60);
    expect(b.finishTime).toBe(360);
    expect(race.riders[0].finishTime).toBe(300);
  });

  it("sets each finisher's clock by Zwift's finish time, up to 10 s off", () => {
    const at = (id: number) => race.riders.find((r) => r.id === id)!;
    expect(at(13).stream!.t[0]).toBeCloseTo(4, 6);
    expect(at(13).lineTime! - at(11).lineTime!).toBeCloseTo(4, 6);
    expect(at(11).stream!.t[0]).toBe(0);
    expect(at(14).stream!.t[0]).toBe(0); // 20 s off: the finish time is the less likely one
  });

  it('builds the course from the winner with the lead-in, lap line and banners', () => {
    expect(race.course.total).toBe(3000); // the winner's stated distance
    expect(race.course.lapStarts[0]).toBeCloseTo(500, -1); // after the lead-in
    // Banners sit at the segment's end: 0.5 km lead-in + 2 km into the lap.
    expect(race.course.marks.find((m) => m.label === 'TEST SPRINT')?.d).toBeCloseTo(2500, -1);
  });

  it('keeps where the map projection is centred: the lap line', () => {
    expect(race.course.origin![0]).toBe(0);
    expect(race.course.origin![1]).toBeCloseTo(500 / 111_320, 6);
  });

  it('shares the categories along with the race', async () => {
    const shared = await unpackShare(await packShare({ v: SHARE_VERSION, eventId: 42, replay: slimReplay(page), profiles: [], corrections: {} }));
    const again = parseReplay(shared.replay);
    expect(again.categories).toEqual(['A', 'B']);
    expect(again.riders.map((r) => r.category)).toEqual(['A', 'A', 'A', 'A', 'B']);
  });
});

describe('a staggered start', () => {
  // B goes a minute after A. Its riders joined the pen early (their activities start before B's
  // start); one A rider's activity is stamped 3 s after A's start (Zwift's timestamps), another
  // joined 40 s late.
  const B = '2026-10-06T13:16:00.000Z';
  const race = parseReplay(toReplayPage({
    event: { id: 43, name: 'Staggered', eventStart: START },
    groups: [
      { sg: sg(1, 'A'), entries: [entry(11, 1, 300), entry(12, 2, 300), entry(13, 3, 300)] },
      { sg: sg(2, 'B', B), entries: [entry(21, 1, 300, B), entry(22, 2, 300, B)] },
    ],
    rides: { 11: ride(320), 12: ride(320), 13: ride(320), 21: ride(320), 22: ride(320) },
    starts: { 11: '2026-10-06T13:10:00.000Z', 12: '2026-10-06T13:15:03.000Z', 13: '2026-10-06T13:15:40.000Z', 21: '2026-10-06T13:12:00.000Z', 22: '2026-10-06T13:15:30.000Z' },
    route: { name: 'Flat Road', world: 'Watopia', distanceKm: 2.5, leadInKm: 0.5, segments: [] },
  }));
  const t0 = (id: number) => race.riders.find((r) => r.id === id)!.stream!.t[0];

  it("starts each category's riders at its own start, however early they joined the pen", () => {
    expect(t0(21)).toBe(60);
    expect(t0(22)).toBe(60);
    expect(t0(11)).toBe(0);
  });

  it('takes a join well after the start as late, a few seconds as Zwift\'s timestamps', () => {
    expect(t0(12)).toBe(0);
    expect(t0(13)).toBe(40);
  });
});

describe('the route from a ride', () => {
  it('cuts the lead-in off at its length and stops after the lap', () => {
    const r = routeFrom(ride(400), { name: 'x', world: 'w', distanceKm: 2, leadInKm: 0.5, segments: [] });
    expect(r.leadIn.length).toBe(50);
    expect(r.lap.length).toBe(201);
  });

  it('takes the whole track as the route without route data', () => {
    const r = routeFrom(ride(100), null);
    expect(r.leadIn).toEqual([]);
    expect(r.lap.length).toBe(100);
  });
});

describe('zwift-data', () => {
  it('names segments without their direction and keeps their places', () => {
    const m = toMeta(
      { id: 1, name: 'Sand And Sequoias', world: 'watopia', distance: 20.149, leadInDistance: 2.28, segmentsOnRoute: [{ from: 10.251, to: 12.859, segment: 'titans-grove-kom-rev' }] },
      [{ slug: 'titans-grove-kom-rev', name: 'Titans Grove KOM Rev.', type: 'climb' }],
      'Watopia',
    );
    expect(m.segments).toEqual([{ name: 'Titans Grove KOM', type: 'climb', fromKm: 10.251, toKm: 12.859 }]);
    expect(m.leadInKm).toBe(2.28);
  });
});

describe('zwift-data, bundled', () => {
  it('places the map image at the world corners, from Zwift and not ZwiftMap', () => {
    const m = worldMap(' watopia ')!;
    expect(m.bounds).toEqual([[-11.62597, 166.87747], [-11.74087, 167.03255]]);
    expect(new URL(m.imageUrl).host).toBe('cdn.zwift.com');
    expect(worldMap('Makuri Islands')?.imageUrl).toMatch(/^https:\/\/cdn\.zwift\.com\//);
    expect(bundled.worlds.every((w) => new URL(w.imageUrl).host === 'cdn.zwift.com')).toBe(true);
    expect(worldMap('Atlantis')).toBeNull();
  });

  it('has every world\'s rideable roads, inside its map', () => {
    for (const w of bundled.worlds) {
      const roads = worldRoads(w.name), [[n, west], [s, e]] = w.bounds;
      expect(roads.length, w.name).toBeGreaterThan(0);
      for (const line of roads) for (let i = 0; i < line.length; i += 2) {
        expect(line[i] <= n && line[i] >= s && line[i + 1] >= west && line[i + 1] <= e, `${w.name} ${line[i]},${line[i + 1]}`).toBe(true);
      }
    }
    expect(worldRoads('Atlantis')).toEqual([]);
  });

  it('knows a route by name, with its KOM and sprint', () => {
    const r = bundledRoute('Watopia Hilly Route', 'Watopia')!;
    expect(r.segments.filter((x) => x.type !== 'segment').map((x) => [x.name, x.type])).toEqual([['Zwift KOM', 'climb'], ['Watopia Sprint', 'sprint']]);
    expect(bundledRoute('Watopia Hilly Route', 'Scotland')).toBeNull();
    expect(bundledRoute('rolling highlands', 'Scotland')?.world).toBe('Scotland');
  });

  it('answers a route id without loading anything', async () => {
    const id = bundled.routes.find((r) => r.name === 'Volcano Flat')!.id;
    expect((await routeMeta(id, 1))?.leadInKm).toBe(0.492);
  });
});

describe('zwift.com paths', () => {
  it('hands over events and activities without the locale or tab', () => {
    expect(zwiftStart('/uk/events/view/5723633/7374517/1')).toBe('/events/view/5723633/7374517');
    expect(zwiftStart('/events/view/5723633')).toBe('/events/view/5723633');
    expect(zwiftStart('/activity/2242977748190560304')).toBe('/activity/2242977748190560304');
    expect(zwiftStart('/feed')).toBeNull();
    for (const p of ['/events/view/1/2', '/events/view/1', '/activity/3']) expect(ZWIFT_START.test(p)).toBe(true);
  });

  it('lets the viewer ask only for the API paths it needs', () => {
    expect(ZWIFT_API_PATH.test(zwiftPath.event(5723633))).toBe(true);
    expect(ZWIFT_API_PATH.test(zwiftPath.results(7374517, 50))).toBe(true);
    expect(ZWIFT_API_PATH.test(zwiftPath.activity('2242977748190560304'))).toBe(true);
    expect(ZWIFT_API_PATH.test('/api/activities/1/file/2')).toBe(true);
    expect(ZWIFT_API_PATH.test(zwiftPath.activities(822268, 30))).toBe(true);
    expect(ZWIFT_API_PATH.test('/api/profiles/me')).toBe(false);
    expect(ZWIFT_API_PATH.test('/api/profiles/1')).toBe(false);
    expect(ZWIFT_API_PATH.test('/api/activities/1?x=1')).toBe(false);
  });

  it('names saved answers for the dev server', () => {
    expect(devZwiftFile('/api/race-results/entries?event_subgroup_id=1&limit=50&start=0')).toBe('race_results_entries_event_subgroup_id_1_limit_50_start_0.json');
  });
});

describe('ZwiftPower power profiles', () => {
  const day = (iso: string) => Date.parse(iso) / 1000;
  const zp = {
    efforts: {
      '90days': [
        { x: 120, y: 420, date: day('2026-09-20T18:00:00Z'), zid: '111' },
        { x: 300, y: 380, date: day('2026-09-20T18:00:00Z'), zid: '111' },
        { x: 600, y: 330, date: day('2026-08-01T18:00:00Z'), zid: '222' },
        { x: 1260, y: 300, date: day('2026-08-01T18:00:00Z'), zid: '222' },
      ],
      '30days': [{ x: 300, y: 370, date: day('2026-09-25T18:00:00Z'), zid: '333' }],
    },
  };

  it('files each best effort under the race it came from', () => {
    const p = zpProfile(7, 'Rider', zp)!;
    expect(p.races.map((r) => [r.eventId, r.date, r.curveW])).toEqual([
      [111, '2026-09-20', { 120: 420, 300: 380 }],
      [222, '2026-08-01', { 600: 330, 1200: 300 }], // 1260 s stands in for 20 min
    ]);
  });

  it('gives the W′ model enough to estimate from', () => {
    const r = parseReplay(toReplayPage({
      event: { id: 42, name: 'Open race', eventStart: START },
      groups: [{ sg: sg(1, 'A'), entries: [entry(11, 1, 300)] }],
      rides: { 11: ride(320) },
      starts: {},
      route: null,
    })).riders[0];
    const [withW] = withEnergy(attachProfiles([r], [zpProfile(11, 'Rider', zp)!], START), START);
    expect(withW.energy?.cp).toBeGreaterThan(250);
    expect(withW.energy?.history.map((h) => h.eventId)).toEqual([222, 111]);
  });

  it('has nothing without efforts', () => {
    expect(zpProfile(7, 'Rider', { efforts: {} })).toBeNull();
  });
});

describe('power history from Zwift rides', () => {
  it('finds the best average power over each duration', () => {
    // 10 min at 200 W with a 30 s surge at 500 W and a 5 s kick at 900 W inside it.
    const p = Array.from({ length: 600 }, (_, i) => (i >= 100 && i < 105 ? 900 : i >= 100 && i < 130 ? 500 : 200));
    const b = bestPowers({ timeInSec: p.map((_, i) => i), powerInWatts: p });
    expect(b[5]).toBe(900);
    expect(b[30]).toBe(Math.round((5 * 900 + 25 * 500) / 30));
    expect(b[600]).toBe(Math.round((5 * 900 + 25 * 500 + 570 * 200) / 600));
    expect(b[1200]).toBeUndefined();
  });

  it('holds the last value over gaps in the samples', () => {
    expect(bestPowers({ timeInSec: [0, 10, 20], powerInWatts: [300, 100, 100] }, [5, 10])).toEqual({ 5: 300, 10: 300 });
  });

  it('reads the races of the 90 days before the race day first, then the hardest rides', () => {
    const a = (id: string, day: string, avgWatts: number, name = 'Zwift - Watopia', more = {}) =>
      ({ id_str: id, sport: 'CYCLING', name, startDate: `${day}T18:00:00Z`, movingTimeInMs: 3600_000, avgWatts, ...more });
    const picked = pickRides([
      a('same-day', '2026-10-06', 300),
      a('race', '2026-09-30', 180, 'Zwift - Race: Ladder'),
      a('hard', '2026-09-20', 250),
      a('easy', '2026-09-21', 120),
      a('old', '2026-06-01', 400),
      a('private', '2026-09-22', 400, 'x', { privateActivity: true }),
      a('run', '2026-09-23', 400, 'x', { sport: 'RUNNING' }),
      a('short', '2026-09-24', 400, 'x', { movingTimeInMs: 600_000 }),
    ], START);
    expect(picked.map((x) => x.id_str)).toEqual(['race', 'hard', 'easy']);
  });

  it('gives the W′ model enough to estimate from', () => {
    const p = historyProfile(11, 'Rider', [
      { eventId: 111, date: '2026-09-20', curveW: { 120: 420, 300: 380 } },
      { eventId: null, date: '2026-08-01', curveW: { 600: 330, 1200: 300 } },
      { eventId: null, date: '2026-08-02', curveW: {} },
    ])!;
    expect(p.races.map((r) => r.date)).toEqual(['2026-09-20', '2026-08-01']);
    const r = parseReplay(toReplayPage({
      event: { id: 42, name: 'Open race', eventStart: START },
      groups: [{ sg: sg(1, 'A'), entries: [entry(11, 1, 300)] }],
      rides: { 11: ride(320) },
      starts: {},
      route: null,
    })).riders[0];
    const [withW] = withEnergy(attachProfiles([r], [p], START), START);
    expect(withW.energy?.cp).toBeGreaterThan(250);
  });

  it('has nothing without rides', () => {
    expect(historyProfile(7, 'Rider', [])).toBeNull();
  });
});

describe('scouting a zwift.com event', () => {
  it('starts on tagged event lists too, and may read who signed up', () => {
    expect(zwiftStart('/uk/events/tag/tourofwatopia2026/view/5717093')).toBe('/events/view/5717093');
    expect(zwiftStart('/events/tag/x/view/5717093/7363089')).toBe('/events/view/5717093/7363089');
    expect(ZWIFT_API_PATH.test(zwiftPath.entrants(7363089, 0))).toBe(true);
    expect(ZWIFT_API_PATH.test('/api/events/subgroups/entrants/7363089?participation=signed_up&limit=100&start=0')).toBe(false);
  });

  it('reads an entrant, with hidden weight and FTP left out', () => {
    const r = toEntrant({ id: 5, firstName: 'A', lastName: 'B', male: false, weight: 61000, height: 1700, ftp: 210, competitionMetrics: { racingScore: 495, category: 'C', categoryWomen: 'B' } });
    expect(r).toMatchObject({ id: 5, name: 'A B', gender: 'female', weightKg: 61, heightCm: 170, ftp: 210, racingScore: 495, category: 'B' });
    expect(toEntrant({ id: 6, male: true, weight: 0 })).toMatchObject({ name: '6', weightKg: null, ftp: null, category: null });
  });

  it('knows an upcoming event and its category', () => {
    const ev = { id: 1, name: 'x', eventStart: '2026-12-02T18:30:00Z', eventSubgroups: [{ id: 11, subgroupLabel: 'A', routeId: 1, laps: 1, eventSubgroupStart: '2026-12-02T18:30:00Z' }, { id: 12, subgroupLabel: 'B', routeId: 1, laps: 1, eventSubgroupStart: '2026-12-02T18:32:00Z' }] };
    expect(categoryOf(ev, 12)!.subgroupLabel).toBe('B');
    expect(categoryOf(ev, null)!.subgroupLabel).toBe('A');
    expect(upcoming(ev, categoryOf(ev, 12), Date.parse('2026-12-02T18:31:00Z'))).toBe(true);
    expect(upcoming(ev, categoryOf(ev, 11), Date.parse('2026-12-02T18:31:00Z'))).toBe(false);
  });

  it('takes bests over the windows, per kg with a weight', () => {
    const now = Date.parse('2026-10-07');
    const rides = [{ eventId: null, date: '2026-10-01', curveW: { 5: 800, 300: 300 } }, { eventId: null, date: '2026-08-01', curveW: { 5: 900, 300: 280 } }];
    const b = riderBests(rides, 80, now);
    expect(b.d90.w).toEqual({ 5: 900, 300: 300 });
    expect(b.d30.w).toEqual({ 5: 800, 300: 300 });
    expect(b.d90.wkg[300]).toBeCloseTo(3.75, 6);
    expect(riderBests(rides, null, now).d90.wkg).toEqual({});
  });
});

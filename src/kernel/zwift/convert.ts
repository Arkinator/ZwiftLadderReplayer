import type { RawRoute } from '../model/course';
import type { ZEntry, ZEvent, ZRideData, ZSubgroup } from './api';
import type { RouteMeta } from './routeData';

// A race from Zwift's API, written as a ladder replay page: the same variables the ladder site
// puts in /flybyfitfiles/<id>, which carry the same Zwift data. So parseReplay reads it, and the
// cache, sharing and the debug download all work as for a ladder race. What the ladder adds and
// Zwift doesn't have is left empty (teams, points); what an open race has on top, its categories,
// goes in one more variable, Ladder.open.

export interface ZwiftRace {
  event: ZEvent;
  /** The categories loaded, each with its results; the first is the one the race was opened on. */
  groups: { sg: ZSubgroup; entries: ZEntry[] }[];
  /** Ride data by Zwift id; riders without it (a private activity) still show in the results. */
  rides: Record<string, ZRideData>;
  /** When each rider's activity started, ISO, by Zwift id; without it, finish time minus duration. */
  starts: Record<string, string>;
  /** zwift-data's route; null when it doesn't know it, then the course has no lead-in or banners. */
  route: RouteMeta | null;
}

/** Ladder.open: who rode in which category, and the categories in order. */
export interface OpenVar {
  source: 'zwift';
  categories: Record<string, string>;
  labels: string[];
}

/** The DNF placeholder position the ladder uses. */
const DNF = 999;
/** A rider's activity starting this many seconds after their category's start is a late join; less is Zwift's timestamps. */
const LATE_JOIN_S = 15;

export function toReplayPage(z: ZwiftRace): string {
  const { event, groups, rides, route } = z;
  const first = groups[0]?.sg;
  if (!first) throw new Error('no category to show');
  // One clock for every category: from the first start, so a category starting later starts later here too.
  const t0 = Math.min(...groups.map((g) => Date.parse(g.sg.eventSubgroupStart)).filter(Number.isFinite));
  const laps = first.laps || event.laps || 1;

  const categories: Record<string, string> = {};
  const scored: unknown[] = [];
  const original: Record<string, ZEntry[]> = {};
  const riders: Record<string, ZRideData> = {};
  const ids: number[] = [];
  for (const { sg, entries } of groups) {
    original[sg.subgroupLabel] = entries;
    for (const e of entries) {
      const id = e.profileId;
      if (categories[id] !== undefined) continue;
      categories[id] = sg.subgroupLabel;
      ids.push(id);
      const ms = e.activityData?.durationInMilliseconds;
      // On the clock from the first start: their category's start (a staggered start sends each
      // category off a minute or so apart), and later if they joined late. Riders in the pen early
      // ride from their category's start; Zwift's activity start can come a few seconds after it
      // without them being late, so only a join well after it counts.
      const sgStart = Date.parse(sg.eventSubgroupStart);
      const own = Number.isFinite(sgStart) && Number.isFinite(t0) ? Math.max(0, Math.round((sgStart - t0) / 1000)) : 0;
      const start = Date.parse(z.starts[id] ?? '') || (e.activityData?.endDate && ms ? Date.parse(e.activityData.endDate) - ms : NaN);
      const late = Number.isFinite(start) && Number.isFinite(sgStart) ? Math.round((start - sgStart) / 1000) : 0;
      const offset = own + (late > LATE_JOIN_S ? late : 0);
      const name = [e.profileData?.firstName, e.profileData?.lastName].filter(Boolean).join(' ').trim() || String(id);
      scored.push({ home: 'home', zwiftId: id, ZPName: name, position: ms ? e.rank : DNF, raceTime: ms ? offset + ms / 1000 : 0, score: 0 });
      const ride = rides[id];
      if (ride) riders[id] = offset ? { ...ride, timeInSec: ride.timeInSec.map((t) => t + offset) } : ride;
    }
  }

  // The course comes from the winner's track, as for a ladder race; the route here is that track
  // cut at the lead-in, with the banners zwift-data knows.
  const ref = groups.flatMap((g) => [...g.entries].sort((a, b) => a.rank - b.rank)).find((e) => riders[e.profileId]);
  const refRide = ref ? riders[ref.profileId] : undefined;
  const stated = ref?.activityData?.segmentDistanceInMeters || (route ? (route.leadInKm + laps * route.distanceKm) * 1000 : 0) || event.distanceInMeters || undefined;

  const result = {
    homeTeam: 0, homeTeamName: event.name, homeScore: 0,
    awayTeam: 0, awayTeamName: '', awayScore: 0,
    date: new Date(Number.isFinite(t0) ? t0 : Date.parse(event.eventStart)).toISOString(),
    world: route?.world ?? 'Zwift',
    route: route?.name ?? `Route ${first.routeId}`,
    zwiftEventId: event.id,
    DQRiders: [],
    zwiftDirectData: { laps, name: event.name, scoredPositions: scored, originalPositions: original },
  };
  const open: OpenVar = { source: 'zwift', categories, labels: groups.map((g) => g.sg.subgroupLabel) };
  const vars: Record<string, unknown> = {
    result,
    riders,
    route: refRide ? routeFrom(refRide, route) : { leadIn: [], lap: [] },
    zResult: { name: event.name, distanceInMeters: stated },
    home: ids,
    away: [],
    open,
  };
  return `<script>\n${Object.entries(vars).map(([k, v]) => `Ladder.${k} = ${JSON.stringify(v)};`).join('\n')}\n</script>\n`;
}

/** The route as the ladder gives it: lead-in and one lap as lat, lng, elevation, with banners at the segments' ends. */
export function routeFrom(ride: ZRideData, meta: RouteMeta | null): RawRoute {
  const n = Math.min(ride.latlng.length, ride.distanceInCm.length, ride.altitudeInCm.length);
  const d0 = ride.distanceInCm[0] / 100;
  const leadInM = meta ? meta.leadInKm * 1000 : 0;
  const lapEndM = meta ? leadInM + meta.distanceKm * 1000 : Infinity;
  const leadIn: [number, number, number][] = [], lap: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const d = ride.distanceInCm[i] / 100 - d0;
    const p: [number, number, number] = [ride.latlng[i][0], ride.latlng[i][1], ride.altitudeInCm[i] / 100];
    if (d < leadInM) leadIn.push(p);
    else if (d <= lapEndM) lap.push(p);
    else break;
  }
  // Too short to be a lap (no route data, or a rider who stopped early): the whole track is the route.
  if (lap.length < 2) return { leadIn: [], lap: [...leadIn, ...lap] };
  return {
    leadIn,
    lap,
    segments: { lap: (meta?.segments ?? []).map((s) => ({ id: s.name, type: 'banner', distance: s.toKm * 1000 })) },
  };
}

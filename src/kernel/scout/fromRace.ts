import type { Lineup } from '../model/lineup';
import type { RaceData } from '../model/types';
import { bundledRoute } from '../zwift/routeData';
import { courseOfRace } from './course';

// A ladder race scouted as the fixture it was: its two teams, the riders who raced, the route and
// the day. The riders' bests come from their races before it (scout/bests.ts), as they stood then.

export function lineupOfRace(race: RaceData): Lineup {
  const lapKm = bundledRoute(race.routeName, race.world)?.distanceKm ?? null;
  const course = courseOfRace(race.course, lapKm ? lapKm * 1000 : null);
  return {
    kind: 'fixture',
    id: race.eventId,
    teams: { home: { name: race.teams.home.name }, away: { name: race.teams.away.name } },
    route: race.routeName,
    world: race.world,
    date: race.date.slice(0, 10),
    startsAt: null,
    distanceM: race.course.total || race.distance,
    laps: race.laps || null,
    ...(course ? { course } : {}),
    riders: race.riders.map((r) => ({
      id: r.id,
      name: r.name,
      side: r.side,
      notRacing: false,
      racesPlayed: null,
      bests: { d30: { wkg: {}, w: {} }, d90: { wkg: {}, w: {} }, all: { wkg: {}, w: {} } },
    })),
  };
}

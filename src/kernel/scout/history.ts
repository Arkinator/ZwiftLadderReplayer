import type { ProfileRace, RiderProfile } from '../model/types';

// Past meetings of two teams, from the race lists on their riders' profiles: every ladder race a
// scouted rider rode for one of the teams against the other, with both teams' scores. Only races a
// scouted rider was in show up.

export interface Meeting {
  date: string;
  eventId: number | null;
  /** Ladder points of the first and the second team. */
  a: number;
  b: number;
  route: string;
  world: string;
  /** The scouted riders in it, for team a (side 0) or b (side 1), with their place and points. */
  riders: { name: string; side: 0 | 1; position: number | null; points: number | null }[];
}

const norm = (name: string) => name.toLowerCase().replace(/\s+/g, ' ').trim();

/** Meetings of team a and team b (by name), oldest first; one per race however many riders list it, with those riders. */
export function meetings(a: string, b: string, profiles: RiderProfile[]): Meeting[] {
  const na = norm(a), nb = norm(b);
  const seen = new Map<string, Meeting>();
  for (const p of profiles) {
    for (const r of p.races) {
      if (r.teamScore === null || r.opponentScore === null) continue;
      const team = norm(r.team), opp = norm(r.opponent);
      const forA = team === na && opp === nb, forB = team === nb && opp === na;
      if (!forA && !forB) continue;
      const key = r.eventId !== null ? `e${r.eventId}` : `d${r.date.slice(0, 10)}`;
      const m = seen.get(key) ?? { date: r.date, eventId: r.eventId, a: forA ? r.teamScore : r.opponentScore, b: forA ? r.opponentScore : r.teamScore, route: r.route, world: r.world, riders: [] };
      seen.set(key, m);
      if (!m.route) { m.route = r.route; m.world = r.world; }
      if (!m.riders.some((x) => x.name === p.name)) m.riders.push({ name: p.name, side: forA ? 0 : 1, position: r.position, points: r.points });
    }
  }
  for (const m of seen.values()) m.riders.sort((x, y) => (x.position ?? Infinity) - (y.position ?? Infinity));
  return [...seen.values()].sort((x, y) => x.date.localeCompare(y.date));
}

/** A team's ladder races on a route: how many, and how many won and lost. */
export interface RouteRecord {
  races: number;
  won: number;
  lost: number;
  last: string | null;
}

/** The team's (by name) races on the route (by name), one per race, from the riders' race lists. */
export function routeRecord(team: string, route: string, profiles: RiderProfile[]): RouteRecord {
  const nt = norm(team), nr = norm(route);
  const seen = new Map<string, ProfileRace>();
  for (const p of profiles) {
    for (const r of p.races) {
      if (norm(r.team) !== nt || norm(r.route) !== nr) continue;
      seen.set(r.eventId !== null ? `e${r.eventId}` : `d${r.date.slice(0, 10)}`, r);
    }
  }
  const rs = [...seen.values()];
  return {
    races: rs.length,
    won: rs.filter((r) => r.result === 'W').length,
    lost: rs.filter((r) => r.result === 'L').length,
    last: rs.map((r) => r.date).sort().at(-1) ?? null,
  };
}

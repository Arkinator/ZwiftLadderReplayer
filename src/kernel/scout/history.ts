import type { RiderProfile } from '../model/types';

// Past meetings of two teams, from the race lists on their riders' profiles: every ladder race a
// scouted rider rode for one of the teams against the other, with both teams' scores. Only races a
// scouted rider was in show up.

export interface Meeting {
  date: string;
  eventId: number | null;
  /** Ladder points of the first and the second team. */
  a: number;
  b: number;
}

const norm = (name: string) => name.toLowerCase().replace(/\s+/g, ' ').trim();

/** Meetings of team a and team b (by name), oldest first; one per race however many riders list it. */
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
      if (seen.has(key)) continue;
      seen.set(key, { date: r.date, eventId: r.eventId, a: forA ? r.teamScore : r.opponentScore, b: forA ? r.opponentScore : r.teamScore });
    }
  }
  return [...seen.values()].sort((x, y) => x.date.localeCompare(y.date));
}

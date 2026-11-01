import type { Bests, Side } from './types';
import type { RaceCourse } from '../scout/course';

// Who is being scouted: the riders of a fixture's two line-ups, or a team's whole roster (under
// `home`). The scouting views and report work on this shape, whatever page it came from.

/** What a team page's roster says about a rider's ladder activity. */
export interface RosterInfo {
  /** Ladder races, for any team, and for this team. */
  ladderRaces: number | null;
  teamRaces: number | null;
  /** Date of the last ladder race, and the team it was for. */
  lastRace: string | null;
  lastTeamId: number | null;
  category: string | null;
  /** FTP in watts as the ladder shows it (Zwift's), race weight in kg. */
  ftp: number | null;
  weightKg: number | null;
  /** Category ELO (zwiftracing.app rating, best of the last 90 days), and the current rating. */
  elo: number | null;
  eloNow: number | null;
}

export interface LineupRider {
  id: number; // Zwift id
  /** Name with team tags like "(SZ)" or "[SZ]" stripped. */
  name: string;
  side: Side;
  /** Marked as not racing by the team. */
  notRacing: boolean;
  /** Ladder races played so far. */
  racesPlayed: number | null;
  /** Bests over the last 30 and 90 days and all time. */
  bests: { d30: Bests; d90: Bests; all: Bests };
  /** Where the 30/90-day bests came from, when not the page itself (scout/bests.ts): the rider's races (ladder, and ZwiftPower's where had), or all time. */
  bestsFrom?: 'races' | 'all';
  /** From Zwift, where the page has it (team pages). */
  gender?: 'male' | 'female' | null;
  /** Team pages only. */
  roster?: RosterInfo;
  /** Not signed up: added from the team's roster as a guess at who will start (the team's ladder id). */
  guess?: { teamId: number };
}

/** A team page: one team, its whole roster, and its record. */
export interface TeamInfo {
  id: number;
  club: string | null;
  races: number | null;
  won: number | null;
  lastRace: string | null;
}

export interface Lineup {
  /** A fixture page (two line-ups), or a team page (one roster, under `home`). */
  kind: 'fixture' | 'team';
  id: number;
  teams: Record<Side, { name: string }>;
  route: string | null;
  world: string | null;
  /** ISO date (no time), or null if the page doesn't say. */
  date: string | null;
  /** The start, an ISO timestamp, where the page has it (fixtures); missing in older shared reports. */
  startsAt?: string | null;
  distanceM: number | null;
  /** Fixtures: Zwift's route id, the laps if the race is set by laps instead of distance, and the power-ups on its arches ("FEATHER"). */
  routeId?: number | null;
  laps?: number | null;
  powerups?: string[];
  /** The race's own profile, from the ladder's route data: kept with a shared report. */
  course?: RaceCourse;
  riders: LineupRider[];
  team?: TeamInfo;
}

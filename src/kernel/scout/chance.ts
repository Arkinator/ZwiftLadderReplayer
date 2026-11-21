import type { RiderProfile } from '../model/types';
import type { RaceCourse } from './course';
import { guessLineup, historyFromProfiles, isNew, lineupCourse, riderPower, type RiderPower } from './lineup';
import { turnout, type Turnout } from './turnout';

// Each rider's chance to race a team's next race (a team page) or this fixture, for the scouting
// views: the line-up guess (lineup.ts) over the team's roster, signed-up riders in for sure. Turnout
// stays as the evidence behind it (how often they rode lately, their last race for the team, other
// teams), since the chance itself is a weighing of that and a few more things.

/**
 * The chance in words. Turnout's bands (Regular / Often / …) said how often a rider rode, not how
 * likely they ride next; the guess is calibrated (a 40 % rides about 40 % of the time), so the bands
 * are cut on the chance: likely ≥ 60 %, maybe ≥ 30 %, unlikely ≥ 10 %, a long shot below.
 */
export type ChanceBand = 'Signed up' | 'Not racing' | 'Likely' | 'Maybe' | 'Unlikely' | 'Long shot';
export const CHANCE_BANDS = { likely: 0.6, maybe: 0.3, unlikely: 0.1 };

export function chanceBand(c: Pick<RiderChance, 'p' | 'declared' | 'notRacing'>): ChanceBand {
  if (c.notRacing) return 'Not racing';
  if (c.declared) return 'Signed up';
  return c.p >= CHANCE_BANDS.likely ? 'Likely' : c.p >= CHANCE_BANDS.maybe ? 'Maybe' : c.p >= CHANCE_BANDS.unlikely ? 'Unlikely' : 'Long shot';
}

export interface RiderChance {
  /** Chance to race, 0–1: signed up 1, marked not racing 0. */
  p: number;
  band: ChanceBand;
  declared: boolean;
  notRacing: boolean;
  /** The evidence: turnout over the roster's profiles; null without the rider's profile. */
  turnout: Turnout | null;
  /** Their latest ladder race was for another team, after their last for this one. */
  moved: boolean;
  /** Raced on the ladder the day before (or the same day). */
  justRaced: boolean;
  /** No race for the team in the last year: the guess counts them with the riders it doesn't know. */
  unknown: boolean;
  /** Signed-up riders already fill the line-up (its usual size), so nobody else is expected. */
  full: boolean;
}

export interface TeamChances {
  /** Riders the guess expects in the line-up. */
  size: number;
  /** Riders the guess expects from outside what it knows (newcomers). */
  pNew: number;
  /** The team's races in turnout's window, as the profiles show them. */
  teamRaces: number;
  riders: Map<number, RiderChance>;
}

export interface ChanceQuery {
  team: string;
  /** The race's start (ISO), or its day; now for a team page's next race. */
  at: string;
  /** The team's riders: the roster, or the fixture's line-up with the roster riders added. */
  riders: { id: number; declared: boolean; notRacing: boolean }[];
  /** The riders' profiles: their race lists are the history, their race power the route fit's. */
  profiles: Map<number, RiderProfile>;
  /** The fixture's course, where known: the route fit. */
  course?: RaceCourse | null;
}

export function teamChances(q: ChanceQuery): TeamChances {
  const racing = q.riders.filter((r) => !r.notRacing);
  const profs = q.riders.flatMap((r) => q.profiles.get(r.id) ?? []);
  const power = new Map<number, RiderPower>();
  for (const p of profs) {
    const x = riderPower(p, q.at);
    if (x) power.set(p.id, x);
  }
  const g = guessLineup({
    team: q.team,
    at: q.at,
    candidates: racing.map((r) => r.id),
    declared: racing.filter((r) => r.declared).map((r) => r.id),
    history: historyFromProfiles(profs),
    power,
    course: q.course?.km.length ? lineupCourse(q.course) : undefined,
  });
  const turnouts = turnout(q.team, profs, Date.parse(q.at));
  const full = g.size <= racing.filter((r) => r.declared).length;
  const riders = new Map<number, RiderChance>();
  for (const r of q.riders) {
    const f = g.features.get(r.id);
    const c = {
      p: r.notRacing ? 0 : g.p.get(r.id) ?? 0,
      declared: r.declared && !r.notRacing,
      notRacing: r.notRacing,
      turnout: turnouts.get(r.id) ?? null,
      moved: !!f?.moved,
      justRaced: !!f?.justRaced,
      unknown: !!f && isNew(f),
      full,
    };
    riders.set(r.id, { ...c, band: chanceBand(c) });
  }
  return { size: g.size, pNew: g.pNew, teamRaces: Math.max(0, ...[...turnouts.values()].map((t) => t.teamRaces)), riders };
}

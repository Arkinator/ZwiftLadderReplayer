import type { RiderProfile } from '../model/types';

// Turnout: how likely a rider is to be in the team's line-up, from who rode the team's recent
// ladder races. The team's races are every race any roster rider rode for it (from their profile
// race lists) in the last TURNOUT.windowDays; a rider's turnout is the share of those they rode,
// each race weighted by recency (half the weight every TURNOUT.halfLifeDays), so last week's
// line-up counts more than one from two months ago.

export const TURNOUT = { windowDays: 56, halfLifeDays: 21 };

/** Below this many team races in the window, turnout gets a (!) warning. */
export const TURNOUT_MIN_RACES = 3;

export interface Turnout {
  /** Weighted share of the team's races in the window the rider rode, %; null without team races. */
  pct: number | null;
  /** Team races in the window the rider rode, and all of them. */
  rode: number;
  teamRaces: number;
  /** The rider's last race for this team (any time), ISO date. */
  lastForTeam: string | null;
  /** Other teams the rider raced for in the window, most races first. */
  otherTeams: string[];
}

export type TurnoutBand = 'Regular' | 'Often' | 'Sometimes' | 'Rarely' | 'Not lately';

export function band(t: Turnout): TurnoutBand {
  if (t.pct === null || t.rode === 0) return 'Not lately';
  return t.pct >= 66 ? 'Regular' : t.pct >= 40 ? 'Often' : t.pct >= 15 ? 'Sometimes' : 'Rarely';
}

/** Turnout for every profile, for the team of that name, as of `now` (ms). */
export function turnout(teamName: string, profiles: RiderProfile[], now = Date.now()): Map<number, Turnout> {
  const DAY = 24 * 3600 * 1000;
  const from = now - TURNOUT.windowDays * DAY;
  const same = (t: string) => norm(t) === norm(teamName);
  const key = (r: RiderProfile['races'][number]) => (r.eventId ? `e${r.eventId}` : `${r.date}|${r.opponent}`);
  const inWindow = (date: string) => { const t = Date.parse(date); return t >= from && t <= now; };
  const weight = (date: string) => 0.5 ** ((now - Date.parse(date)) / DAY / TURNOUT.halfLifeDays);

  // The team's races in the window, as seen by anyone on the roster.
  const teamRaces = new Map<string, number>();
  for (const p of profiles) for (const r of p.races) if (same(r.team) && inWindow(r.date)) teamRaces.set(key(r), weight(r.date));
  const total = [...teamRaces.values()].reduce((a, b) => a + b, 0);

  const out = new Map<number, Turnout>();
  for (const p of profiles) {
    const mine = new Set(p.races.filter((r) => same(r.team) && inWindow(r.date)).map(key));
    const got = [...mine].reduce((s, k) => s + (teamRaces.get(k) ?? 0), 0);
    const others = new Map<string, number>();
    for (const r of p.races) if (!same(r.team) && inWindow(r.date)) others.set(r.team, (others.get(r.team) ?? 0) + 1);
    const last = p.races.filter((r) => same(r.team)).map((r) => r.date).sort().pop() ?? null;
    out.set(p.id, {
      pct: total > 0 ? (got / total) * 100 : null,
      rode: mine.size,
      teamRaces: teamRaces.size,
      lastForTeam: last,
      otherTeams: [...others].sort((a, b) => b[1] - a[1]).map(([t]) => t),
    });
  }
  return out;
}

/** Team names compare on letters and digits only: case, spacing, punctuation and emoji (🏆) aside. */
export function norm(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

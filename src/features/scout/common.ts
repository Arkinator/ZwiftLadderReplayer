import { type Side } from '../../kernel/model/types';
import { type Lineup, type LineupRider } from '../../kernel/model/lineup';
import { type RiderScout } from '../../kernel/scout/aggregate';
import { type Gender } from '../../kernel/scout/phenotype';

export const DAY = 24 * 3600 * 1000;

export const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');

export const MY_TEAMS_KEY = 'zra-my-teams';

export function stored<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? { ...fallback, ...JSON.parse(v) } : fallback;
  } catch {
    return fallback;
  }
}

export function store(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* per-viewer convenience only */ }
}

export function myTeams(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(MY_TEAMS_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Team scouting ticks riders whose last ladder race, for this team, is this recent. */
export const ACTIVE_DAYS = 30;

/** Last ladder race for this team within ACTIVE_DAYS. */
export function recentForTeam(r: LineupRider, f: Lineup): boolean {
  const ro = r.roster;
  return !!ro?.lastRace && Date.now() - Date.parse(ro.lastRace) <= ACTIVE_DAYS * DAY && (ro.lastTeamId === null || ro.lastTeamId === f.team?.id);
}

/** "today", "3 d ago", "5 wk ago". */
export function ago(iso: string): string {
  const d = Math.floor((Date.now() - Date.parse(iso)) / DAY);
  if (!Number.isFinite(d)) return '?';
  return d <= 0 ? 'today' : d < 14 ? `${d} d ago` : d < 120 ? `${Math.round(d / 7)} wk ago` : `${Math.round(d / 30)} mo ago`;
}

export const cardId = (rider: number) => `scout-card-${rider}`;

/**
 * Scrolls a rider's card into view (on phones also sliding the card strip to it), flashes it, and
 * moves focus there for keyboard users.
 */
export function jumpToCard(rider: number) {
  const el = document.getElementById(cardId(rider));
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start', inline: 'center' });
  el.focus({ preventScroll: true });
  el.classList.remove('flash');
  void el.offsetWidth; // restart the animation
  el.classList.add('flash');
}

/** The rider's gender: from the team page, else from their replays; men until known. */
export function genderOf(fr: LineupRider, s: RiderScout | null): { gender: Gender; known: boolean } {
  if (fr.gender) return { gender: fr.gender, known: true };
  const g = s?.races.find((r) => r.gender)?.gender ?? null;
  return { gender: g === 'FEMALE' ? 'female' : 'male', known: g !== null };
}

export function nameOf(f: Lineup, id: number): string {
  return f.riders.find((r) => r.id === id)?.name ?? String(id);
}

/** Whose chance to race a fixture shows: the opponents', or both teams' until the user's team is known. */
export function guessSides(f: Lineup, mine: Side | null): Side[] {
  return f.kind === 'team' ? ['home'] : mine ? [other(mine)] : ['home', 'away'];
}

/**
 * The riders whose profiles a scouting run loads: the scouted ones, and the whole roster wherever the
 * chance to race is worked out from it (a team page; a fixture side whose roster was added), since
 * the team's races and who rode them come from every roster rider's profile.
 */
export function profileIdsFor(f: Lineup, riders: number[], mine: Side | null): number[] {
  if (f.kind === 'team') return f.riders.map((r) => r.id);
  const sides = guessSides(f, mine).filter((side) => f.riders.some((r) => r.side === side && r.guess));
  return [...new Set([...riders, ...f.riders.filter((r) => sides.includes(r.side)).map((r) => r.id)])];
}

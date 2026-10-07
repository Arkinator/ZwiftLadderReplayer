import type { Bests } from '../model/types';
import type { Pages } from '../pages/pages';
import type { ZEntrant, ZEvent, ZListedActivity, ZSubgroup } from './api';
import type { RideCurve } from './history';
import { zwiftPath } from './routes';

// Scouting a Zwift event before it starts: who signed up for a category, from Zwift's API through
// the zwift.com tab, and each rider's power from their own recent rides (history.ts). Riders of an
// open event have no ladder profile and no replays to read tactics from, so it's power and form.

const DAY = 24 * 3600 * 1000;
const PAGE = 100;
/** Sign-ups change until the start, ms. */
export const ENTRANTS_TTL = 5 * 60 * 1000;
/** The event itself changes little, ms. */
export const EVENT_TTL = 60 * 60 * 1000;

/** A signed-up rider, as the scouting cards show them. */
export interface Entrant {
  id: number;
  name: string;
  gender: 'male' | 'female';
  country: string | null;
  weightKg: number | null;
  heightCm: number | null;
  ftp: number | null;
  racingScore: number | null;
  /** Zwift's racing category (A+…E), else the one they signed up in. */
  category: string | null;
  playerType: string | null;
}

export function toEntrant(e: ZEntrant): Entrant {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
  const g = num(e.weight);
  return {
    id: e.id,
    name: [e.firstName, e.lastName].filter(Boolean).join(' ').trim() || String(e.id),
    gender: e.male === false ? 'female' : 'male',
    country: e.countryAlpha3 ?? null,
    weightKg: g !== null ? g / 1000 : null,
    heightCm: num(e.height) !== null ? num(e.height)! / 10 : null,
    ftp: num(e.ftp),
    racingScore: num(e.competitionMetrics?.racingScore),
    category: (e.male === false ? e.competitionMetrics?.categoryWomen : null) ?? e.competitionMetrics?.category ?? e.eventCategory ?? null,
    playerType: e.playerType ?? null,
  };
}

/** Everyone signed up for a category, page by page. */
export async function fetchEntrants(pages: Pages, subgroupId: number): Promise<Entrant[]> {
  const out: Entrant[] = [];
  for (let at = 0; ; at += PAGE) {
    const page = JSON.parse((await pages.get(zwiftPath.entrants(subgroupId, at, PAGE), ENTRANTS_TTL)).html) as ZEntrant[];
    out.push(...page.map(toEntrant));
    if (page.length < PAGE) break;
  }
  return out;
}

/** The event a zwift.com start page names, and the category in it (the one clicked, else the first). */
export function categoryOf(event: ZEvent, subgroupId: number | null): ZSubgroup | null {
  const sgs = event.eventSubgroups ?? [];
  return sgs.find((s) => s.id === subgroupId) ?? sgs[0] ?? null;
}

/** True while an event (or its category) hasn't started: scouting, not a replay. */
export function upcoming(event: ZEvent, sg: ZSubgroup | null, now = Date.now()): boolean {
  return Date.parse(sg?.eventSubgroupStart ?? event.eventStart) > now;
}

/** Best power per duration over the rides since `since` (ms), in watts and, with a weight, W/kg. */
export function bestsOf(rides: RideCurve[], kg: number | null, since = 0): Bests {
  const out: Bests = { wkg: {}, w: {} };
  for (const r of rides) {
    if (Date.parse(r.date) < since) continue;
    for (const [k, v] of Object.entries(r.curveW)) if (v > (out.w[+k] ?? 0)) out.w[+k] = v;
  }
  if (kg) for (const [k, v] of Object.entries(out.w)) out.wkg[+k] = v / kg;
  return out;
}

/** 90 and 30-day bests (the radar's filled and dashed shapes); "all" is the 90 days, the longest read. */
export function riderBests(rides: RideCurve[], kg: number | null, now = Date.now()): { d30: Bests; d90: Bests; all: Bests } {
  const d90 = bestsOf(rides, kg);
  return { d30: bestsOf(rides, kg, now - 30 * DAY), d90, all: d90 };
}

/** Event rides from their list, newest first: what they raced lately. */
export function recentEvents(listed: ZListedActivity[], n = 6): ZListedActivity[] {
  return listed
    .filter((a) => (a.sport ?? 'CYCLING') === 'CYCLING' && /^zwift - (race|group|tt|time trial)|\brace\b|\bcrit\b|ladder|league/i.test(a.name ?? ''))
    .sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''))
    .slice(0, n);
}

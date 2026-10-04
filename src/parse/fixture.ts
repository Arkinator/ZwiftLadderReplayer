import type { Side } from '../model/types';
import { cells, decode, rows, text } from './html';

// Parses a ladder.cycleracing.club fixture page (/fixture/<id>): the two line-ups from the sign-up
// tables, with each rider's power bests, plus the route and date from the page's meta tags.

/** Best power by duration in seconds, as the sign-up tables show it. */
export interface Bests {
  wkg: Record<number, number>;
  w: Record<number, number>;
}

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

export interface FixtureRider {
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
  /** From Zwift, where the page has it (team pages). */
  gender?: 'male' | 'female' | null;
  /** Team pages only. */
  roster?: RosterInfo;
}

/** A team page: one team, its whole roster, and its record. */
export interface TeamInfo {
  id: number;
  club: string | null;
  races: number | null;
  won: number | null;
  lastRace: string | null;
}

export interface Fixture {
  /** A fixture page (two line-ups), or a team page (one roster, under `home`). */
  kind: 'fixture' | 'team';
  id: number;
  teams: Record<Side, { name: string }>;
  route: string | null;
  world: string | null;
  /** ISO date (no time), or null if the page doesn't say. */
  date: string | null;
  distanceM: number | null;
  riders: FixtureRider[];
  team?: TeamInfo;
}

export class FixtureParseError extends Error {}

export function isFixturePage(html: string): boolean {
  return /ladder\.cycleracing\.club\/fixture\/\d+/.test(html.slice(0, 60000)) && /data-team="(home|away)"/.test(html);
}

export function parseFixture(html: string): Fixture {
  const id = Number(/<meta property="og:url" content="[^"]*\/fixture\/(\d+)"/.exec(html)?.[1] ?? /saved from url=\(\d+\)\S*\/fixture\/(\d+)/.exec(html)?.[1]);
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '');
  const riders = new Map<number, FixtureRider>();
  const teamCell = new Map<Side, string>();
  for (const table of body.match(/<table[^>]*newPowerTable[\s\S]*?<\/table>/g) ?? []) {
    for (const row of rows(table)) {
      const rid = Number(/data-rider-id="(\d+)"/.exec(row)?.[1]);
      const side = /data-team="(home|away)"/.exec(row)?.[1] as Side | undefined;
      if (!rid || !side) continue;
      const cs = cells(row);
      // The combined table has a Team column right after the name.
      const nameAt = cs.findIndex((c) => /data-goto="\/profile\/\d+"/.test(c.attrs));
      if (nameAt >= 0 && cs[nameAt + 1] && !/data-format=/.test(cs[nameAt + 1].attrs)) {
        const team = text(cs[nameAt + 1].inner);
        if (team && !/[✅❌]/u.test(team)) teamCell.set(side, team);
      }
      if (riders.has(rid)) continue;
      riders.set(rid, {
        id: rid,
        name: stripTags(nameAt >= 0 ? text(cs[nameAt].inner) : String(rid)),
        side,
        notRacing: /not-racing-indicator/.test(cs[0]?.inner ?? ''),
        racesPlayed: numOr(/data-riderplayedyet="(\d+)"/.exec(row)?.[1]),
        bests: readBests(cs),
      });
    }
  }
  if (!id || !riders.size) {
    throw new FixtureParseError('No fixture line-ups found. Open a fixture on ladder.cycleracing.club (…/fixture/<id>) with its sign-ups.');
  }

  const title = decode(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? '');
  const [homeName, awayName] = title.split(/\s+v\s+/);
  const desc = decode(/<meta property="og:description" content="([^"]*)"/.exec(html)?.[1] ?? '');
  // "Scotland Smash - Scotland | Sun, 4 Oct 2026"
  const m = /^(.*?)\s+-\s+(.*?)\s*\|\s*(.*)$/.exec(desc);
  return {
    kind: 'fixture',
    id,
    teams: {
      home: { name: teamCell.get('home') ?? homeName?.trim() ?? 'Home' },
      away: { name: teamCell.get('away') ?? awayName?.trim() ?? 'Away' },
    },
    route: m?.[1] ?? null,
    world: m?.[2] ?? null,
    date: m ? parseDay(m[3]) : null,
    distanceM: numOr(/let distance = (\d+(?:\.\d+)?);/.exec(html)?.[1]),
    riders: [...riders.values()],
  };
}

/** The power cells: w/kg and W for 30 days, then 90 days, then all time (no data-time). */
export function readBests(cs: { attrs: string; inner: string }[]): FixtureRider['bests'] {
  const out = { d30: blank(), d90: blank(), all: blank() };
  const seen = new Set<string>();
  for (const c of cs) {
    const fmt = /data-format="(wkg|w)"/.exec(c.attrs)?.[1] as 'wkg' | 'w' | undefined;
    const secs = Number(/data-power-time="(\d+)"/.exec(c.attrs)?.[1]);
    if (!fmt || !secs) continue;
    const time = /data-time="(\d+)"/.exec(c.attrs)?.[1];
    const key = time === '30' ? 'd30' : time === '90' ? 'd90' : 'all';
    // Only the first cell of each kind counts; the all-time group repeats no data-time.
    if (seen.has(`${key}${fmt}${secs}`)) continue;
    seen.add(`${key}${fmt}${secs}`);
    const v = parseFloat(text(c.inner));
    if (!Number.isNaN(v)) out[key][fmt][secs] = v;
  }
  return out;
}

function blank(): Bests {
  return { wkg: {}, w: {} };
}

/** "Johanna Rider(SZ)" / "Ann Rider [SZ] 🌈" → "Johanna Rider" / "Ann Rider 🌈". */
export function stripTags(name: string): string {
  const s = name.replace(/\s*[[(][^\])]*[\])]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return s || name;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "Sun, 4 Oct 2026" → "2026-10-04". */
function parseDay(s: string): string | null {
  const m = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(s);
  const mon = m ? MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) : -1;
  if (!m || mon < 0) return null;
  return `${m[3]}-${String(mon + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

export function numOr(v: string | undefined): number | null {
  const n = v === undefined ? NaN : Number(v);
  return Number.isNaN(n) ? null : n;
}

import type { Lineup, LineupRider } from '../model/lineup';
import type { Bests, Side } from '../model/types';
import { cells, decode, rows, text } from './html';

// Parses a ladder.cycleracing.club fixture page (/fixture/<id>): the two line-ups from the sign-up
// tables, with each rider's power bests, plus the route and date from the page's meta tags.

export class FixtureParseError extends Error {}

export function isFixturePage(html: string): boolean {
  // With sign-ups, their tables; before anyone signs up, the page's own address in its meta tags.
  return /ladder\.cycleracing\.club\/fixture\/\d+/.test(html.slice(0, 60000)) && (/data-team="(home|away)"/.test(html) || /<meta property="og:url" content="[^"]*\/fixture\/\d+"/.test(html));
}

export function parseFixture(html: string): Lineup {
  const id = Number(/<meta property="og:url" content="[^"]*\/fixture\/(\d+)"/.exec(html)?.[1] ?? /saved from url=\(\d+\)\S*\/fixture\/(\d+)/.exec(html)?.[1]);
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '');
  const riders = new Map<number, LineupRider>();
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
  // Nobody signed up yet is fine: scouting guesses the line-ups from the teams' rosters.
  if (!id) {
    throw new FixtureParseError('No fixture found. Open a fixture on ladder.cycleracing.club (…/fixture/<id>).');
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
    // The page's clock badges count from this: "let forTime = '2026-10-04T15:00:00.000Z';".
    startsAt: startOf(html),
    distanceM: numOr(/let distance = (\d+(?:\.\d+)?);/.exec(html)?.[1]),
    // The page draws its route profile from these: "let routeId = 172610229; let distance = 18069; let laps = null;".
    routeId: numOr(/let routeId\s*=\s*(-?\d+);/.exec(html)?.[1]),
    laps: numOr(/let laps\s*=\s*(\d+);/.exec(html)?.[1]),
    powerups: [...html.matchAll(/const fixturePU\d\s*=\s*'([A-Za-z_]+)'/g)].map((m) => m[1]).filter((p) => p.toLowerCase() !== 'none'),
    riders: [...riders.values()],
  };
}

/** The power cells: w/kg and W for 30 days, then 90 days, then all time (no data-time). */
export function readBests(cs: { attrs: string; inner: string }[]): LineupRider['bests'] {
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
/** The fixture's start as an ISO timestamp, from the page script; null if it isn't there. */
function startOf(html: string): string | null {
  const v = /\bforTime\s*=\s*'(\d{4}-\d{2}-\d{2}T[\d:.]+Z)'/.exec(html)?.[1];
  return v && !Number.isNaN(Date.parse(v)) ? v : null;
}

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

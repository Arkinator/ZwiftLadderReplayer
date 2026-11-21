// The ladder's past fixtures from the Ladder HUD's crawled result pages (zwiftLadderBuddy
// data/ladder/results/<id>.html): who rode for which side, the start time, the Zwift event id, the
// route (for scripts/route-screen-bench.ts; lineup-backtest.ts keeps its own copy, without the route id).
//
// A side is the data-winner group of the result table (in a draw, or without the flag, the riders'
// team badges settle it): the badges hold the team names at the time, the openers today's.
//
// Held fixtures (never fitted on): Zwift event ids with md5(id) mod 5 = 0 (the gates' 2,785 and
// courseBench's held races) and any id in the held files passed.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

export interface Fixture {
  /** The Zwift event id (= replay id), else r<result id>. */
  key: string;
  at: string;
  t: number;
  /** Home and away, by their current names. */
  teams: [string, string];
  riders: [number[], number[]];
  held: boolean;
  /** Zwift's route id (the page's route map), the route's name and world; null where the page has none. */
  routeId: number | null;
  route: string | null;
  world: string | null;
  /** The ladder score, home and away; null without one. */
  score: [number, number] | null;
}

export function readFixtures(dir: string, heldIds: Set<string>): Fixture[] {
  const out: Fixture[] = [];
  const n = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    const html = readFileSync(`${dir}/${f}`, 'utf8');
    const at = /seasonForDate\("([^"]+)"\)/.exec(html)?.[1];
    const teams = [...html.matchAll(/class="teamOpener[^"]*"\s+data-team="([^"]*)"/g)].map((m) => dec(m[1]));
    if (!at || teams.length < 2) continue;
    const event = /\/flybyfitfiles\/(\d+)"/.exec(html)?.[1];
    const score = /\s(\d+)-(\d+)\s/.exec(dec(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? ''));
    // "The Classic (Watopia) | Tue, 1 Jul 2025"
    const desc = /^(.*)\s+\(([^()]*)\)\s*\|/.exec(dec(/<meta property="og:description" content="([^"]*)"/.exec(html)?.[1] ?? ''));
    const routeId = Number(/routeMap\/(-?\d+)/.exec(html)?.[1]) || null;
    const rows: { id: number; badge: string; w: number }[] = [];
    for (const row of html.split('<tr data-rider-id=').slice(1)) {
      const id = Number(/locationOpen\('\/profile\/(\d+)'\)/.exec(row)?.[1]);
      if (!id || rows.some((r) => r.id === id) || /data-is-nonladder="true"/.test(row.slice(0, 200))) continue;
      rows.push({ id, badge: n(dec(/badge-sm bg-\w+'[^>]*>([^<]*)</.exec(row)?.[1]?.trim() ?? '')), w: Number(/data-winner="(\d)"/.exec(row)?.[1] ?? -1) });
    }
    // Which data-winner group is home: the score says, or in a draw a badge naming a team.
    const hs = score ? +score[1] : null, as = score ? +score[2] : null;
    let homeW = hs !== null && as !== null && hs !== as ? (hs > as ? 1 : 0) : null;
    for (const r of rows) {
      if (homeW !== null || r.w < 0) break;
      if (r.badge === n(teams[0])) homeW = r.w;
      else if (r.badge === n(teams[1])) homeW = 1 - r.w;
    }
    const badges = [...new Set(rows.map((r) => r.badge))];
    const byBadge = (b: string) => {
      if (b === n(teams[0])) return 0;
      if (b === n(teams[1])) return 1;
      const o = badges.length === 2 ? badges.find((x) => x !== b)! : '';
      return o === n(teams[0]) ? 1 : o === n(teams[1]) ? 0 : -1;
    };
    const riders: [number[], number[]] = [[], []];
    for (const r of rows) {
      const side = homeW !== null && r.w >= 0 ? (r.w === homeW ? 0 : 1) : byBadge(r.badge);
      if (side >= 0) riders[side].push(r.id);
    }
    if (!riders[0].length || !riders[1].length || n(teams[0]) === n(teams[1])) continue;
    const key = event ?? `r${f.replace('.html', '')}`;
    // Copies, so the page's text can go (a regex match keeps its whole string alive).
    const own = (x: string) => JSON.parse(JSON.stringify(x)) as string;
    out.push({
      key: own(key), at: own(at), t: Date.parse(at), teams: [own(teams[0]), own(teams[1])], riders, held: !!event && (md5mod5(event) || heldIds.has(event)),
      routeId, route: desc ? own(desc[1].trim()) : null, world: desc ? own(desc[2].trim()) : null, score: hs !== null && as !== null ? [hs, as] : null,
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

export const md5mod5 = (id: string) => BigInt(`0x${createHash('md5').update(id).digest('hex')}`) % 5n === 0n;

/** The held ids from comma-separated files of ids, one per line. */
export const heldFrom = (files: string | undefined) => new Set((files ?? '').split(',').filter(Boolean).flatMap((f) => readFileSync(f, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean)));

export function dec(s: string): string {
  return s.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, x) => String.fromCodePoint(+x));
}

import type { Bests } from '../model/types';
import type { RideCurve } from '../zwift/history';

// A rider as ZwiftPower knows them: every race they rode (not only the ladder's), with place and
// power, their ranking, category and racing score from their profile page, and their rivals.
// ZwiftPower sends most numbers as [value, flag] pairs, many as strings.

/** One race from /cache3/profile/<id>_all.json. */
export interface ZpRace {
  /** Zwift event id. */
  eventId: number;
  /** ISO date and time. */
  date: string;
  title: string;
  category: string;
  /** Place overall and in the category; 0 = none. */
  pos: number;
  posInCat: number;
  avgW: number | null;
  avgWkg: number | null;
  np: number | null;
  weightKg: number | null;
  avgHr: number | null;
  /** Best power by duration, s → W and W/kg. */
  w: Record<number, number>;
  wkg: Record<number, number>;
  distanceKm: number | null;
  /** Race time, s. */
  timeS: number | null;
  team: string | null;
}

export interface ZpRival {
  id: number;
  name: string;
  team: string | null;
  wins: number;
  losses: number;
  total: number;
  /** ZwiftPower's margin, as it shows it. */
  margin: string;
}

/** What the profile page says. */
export interface ZpProfileInfo {
  name: string | null;
  /** Category (pace group), mixed 30 days. */
  category: string | null;
  categoryRaces: number | null;
  racingScore: number | null;
  rankPoints: number | null;
  /** Place in ZwiftPower's ranking. */
  rank: number | null;
  zftp: number | null;
  weightKg: number | null;
  team: string | null;
  country: string | null;
}

export interface ZpRider {
  id: number;
  races: ZpRace[];
  rivals: ZpRival[];
  info: ZpProfileInfo | null;
}

const DURS = [5, 15, 30, 60, 120, 300, 1200];

/** A number from ZwiftPower's value or [value, flag]; null for none, 0 or garbage. */
function num(v: unknown): number | null {
  const x = Array.isArray(v) ? v[0] : v;
  const n = typeof x === 'number' ? x : typeof x === 'string' ? parseFloat(x.replace(/,/g, '')) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

const text = (v: unknown) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').trim() : '');

/** The rows of a results file, newest first. */
export function parseZpResults(json: string): ZpRace[] {
  const rows = (JSON.parse(json) as { data?: Record<string, unknown>[] }).data ?? [];
  const out: ZpRace[] = [];
  for (const r of rows) {
    const eventId = Number(r.zid);
    const t = num(r.event_date);
    if (!eventId || !t) continue;
    const w: Record<number, number> = {}, wkg: Record<number, number> = {};
    for (const d of DURS) {
      const a = num(r[`w${d}`]), b = num(r[`wkg${d}`]);
      if (a) w[d] = a;
      if (b) wkg[d] = b;
    }
    out.push({
      eventId,
      date: new Date(t * 1000).toISOString(),
      title: text(r.event_title) || `Event ${eventId}`,
      category: text(r.category),
      pos: num(r.pos) ?? 0,
      posInCat: num(r.position_in_cat) ?? 0,
      avgW: num(r.avg_power),
      avgWkg: num(r.avg_wkg),
      np: num(r.np),
      weightKg: num(r.weight),
      avgHr: num(r.avg_hr),
      w, wkg,
      distanceKm: num(r.distance),
      timeS: num(r.time),
      team: text(r.tname) || null,
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** The riders they meet most, with wins and losses against each. */
export function parseZpRivals(json: string): ZpRival[] {
  const rows = (JSON.parse(json) as { data?: Record<string, unknown>[] }).data ?? [];
  return rows.flatMap((r) => {
    const id = Number(r.zwid);
    if (!id) return [];
    return [{ id, name: text(r.name) || String(id), team: text(r.tname) || null, wins: Number(r.wins) || 0, losses: Number(r.losses) || 0, total: Number(r.total) || 0, margin: text(r.margin) }];
  });
}

/** The profile page's table: ranking, category, racing score, zFTP, weight, team, country. */
export function parseZpProfile(html: string): ZpProfileInfo {
  const flat = html.replace(/\s+/g, ' ');
  const row = (label: string) => new RegExp(`<th[^>]*>\\s*${label}\\s*</th>\\s*<td[^>]*>(.*?)</td>`, 'i').exec(flat)?.[1] ?? null;
  const n = (s: string | null) => (s ? num(text(s).replace(/[^\d.,]/g, '')) : null);
  const ranking = row('Race Ranking');
  const rk = ranking ? /<b>([\d.,]+)<\/b>\s*pts in\s*<b>([\d,]+)/.exec(ranking) : null;
  const cat = row('Category \\(Pace Group\\)');
  return {
    name: text(/<title>\s*ZwiftPower\s*-\s*(?:&nbsp;)?([^<]*)<\/title>/i.exec(flat)?.[1] ?? '') || null,
    category: cat ? (/label-cat-([A-E]\+?)/.exec(cat)?.[1] ?? null) : null,
    categoryRaces: cat ? num(/(\d+)\s*races/.exec(text(cat))?.[1]) : null,
    racingScore: n(row('Zwift Racing Score')?.replace(/<button[\s\S]*$/, '') ?? null),
    rankPoints: rk ? num(rk[1]) : null,
    rank: rk ? num(rk[2]) : null,
    zftp: n(row('zFTP')),
    weightKg: n(row('Weight')),
    team: row('Team') ? text(row('Team')) || null : null,
    country: row('Country') ? text(row('Country')) || null : null,
  };
}

/** Their races as power curves (watts), for bests and the W′ fit. */
export function zpCurves(races: ZpRace[]): RideCurve[] {
  return races.filter((r) => Object.keys(r.w).length).map((r) => ({ eventId: r.eventId, date: r.date.slice(0, 10), curveW: r.w, name: r.title }));
}

/** Best W/kg and W per duration over the races since `since` (ms). */
export function zpBests(races: ZpRace[], since = 0): Bests {
  const out: Bests = { wkg: {}, w: {} };
  for (const r of races) {
    if (Date.parse(r.date) < since) continue;
    for (const [k, v] of Object.entries(r.w)) if (v > (out.w[+k] ?? 0)) out.w[+k] = v;
    for (const [k, v] of Object.entries(r.wkg)) if (v > (out.wkg[+k] ?? 0)) out.wkg[+k] = v;
  }
  return out;
}

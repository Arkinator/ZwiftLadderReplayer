import type { Dated, ProfileRace, Rider, RiderProfile } from '../model/types';
import { findJsonAfter } from './extract';
import { cells, decode, rows, splitBr, text } from './html';

// Parses a saved ladder.cycleracing.club rider profile page (/profile/<zwiftId>). Pure string work,
// no DOM, so it runs in Node (dev helper) and the browser (later: bookmarklet) alike.

export class ProfileParseError extends Error {}

/** `id` is the rider's Zwift id when known (the bookmarklet fetched /profile/<id>); otherwise it's read from the page. */
export function parseProfile(html: string, id?: number): RiderProfile {
  id ??= Number(
    /saved from url=\(\d+\)\S*\/profile\/(\d+)/.exec(html)?.[1] ??
      /zwiftpower\.com\/profile\.php\?z=(\d+)/.exec(html)?.[1] ??
      /zwiftracing\.app\/riders\/(\d+)/.exec(html)?.[1],
  );
  const ptAt = html.indexOf('_ptData');
  if (!id || ptAt < 0) {
    throw new ProfileParseError('No rider profile data found. Save a rider page (ladder.cycleracing.club/profile/…) as HTML.');
  }
  const pt = html.slice(ptAt);
  const series = (key: string, scale = 1): Dated[] => {
    const raw = findJsonAfter(pt, new RegExp(`\\b${key}\\s*:\\s*`)) as { date: string; value: number | null }[] | undefined;
    return (raw ?? []).filter((e) => typeof e.value === 'number').map((e) => ({ date: e.date, value: e.value! * scale }));
  };
  const weightG = series('weight', 1 / 1000);
  const fields = profileFields(html);
  const num = (v: string | undefined) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null);

  return {
    id,
    // The page title is truncated on newer pages ("der [SRT] 1000001"); prefer the profile fields.
    // Placeholders in the title too ("undefined undefined 4686403").
    name: [fields.firstName, fields.lastName].filter(Boolean).join(' ') ||
      decode(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '').split(/\s+/).filter((w) => w && !NO_VALUE.test(w)).join(' ') || String(id),
    category: fields.category || null,
    categoryWomen: fields.categoryWomen || null,
    country: fields.countryAlpha3 || null,
    heightCm: num(fields.heightMm) !== null ? num(fields.heightMm)! / 10 : null,
    racingAge: num(fields.racingAge),
    weightKg: weightG.length ? weightG : series('profileWeight'),
    ftp: mergeSeries(series('ftp'), series('profileFtp')),
    zftp: series('zftp'),
    zmap: series('zmap'),
    vo2max: series('vo2'),
    racingScore: series('racingScore'),
    velo1: series('velo1'),
    velo2: series('velo2Score'),
    wkg5min: series('wkg5min'),
    races: raceTable(html),
  };
}

/** Latest value on or before `iso`; the earliest one if all are later; null if none. */
export function valueAt(series: Dated[], iso: string): number | null {
  if (!series.length) return null;
  const at = Date.parse(iso);
  let best: Dated | null = null;
  for (const e of series) if (Date.parse(e.date) <= at && (!best || Date.parse(e.date) >= Date.parse(best.date))) best = e;
  return (best ?? [...series].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))[0]).value;
}

/** Riders with their profile attached, matched by Zwift id; FTP taken as of the race date. */
export function attachProfiles(riders: Rider[], profiles: RiderProfile[], raceDate: string): Rider[] {
  const byId = new Map(profiles.map((p) => [p.id, p]));
  return riders.map((r) => {
    const p = byId.get(r.id);
    if (!p) return r;
    return { ...r, profile: p, ftp: valueAt(p.ftp, raceDate) ?? valueAt(p.zftp, raceDate) };
  });
}

function mergeSeries(a: Dated[], b: Dated[]): Dated[] {
  const seen = new Set<string>();
  return [...a, ...b]
    .filter((e) => !seen.has(e.date) && seen.add(e.date))
    .sort((x, y) => Date.parse(x.date) - Date.parse(y.date));
}

/** What the ladder site writes for a value it couldn't read (the profile changes table carries "NaN" as some riders' first name). */
const NO_VALUE = /^(NaN|undefined|null)$/;

/**
 * Latest value per field from the "profile changes" table (Date | Field | From | To | Source), newest row first: the
 * field's first row. A placeholder ("NaN") is no value (""), not an older one.
 */
function profileFields(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const table of html.match(/<table[\s\S]*?<\/table>/g) ?? []) {
    if (!/<th>\s*Field\s*<\/th>/.test(table)) continue;
    for (const row of rows(table)) {
      const cs = cells(row);
      if (cs.length < 4) continue;
      const field = text(cs[1].inner), to = text(cs[3].inner);
      if (!(field in out)) out[field] = NO_VALUE.test(to) ? '' : to;
    }
  }
  return out;
}

function raceTable(html: string): ProfileRace[] {
  const table = /<table[^>]*newPowerTable[\s\S]*?<\/table>/.exec(html)?.[0];
  if (!table) return [];
  const out: ProfileRace[] = [];
  for (const row of rows(table)) {
    const resultId = Number(/data-rider-id="(\d+)"/.exec(row)?.[1]);
    if (!resultId) continue;
    const cs = cells(row);
    // Columns are found from the team cell ("Team<br><small>vs Opponent</small>"), not by position:
    // the page as served has an extra empty column after the date that a saved page doesn't.
    const at = cs.findIndex((c) => /<small[^>]*>\s*vs\s/i.test(c.inner));
    const t = at >= 0 ? at : 1;
    if (cs.length < t + 8) continue;
    const [team, opponent] = splitBr(cs[t].inner);
    const [route, world] = splitBr(cs[t + 1].inner);
    const res = /\b([WLD])\b\s*(\d+)\D+(\d+)/.exec(text(cs[t + 2].inner));
    const avgAt = cs.findIndex((c) => /data-group="?power_avg_wkg/.test(c.attrs));
    const avg = avgAt >= 0 ? avgAt : t + 6;
    const curveWkg: Record<number, number> = {}, curveW: Record<number, number> = {};
    for (const c of cs) {
      const fmt = /data-format="(\w+)"/.exec(c.attrs)?.[1];
      const secs = Number(/data-power-time="(\d+)"/.exec(c.attrs)?.[1]);
      const v = parseFloat(text(c.inner));
      if (!secs || Number.isNaN(v)) continue;
      if (fmt === 'wkg') curveWkg[secs] = v;
      else if (fmt === 'w') curveW[secs] = v;
    }
    // The date as shown ("02 Oct 2026"); an ISO date in a data attribute wins if the page has one.
    const iso = /data-(?:fixdate|date)="(\d{4}-\d{2}-\d{2})/.exec(cs[0].attrs + cs[0].inner)?.[1];
    out.push({
      resultId,
      eventId: Number(/resultForResult\/(\d+)/.exec(row)?.[1]) || null,
      date: iso ?? parseDate(text(cs[0].inner)),
      team: team.replace(/\s*🏆\s*/u, '').trim(),
      opponent: opponent.replace(/^vs\s+/, '').trim(),
      route,
      world,
      result: (res?.[1] as ProfileRace['result']) ?? null,
      teamScore: res ? Number(res[2]) : null,
      opponentScore: res ? Number(res[3]) : null,
      position: medalOrNumber(text(cs[t + 3].inner)),
      points: numOrNull(text(cs[t + 4].inner)),
      avgWkg: numOrNull(text(cs[avg].inner)),
      avgHr: numOrNull(text(cs[avg + 1]?.inner ?? '')),
      curveWkg,
      curveW,
    });
  }
  return out;
}

function numOrNull(s: string): number | null {
  const v = parseFloat(s);
  return Number.isNaN(v) ? null : v;
}

const MEDALS: Record<string, number> = { '🥇': 1, '🥈': 2, '🥉': 3 };

function medalOrNumber(s: string): number | null {
  for (const [m, p] of Object.entries(MEDALS)) if (s.includes(m)) return p;
  return numOrNull(s);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "02 Oct 2026" / "18 Sept 2026" / "2026-10-02T18:30:00Z" → "2026-10-02". */
export function parseDate(s: string): string {
  const iso = /\b(\d{4}-\d{2}-\d{2})(?:[T\s]|$)/.exec(s)?.[1];
  if (iso) return iso;
  const m = /(\d{1,2})\.?\s+([A-Za-zäéû]+)\.?\s+(\d{4})/.exec(s);
  const mon = m ? MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) : -1;
  if (!m || mon < 0) return s;
  return `${m[3]}-${String(mon + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

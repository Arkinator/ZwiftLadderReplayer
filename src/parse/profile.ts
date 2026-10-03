import type { Dated, ProfileRace, Rider, RiderProfile } from '../model/types';
import { findJsonAfter } from './extract';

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
    name: [fields.firstName, fields.lastName].filter(Boolean).join(' ') || decode(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '').trim() || String(id),
    category: fields.category ?? null,
    categoryWomen: fields.categoryWomen ?? null,
    country: fields.countryAlpha3 ?? null,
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

/** Latest value per field from the "profile changes" table (Date | Field | From | To | Source). */
function profileFields(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const table of html.match(/<table[\s\S]*?<\/table>/g) ?? []) {
    if (!/<th>\s*Field\s*<\/th>/.test(table)) continue;
    for (const row of rows(table)) {
      const cs = cells(row);
      if (cs.length >= 4) out[text(cs[1].inner)] = text(cs[3].inner);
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
    if (cs.length < 9) continue;
    const [team, opponent] = splitBr(cs[1].inner);
    const [route, world] = splitBr(cs[2].inner);
    const res = /\b([WLD])\b\s*(\d+)\D+(\d+)/.exec(text(cs[3].inner));
    const curveWkg: Record<number, number> = {}, curveW: Record<number, number> = {};
    for (const c of cs) {
      const fmt = /data-format="(\w+)"/.exec(c.attrs)?.[1];
      const secs = Number(/data-power-time="(\d+)"/.exec(c.attrs)?.[1]);
      const v = parseFloat(text(c.inner));
      if (!secs || Number.isNaN(v)) continue;
      if (fmt === 'wkg') curveWkg[secs] = v;
      else if (fmt === 'w') curveW[secs] = v;
    }
    out.push({
      resultId,
      eventId: Number(/resultForResult\/(\d+)/.exec(row)?.[1]) || null,
      date: parseDate(text(cs[0].inner)),
      team: team.replace(/\s*🏆\s*/u, '').trim(),
      opponent: opponent.replace(/^vs\s+/, '').trim(),
      route,
      world,
      result: (res?.[1] as ProfileRace['result']) ?? null,
      teamScore: res ? Number(res[2]) : null,
      opponentScore: res ? Number(res[3]) : null,
      position: medalOrNumber(text(cs[4].inner)),
      points: numOrNull(text(cs[5].inner)),
      avgWkg: numOrNull(text(cs[7].inner)),
      avgHr: numOrNull(text(cs[8].inner)),
      curveWkg,
      curveW,
    });
  }
  return out;
}

function rows(table: string): string[] {
  return table.match(/<tr[\s\S]*?<\/tr>/g) ?? [];
}

function cells(row: string): { attrs: string; inner: string }[] {
  return [...row.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)].map((m) => ({ attrs: m[1], inner: m[2] }));
}

/** Text before and after the first <br>. */
function splitBr(inner: string): [string, string] {
  const [a, ...rest] = inner.split(/<br\s*\/?>/i);
  return [text(a), text(rest.join(' '))];
}

function text(inner: string): string {
  return decode(inner.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function decode(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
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

/** "02 Oct 2026" / "18 Sept 2026" → "2026-10-02". */
function parseDate(s: string): string {
  const m = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(s);
  const mon = m ? MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) : -1;
  if (!m || mon < 0) return s;
  return `${m[3]}-${String(mon + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

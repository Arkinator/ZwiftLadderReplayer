import { ladderVar } from '../ladder/extract';
import type { Changes } from '../model/correction';
import type { Lineup } from '../model/lineup';
import type { RiderProfile, Side } from '../model/types';
import { withNewClimbs } from '../scout/course';
import { normalizeDigest, type RaceDigest } from '../scout/digest';

// Sharing a race or a scouting report through a GitHub gist. A race: the replay's data, the riders'
// profiles and the sharer's power corrections; a scouting report: what the scouting page worked out
// (line-up, profiles, a digest per rider and race), not the pages it read. Each packed into one
// gzipped file. Anyone can read a public gist without logging
// in; writing it, and adding notes (the gist's comments), takes a GitHub token that may write
// gists, kept in this browser only.
//
// What GitHub gives and takes (docs.github.com/rest/gists): the API returns a file's content up to
// 1 MB (a share is about 200 kB); raw links without a revision are cached for about 5 minutes, so
// the latest version comes from the API, which allows 60 requests an hour without a token and
// 5,000 with one; comments come 100 to a page. GitHub's login can't be finished from a web page
// (its token endpoint has no CORS), so the token is made on GitHub and pasted in.

const API = 'https://api.github.com';
const RAW = 'https://gist.githubusercontent.com';
const FILE = 'race.zra';
const SCOUT_FILE = 'scout.zrs';
const TOKEN_KEY = 'zra-github';
const MINE_KEY = 'zra-shares';
/** The share file's format; a share in another one asks to be shared again. */
export const SHARE_VERSION = 2;
export const SCOUT_VERSION = 1;
/** Map coordinates keep this many decimals, about 1 mm: at 6 or 7 the course builder can come out metres different. */
const LATLNG_DP = 8;
/** Other series keep this many: the ladder's own precision, under its float noise (165.6170000000002). */
const SERIES_DP = 3;

/** The replay page's data the viewer reads; the rest of the page (and who was logged in) stays out. */
const REPLAY_VARS = ['result', 'riders', 'route', 'zResult', 'home', 'away', 'open'];

/** A gist, by its owner's login and id: the share link's #gist=owner/id. */
export interface GistRef {
  owner: string;
  id: string;
}

export interface SharedRace {
  v: number;
  eventId: number;
  /** The replay page cut down to its data, still readable as a replay page. */
  replay: string;
  profiles: RiderProfile[];
  /** The sharer's power corrections, by rider id. */
  corrections: Record<string, Changes>;
}

/** A scouting report as the page had it: enough to show it again without the ladder site. */
export interface SharedScout {
  v: number;
  /** The line-up shown, roster guesses and names included. */
  lineup: Lineup;
  profiles: RiderProfile[];
  digests: RaceDigest[];
  /** Riders looked at in depth. */
  scouted: number[];
  settings: { perRider: number; days: number | null };
  mine: Side | null;
  /** Problems the run noted. */
  notes: string[];
  /** When it was shared (ISO); missing in reports shared before it was kept. */
  at?: string;
}

export interface GitHubLogin {
  token: string;
  login: string;
}

export interface Note {
  id: number;
  author: string;
  avatar: string;
  at: string;
  /** Replay time the note is about, s; null for the race as a whole. */
  t: number | null;
  /** The rider it's about (the one followed when it was written); null for no one in particular. */
  rider: number | null;
  text: string;
}

/** What a note says, before it's posted. */
export interface NoteDraft {
  t: number | null;
  rider: { id: number; name: string } | null;
  text: string;
}

/* ── The share file ── */

/** A replay page reduced to the variables the viewer reads. */
export function slimReplay(html: string): string {
  const lines = REPLAY_VARS.flatMap((name) => {
    const v = ladderVar<unknown>(html, name);
    return v === undefined ? [] : [`Ladder.${name} = ${JSON.stringify(v)};`];
  });
  return `<script>\n${lines.join('\n')}\n</script>\n`;
}

/** What goes in the gist: the share with the replay page as its variables, the streams packed. */
interface SharedFile extends Omit<SharedRace, 'replay'> {
  vars: Record<string, unknown>;
}

/** The share as the gist's file: packed (packStream), gzipped, as base85 text. */
export async function packShare(s: SharedRace): Promise<string> {
  const vars: Record<string, unknown> = {};
  for (const name of REPLAY_VARS) {
    const v = ladderVar<unknown>(s.replay, name);
    if (v !== undefined) vars[name] = name === 'riders' ? mapValues(v as Record<string, Record<string, unknown>>, packStream) : v;
  }
  const file: SharedFile = { v: SHARE_VERSION, eventId: s.eventId, vars, profiles: s.profiles, corrections: s.corrections };
  return pack(file);
}

/** JSON, gzipped, as base85 text. */
async function pack(v: unknown): Promise<string> {
  const gz = await new Response(new Blob([JSON.stringify(v)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  return toBase85(new Uint8Array(gz));
}

async function unpack<T>(text: string): Promise<T> {
  const json = await new Response(new Blob([fromBase85(text.trim())]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(json) as T;
}

export async function unpackShare(text: string): Promise<SharedRace> {
  let f: SharedFile;
  try {
    f = await unpack<SharedFile>(text);
  } catch {
    throw new Error('this is not a shared race, or it was shared from an older version of Wattson: ask for it to be shared again');
  }
  if (f.v > SHARE_VERSION) throw new Error('this race was shared from a newer version of Wattson: reload the page');
  if (f.v !== SHARE_VERSION || !f.vars || !Array.isArray(f.profiles)) throw new Error('this race was shared from an older version of Wattson: ask for it to be shared again');
  const vars = { ...f.vars };
  if (vars.riders) vars.riders = mapValues(vars.riders as Record<string, Record<string, unknown>>, unpackStream);
  const replay = `<script>\n${Object.entries(vars).map(([k, v]) => `Ladder.${k} = ${JSON.stringify(v)};`).join('\n')}\n</script>\n`;
  return { v: f.v, eventId: f.eventId, replay, profiles: f.profiles, corrections: f.corrections ?? {} };
}

export function packScout(s: SharedScout): Promise<string> {
  return pack({ ...s, v: SCOUT_VERSION });
}

export async function unpackScout(text: string): Promise<SharedScout> {
  let f: SharedScout;
  try {
    f = await unpack<SharedScout>(text);
  } catch {
    throw new Error('this is not a shared scouting report');
  }
  if (!f.lineup || !Array.isArray(f.digests) || !Array.isArray(f.profiles)) throw new Error('this is not a shared scouting report');
  if (f.v > SCOUT_VERSION) throw new Error('this report was shared from a newer version of Wattson: reload the page');
  // Reports shared before a digest gained a field: filled in, so they still open; their course's climbs as found now.
  const lineup = f.lineup.course ? { ...f.lineup, course: withNewClimbs(f.lineup.course) } : f.lineup;
  return { ...f, lineup, digests: f.digests.map(normalizeDigest) };
}

const mapValues = <A, B>(o: Record<string, A>, f: (a: A) => B): Record<string, B> => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));

/*
 * A rider's stream, packed for gzip. A number series becomes whole numbers at the fewest decimals
 * that keep it (at most SERIES_DP; LATLNG_DP for coordinates), then differences: once for noisy
 * series (power), twice for smooth ones (distance, coordinates), whichever is smaller. A series
 * equal to an earlier one is kept by name. Anything else stays as it is.
 */
interface Series { $d: number[]; /** decimals */ $p?: number; /** times differenced, if not once */ $o?: number }
type Packed = Series | { $ll: [Series, Series] } | { $same: string };

const isNums = (a: unknown): a is number[] => Array.isArray(a) && a.length > 0 && a.every((x) => Number.isFinite(x) && Math.abs(x as number) < 1e9);
const isPairs = (a: unknown): a is [number, number][] =>
  Array.isArray(a) && a.length > 0 && a.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
const diffs = (a: number[]) => a.map((x, i) => (i ? x - a[i - 1] : x));
const sums = (a: number[]) => { let acc = 0; return a.map((x) => (acc += x)); };
/** How big a series' differences run, past the start (where they carry the first values whole). */
const size = (a: number[]) => a.reduce((n, x, i) => (i < 2 ? n : n + Math.abs(x)), 0);

function packSeries(a: number[], maxDp: number): Series {
  let p = 0;
  while (p < maxDp && !a.every((x) => Math.abs(x * 10 ** p - Math.round(x * 10 ** p)) < 1e-6)) p++;
  const once = diffs(a.map((x) => Math.round(x * 10 ** p))), twice = diffs(once);
  const smooth = size(twice) < size(once);
  return { $d: smooth ? twice : once, ...(p ? { $p: p } : {}), ...(smooth ? { $o: 2 } : {}) };
}

function unpackSeries(s: Series): number[] {
  let a = s.$d;
  for (let k = 0; k < (s.$o ?? 1); k++) a = sums(a);
  const q = 10 ** (s.$p ?? 0);
  return q === 1 ? a : a.map((x) => x / q);
}

function packStream(st: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const seen: [string, string][] = [];
  for (const [k, v] of Object.entries(st)) {
    const json = Array.isArray(v) ? JSON.stringify(v) : '';
    const same = json && seen.find(([, j]) => j === json);
    if (same) { out[k] = { $same: same[0] } satisfies Packed; continue; }
    if (json) seen.push([k, json]);
    out[k] = isNums(v) ? packSeries(v, SERIES_DP) satisfies Packed
      : isPairs(v) ? { $ll: [packSeries(v.map((x) => x[0]), LATLNG_DP), packSeries(v.map((x) => x[1]), LATLNG_DP)] } satisfies Packed
      : v;
  }
  return out;
}

function unpackStream(st: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(st)) {
    const p = v as Partial<Series & { $ll: [Series, Series]; $same: string }> | null;
    if (p && typeof p === 'object' && !Array.isArray(p)) {
      if (p.$d) { out[k] = unpackSeries(p as Series); continue; }
      if (p.$ll) { const lng = unpackSeries(p.$ll[1]); out[k] = unpackSeries(p.$ll[0]).map((a, i) => [a, lng[i]]); continue; }
      if (p.$same) { out[k] = out[p.$same]; continue; }
    }
    out[k] = v;
  }
  return out;
}

/*
 * Base85 (the Z85 alphabet): 5 characters per 4 bytes, against base64's 4 per 3, and nothing that
 * JSON or a gist would escape. The first character says how many padding bytes end the data.
 */
const Z85 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#';
const Z85_AT = new Map([...Z85].map((c, i) => [c, i]));

export function toBase85(bytes: Uint8Array): string {
  const pad = (4 - (bytes.length % 4)) % 4;
  const b = new Uint8Array(bytes.length + pad);
  b.set(bytes);
  const out: string[] = [String(pad)];
  for (let i = 0; i < b.length; i += 4) {
    let n = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const c = new Array<string>(5);
    for (let k = 4; k >= 0; k--) { c[k] = Z85[n % 85]; n = Math.floor(n / 85); }
    out.push(c.join(''));
  }
  return out.join('');
}

export function fromBase85(text: string): Uint8Array<ArrayBuffer> {
  const pad = Number(text[0]);
  if (!(pad >= 0 && pad <= 3) || (text.length - 1) % 5) throw new Error('not base85');
  const b = new Uint8Array(((text.length - 1) / 5) * 4);
  for (let i = 1, o = 0; i < text.length; i += 5, o += 4) {
    let n = 0;
    for (let k = 0; k < 5; k++) {
      const v = Z85_AT.get(text[i + k]);
      if (v === undefined) throw new Error('not base85');
      n = n * 85 + v;
    }
    b[o] = n >>> 24; b[o + 1] = (n >>> 16) & 255; b[o + 2] = (n >>> 8) & 255; b[o + 3] = n & 255;
  }
  return b.slice(0, b.length - pad);
}

/* ── Links ── */

const REF = /^([A-Za-z0-9-]{1,39})\/([0-9a-f]{20,40})$/;

/** The gist a page's #gist=owner/id points at, or null. */
export function gistOf(hash: string): GistRef | null {
  const v = new URLSearchParams(hash.replace(/^#/, '')).get('gist');
  const m = v ? REF.exec(v) : null;
  return m ? { owner: m[1], id: m[2] } : null;
}

/** The link to a share: a race opens on the replay page, a scouting report on its own page. */
export function shareLink(g: GistRef, base = location.href, page: 'replay' | 'fixture' | 'team' = 'replay'): string {
  const u = new URL(`${page}.html`, base);
  u.hash = `gist=${g.owner}/${g.id}`;
  return u.href;
}

export function gistPage(g: GistRef): string {
  return `https://gist.github.com/${g.owner}/${g.id}`;
}

/* ── This browser's login and shares ── */

export function savedLogin(): GitHubLogin | null {
  try {
    const v = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as GitHubLogin | null;
    return v && typeof v.token === 'string' && typeof v.login === 'string' ? v : null;
  } catch {
    return null;
  }
}

export function saveLogin(l: GitHubLogin | null) {
  try {
    if (l) localStorage.setItem(TOKEN_KEY, JSON.stringify(l));
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage unavailable: logged in for this visit only.
  }
}

/** The gist this browser last shared a race (by event id) or a scouting report (by "fixture:id" or "team:id") in: sharing it again updates that gist. */
/** The gist this browser shared a fixture's or team's scouting report in, if any. */
export function myScoutShare(kind: 'fixture' | 'team', id: number): GistRef | null {
  return myShares()[`${kind}:${id}`] ?? null;
}

/** Takes a scouting report's gist as this browser's share of it: sharing it again updates that gist. */
export function linkScoutShare(kind: 'fixture' | 'team', id: number, g: GistRef) {
  rememberShare(`${kind}:${id}`, g);
}

function myShares(): Record<string, GistRef> {
  try {
    const v = JSON.parse(localStorage.getItem(MINE_KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Record<string, GistRef>) : {};
  } catch {
    return {};
  }
}

function rememberShare(key: string, g: GistRef) {
  try { localStorage.setItem(MINE_KEY, JSON.stringify({ ...myShares(), [key]: g })); } catch { /* not remembered: the next share makes a new gist */ }
}

/* ── GitHub ── */

/** A fine-grained token that may only write gists, filled in on GitHub's page; it lasts a year. */
export const NEW_TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?name=Race+Replay&description=Sharing+races+and+notes+from+Race+Replay&expires_in=366&gists=write';

/** The user's fine-grained tokens on GitHub: where one is regenerated (GitHub shows a token only once, when it's made). */
export const TOKENS_URL = 'https://github.com/settings/personal-access-tokens';

async function call(path: string, token: string | null, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(path.startsWith('https:') ? path : API + path, {
    ...init,
    headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (!res.ok) {
    const msg = ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? res.statusText;
    // Each address of the site (with or without www) keeps its own token: name the one this is.
    if (res.status === 401) throw new GitHubError(res.status, `GitHub no longer accepts the token saved for ${typeof location === 'undefined' ? 'this site' : location.host} (deleted, expired or regenerated on GitHub): log in again`);
    if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') throw new GitHubError(res.status, 'GitHub\'s limit for this hour is used up: try again later, or log in');
    if (res.status === 404 && token && init.method) throw new GitHubError(res.status, 'GitHub says not found: may the token write gists?');
    throw new GitHubError(res.status, `GitHub: ${msg} (${res.status})`);
  }
  return res;
}

class GitHubError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** GitHub turned the token down: it's no good any more, and the login that holds it should go. */
export const badToken = (e: unknown) => e instanceof GitHubError && e.status === 401;

async function api<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const res = await call(path, token, init);
  return (res.status === 204 ? null : await res.json()) as T;
}

/** Every page of a list, following GitHub's Link header (at most `max` pages). */
async function apiAll<T>(path: string, token: string | null, max = 10): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = path;
  for (let k = 0; next && k < max; k++) {
    const res = await call(next, token);
    out.push(...((await res.json()) as T[]));
    next = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1] ?? null;
  }
  return out;
}

/** Checks a token: whose it is. */
export async function login(token: string): Promise<GitHubLogin> {
  const user = await api<{ login: string }>('/user', token);
  return { token, login: user.login };
}

interface RawGist { id: string; owner: { login: string } | null; files: Record<string, { content?: string; truncated?: boolean; raw_url: string } | undefined> }

/**
 * Shares a race: a new version of the gist this browser shared it in before (if that still belongs
 * to the one logged in), else a fork of the gist it was opened from (someone else's share: GitHub
 * shows where it came from), else a new public gist.
 */
export async function shareRace(l: GitHubLogin, s: SharedRace, title: string, from: GistRef | null): Promise<GistRef> {
  return publish(l, String(s.eventId), FILE, await packShare(s), title, (g) => `# ${title}\n\nA race shared from Wattson. Watch it: ${shareLink(g)}\n\nNotes on the race are this gist's comments.\n`, from);
}

export async function shareScout(l: GitHubLogin, s: SharedScout, title: string, from: GistRef | null): Promise<GistRef> {
  const page = s.lineup.kind;
  return publish(l, `${page}:${s.lineup.id}`, SCOUT_FILE, await packScout(s), title, (g) => `# ${title}\n\nA scouting report shared from Wattson. Read it: ${shareLink(g, location.href, page)}\n\nNotes on it are this gist's comments.\n`, from);
}

/**
 * Writes a share: into the gist this browser shared the same thing in before, else the one it was
 * opened from (the user's own) or a fork of it (someone else's), else a new public gist.
 */
async function publish(l: GitHubLogin, key: string, file: string, content: string, title: string, readme: (g: GistRef) => string, from: GistRef | null): Promise<GistRef> {
  const fill = (g: GistRef) => api(`/gists/${g.id}`, l.token, { method: 'PATCH', body: JSON.stringify({ description: title, files: { [file]: { content }, 'README.md': { content: readme(g) } } }) });
  const gone = (e: unknown) => e instanceof GitHubError && e.status === 404;

  // Opened from the user's own link (shared from another browser, say): that one.
  const before = myShares()[key] ?? (from?.owner === l.login ? from : undefined);
  if (before?.owner === l.login) {
    try {
      await fill(before);
      return before;
    } catch (e) {
      if (!gone(e)) throw e; // deleted on GitHub since: share it anew
    }
  }
  let made: RawGist | null = null;
  if (from && from.owner !== l.login) {
    // GitHub refuses a second fork of the same gist: then a new one.
    made = await api<RawGist>(`/gists/${from.id}/forks`, l.token, { method: 'POST' }).catch(() => null);
  }
  made ??= await api<RawGist>('/gists', l.token, { method: 'POST', body: JSON.stringify({ description: title, public: true, files: { [file]: { content } } }) });
  const g = { owner: made.owner?.login ?? l.login, id: made.id };
  await fill(g);
  rememberShare(key, g);
  return g;
}

/**
 * The logged-in user's own gist of a fixture's or team's scouting report, shared from any browser:
 * the newest of their scouting gists whose description names the teams and whose report is of that
 * fixture or team. Null if there is none.
 */
export async function findScoutShare(l: GitHubLogin, kind: 'fixture' | 'team', id: number, teams: string[]): Promise<{ gist: GistRef; snap: SharedScout } | null> {
  const all = await apiAll<RawGist & { description: string | null; updated_at: string }>('/gists?per_page=100', l.token);
  const named = all
    .filter((g) => g.files[SCOUT_FILE] && (g.description ?? '').startsWith('Scouting ') && teams.every((t) => (g.description ?? '').includes(t)))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 5);
  for (const g of named) {
    const ref = { owner: g.owner?.login ?? l.login, id: g.id };
    const snap = await fetchScout(ref, l).catch(() => null);
    if (snap && snap.lineup.kind === kind && snap.lineup.id === id) return { gist: ref, snap };
  }
  return null;
}

/**
 * A shared race, in the gist's latest version: from the API (with the token if logged in, for its
 * larger limit), else the raw file past GitHub's cache.
 */
export async function fetchShare(g: GistRef, l: GitHubLogin | null): Promise<SharedRace> {
  return unpackShare(await fetchFile(g, l, FILE, 'race'));
}

export async function fetchScout(g: GistRef, l: GitHubLogin | null): Promise<SharedScout> {
  return unpackScout(await fetchFile(g, l, SCOUT_FILE, 'scouting report'));
}

/**
 * A share's file, in the gist's latest version: from the API (with the token if logged in, for its
 * larger limit), else the raw file past GitHub's cache.
 */
async function fetchFile(g: GistRef, l: GitHubLogin | null, file: string, what: string): Promise<string> {
  try {
    const gist = await api<RawGist>(`/gists/${g.id}`, l?.token ?? null);
    const f = gist.files[file];
    if (!f) throw new Error(`this gist holds no shared ${what}`);
    return f.truncated || f.content === undefined ? await (await call(f.raw_url, null)).text() : f.content;
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) throw new Error(`the shared ${what} is gone (the gist was deleted, or the link is wrong)`);
    if (!(e instanceof GitHubError)) throw e;
    // Over the hourly limit, or GitHub's API is down: the raw file, with a query to get past its cache.
    const res = await fetch(`${RAW}/${g.owner}/${g.id}/raw/${file}?at=${Date.now()}`);
    if (!res.ok) throw new Error(`could not fetch the shared ${what} (${res.status})`);
    return res.text();
  }
}

/* ── The logged-in user's shares ── */

/** One of the user's shares, as GitHub lists it. */
export interface MyShare {
  gist: GistRef;
  title: string;
  /** What it holds, and so the page it opens on. A scouting report's kind is read from its title ("Scouting A vs B": a fixture). */
  page: 'replay' | 'fixture' | 'team';
  created: string;
  updated: string;
  /** The race's day, from the title's end ("… · 28 Oct 2026"), as yyyy-mm-dd; null where the title has none. */
  event: string | null;
  /** Its notes (the gist's comments). */
  notes: number;
}

interface ListedGist { id: string; owner: { login: string } | null; description: string | null; files: Record<string, unknown>; created_at: string; updated_at: string; comments: number }

/** Every race and scouting report the logged-in user shared, from any browser: newest change first. */
export async function listShares(l: GitHubLogin): Promise<MyShare[]> {
  const all = await apiAll<ListedGist>('/gists?per_page=100', l.token);
  return all
    .filter((g) => g.files[FILE] || g.files[SCOUT_FILE])
    .map((g): MyShare => {
      const title = g.description ?? '';
      return {
        gist: { owner: g.owner?.login ?? l.login, id: g.id }, title,
        page: g.files[FILE] ? 'replay' : / vs /.test(title) ? 'fixture' : 'team',
        created: g.created_at, updated: g.updated_at, event: titleDate(title), notes: g.comments,
      };
    })
    .sort((a, b) => b.updated.localeCompare(a.updated));
}

/** Month names to read a title's date by: the languages the riders write in and the browser's, short and long, lower case without dots. */
function monthNames(): Map<string, number> {
  const langs = ['en', 'de', 'fr', 'es', 'it', 'nl', 'sv', 'da', 'nb', 'pt', ...(typeof navigator !== 'undefined' ? navigator.languages ?? [] : [])];
  const m = new Map<string, number>();
  for (const lang of langs) {
    for (const month of ['short', 'long'] as const) {
      let f: Intl.DateTimeFormat;
      try { f = new Intl.DateTimeFormat(lang, { month, timeZone: 'UTC' }); } catch { continue; }
      for (let i = 0; i < 12; i++) m.set(f.format(Date.UTC(2000, i, 15)).toLowerCase().replace(/\./g, ''), i);
    }
  }
  return m;
}

/**
 * The date at the end of a share's title, written by fmt.date in the sharer's language: "28 Oct 2026",
 * "Oct 28, 2026", "28. Okt. 2026", "2026/10/28" or "28.10.2026". yyyy-mm-dd, or null.
 */
export function titleDate(title: string): string | null {
  const tail = title.split(' · ').pop()!.trim().toLowerCase().replace(/\./g, ' ').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  const iso = (y: number, mo: number, d: number) => (mo >= 0 && mo < 12 && d >= 1 && d <= 31 && y > 2000 ? `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null);
  let x = /^(\d{4})[\/ -](\d{1,2})[\/ -](\d{1,2})$/.exec(tail);
  if (x) return iso(+x[1], +x[2] - 1, +x[3]);
  x = /^(\d{1,2})[\/ -](\d{1,2})[\/ -](\d{4})$/.exec(tail);
  if (x) return iso(+x[3], +x[2] - 1, +x[1]);
  const names = monthNames();
  x = /^(\d{1,2}) (?:de )?(\S+) (?:de )?(\d{4})$/.exec(tail);
  if (x && names.has(x[2])) return iso(+x[3], names.get(x[2])!, +x[1]);
  x = /^(\S+) (\d{1,2}) (\d{4})$/.exec(tail);
  if (x && names.has(x[1])) return iso(+x[3], names.get(x[1])!, +x[2]);
  return null;
}

/** Deletes a share's gist on GitHub, notes and all; this browser forgets it, so sharing the same thing again makes a new one. */
export async function deleteShare(l: GitHubLogin, g: GistRef): Promise<void> {
  await api(`/gists/${g.id}`, l.token, { method: 'DELETE' });
  try {
    const kept = Object.fromEntries(Object.entries(myShares()).filter(([, x]) => x.id !== g.id));
    localStorage.setItem(MINE_KEY, JSON.stringify(kept));
  } catch { /* nothing remembered */ }
}

/* ── Notes: the gist's comments ── */

/**
 * A note's body, readable on GitHub too: "@12:34 Rider Name [12345]: text" for a moment and a rider,
 * "@12:34 text" for a moment, plain text for the race as a whole.
 */
export function noteBody(n: NoteDraft): string {
  if (n.t === null) return n.text;
  const s = Math.max(0, Math.floor(n.t));
  const clock = s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const who = n.rider ? `${n.rider.name.replace(/[\[\]\n]/g, '')} [${n.rider.id}]: ` : '';
  return `@${clock} ${who}${n.text}`;
}

export function parseNoteBody(body: string): { t: number | null; rider: number | null; text: string } {
  const m = /^@(?:(\d+):)?(\d{1,2}):(\d{2})\s+(?:([^\n\[\]]*?) \[(\d+)\]:\s*)?/.exec(body);
  if (!m) return { t: null, rider: null, text: body };
  return { t: Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]), rider: m[5] ? Number(m[5]) : null, text: body.slice(m[0].length) };
}

interface RawComment { id: number; body: string; created_at: string; user: { login: string; avatar_url: string } | null }

const toNote = (c: RawComment): Note => ({ id: c.id, author: c.user?.login ?? 'ghost', avatar: c.user?.avatar_url ?? '', at: c.created_at, ...parseNoteBody(c.body) });

export async function fetchNotes(g: GistRef, l: GitHubLogin | null): Promise<Note[]> {
  const path = `/gists/${g.id}/comments?per_page=100`;
  // A token GitHub turns down: the notes are public, so read them without it.
  const all = await apiAll<RawComment>(path, l?.token ?? null).catch((e: unknown) => (l && badToken(e) ? apiAll<RawComment>(path, null) : Promise.reject(e)));
  return all.map(toNote);
}

export async function addNote(g: GistRef, l: GitHubLogin, n: NoteDraft): Promise<Note> {
  return toNote(await api<RawComment>(`/gists/${g.id}/comments`, l.token, { method: 'POST', body: JSON.stringify({ body: noteBody(n) }) }));
}

/** Rewrites one of your notes (GitHub keeps its id and date). */
export async function editNote(g: GistRef, l: GitHubLogin, id: number, n: NoteDraft): Promise<Note> {
  return toNote(await api<RawComment>(`/gists/${g.id}/comments/${id}`, l.token, { method: 'PATCH', body: JSON.stringify({ body: noteBody(n) }) }));
}

export async function deleteNote(g: GistRef, l: GitHubLogin, id: number): Promise<void> {
  await api(`/gists/${g.id}/comments/${id}`, l.token, { method: 'DELETE' });
}

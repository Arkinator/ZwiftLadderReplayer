import { ladderVar } from '../ladder/extract';
import type { Changes } from '../model/correction';
import type { RiderProfile } from '../model/types';

// Sharing a race through a GitHub gist: the replay's data, the riders' profiles and the sharer's
// power corrections, packed into one gzipped file. Anyone can read a public gist without logging
// in; writing it, and adding notes (the gist's comments), takes a GitHub token with the gist scope,
// kept in this browser only.

const API = 'https://api.github.com';
const RAW = 'https://gist.githubusercontent.com';
const FILE = 'race.zra';
const TOKEN_KEY = 'zra-github';
const MINE_KEY = 'zra-shares';
export const SHARE_VERSION = 1;

/** The replay page's data the viewer reads; the rest of the page (and who was logged in) stays out. */
const REPLAY_VARS = ['result', 'riders', 'route', 'zResult', 'home', 'away'];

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

export async function packShare(s: SharedRace): Promise<string> {
  const gz = await new Response(new Blob([JSON.stringify(s)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  return toBase64(new Uint8Array(gz));
}

export async function unpackShare(text: string): Promise<SharedRace> {
  const bytes = fromBase64(text.trim());
  const json = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const s = JSON.parse(json) as SharedRace;
  if (!s || typeof s.replay !== 'string' || !Array.isArray(s.profiles)) throw new Error('this is not a shared race');
  if (s.v > SHARE_VERSION) throw new Error('this race was shared from a newer version of Race Replay: reload the page');
  return { ...s, corrections: s.corrections ?? {} };
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/* ── Links ── */

const REF = /^([A-Za-z0-9-]{1,39})\/([0-9a-f]{20,40})$/;

/** The gist a page's #gist=owner/id points at, or null. */
export function gistOf(hash: string): GistRef | null {
  const v = new URLSearchParams(hash.replace(/^#/, '')).get('gist');
  const m = v ? REF.exec(v) : null;
  return m ? { owner: m[1], id: m[2] } : null;
}

/** The replay page's link for a shared race. */
export function shareLink(g: GistRef, base = location.href): string {
  const u = new URL('replay.html', base);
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

/** The gist this browser last shared a race in, by event id: sharing it again updates that gist. */
function myShares(): Record<string, GistRef> {
  try {
    const v = JSON.parse(localStorage.getItem(MINE_KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Record<string, GistRef>) : {};
  } catch {
    return {};
  }
}

function rememberShare(eventId: number, g: GistRef) {
  try { localStorage.setItem(MINE_KEY, JSON.stringify({ ...myShares(), [eventId]: g })); } catch { /* not remembered: the next share makes a new gist */ }
}

/* ── GitHub ── */

async function api<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (!res.ok) {
    const msg = ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? res.statusText;
    if (res.status === 401) throw new Error('GitHub did not accept the token: check it, or make a new one');
    if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') throw new Error('GitHub\'s limit for this hour is used up: try again later, or log in');
    if (res.status === 404 && token) throw new Error('GitHub says not found: does the token have the gist scope?');
    throw new Error(`GitHub: ${msg} (${res.status})`);
  }
  return (res.status === 204 ? null : await res.json()) as T;
}

/** Checks a token: whose it is. */
export async function login(token: string): Promise<GitHubLogin> {
  const user = await api<{ login: string }>('/user', token);
  return { token, login: user.login };
}

/**
 * Shares a race: a new public gist, or a new version of the gist this browser shared it in before
 * (if that still belongs to the one logged in).
 */
export async function shareRace(l: GitHubLogin, s: SharedRace, title: string): Promise<GistRef> {
  const before = myShares()[s.eventId];
  const content = await packShare(s);
  const readme = (g: GistRef | null) => `# ${title}\n\nA race shared from Race Replay.${g ? ` Watch it: ${shareLink(g)}` : ''}\n\nNotes on the race are this gist's comments.\n`;
  const files = (g: GistRef | null) => ({ [FILE]: { content }, 'README.md': { content: readme(g) } });
  if (before?.owner === l.login) {
    try {
      await api(`/gists/${before.id}`, l.token, { method: 'PATCH', body: JSON.stringify({ description: title, files: files(before) }) });
      return before;
    } catch (e) {
      // Deleted on GitHub since: share it anew.
      if (!(e instanceof Error && /not found/i.test(e.message))) throw e;
    }
  }
  const made = await api<{ id: string; owner: { login: string } }>('/gists', l.token, { method: 'POST', body: JSON.stringify({ description: title, public: true, files: files(null) }) });
  const g = { owner: made.owner.login, id: made.id };
  // The readme's link needs the id, which only exists now.
  await api(`/gists/${g.id}`, l.token, { method: 'PATCH', body: JSON.stringify({ files: { 'README.md': { content: readme(g) } } }) }).catch(() => {});
  rememberShare(s.eventId, g);
  return g;
}

/** A shared race, from the gist's latest version. */
export async function fetchShare(g: GistRef): Promise<SharedRace> {
  const res = await fetch(`${RAW}/${g.owner}/${g.id}/raw/${FILE}`);
  if (!res.ok) throw new Error(res.status === 404 ? 'the shared race is gone (the gist was deleted, or the link is wrong)' : `could not fetch the shared race (${res.status})`);
  return unpackShare(await res.text());
}

/* ── Notes: the gist's comments ── */

/** A note's body: "@12:34 text" for a moment in the race, plain text for the race as a whole. */
export function noteBody(t: number | null, text: string): string {
  if (t === null) return text;
  const s = Math.max(0, Math.floor(t));
  const clock = s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  return `@${clock} ${text}`;
}

export function parseNoteBody(body: string): { t: number | null; text: string } {
  const m = /^@(?:(\d+):)?(\d{1,2}):(\d{2})\s+/.exec(body);
  if (!m) return { t: null, text: body };
  return { t: Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]), text: body.slice(m[0].length) };
}

interface RawComment { id: number; body: string; created_at: string; user: { login: string; avatar_url: string } | null }

const toNote = (c: RawComment): Note => ({ id: c.id, author: c.user?.login ?? 'ghost', avatar: c.user?.avatar_url ?? '', at: c.created_at, ...parseNoteBody(c.body) });

export async function fetchNotes(g: GistRef, l: GitHubLogin | null): Promise<Note[]> {
  const cs = await api<RawComment[]>(`/gists/${g.id}/comments?per_page=100`, l?.token ?? null);
  return cs.map(toNote);
}

export async function addNote(g: GistRef, l: GitHubLogin, t: number | null, text: string): Promise<Note> {
  return toNote(await api<RawComment>(`/gists/${g.id}/comments`, l.token, { method: 'POST', body: JSON.stringify({ body: noteBody(t, text) }) }));
}

export async function deleteNote(g: GistRef, l: GitHubLogin, id: number): Promise<void> {
  await api(`/gists/${g.id}/comments/${id}`, l.token, { method: 'DELETE' });
}

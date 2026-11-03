// Hands a page's input to another viewer page in the same browser: a file dropped on the replay
// page that turns out to be a fixture, say. It goes into IndexedDB (sessionStorage as a fallback; replays can be several MB)
// under a one-time key that travels in the URL, and is taken out again on arrival.
// A tab opened from the bookmarklet's frame has none of the frame's storage (the browser keeps a
// framed site's apart): the sending page also holds its parcels in memory, and the new tab asks
// its opener for the one it came for.

import type { Lineup } from '../kernel/model/lineup';
import type { RiderProfile } from '../kernel/model/types';

export interface Parcel {
  /** The page itself: a replay, fixture or team page. */
  html: string;
  /** Where it came from, for the console and zraDebug. */
  source: string;
  /** A line-up to scout instead of a page: a race from its replay. */
  lineup?: Lineup;
  /** The riders' profiles, for a race made here (a planned race to watch): the replay page reads them as a ladder race's. */
  profiles?: RiderProfile[];
}

const DB = 'zra-handoff';
const STORE = 'parcels';
/** A parcel nobody picked up is dropped after this long. */
const MAX_AGE_MS = 10 * 60 * 1000;
/** How long a new tab waits for its opener's answer. */
const ASK_MS = 3000;

/** This page's parcels, for a tab it opened that can't reach its storage (see above). */
const held = new Map<string, Parcel>();
let answering = false;
function answer() {
  if (answering || typeof window === 'undefined') return;
  answering = true;
  window.addEventListener('message', (e) => {
    const d = e.data as { type?: string; key?: unknown } | null;
    if (e.origin !== location.origin || !d || d.type !== 'zra-parcel-ask' || typeof d.key !== 'string' || !e.source) return;
    const p = held.get(d.key) ?? null;
    held.delete(d.key);
    (e.source as Window).postMessage({ type: 'zra-parcel', key: d.key, parcel: p }, location.origin);
  });
}

/** The parcel from the tab that opened this one, or null (no such tab, or it hasn't got it). */
function askOpener(key: string): Promise<Parcel | null> {
  let o: Window | null = null;
  try { o = window.opener as Window | null; } catch { /* another site's */ }
  if (!o || o.closed) return Promise.resolve(null);
  return new Promise((resolve) => {
    const done = (p: Parcel | null) => { window.removeEventListener('message', on); clearTimeout(t); resolve(p); };
    const on = (e: MessageEvent) => {
      const d = e.data as { type?: string; key?: unknown; parcel?: Parcel | null } | null;
      if (e.origin === location.origin && e.source === o && d?.type === 'zra-parcel' && d.key === key) done(d.parcel ?? null);
    };
    const t = window.setTimeout(() => done(null), ASK_MS);
    window.addEventListener('message', on);
    try { o!.postMessage({ type: 'zra-parcel-ask', key }, location.origin); } catch { done(null); }
  });
}

function db(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function tx<T>(d: IDBDatabase, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, 'readwrite');
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

/** Stores the parcel and returns its key, or null if this browser can't keep it. */
export async function send(parcel: Parcel): Promise<string | null> {
  const key = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  held.set(key, parcel);
  answer();
  setTimeout(() => held.delete(key), MAX_AGE_MS);
  const d = await db();
  if (d) {
    try {
      // Old parcels nobody came for go first.
      const keys = await tx(d, (s) => s.getAllKeys());
      for (const k of keys) if (Date.now() - parseInt(String(k), 10) > MAX_AGE_MS) await tx(d, (s) => s.delete(k));
      await tx(d, (s) => s.put(parcel, key));
      return key;
    } catch {
      // Fall through to sessionStorage.
    }
  }
  try {
    sessionStorage.setItem(`zra-parcel-${key}`, JSON.stringify(parcel));
    return key;
  } catch {
    return null;
  }
}

/** Takes the parcel out (it can be taken once), or null if it's gone. */
export async function receive(key: string): Promise<Parcel | null> {
  const d = await db();
  if (d) {
    try {
      const p = await tx<Parcel | undefined>(d, (s) => s.get(key));
      if (p) {
        await tx(d, (s) => s.delete(key));
        return p;
      }
    } catch {
      // Try sessionStorage.
    }
  }
  try {
    const v = sessionStorage.getItem(`zra-parcel-${key}`);
    sessionStorage.removeItem(`zra-parcel-${key}`);
    if (v) return JSON.parse(v) as Parcel;
  } catch {
    // Ask the opener.
  }
  return askOpener(key);
}

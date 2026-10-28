// Hands a page's input to another viewer page in the same browser: a file dropped on the replay
// page that turns out to be a fixture, say. It goes into IndexedDB (sessionStorage as a fallback; replays can be several MB)
// under a one-time key that travels in the URL, and is taken out again on arrival.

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
    return v ? (JSON.parse(v) as Parcel) : null;
  } catch {
    return null;
  }
}

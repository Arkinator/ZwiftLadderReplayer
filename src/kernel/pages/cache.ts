// Ladder pages kept in this browser (IndexedDB), so a page is fetched from the ladder site once and
// not on every scouting run or replay. Pages are stored gzipped. The whole cache is capped at
// CACHE_LIMIT_BYTES: past that, the least recently used pages go first.
// The pages hold other riders' data; they stay in this browser and are never sent anywhere.
// Without IndexedDB (private windows, blocked storage) everything still works, just uncached.

export const CACHE_LIMIT_BYTES = 100 * 1024 * 1024;

const DB = 'zra-pages';
const META = 'meta'; // { path, bytes, fetched, expires, used } — small, read often
const BODY = 'body'; // { path, data } — the gzipped page

interface Meta {
  path: string;
  bytes: number;
  /** When it was fetched, ms since epoch. */
  fetched: number;
  /** ms since epoch; Infinity never expires. */
  expires: number;
  used: number;
}

export interface CacheUsage {
  pages: number;
  bytes: number;
}

let dbp: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  dbp ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(META, { keyPath: 'path' });
        req.result.createObjectStore(BODY, { keyPath: 'path' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbp;
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** The cached page, or null when it's missing, expired, older than maxAgeMs, or unreadable. */
export async function cacheGet(path: string, maxAgeMs = Infinity): Promise<string | null> {
  try {
    const d = await db();
    if (!d) return null;
    const tx = d.transaction([META, BODY], 'readwrite');
    const meta = (await done(tx.objectStore(META).get(path))) as Meta | undefined;
    if (!meta || meta.expires < Date.now() || !(Date.now() - (meta.fetched ?? 0) <= maxAgeMs)) return null;
    const body = (await done(tx.objectStore(BODY).get(path))) as { data: Blob | string } | undefined;
    if (!body) return null;
    tx.objectStore(META).put({ ...meta, used: Date.now() });
    await finished(tx);
    return await unpack(body.data);
  } catch {
    return null;
  }
}

/** Stores a page for ttlMs (Infinity: for good), then trims the cache to its limit. */
export async function cachePut(path: string, html: string, ttlMs: number): Promise<void> {
  try {
    const d = await db();
    if (!d) return;
    const data = await pack(html);
    const bytes = typeof data === 'string' ? data.length * 2 : data.size;
    if (bytes > CACHE_LIMIT_BYTES / 4) return;
    const now = Date.now();
    const tx = d.transaction([META, BODY], 'readwrite');
    tx.objectStore(META).put({ path, bytes, fetched: now, expires: ttlMs === Infinity ? Infinity : now + ttlMs, used: now } satisfies Meta);
    tx.objectStore(BODY).put({ path, data });
    await finished(tx);
    await trim(d);
  } catch {
    // A full disk or blocked storage only costs the cache.
  }
}

/** Drops expired pages, then the least recently used ones until the cache fits its limit. */
async function trim(d: IDBDatabase): Promise<void> {
  const tx = d.transaction([META, BODY], 'readwrite');
  const metas = (await done(tx.objectStore(META).getAll())) as Meta[];
  const now = Date.now();
  let total = metas.reduce((n, m) => n + m.bytes, 0);
  for (const m of [...metas].sort((a, b) => Number(b.expires >= now) - Number(a.expires >= now) || a.used - b.used)) {
    if (m.expires >= now && total <= CACHE_LIMIT_BYTES) break;
    tx.objectStore(META).delete(m.path);
    tx.objectStore(BODY).delete(m.path);
    total -= m.bytes;
  }
  await finished(tx);
}

export async function cacheUsage(): Promise<CacheUsage> {
  try {
    const d = await db();
    if (!d) return { pages: 0, bytes: 0 };
    const metas = (await done(d.transaction(META).objectStore(META).getAll())) as Meta[];
    return { pages: metas.length, bytes: metas.reduce((n, m) => n + m.bytes, 0) };
  } catch {
    return { pages: 0, bytes: 0 };
  }
}

/** The paths of every page in the cache, expired ones too. */
export async function cachePaths(): Promise<string[]> {
  try {
    const d = await db();
    if (!d) return [];
    return ((await done(d.transaction(META).objectStore(META).getAllKeys())) as IDBValidKey[]).map(String);
  } catch {
    return [];
  }
}

export async function cacheClear(): Promise<void> {
  try {
    const d = await db();
    if (!d) return;
    const tx = d.transaction([META, BODY], 'readwrite');
    tx.objectStore(META).clear();
    tx.objectStore(BODY).clear();
    await finished(tx);
  } catch {
    // Nothing to clear.
  }
}

async function pack(html: string): Promise<Blob | string> {
  if (typeof CompressionStream === 'undefined') return html;
  return new Response(new Blob([html]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
}

async function unpack(data: Blob | string): Promise<string> {
  if (typeof data === 'string') return data;
  return new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

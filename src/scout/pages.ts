import { log } from '../debug';
import { cacheGet, cachePut } from './cache';

// Ladder pages for the viewer: from this browser's cache when there, else fetched by the ladder tab
// (the bookmarklet), which has the login. Requests go out one or two at a time with a pause in
// between, so a scouting run never hammers the ladder site.

/** The only origin the bookmarklet runs on; messages from anywhere else are ignored. */
export const LADDER_ORIGIN = 'https://ladder.cycleracing.club';

const DAY = 24 * 3600 * 1000;
/** How long a page is reused. A finished race's replay never changes; profiles grow a race a week. */
export const TTL = {
  profile: 30 * DAY,
  replay: Infinity,
  /** A race in its first two days may still get late results or DQs. */
  freshReplay: 3600 * 1000,
  fixture: 0,
  team: 0,
};

/**
 * Paths the viewer may ask for; the bookmarklet checks the same list. Team pages go by the team's
 * name (/teamView/SRT%20Surfers), so that is one path segment, still percent-encoded.
 */
export const PAGE_PATH = /^\/(?:(?:profile|flybyfitfiles|fixture)\/\d+|teamView\/[^/?#\s]+)$/;

/** Pages the bookmarklet can be clicked on. */
export const START_PATH = /^\/(?:(?:flybyfitfiles|fixture)\/\d+|teamView\/[^/?#\s]+)$/;

export interface Pace {
  /** Requests in flight at once. */
  parallel: number;
  /** Pause between the starts of two requests, ms. */
  gapMs: number;
}

export const PACE: Record<'gentle' | 'normal', Pace> = {
  gentle: { parallel: 1, gapMs: 1000 },
  normal: { parallel: 2, gapMs: 250 },
};

const TIMEOUT_MS = 90_000;

export class CancelledError extends Error {
  constructor() {
    super('cancelled');
  }
}

/** The ladder site has no such page (a replay that was never recorded, say). */
export class NotFoundError extends Error {}

/** Kept in the cache for a page the site answered 404 for, so it isn't asked for again too soon. */
const MISSING = '\u0000missing';
const MISSING_TTL = 24 * 3600 * 1000;

/** Fetches pages through the ladder tab: request/response over postMessage. */
export class LadderLink {
  private next = 1;
  private waiting = new Map<number, { resolve(html: string): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> }>();

  constructor(private win: Window) {
    window.addEventListener('message', this.onMessage);
  }

  close() {
    window.removeEventListener('message', this.onMessage);
    for (const w of this.waiting.values()) { clearTimeout(w.timer); w.reject(new CancelledError()); }
    this.waiting.clear();
  }

  fetch(path: string): Promise<string> {
    if (!PAGE_PATH.test(path)) return Promise.reject(new Error(`not a ladder page: ${path}`));
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error('the ladder tab did not answer. Keep it open on the ladder site while loading.'));
      }, TIMEOUT_MS);
      this.waiting.set(id, { resolve, reject, timer });
      this.win.postMessage({ type: 'zra-fetch', id, path }, LADDER_ORIGIN);
    });
  }

  private onMessage = (e: MessageEvent) => {
    if (e.origin !== LADDER_ORIGIN || e.source !== this.win) return;
    const d = e.data as { type?: string; id?: number; html?: unknown; error?: unknown } | null;
    if (!d || d.type !== 'zra-page' || typeof d.id !== 'number') return;
    const w = this.waiting.get(d.id);
    if (!w) return;
    this.waiting.delete(d.id);
    clearTimeout(w.timer);
    if (typeof d.html === 'string') w.resolve(d.html);
    else w.reject(new Error(typeof d.error === 'string' ? d.error : 'no page'));
  };
}

/** Anything that can fetch a ladder page by path: the ladder tab, or the dev server's stand-in. */
export interface Fetcher {
  fetch(path: string): Promise<string>;
}

/** Dev only: serves saved pages from the project folder in place of the ladder tab (vite.config.ts). */
export const devFetcher: Fetcher = {
  async fetch(path) {
    const res = await fetch('/dev-ladder' + path);
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.text();
  },
};

export interface Got {
  html: string;
  cached: boolean;
}

/** Cache first, then the network at the given pace. Stopping rejects everything not yet started. */
export class Pages {
  private queue: { path: string; resolve(html: string): void; reject(e: Error): void }[] = [];
  private active = 0;
  private lastStart = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Pages fetched from the network so far. */
  fetched = 0;

  constructor(private source: Fetcher | null, public pace: Pace = PACE.gentle) {}

  /**
   * The page, from the cache if it's there and fresh; `ttl` sets how long a fetched copy is kept.
   * `maxAgeMs` asks for a copy no older than that, e.g. recent profiles for turnout.
   */
  async get(path: string, ttl: number | ((html: string) => number), maxAgeMs = Infinity): Promise<Got> {
    if (ttl !== 0) {
      const hit = await cacheGet(path, maxAgeMs);
      if (hit === MISSING) throw new NotFoundError(`${path}: not on the ladder site`);
      if (hit !== null) return { html: hit, cached: true };
    }
    if (!this.source) throw new Error(`${path} is not cached, and there is no ladder tab to fetch it`);
    let html: string;
    try {
      html = await new Promise<string>((resolve, reject) => {
        this.queue.push({ path, resolve, reject });
        this.pump();
      });
    } catch (e) {
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) {
        if (ttl !== 0) void cachePut(path, MISSING, MISSING_TTL);
        throw new NotFoundError(e.message);
      }
      throw e;
    }
    const keep = typeof ttl === 'function' ? ttl(html) : ttl;
    if (keep > 0) void cachePut(path, html, keep);
    return { html, cached: false };
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
    for (const q of this.queue.splice(0)) q.reject(new CancelledError());
  }

  private pump = () => {
    this.timer = undefined;
    while (this.active < this.pace.parallel && this.queue.length) {
      const wait = this.lastStart + this.pace.gapMs - Date.now();
      if (wait > 0) {
        this.timer ??= setTimeout(this.pump, wait);
        return;
      }
      const job = this.queue.shift()!;
      this.lastStart = Date.now();
      this.active++;
      this.fetched++;
      log(`fetching ${job.path}`);
      this.source!.fetch(job.path).then(job.resolve, job.reject).finally(() => {
        this.active--;
        this.pump();
      });
    }
  };
}

/** How long to keep a replay page: for good once the race is two days old. */
export function replayTtl(html: string): number {
  const date = /"date"\s*:\s*"(\d{4}-\d{2}-\d{2}T[^"]*)"/.exec(html)?.[1];
  const age = date ? Date.now() - Date.parse(date) : 0;
  return age > 2 * DAY ? TTL.replay : TTL.freshReplay;
}

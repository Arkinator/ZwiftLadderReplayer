import { log } from '../debug';
import { cacheGet, cachePut } from './cache';
import type { Fetcher } from './link';

// Ladder pages for the viewer: from this browser's cache when there, else fetched by the ladder tab
// (the bookmarklet), which has the login. Requests go out one or two at a time with a pause in
// between, so a scouting run never hammers the ladder site.

const DAY = 24 * 3600 * 1000;
/** How long a page is reused. A finished race's replay never changes; profiles grow a race a week. */
export const TTL = {
  profile: 30 * DAY,
  replay: Infinity,
  /** A race in its first two days may still get late results or DQs. */
  freshReplay: 3600 * 1000,
  fixture: 0,
  /** A result page, for its replay link: it can be rescored, but the race stays the same. */
  result: DAY,
  team: 0,
  /** A route's lead-in and lap: they change only when Zwift moves a road. */
  path: 30 * DAY,
  /** A ZwiftPower power profile: its 90-day bests move with every race. */
  zwiftPower: 7 * DAY,
};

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

  /** False when `path` surely can't be fetched from here (not cached pages aside): an older bookmarklet, say. */
  can(path: string): boolean {
    return !!this.source && (this.source.can?.(path) ?? true);
  }

  /** True when pages not in the cache can be fetched (a ladder tab, or the dev server). */
  get online(): boolean {
    return this.source !== null;
  }

  /** Another queue on the same source, so stopping one run doesn't stop the other's pages. */
  fork(): Pages {
    return new Pages(this.source, this.pace);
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

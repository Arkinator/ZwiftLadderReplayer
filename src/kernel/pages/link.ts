import { LADDER_ORIGIN, PAGE_PATH } from '../ladder/routes';
import { ZWIFT_API_PATH, ZWIFT_ORIGIN } from '../zwift/routes';
import { ZP_ORIGIN, ZP_PATH } from '../zwiftpower/routes';
import { CancelledError } from './pages';

// Where pages come from when they aren't cached: the tab the bookmarklet was clicked in, which has
// the login (the ladder site's pages, or Zwift's API from zwift.com), or in dev the saved pages
// the dev server serves in its place.

const TIMEOUT_MS = 90_000;

/** A site the bookmarklet runs on: where its messages come from, and what the viewer may ask it for. */
export interface Site {
  origin: string;
  allowed: RegExp;
  /** For messages: "the ladder tab". */
  name: string;
}

export const LADDER_SITE: Site = { origin: LADDER_ORIGIN, allowed: PAGE_PATH, name: 'ladder' };
export const ZWIFT_SITE: Site = { origin: ZWIFT_ORIGIN, allowed: ZWIFT_API_PATH, name: 'zwift.com' };
export const ZP_SITE: Site = { origin: ZP_ORIGIN, allowed: ZP_PATH, name: 'ZwiftPower' };

/** Fetches pages through the bookmarklet's tab: request/response over postMessage. */
export class TabLink {
  private next = 1;
  private waiting = new Map<number, { resolve(html: string): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> }>();

  /**
   * `remote`: what the tab will fetch, as its bookmarklet said in its hello (an older one says
   * nothing; then only what is known about its version, see shell/start.ts).
   */
  constructor(private win: Window, private site: Site = LADDER_SITE, private remote: (path: string) => boolean = () => true) {
    window.addEventListener('message', this.onMessage);
  }

  /** True when this tab will fetch `path`. */
  can(path: string): boolean {
    return this.site.allowed.test(path) && this.remote(path);
  }

  close() {
    window.removeEventListener('message', this.onMessage);
    for (const w of this.waiting.values()) { clearTimeout(w.timer); w.reject(new CancelledError()); }
    this.waiting.clear();
  }

  fetch(path: string): Promise<string> {
    if (!this.site.allowed.test(path)) return Promise.reject(new Error(`not a ${this.site.name} page: ${path}`));
    // An older bookmarklet would drop it without a word: say so now rather than time out.
    if (!this.remote(path)) return Promise.reject(new Error(`your Race Replay bookmark is too old to fetch ${path.replace(/\d{4,}/g, '…')}: reinstall it from bookmarklet.html`));
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error(`the ${this.site.name} tab did not answer. Keep it open while loading.`));
      }, TIMEOUT_MS);
      this.waiting.set(id, { resolve, reject, timer });
      this.win.postMessage({ type: 'zra-fetch', id, path }, this.site.origin);
    });
  }

  private onMessage = (e: MessageEvent) => {
    if (e.origin !== this.site.origin || e.source !== this.win) return;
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

/** Anything that can fetch a page by path: the bookmarklet's tab, or the dev server's stand-in. */
export interface Fetcher {
  fetch(path: string): Promise<string>;
  /** False for paths it surely won't fetch; missing: it might. */
  can?(path: string): boolean;
}

/** Dev only: serves saved pages from the project folder in place of the ladder tab (vite.config.ts). */
export const devFetcher: Fetcher = {
  async fetch(path) {
    const res = await fetch('/dev-ladder' + path);
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.text();
  },
};

/** Dev only: Zwift API answers saved as files (vite.config.ts), in place of the zwift.com tab. */
export const devZwiftFetcher: Fetcher = {
  async fetch(path) {
    const res = await fetch('/dev-zwift' + path);
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.text();
  },
};

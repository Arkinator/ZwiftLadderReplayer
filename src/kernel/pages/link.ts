import { LADDER_ORIGIN, PAGE_PATH } from '../ladder/routes';
import { CancelledError } from './pages';

// Where ladder pages come from when they aren't cached: the ladder tab, which has the login, or in
// dev the saved pages the dev server serves in its place.

const TIMEOUT_MS = 90_000;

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

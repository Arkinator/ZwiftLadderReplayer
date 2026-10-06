import { log } from '../kernel/debug';
import { kindOf, LADDER_ORIGIN, ROUTES, START_PATH, type PageKind } from '../kernel/ladder/routes';
import { devFetcher, LadderLink } from '../kernel/pages/link';
import { PACE, Pages } from '../kernel/pages/pages';
import type { RawProfile } from '../kernel/race';
import { gistOf, type GistRef } from '../kernel/share/gist';
import { receive, send, type Parcel } from './handoff';

// How a viewer page was opened, and what it was given. Every page starts the same way: the
// bookmarklet tells it which ladder page it was clicked on, or the dev server stands in for the
// ladder tab, or a file was handed over from another viewer page. A page that gets something meant
// for another page sends it there.

/** Share of the loading bar for fetching pages in the ladder tab; the rest is parsing and analysis. */
export const FETCH_SHARE = 0.8;

/** What a page was started with. */
export type Input =
  | { from: 'ladder'; path: string; pages: Pages }
  | { from: 'parcel'; parcel: Parcel; pages: Pages }
  | { from: 'gist'; gist: GistRef; pages: Pages };

/** What the loading bar shows: a step and how far along, 0–1 (null: no idea yet). */
export interface Progress {
  label: string;
  frac: number | null;
}

/* ── Messages from the bookmarklet in the ladder tab ── */

/** Version 2 on: the ladder page it was clicked on; it then fetches pages on request. */
interface LadderHello {
  type: 'zra-hello';
  version: number;
  page: string;
}

/** Before version 2: the replay and every profile in one message. */
interface LadderPayload {
  type: 'zra-load';
  replay: string;
  profiles: RawProfile[];
}

/** Before version 2: how far fetching has got. */
interface LadderProgress {
  type: 'zra-progress';
  done: number;
  total: number;
  label: string;
}

function isLadderHello(d: unknown): d is LadderHello {
  const p = d as LadderHello | null;
  return !!p && p.type === 'zra-hello' && typeof p.page === 'string' && START_PATH.test(p.page);
}

function isLadderPayload(d: unknown): d is LadderPayload {
  const p = d as LadderPayload | null;
  return !!p && p.type === 'zra-load' && typeof p.replay === 'string' && Array.isArray(p.profiles) && p.profiles.every((x) => typeof x?.id === 'number');
}

function isLadderProgress(d: unknown): d is LadderProgress {
  const p = d as LadderProgress | null;
  return !!p && p.type === 'zra-progress' && Number.isFinite(p.done) && Number.isFinite(p.total) && p.total > 0 && typeof p.label === 'string';
}

/* ── Pages ── */

/** The viewer page for a kind of ladder page. */
export function pageFor(kind: PageKind): string {
  const viewer = ROUTES.find((r) => r.kind === kind)?.viewer;
  if (!viewer) throw new Error(`no viewer page for ${kind}`);
  return viewer;
}

/** Opens the viewer page for `kind`: in this tab, or in a new one so what's on screen stays. */
function go(kind: PageKind, params: Record<string, string>, newTab = false) {
  const url = new URL(`${pageFor(kind)}?${new URLSearchParams(params)}`, location.href).href;
  log(`handing over to ${url}`);
  if (newTab && window.open(url, '_blank')) return;
  location.replace(url);
}

/** Hands a page's input to the viewer page for its kind. False if this browser can't hold it. */
export async function handOver(kind: PageKind, parcel: Parcel, newTab = false): Promise<boolean> {
  const key = await send(parcel);
  if (!key) return false;
  go(kind, { parcel: key }, newTab);
  return true;
}

/** The page source for input that didn't come through the ladder tab: the cache, plus the saved pages in dev. */
export function localPages(): Pages {
  return new Pages(import.meta.env.DEV ? devFetcher : null, PACE.normal);
}

/** True when input is on its way: the bookmarklet opened this page, or another page handed it something. */
export function expectsInput(): boolean {
  const params = new URLSearchParams(location.search);
  return params.get('source') === 'ladder' || params.has('parcel') || !!devPath() || !!gistOf(location.hash);
}

/**
 * Waits for this page's input. `here` is the kind of page this is (null: the start page, which
 * shows nothing itself). Resolves null when there is nothing to show; never resolves when the input
 * is meant for another page, which is then opened in this tab.
 */
export function waitForInput(here: PageKind | null, onProgress: (p: Progress) => void): Promise<Input | null> {
  const params = new URLSearchParams(location.search);

  // A shared race: a link to a gist, which only the replay page reads.
  const gist = gistOf(location.hash);
  if (gist) {
    if (here === 'replay') return Promise.resolve({ from: 'gist', gist, pages: localPages() });
    location.replace(new URL(pageFor('replay') + location.hash, location.href).href);
    return new Promise(() => {});
  }

  const parcel = params.get('parcel');
  if (parcel) {
    return receive(parcel).then((p) => {
      if (!p) {
        log('the handed-over page is gone (opened twice, or more than ten minutes old)');
        return null;
      }
      log(`handed over: ${p.source}, ${p.html.length} chars`);
      return { from: 'parcel', parcel: p, pages: localPages() };
    });
  }

  const dev = devPath();
  if (dev) {
    const kind = kindOf(dev);
    if (kind !== here) {
      go(kind!, { 'dev-ladder': decodeURIComponent(dev) });
      return new Promise(() => {});
    }
    log(`dev: loading ${dev} from the saved pages`);
    return Promise.resolve({ from: 'ladder', path: dev, pages: new Pages(devFetcher, PACE.normal) });
  }

  if (!window.opener) {
    // Opened for the ladder tab, which has gone: keep waiting, as there's nothing else to show.
    return params.get('source') === 'ladder' ? new Promise(() => {}) : Promise.resolve(null);
  }

  // Opened by the bookmarklet: say we're ready, then follow its lead.
  return new Promise((resolve) => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== LADDER_ORIGIN) return;
      if (isLadderHello(e.data)) {
        const page = e.data.page;
        log(`ladder tab is on ${page} (bookmarklet v${e.data.version})`);
        window.removeEventListener('message', onMessage);
        const kind = kindOf(page)!;
        if (kind !== here) go(kind, { source: 'ladder' });
        else resolve({ from: 'ladder', path: page, pages: new Pages(new LadderLink(e.source as Window), PACE.normal) });
        return;
      }
      if (isLadderProgress(e.data)) {
        const p = e.data;
        const done = Math.min(p.done, p.total);
        onProgress({ label: `Fetching ${p.label} · ${done} / ${p.total}`, frac: (done / p.total) * FETCH_SHARE });
        return;
      }
      if (isLadderPayload(e.data)) {
        // An older bookmarklet: everything arrives in one message, without the cache.
        const d = e.data;
        log(`received from ladder tab: replay ${d.replay.length} chars, ${d.profiles.length} profiles (${d.profiles.filter((p) => p.html).length} fetched, ${d.profiles.filter((p) => !p.html).length} failed)`);
        window.removeEventListener('message', onMessage);
        const parcel: Parcel = { html: d.replay, profiles: d.profiles, source: 'bookmarklet' };
        if (here === 'replay') resolve({ from: 'parcel', parcel, pages: localPages() });
        else void handOver('replay', parcel);
        return;
      }
      if ((e.data as { type?: string } | null)?.type !== 'zra-page') log('ignored a message from the ladder tab that is not race data:', e.data);
    };
    window.addEventListener('message', onMessage);
    log('opened from another tab: asking the ladder tab for race data');
    window.opener.postMessage({ type: 'zra-ready' }, LADDER_ORIGIN);
  });
}

/** Dev only: ?dev-ladder=/fixture/<id> (or a replay or team path) loads from the saved pages as if the bookmarklet sent it. */
function devPath(): string | null {
  if (!import.meta.env.DEV) return null;
  let p = new URLSearchParams(location.search).get('dev-ladder');
  // The query string arrives decoded; team names go back to their encoded path form.
  const team = p && /^\/teamView\/(.+)$/.exec(p)?.[1];
  if (team) p = `/teamView/${encodeURIComponent(team)}`;
  return p && START_PATH.test(p) ? p : null;
}

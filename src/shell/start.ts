import { log } from '../kernel/debug';
import { kindOf, LADDER_ORIGIN, ROUTES, START_PATH, type PageKind } from '../kernel/ladder/routes';
import { devFetcher, devZwiftFetcher, LADDER_SITE, TabLink, ZP_SITE, ZWIFT_SITE, type Site } from '../kernel/pages/link';
import { ZP_ORIGIN, ZP_START } from '../kernel/zwiftpower/routes';
import { PACE, Pages } from '../kernel/pages/pages';
import { gistOf, type GistRef } from '../kernel/share/gist';
import { ZWIFT_ORIGIN, ZWIFT_START } from '../kernel/zwift/routes';
import { receive, send, type Parcel } from './handoff';
import { ANY_PATH } from './relay';
import { BUILD } from '../kernel/version';

// How a viewer page was opened, and what it was given. Every page starts the same way: the
// bookmarklet tells it which ladder (or zwift.com) page it was clicked on, or the dev server stands in for the
// ladder tab, or a file was handed over from another viewer page. A page that gets something meant
// for another page sends it there.

/** Share of the loading bar for fetching pages in the ladder tab; the rest is parsing and analysis. */
export const FETCH_SHARE = 0.8;

/** What a page was started with. */
export type Input =
  | { from: 'ladder'; path: string; pages: Pages }
  /** A race on zwift.com: path is the event (/events/view/<id>[/<category id>]) or activity (/activity/<id>). */
  | { from: 'zwift'; path: string; pages: Pages }
  | { from: 'parcel'; parcel: Parcel; pages: Pages }
  | { from: 'gist'; gist: GistRef; pages: Pages }
  /** A rider's ZwiftPower profile the bookmarklet was clicked on (/profile.php?z=<id>), and the ZwiftPower tab. */
  | { from: 'zwiftpower'; path: string; pages: Pages }
  /** A link from another viewer page (rider.html?rider=<id>&vs=<id>): its pages come through that tab. */
  | { from: 'link'; params: URLSearchParams; pages: Pages };

/** What the loading bar shows: a step and how far along, 0–1 (null: no idea yet). */
export interface Progress {
  label: string;
  frac: number | null;
}

/* ── Messages from the bookmarklet in the ladder tab ── */

/** The bookmarklet's hello: the ladder page it was clicked on; it then fetches pages on request. */
interface LadderHello {
  type: 'zra-hello';
  version: number;
  page: string;
  /** Its id (version + fingerprint, kernel/version.ts) and the paths it fetches, as a RegExp source; missing before version 8. */
  build?: string;
  allowed?: string;
}

/** The bookmarklet this page is connected to, once it said hello: for the reinstall banner. */
export let bookmarklet: { version: number; build: string | null } | null = null;

/**
 * What a bookmarklet will fetch: what it says, or for one too old to say, what is known of its
 * version (the paths each version added; anything else it may or may not do).
 */
export function remoteOf(h: LadderHello): (path: string) => boolean {
  bookmarklet = { version: h.version, build: typeof h.build === 'string' ? h.build : null };
  if (typeof h.allowed === 'string') {
    try {
      const re = new RegExp(h.allowed);
      return (p) => re.test(p);
    } catch {
      // Not a pattern after all: as if it hadn't said.
    }
  }
  const LEGACY: [RegExp, number][] = [
    [/^\/api\/profiles\/\d+\/activities\?/, 4],
    [/^\/api\/events\/subgroups\/entrants\//, 5],
    [/^\/(?:cache3\/profile\/|profile\.php|api3\.php\?do=profile_rider_compare)/, 7],
  ];
  return (p) => LEGACY.every(([re, from]) => !re.test(p) || h.version >= from);
}

function isLadderHello(d: unknown): d is LadderHello {
  const p = d as LadderHello | null;
  return !!p && p.type === 'zra-hello' && typeof p.page === 'string' && START_PATH.test(p.page);
}

/** The same hello from zwift.com: the event or activity it was clicked on; it then fetches Zwift's API on request. */
function isZwiftHello(d: unknown): d is LadderHello {
  const p = d as LadderHello | null;
  return !!p && p.type === 'zra-hello' && typeof p.page === 'string' && ZWIFT_START.test(p.page);
}

/** The same hello from a ZwiftPower profile: the rider's page. */
function isZpHello(d: unknown): d is LadderHello {
  const p = d as LadderHello | null;
  return !!p && p.type === 'zra-hello' && typeof p.page === 'string' && ZP_START.test(p.page);
}

/** The bookmarklet opened this page (?source=ladder, zwift or zwiftpower). */
const SOURCES = ['ladder', 'zwift', 'zwiftpower'];

/* ── Pages ── */

/** The viewer page for a kind of ladder page. */
export function pageFor(kind: PageKind): string {
  const viewer = ROUTES.find((r) => r.kind === kind)?.viewer;
  if (!viewer) throw new Error(`no viewer page for ${kind}`);
  return viewer;
}

/**
 * True when the viewer is in the bookmarklet's frame over the ladder (or ZwiftPower) page. The
 * browser keeps a framed site's storage apart from the same site in a tab of its own: a tab opened
 * from here has none of it (handed-over input, the page cache, the GitHub login).
 */
export function framed(): boolean {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
}

/**
 * Opens the viewer page for `kind`: in this tab, or in a new one so what's on screen stays. In the
 * bookmarklet's frame "a new one" is the frame itself, kept in the history (Back comes back here),
 * so the page keeps this storage and the ladder tab underneath.
 */
function go(kind: PageKind, params: Record<string, string>, newTab = false) {
  const url = pageUrl(kind, params);
  log(`handing over to ${url}`);
  if (newTab && framed()) { location.assign(url); return; }
  if (newTab && window.open(url, '_blank')) return;
  location.replace(url);
}

/** The rider page for a Zwift id, opened from another viewer page; `vs` is a rider to compare with. */
export function riderLink(id: number, vs?: number | null, extra: Record<string, string> = {}): string {
  return `${pageFor('profile')}?${new URLSearchParams({ rider: String(id), ...(vs ? { vs: String(vs) } : {}), ...extra })}`;
}

/** A link's anchor attributes: a new tab that keeps this page as its opener, to fetch through (shell/relay.ts). */
export const OPENER_TAB = { target: '_blank', rel: 'opener' } as const;

/** Pages for a page opened by a link from another viewer page: the cache, then that tab's pages; else as localPages(). */
function openerPages(): Pages {
  try {
    const o = window.opener as Window | null;
    if (o && !o.closed && o.location.origin === location.origin) {
      // Whatever that tab can reach: the ladder, zwift.com's API (Zwift scouting) or ZwiftPower; it says no to the rest.
      const site: Site = { origin: location.origin, allowed: ANY_PATH, name: 'opening' };
      return new Pages(new TabLink(o, site), PACE.normal);
    }
  } catch {
    // Opened from another site: no tab to fetch through.
  }
  // Opened in the bookmarklet's frame (go() above): through the tab it's framed in, which serves whatever page is in its frame.
  const site = framed() ? frameSite() : null;
  if (site) return new Pages(new TabLink(window.parent, site), PACE.normal);
  return localPages();
}

/** The site of the tab this frame is in: from the browser where it says, else the ladder (the bookmarklet's usual tab). */
function frameSite(): Site | null {
  const at = (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins?.[0];
  if (!at || at === LADDER_ORIGIN) return LADDER_SITE;
  if (at === ZP_ORIGIN) return ZP_SITE;
  return null;
}

/** Sends a zwift.com event that hasn't started to scouting: the fixture page, with the same zwift.com tab (or dev answers). */
export function scoutZwiftEvent(): Promise<never> {
  const params = new URLSearchParams(location.search);
  params.set('zwift', '1');
  go('fixture', Object.fromEntries(params));
  return new Promise(() => {});
}

/** A viewer page's address, with the build in it: a page cached from an older build is never taken for this one's. */
const pageUrl = (kind: PageKind, params: Record<string, string>) =>
  new URL(`${pageFor(kind)}?${new URLSearchParams(import.meta.env.DEV ? params : { ...params, v: BUILD })}`, location.href).href;

/**
 * Hands a page's input to a tab opened for it beforehand (window.open in the click itself, which
 * no popup blocker stops; the work to make the page can then take its time). False if this browser
 * can't hold it.
 */
export async function handOverTo(tab: Window, kind: PageKind, parcel: Parcel): Promise<boolean> {
  const key = await send(parcel);
  if (!key) return false;
  tab.location.href = pageUrl(kind, { parcel: key });
  return true;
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
  return SOURCES.includes(params.get('source') ?? '') || params.has('parcel') || params.has('rider') || !!devPath() || !!devZwift() || !!gistOf(location.hash);
}

/**
 * Waits for this page's input. `here` is the kind of page this is (null: the start page, which
 * shows nothing itself). Resolves null when there is nothing to show; never resolves when the input
 * is meant for another page, which is then opened in this tab.
 */
export function waitForInput(here: PageKind | null): Promise<Input | null> {
  const params = new URLSearchParams(location.search);

  // A shared race or scouting report: a link to a gist, read by the page it names (the start page sends it to the replay page).
  const gist = gistOf(location.hash);
  if (gist) {
    if (here === 'replay' || here === 'fixture' || here === 'team') return Promise.resolve({ from: 'gist', gist, pages: localPages() });
    location.replace(new URL(pageFor('replay') + location.hash, location.href).href);
    return new Promise(() => {});
  }

  if (here === 'profile' && params.has('rider')) return Promise.resolve({ from: 'link', params, pages: openerPages() });

  const parcel = params.get('parcel');
  if (parcel) {
    return receive(parcel).then((p) => {
      if (!p) {
        log('the handed-over page is gone (opened twice, or more than ten minutes old)');
        return null;
      }
      log(`handed over: ${p.source}, ${p.html.length} chars`);
      // A page handed over from another tab fetches through it, as far as that tab can.
      return { from: 'parcel', parcel: p, pages: openerPages() };
    });
  }

  // An upcoming zwift.com event is scouted on the fixture page (?zwift); everything else from there is a race.
  const zwiftHere = here === 'replay' || (here === 'fixture' && params.has('zwift'));
  const zdev = devZwift();
  if (zdev) {
    if (!zwiftHere) {
      go('replay', { 'dev-zwift': zdev });
      return new Promise(() => {});
    }
    log(`dev: loading ${zdev} from the saved Zwift answers`);
    return Promise.resolve({ from: 'zwift', path: zdev, pages: new Pages(devZwiftFetcher, PACE.normal) });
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

  // The bookmarklet's tab: the one that opened this page, or the ladder page this one is framed in.
  const host = (window.opener as Window | null) ?? (window.parent !== window ? window.parent : null);
  if (!host) {
    // Opened for the ladder tab, which has gone: keep waiting, as there's nothing else to show.
    return SOURCES.includes(params.get('source') ?? '') ? new Promise(() => {}) : Promise.resolve(null);
  }

  // Opened by the bookmarklet: make sure this is the build that's online, say we're ready, then follow its lead.
  return latestBuild().then(() => new Promise((resolve) => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin === ZWIFT_ORIGIN && isZwiftHello(e.data)) {
        const page = e.data.page;
        log(`zwift.com tab is on ${page} (bookmarklet v${e.data.version})`);
        window.removeEventListener('message', onMessage);
        if (!zwiftHere) go('replay', { source: 'zwift' });
        else resolve({ from: 'zwift', path: page, pages: new Pages(new TabLink(e.source as Window, ZWIFT_SITE, remoteOf(e.data)), PACE.normal) });
        return;
      }
      if (e.origin === ZP_ORIGIN && isZpHello(e.data)) {
        const page = e.data.page;
        log(`ZwiftPower tab is on ${page} (bookmarklet v${e.data.version})`);
        window.removeEventListener('message', onMessage);
        // A rider's profile opens their rider page, a race its replay.
        const want: PageKind = page.startsWith('/events.php') ? 'replay' : 'profile';
        if (here !== want) go(want, { source: 'zwiftpower' });
        else resolve({ from: 'zwiftpower', path: page, pages: new Pages(new TabLink(e.source as Window, ZP_SITE, remoteOf(e.data)), PACE.normal) });
        return;
      }
      if (e.origin !== LADDER_ORIGIN) return;
      if (isLadderHello(e.data)) {
        const page = e.data.page;
        log(`ladder tab is on ${page} (bookmarklet v${e.data.version})`);
        window.removeEventListener('message', onMessage);
        const kind = kindOf(page)!;
        if (kind !== here) go(kind, { source: 'ladder' });
        else resolve({ from: 'ladder', path: page, pages: new Pages(new TabLink(e.source as Window, undefined, remoteOf(e.data)), PACE.normal) });
        return;
      }
      if ((e.data as { type?: string } | null)?.type !== 'zra-page') log('ignored a message from the ladder tab that is not race data:', e.data);
    };
    window.addEventListener('message', onMessage);
    log('opened from another tab: asking it for race data');
    // Whichever site it is: a message for another origin is dropped by the browser.
    for (const origin of [LADDER_ORIGIN, ZWIFT_ORIGIN, ZP_ORIGIN]) host.postMessage({ type: 'zra-ready' }, origin);
  }));
}

/**
 * Resolves when this page is the build that's online (or that can't be told within a moment); else
 * loads that build instead, under an address with its id, which no cache has an older page for. The
 * bookmarklet opens the same addresses every time, and a browser can keep serving one it cached
 * before a deploy, whatever reloading another tab does. Only before the page has taken anything in.
 */
async function latestBuild(): Promise<void> {
  if (import.meta.env.DEV) return;
  let online: string | undefined;
  try {
    const res = await fetch('version.json', { cache: 'no-store', signal: AbortSignal.timeout(2000) });
    online = ((await res.json()) as { build?: unknown }).build as string | undefined;
  } catch {
    return;
  }
  const url = new URL(location.href);
  // Already asked for that build and still got this one: carry on rather than go round in circles.
  if (typeof online !== 'string' || online === BUILD || url.searchParams.get('v') === online) return;
  log(`this is build ${BUILD}, ${online} is online: loading that`);
  url.searchParams.set('v', online);
  location.replace(url.href);
  return new Promise(() => {});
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

/** Dev only: ?dev-zwift=/events/view/<id>[/<category id>] loads a zwift.com race from saved API answers (vite.config.ts). */
function devZwift(): string | null {
  if (!import.meta.env.DEV) return null;
  const p = new URLSearchParams(location.search).get('dev-zwift');
  return p && ZWIFT_START.test(p) ? p : null;
}

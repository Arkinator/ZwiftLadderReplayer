// The ladder site's pages the viewer knows, in one list: the viewer, the bookmarklet (filled in by
// scripts/bookmarklet-page.mjs), the dev server and the tests all read their paths from here.
// Plain TypeScript without imports, so Node can load it as it is.

/** The only origin the bookmarklet runs on; messages from anywhere else are ignored. */
export const LADDER_ORIGIN = 'https://ladder.cycleracing.club';

export type PageKind = 'replay' | 'fixture' | 'team' | 'profile' | 'path';

export interface Route {
  kind: PageKind;
  /** The path as a regular expression source, without anchors. */
  path: string;
  /** The viewer page that opens when the bookmarklet is clicked here; null: not a starting page. */
  viewer: string | null;
}

/** Team pages go by the team's name (/teamView/SRT%20Surfers): one path segment, still percent-encoded. */
export const ROUTES: readonly Route[] = [
  { kind: 'replay', path: String.raw`/flybyfitfiles/\d+`, viewer: 'replay.html' },
  /** A fixture's result: opens its replay. */
  { kind: 'replay', path: String.raw`/result/\d+`, viewer: 'replay.html' },
  { kind: 'fixture', path: String.raw`/fixture/\d+`, viewer: 'fixture.html' },
  { kind: 'team', path: String.raw`/teamView/[^/?#\s]+`, viewer: 'team.html' },
  { kind: 'profile', path: String.raw`/profile/\d+`, viewer: 'rider.html' },
  /** A Zwift route's lead-in and lap with their altitude (JSON), as a fixture page draws its profile from. */
  { kind: 'path', path: String.raw`/path/\d+`, viewer: null },
];

/** The viewer's own pages: the start page the bookmarklet opens, and one per kind of ladder page. */
export const VIEWER_PAGES = [...new Set(['index.html', ...ROUTES.flatMap((r) => (r.viewer ? [r.viewer] : []))])];

const anyOf = (rs: readonly Route[]) => `(?:${rs.map((r) => r.path).join('|')})`;

/** Any ladder page the viewer may fetch, unanchored: for finding one in a saved page's header. */
export const PAGE_SOURCE = anyOf(ROUTES);

/** Paths the viewer may ask for; the bookmarklet checks the same list. */
export const PAGE_PATH = new RegExp(`^${PAGE_SOURCE}$`);

/** Pages the bookmarklet can be clicked on. */
export const START_PATH = new RegExp(`^${anyOf(ROUTES.filter((r) => r.viewer))}$`);

/** Which kind of page a ladder path is, or null. */
export function kindOf(path: string): PageKind | null {
  return ROUTES.find((r) => new RegExp(`^${r.path}$`).test(path))?.kind ?? null;
}

/** The viewer page for a ladder path the bookmarklet can start on, or null. */
export function viewerOf(path: string): string | null {
  return ROUTES.find((r) => r.viewer && new RegExp(`^${r.path}$`).test(path))?.viewer ?? null;
}

/** Ladder paths by kind. */
export const ladderPath = {
  replay: (eventId: number) => `/flybyfitfiles/${eventId}`,
  result: (id: number) => `/result/${id}`,
  fixture: (id: number) => `/fixture/${id}`,
  team: (name: string) => `/teamView/${encodeURIComponent(name)}`,
  profile: (riderId: number) => `/profile/${riderId}`,
  path: (routeId: number) => `/path/${routeId}`,
};

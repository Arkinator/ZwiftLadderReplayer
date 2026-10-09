// What is versioned, and how. Everything that can drift apart between two things that must agree
// carries a version, and the side that reads checks it:
//
// - The app: BUILD, the commit and day it was built from. Shown on the start page and logged; the
//   build writes it to version.json beside the pages.
// - The bookmarklet: its VERSION (bumped by hand when its behaviour changes) plus a hash of its built
//   source, BOOKMARKLET_ID (scripts/bookmarklet-page.mjs). It sends both, and the paths it will fetch,
//   in its hello; the viewer asks for a reinstall when the id isn't this build's, and refuses at once
//   what an older one won't fetch (pages/link.ts) instead of waiting for it.
// - The analysis: ANALYSIS_VERSION plus a hash of its thresholds (analysis/config.ts), in every report.
// - Shared races and scouting reports: SHARE_VERSION and SCOUT_VERSION (share/gist.ts), checked on
//   reading; older scouting reports have their digests filled in to today's shape (scout/digest.ts).
// - Kept in this browser: saved corrections under a versioned key (zra-corrections-v4); the page
//   cache holds raw pages only, so parsers can change without touching it.
// - Bundled data: zwift-data's version (package.json) for worlds.json, and ZwiftMap's commit, written
//   into roads.json; routes newer than the bundle come from zwift-data@1 on jsDelivr.

declare const __BUILD__: string;
declare const __BOOKMARKLET_ID__: string;

/** "1a2b3c4 2026-10-09", "dev" outside a build. */
export const BUILD: string = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

/** The bookmarklet this build makes: "8+1c2d3e4f". */
export const BOOKMARKLET_ID: string = typeof __BOOKMARKLET_ID__ === 'string' ? __BOOKMARKLET_ID__ : 'dev';

/** The version number in a bookmarklet id. */
export const bookmarkletVersion = (id: string): number => Number(/^(\d+)\+/.exec(id)?.[1]) || 0;

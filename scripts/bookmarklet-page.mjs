// Install page for the Race Replay bookmarklet, shared by the build (vite.config.ts) and the CLI
// (scripts/bookmarklet.mjs). Without a fixed viewer URL the page builds the bookmarklet in the
// browser for the index.html next to it, so dist/ can be uploaded to any folder on any host.
import { readFileSync } from 'node:fs';
import { PAGE_PATH, START_PATH } from '../src/kernel/ladder/routes.ts';
import { ZWIFT_API, ZWIFT_API_PATH, ZWIFT_ORIGIN } from '../src/kernel/zwift/routes.ts';
import { ZP_ORIGIN, ZP_PATH, ZP_START } from '../src/kernel/zwiftpower/routes.ts';

const SOURCE_URL = new URL('../src/bookmarklet/bookmarklet.js', import.meta.url);

/** Script-safe JSON: no "</script>" can end the inline script early. */
/** The viewer's favicon (index.html), for this page and the bookmark file. */
const ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M16 2.5 28 9.25v13.5L16 29.5 4 22.75V9.25z' fill='%2305080F' stroke='%23FC6719' stroke-width='2.4' stroke-linejoin='round'/%3E%3Cpath d='M11.5 11.5h9l-9 9h9' fill='none' stroke='%233FD7FF' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E";

const scriptJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

/** 32-bit FNV-1a, as hex: the bookmarklet's fingerprint (the analysis uses the same for its thresholds). */
function fnv1a(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The source with the paths filled in, before its own id. */
function filled() {
  return readFileSync(SOURCE_URL, 'utf8')
    .replace('__PAGE_PATH__', String(PAGE_PATH))
    .replace('__START_PATH__', String(START_PATH))
    .replace('__ZWIFT_API_PATH__', String(ZWIFT_API_PATH))
    .replace('__ZWIFT_ORIGIN__', ZWIFT_ORIGIN)
    .replace('__ZWIFT_API__', ZWIFT_API)
    .replace('__ZP_PATH__', String(ZP_PATH))
    .replace('__ZP_START__', String(ZP_START))
    .replace('__ZP_ORIGIN__', ZP_ORIGIN);
}

/**
 * "8+1c2d3e4f": the bookmarklet's VERSION plus a hash of its built source (paths included, viewer
 * URL not), so any change to what it does or may fetch gives a new id, bumped or not.
 */
export function bookmarkletId() {
  const src = filled();
  const version = /const VERSION = (\d+);/.exec(src)?.[1] ?? '0';
  return `${version}+${fnv1a(src)}`;
}

/** The bookmarklet's source as installed, but for the viewer URL. */
export function bookmarkletSource() {
  return filled().replace('__BOOKMARKLET_ID__', bookmarkletId());
}

export function installPage(fixedViewer = null) {
  const source = bookmarkletSource();
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Install Race Replay bookmarklet</title>
<link rel="icon" type="image/svg+xml" href="${ICON}">
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:640px;margin:48px auto;padding:0 16px;color:#1b2430}
a.bm{display:inline-block;padding:10px 18px;background:#FC6719;color:#120801;font-weight:700;border-radius:4px;text-decoration:none}
code{background:#eef2f7;padding:1px 4px;border-radius:3px}.warn{background:#fff4e5;border:1px solid #f5b971;padding:10px 14px;border-radius:4px}</style></head>
<body>
<h1>Race Replay bookmarklet</h1>
<p id="warn" class="warn" hidden></p>
<p>Drag this button to your bookmarks bar:</p>
<p><a class="bm" id="bm" href="#">Race Replay</a></p>
<p>It opens the viewer at <code id="viewer"></code>. Then open a race replay on
<code>ladder.cycleracing.club</code> while logged in and click the bookmark. On a fixture page it opens
opponent scouting.</p>
<p>It also replays any Zwift race: open the event's results (or one rider's activity from it) on
<code>zwift.com</code> while logged in and click the bookmark. Every category that rode the same course
comes along, each in its own colour. For the riders' power profiles (and W′), press <em>ZwiftPower</em>
in the replay and click the bookmark in the ZwiftPower tab it opens.</p>
<p>Safari can't drag <code>javascript:</code> links: right-click the button, <em>Copy Link</em>, and paste it as the address of a new bookmark.</p>
<h2>With an icon</h2>
<p>Browsers show no icon for a dragged bookmarklet. For one with the Race Replay icon,
<a id="file" href="#" download="race-replay-bookmark.html">download it as a bookmarks file</a> and import it:
Chrome/Edge <em>Bookmarks → Import bookmarks and settings → Bookmarks HTML file</em>, Firefox <em>Bookmarks → Manage bookmarks → Import and Backup → Import Bookmarks from HTML</em>.
It lands in an “Imported” folder; drag it to the bookmarks bar from there.</p>
<script>
const SOURCE = ${scriptJson(source)};
const FIXED = ${scriptJson(fixedViewer)};
const viewer = FIXED || new URL('index.html', location.href).href;
document.getElementById('viewer').textContent = viewer;
document.getElementById('bm').href = 'javascript:' + encodeURIComponent(SOURCE.split('__VIEWER_URL__').join(viewer));
// Bookmarks file (Netscape format) with the icon as a PNG: browsers fetch no favicon for a
// javascript: bookmark, but take the ICON of an imported one.
const esc = (v) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const img = new Image();
img.onload = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  c.getContext('2d').drawImage(img, 0, 0, 32, 32);
  const file = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\\n<TITLE>Bookmarks</TITLE>\\n<H1>Bookmarks</H1>\\n<DL><p>\\n'
    + '<DT><A HREF="' + esc(document.getElementById('bm').href) + '" ICON="' + c.toDataURL('image/png') + '">Race Replay</A>\\n</DL><p>\\n';
  document.getElementById('file').href = URL.createObjectURL(new Blob([file], { type: 'text/html' }));
};
img.src = ${scriptJson(ICON)};
if (!/^https?:$/.test(new URL(viewer).protocol)) {
  const w = document.getElementById('warn');
  w.hidden = false;
  w.textContent = 'This page is opened from a file. Upload index.html and bookmarklet.html to your web space and open this page from there, so the bookmarklet points at a viewer browsers can open.';
}
</script>
</body>
</html>
`;
}

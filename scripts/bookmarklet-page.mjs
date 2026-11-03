// Install page for the Wattson bookmarklet, shared by the build (vite.config.ts) and the CLI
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
<title>Install Wattson</title>
<link rel="icon" type="image/svg+xml" href="${ICON}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Chakra+Petch:wght@600;700&family=JetBrains+Mono:wght@500&display=swap">
<style>
:root{--bg:#05080F;--panel:rgba(12,19,34,.75);--ink:#E6EEF8;--ink-3:#B9C6D8;--muted:#8EA0BA;--line:rgba(110,160,210,.18);--accent:#FC6719;--b:#3FD7FF}
*{box-sizing:border-box}
html{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
body{margin:0;background:var(--bg) radial-gradient(ellipse 90% 60% at 50% -10%,rgba(63,215,255,.10),transparent 70%) no-repeat;color:var(--ink);font:16px/1.55 Barlow,system-ui,sans-serif}
main{max-width:760px;margin:0 auto;padding:56px 16px 72px}
a{color:var(--accent)}a:hover{color:#FF8A4A}
code{font:500 .82em 'JetBrains Mono',ui-monospace,monospace;color:var(--ink-3);background:rgba(110,160,210,.1);padding:1px 5px;border-radius:3px;overflow-wrap:anywhere}
h1,h2,.lbl{font-family:'Chakra Petch',sans-serif}
.lbl{font-size:12px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:var(--muted)}
header{display:flex;align-items:center;gap:16px;margin-bottom:12px}
header img{width:52px;height:52px}
h1{margin:0;font-size:34px;line-height:1.1;font-weight:700;letter-spacing:.02em}
.lead{color:var(--ink-3);font-size:18px;margin:0 0 32px}
h2{font-size:15px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;margin:48px 0 14px;display:flex;align-items:center;gap:10px}
h2::before{content:"";width:14px;height:2px;background:var(--accent)}
.panel{position:relative;background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:20px 22px}
.panel::before,.panel::after{content:"";position:absolute;width:10px;height:10px}
.panel::before{top:-1px;left:-1px;border-top:1.5px solid var(--accent);border-left:1.5px solid var(--accent)}
.panel::after{bottom:-1px;right:-1px;border-bottom:1.5px solid var(--accent);border-right:1.5px solid var(--accent)}
.install{display:flex;flex-wrap:wrap;align-items:center;gap:18px 24px}
a.bm{display:inline-flex;align-items:center;gap:10px;padding:13px 22px;background:var(--accent);color:#120801;font:700 15px 'Chakra Petch',sans-serif;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;border-radius:3px;cursor:grab;box-shadow:0 0 0 1px rgba(252,103,25,.4),0 8px 28px rgba(252,103,25,.25)}
a.bm:hover{color:#120801;background:#FF8A4A}
a.bm svg{width:18px;height:18px}
.install p{margin:0;color:var(--ink-3);flex:1 1 260px}
.small{font-size:14px;color:var(--muted)}
ol.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;counter-reset:s}
ol.steps li{counter-increment:s;background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:16px 18px;color:var(--ink-3);font-size:15px}
ol.steps li::before{content:counter(s,decimal-leading-zero);display:block;font:700 22px 'Chakra Petch',sans-serif;color:var(--accent);margin-bottom:6px}
ol.steps b{color:var(--ink);font-weight:600}
.site{margin-bottom:14px}
.site h3{margin:0 0 4px;font:700 16px 'Chakra Petch',sans-serif;letter-spacing:.06em;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px}
.site h3 span{font:500 13px Barlow,sans-serif;letter-spacing:0;color:var(--muted)}
table{width:100%;border-collapse:collapse;font-size:15px}
td{padding:9px 0;border-top:1px solid var(--line);vertical-align:top}
td:first-child{width:46%;padding-right:16px}
td:last-child{color:var(--ink-3)}
td b{color:var(--ink);font-weight:600}
.warn{background:rgba(252,103,25,.12);border:1px solid rgba(252,103,25,.5);padding:12px 16px;border-radius:4px;color:#FFD9C2}
.copyrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-bottom:12px}
button.copy{padding:11px 18px;background:transparent;color:var(--ink);border:1px solid var(--accent);border-radius:3px;font:700 13px 'Chakra Petch',sans-serif;letter-spacing:.1em;text-transform:uppercase;cursor:pointer}
button.copy:hover{background:rgba(252,103,25,.15)}
textarea{width:100%;margin:0 0 12px;background:#0B1626;color:var(--ink-3);border:1px solid var(--line);border-radius:3px;font:12px 'JetBrains Mono',monospace;padding:8px}
ol.phone{margin:0;padding-left:22px;color:var(--ink-3);font-size:15px}
ol.phone li{margin:6px 0}
ol.phone b{color:var(--ink);font-weight:600}
footer{margin-top:48px;font-size:14px;color:var(--muted)}
@media (max-width:560px){main{padding-top:32px}h1{font-size:28px}td,td:first-child{display:block;width:auto;padding:0}tr{display:block;border-top:1px solid var(--line);padding:9px 0}td{border:0}td:last-child{margin-top:2px}}
</style></head>
<body><main>
<header><img src="${ICON}" alt=""><div><div class="lbl">Bookmarklet</div><h1>Wattson</h1></div></header>
<p class="lead">One click on a ladder, Zwift or ZwiftPower page opens it in the viewer: the race replayed on the map, opponents scouted, riders profiled. Everything runs in your browser.</p>
<p id="warn" class="warn" hidden></p>

<div class="panel install">
  <a class="bm" id="bm" href="#"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2.5 28 9.25v13.5L16 29.5 4 22.75V9.25z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><path d="M11.5 11.5h9l-9 9h9" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Wattson</a>
  <p>Drag this button to your bookmarks bar.<br><span class="small">Safari: right-click it, <em>Copy Link</em>, and paste that as a new bookmark's address.</span></p>
</div>

<h2 id="phone">On a phone</h2>
<div class="panel">
  <p style="margin:0 0 12px;color:var(--ink-3)">Phones can't drag a bookmark: copy its code and save it as a bookmark by hand. Chrome on Android:</p>
  <div class="copyrow"><button class="copy" id="copy" type="button">Copy the bookmark's code</button><span class="small" id="copied" role="status"></span></div>
  <textarea id="code" readonly rows="2" aria-label="The bookmark's code" hidden></textarea>
  <ol class="phone">
    <li>Bookmark this page: <b>⋮</b> menu, then the <b>☆</b> star.</li>
    <li>Edit it: <b>⋮ → Bookmarks</b>, the new bookmark's <b>⋮ → Edit</b>. Name it <b>wattson</b>, and replace its URL with the copied code (long-press the URL field, select all, paste).</li>
    <li>On a ladder, zwift.com or ZwiftPower page, tap the <b>address bar</b>, type <b>wattson</b> and tap the bookmark in the suggestions (the one with the star). Opening it from the bookmarks list doesn't run it: Chrome only runs it from the address bar.</li>
  </ol>
  <p class="small" style="margin:10px 0 0">Firefox on Android runs it from the bookmarks list too. Safari on iPhone: bookmark this page, then edit the bookmark and paste the code as its address; run it from the bookmarks.</p>
</div>

<h2>How to</h2>
<ol class="steps">
  <li><b>Install</b> the bookmark: drag the button above to your bookmarks bar.</li>
  <li><b>Log in and open</b> one of the pages below, on the ladder, zwift.com or ZwiftPower.</li>
  <li><b>Click the bookmark.</b> The viewer opens over the page. Reload the tab to get the page back.</li>
</ol>
<p class="small">When the viewer says the bookmarklet is out of date, come back here and install it again.</p>

<h2>Supported pages</h2>
<div class="panel site">
  <h3>Ladder <span>ladder.cycleracing.club, logged in</span></h3>
  <table>
    <tr><td><b>Race replay</b><br><code>/flybyfitfiles/&lt;id&gt;</code></td><td>The replay: map, groups, live score and every rider's profile.</td></tr>
    <tr><td><b>Result</b><br><code>/result/&lt;id&gt;</code></td><td>The fixture's replay.</td></tr>
    <tr><td><b>Fixture</b><br><code>/fixture/&lt;id&gt;</code></td><td>Scouting both line-ups, shareable while they're still taking shape.</td></tr>
    <tr><td><b>Team</b><br><code>/teamView/&lt;team&gt;</code></td><td>Scouting the team's roster.</td></tr>
    <tr><td><b>Rider</b><br><code>/profile/&lt;id&gt;</code></td><td>The rider page: power, vELO, race history, W’.</td></tr>
  </table>
</div>
<div class="panel site">
  <h3>Zwift <span>zwift.com, logged in; opens in a new tab</span></h3>
  <table>
    <tr><td><b>Event</b><br><code>/events/view/&lt;id&gt;</code></td><td>A finished race: its replay, every category on the same course in its own colour. An upcoming one: scouting the riders signed up.</td></tr>
    <tr><td><b>Activity</b><br><code>/activity/&lt;id&gt;</code></td><td>The replay of the race it's from.</td></tr>
  </table>
</div>
<div class="panel site">
  <h3>ZwiftPower <span>zwiftpower.com, logged in</span></h3>
  <table>
    <tr><td><b>Race</b><br><code>/events.php?zid=&lt;id&gt;</code></td><td>Its replay.</td></tr>
    <tr><td><b>Rider</b><br><code>/profile.php?z=&lt;id&gt;</code></td><td>The rider page, with their ZwiftPower results, rivals and ranking.</td></tr>
    <tr><td><b>From a replay</b><br>its <em>ZwiftPower</em> button</td><td>Click the bookmark in the tab it opens: the replay gets every rider's power profile, for W’ and CP.</td></tr>
  </table>
</div>

<h2>With an icon</h2>
<p>Browsers show no icon for a dragged bookmarklet. For one with the Wattson icon,
<a id="file" href="#" download="wattson-bookmark.html">download it as a bookmarks file</a> and import it:
Chrome/Edge <em>Bookmarks → Import bookmarks and settings → Bookmarks HTML file</em>, Firefox <em>Bookmarks → Manage bookmarks → Import and Backup → Import Bookmarks from HTML</em>.
It lands in an “Imported” folder; drag it to the bookmarks bar from there.</p>

<footer>The bookmark opens the viewer at <code id="viewer"></code>. It only fetches the pages the viewer needs, with your login, and nothing leaves your browser.</footer>
</main>
<script>
const SOURCE = ${scriptJson(source)};
const FIXED = ${scriptJson(fixedViewer)};
const viewer = FIXED || new URL('index.html', location.href).href;
document.getElementById('viewer').textContent = viewer;
document.getElementById('bm').href = 'javascript:' + encodeURIComponent(SOURCE.split('__VIEWER_URL__').join(viewer));
// On a phone: the code to paste as a bookmark's address; shown to select by hand where copying isn't allowed.
document.getElementById('copy').onclick = async () => {
  const code = document.getElementById('bm').href, box = document.getElementById('code'), said = document.getElementById('copied');
  try {
    await navigator.clipboard.writeText(code);
    said.textContent = 'Copied: now steps 1 and 2.';
  } catch {
    box.value = code;
    box.hidden = false;
    box.select();
    said.textContent = "Copying isn't allowed here: long-press the code below, Select all, Copy.";
  }
};
// Opened on a phone: its section first.
if (matchMedia('(pointer: coarse)').matches && !location.hash) document.getElementById('phone').scrollIntoView();
// Bookmarks file (Netscape format) with the icon as a PNG: browsers fetch no favicon for a
// javascript: bookmark, but take the ICON of an imported one.
const esc = (v) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const img = new Image();
img.onload = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  c.getContext('2d').drawImage(img, 0, 0, 32, 32);
  const file = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\\n<TITLE>Bookmarks</TITLE>\\n<H1>Bookmarks</H1>\\n<DL><p>\\n'
    + '<DT><A HREF="' + esc(document.getElementById('bm').href) + '" ICON="' + c.toDataURL('image/png') + '">Wattson</A>\\n</DL><p>\\n';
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

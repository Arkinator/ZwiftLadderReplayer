// Writes src/kernel/zwift/roads.json: every world's rideable roads as lines of [lat, lng], from
// ZwiftMap's road network (github.com/andipaetzold/zwiftmap, MIT, © Andi Pätzold), at a pinned
// commit. Bundled so the replay draws them without asking zwiftmap.com for anything.
// Run again to update: node scripts/zwiftmap-roads.mjs [commit]
import { writeFileSync } from 'node:fs';

const REPO = 'andipaetzold/zwiftmap';
const COMMIT = process.argv[2] ?? '03b02271399403cf095215bd6a1d7680a9dfb066';
const DIR = 'backend/src/shared/browser/roads/roads/';
/** Points closer than this to the line through their neighbours are dropped, m. */
const TOLERANCE_M = 1.5;

/** fetch, tried again a few times: GitHub drops the odd connection. */
async function get(url) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
      return r;
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((ok) => setTimeout(ok, 1000 * (i + 1)));
    }
  }
}

const tree = await (await get(`https://api.github.com/repos/${REPO}/git/trees/${COMMIT}?recursive=1`)).json();
const files = tree.tree.map((t) => t.path).filter((p) => p.startsWith(DIR) && /\/edges\/[^/]+\.ts$/.test(p));

/** Douglas–Peucker in local metres. */
function simplify(pts) {
  if (pts.length < 3) return pts;
  const kx = 111_320 * Math.cos((pts[0][0] * Math.PI) / 180), ky = 111_320;
  const xy = pts.map(([la, ln]) => [ln * kx, la * ky]);
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [x0, y0] = xy[a], [x1, y1] = xy[b];
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((x1 - x0) * (y0 - xy[i][1]) - (x0 - xy[i][0]) * (y1 - y0)) / len;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > TOLERANCE_M) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const worlds = {};
let before = 0, after = 0;
for (const f of files) {
  const world = f.slice(DIR.length).split('/')[0];
  const src = await (await get(`https://raw.githubusercontent.com/${REPO}/${COMMIT}/${f}`)).text();
  const pts = [...src.matchAll(/\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*(?:,\s*-?\d+(?:\.\d+)?\s*)?\]/g)].map((m) => [Number(m[1]), Number(m[2])]);
  if (pts.length < 2) continue;
  const line = simplify(pts);
  before += pts.length; after += line.length;
  // Flat [lat, lng, lat, lng, …] with six decimals (about 10 cm).
  (worlds[world] ??= []).push(line.flatMap(([la, ln]) => [Math.round(la * 1e6) / 1e6, Math.round(ln * 1e6) / 1e6]));
}
const out = { source: `ZwiftMap ${COMMIT.slice(0, 7)} (MIT, © Andi Pätzold)`, worlds };
writeFileSync(new URL('../src/kernel/zwift/roads.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`${files.length} roads in ${Object.keys(worlds).length} worlds, ${before} points → ${after}`);

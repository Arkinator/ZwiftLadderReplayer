// Writes src/kernel/zwift/roads.json: every world's rideable roads as lines of [lat, lng], from
// ZwiftMap's road network (github.com/andipaetzold/zwiftmap, MIT, © Andi Pätzold), at a pinned
// commit. Bundled so the replay draws them without asking zwiftmap.com for anything.
// Each world's index.ts builds the network: junction nodes, and edges from node to node through
// the points of an edges/*.ts file (or none: a straight link). The script runs those files as they
// are, types stripped by Node (22.13 or later), with a stand-in for ZwiftMap's Roads class, and takes every edge's
// full line, node to node, so roads meet at their junctions.
// Run again to update: node scripts/zwiftmap-roads.mjs [commit]
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { pathToFileURL } from 'node:url';

const REPO = 'andipaetzold/zwiftmap';
const COMMIT = process.argv[2] ?? '03b02271399403cf095215bd6a1d7680a9dfb066';
const ROOT = 'backend/src/shared/browser/roads/';
const DIR = `${ROOT}roads/`;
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
    const len = Math.hypot(x1 - x0, y1 - y0);
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      // From the chord; from its end point where the line comes back to where it started (a loop).
      const d = len > 1e-9 ? Math.abs((x1 - x0) * (y0 - xy[i][1]) - (x0 - xy[i][0]) * (y1 - y0)) / len : Math.hypot(xy[i][0] - x0, xy[i][1] - y0);
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > TOLERANCE_M) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const tree = await (await get(`https://api.github.com/repos/${REPO}/git/trees/${COMMIT}?recursive=1`)).json();
const files = tree.tree.map((t) => t.path).filter((p) => p.startsWith(DIR) && p.endsWith('.ts'));
const worldNames = [...new Set(files.map((p) => p.slice(DIR.length).split('/')[0]).filter((w) => files.includes(`${DIR}${w}/index.ts`)))];

// The world files as plain modules in a scratch folder (imports of "./x.js" find x.js there): types
// stripped by Node, and the imports of type definitions dropped (they only name types).
const tmp = mkdtempSync(join(tmpdir(), 'zwiftmap-'));
for (const f of files) {
  const src = await (await get(`https://raw.githubusercontent.com/${REPO}/${COMMIT}/${f}`)).text();
  const js = stripTypeScriptTypes(src.replace(/^import\s+(?:type\s+)?\{[^}]*\}\s+from\s+"[./]*types\.js";\s*$/gm, ''));
  const out = join(tmp, f.slice(ROOT.length)).replace(/\.ts$/, '.js');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, js);
}
// ZwiftMap's Roads, as far as building the network goes: an edge's line runs from its start node
// through its points to its end node (the original also snaps points and plans routes, with map libraries).
writeFileSync(join(tmp, 'roads', 'Roads.js'), `export class Roads {
  edges = [];
  createNode(position) { return { position }; }
  createEdge(from, to, stream) { const e = { from, to, stream: [from.position, ...stream, to.position] }; this.edges.push(e); return e; }
}
`);
writeFileSync(join(tmp, 'package.json'), '{"type":"module"}');

const worlds = {};
let before = 0, after = 0;
let edges = 0;
for (const world of worldNames) {
  const roads = (await import(pathToFileURL(join(tmp, 'roads', world, 'index.js')).href)).default;
  for (const e of roads.edges) {
    const pts = e.stream.map(([la, ln]) => [la, ln]);
    if (pts.length < 2) continue;
    const line = simplify(pts);
    before += pts.length; after += line.length; edges++;
    // Flat [lat, lng, lat, lng, …] with six decimals (about 10 cm).
    (worlds[world] ??= []).push(line.flatMap(([la, ln]) => [Math.round(la * 1e6) / 1e6, Math.round(ln * 1e6) / 1e6]));
  }
}
rmSync(tmp, { recursive: true, force: true });
const out = { source: `ZwiftMap ${COMMIT.slice(0, 7)} (MIT, © Andi Pätzold)`, worlds };
writeFileSync(new URL('../src/kernel/zwift/roads.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`${edges} roads in ${Object.keys(worlds).length} worlds, ${before} points → ${after}`);

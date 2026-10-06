// Writes src/kernel/zwift/worlds.json: every world's map image and where it sits, and every route
// with its sprints and KOMs, from zwift-data (github.com/andipaetzold/zwift-data, MIT). Bundled so
// the replay needs no request for them. Run again after updating zwift-data: node scripts/zwift-data-extract.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { routes, segments, worlds } from 'zwift-data';

const version = JSON.parse(readFileSync(new URL('../node_modules/zwift-data/package.json', import.meta.url), 'utf8')).version;
const used = new Set(routes.flatMap((r) => (r.segmentsOnRoute ?? []).map((s) => s.segment)));
const out = {
  source: `zwift-data ${version} (MIT)`,
  worlds: worlds.map(({ id, name, slug, bounds, imageUrl }) => ({ id, name, slug, bounds, imageUrl })),
  routes: routes.map((r) => ({
    id: r.id, name: r.name, world: r.world, distance: r.distance, leadInDistance: r.leadInDistance,
    ...(r.segmentsOnRoute?.length ? { segmentsOnRoute: r.segmentsOnRoute.map(({ from, to, segment }) => ({ from, to, segment })) } : {}),
  })),
  segments: segments.filter((s) => used.has(s.slug)).map(({ slug, name, type }) => ({ slug, name, type })),
};
writeFileSync(new URL('../src/kernel/zwift/worlds.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`${out.worlds.length} worlds, ${out.routes.length} routes, ${out.segments.length} segments from ${out.source}`);

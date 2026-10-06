// Writes src/kernel/zwift/watopia.json: Watopia's map placement and its routes and segments, from
// zwift-data (github.com/andipaetzold/zwift-data, MIT). Bundled so the replay needs no request
// for them. Run again after updating zwift-data: node scripts/watopia-extract.mjs
import { writeFileSync } from 'node:fs';
import { routes, segments, worlds } from 'zwift-data';

const world = worlds.find((w) => w.slug === 'watopia');
const own = routes.filter((r) => r.world === 'watopia');
const used = new Set(own.flatMap((r) => (r.segmentsOnRoute ?? []).map((s) => s.segment)));
const out = {
  source: 'zwift-data ' + JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../node_modules/zwift-data/package.json', import.meta.url), 'utf8')).version + ' (MIT)',
  world: { id: world.id, name: world.name, slug: world.slug, bounds: world.bounds, imageUrl: world.imageUrl },
  routes: own.map((r) => ({
    id: r.id, name: r.name, distance: r.distance, leadInDistance: r.leadInDistance,
    ...(r.segmentsOnRoute?.length ? { segmentsOnRoute: r.segmentsOnRoute.map(({ from, to, segment }) => ({ from, to, segment })) } : {}),
  })),
  segments: segments.filter((s) => used.has(s.slug)).map(({ slug, name, type }) => ({ slug, name, type })),
};
writeFileSync(new URL('../src/kernel/zwift/watopia.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`${out.routes.length} routes, ${out.segments.length} segments from ${out.source}`);

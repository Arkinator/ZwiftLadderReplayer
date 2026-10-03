#!/usr/bin/env node
// Writes dist/bookmarklet.html for a fixed viewer URL, e.g. a local preview server.
// Not needed for hosting: `npm run build` already writes an install page that targets the
// index.html next to it, wherever both are uploaded.
// Usage: npm run bookmarklet -- <viewer url>
import { mkdirSync, writeFileSync } from 'node:fs';
import { installPage } from './bookmarklet-page.mjs';

const viewer = process.argv[2];
let url;
try {
  url = new URL(viewer);
} catch {
  console.error('Usage: npm run bookmarklet -- <viewer url>   (e.g. http://localhost:4173/)');
  process.exit(1);
}
if (url.protocol !== 'http:' && url.protocol !== 'https:') {
  console.error('The viewer must be served over http(s); browsers block opening file:// from a web page.');
  process.exit(1);
}
mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
const out = new URL('../dist/bookmarklet.html', import.meta.url);
writeFileSync(out, installPage(url.href));
console.log(`Install page for viewer ${url.href}: ${out.pathname}`);

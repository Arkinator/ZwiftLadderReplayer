#!/usr/bin/env node
// Builds every viewer page into its own self-contained file in dist/: index.html (the start page the
// bookmarklet opens), replay.html, fixture.html, team.html, plus bookmarklet.html. One build per
// page, as Rolldown can't inline several inputs into single files at once.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { VIEWER_PAGES } from '../src/kernel/ladder/routes.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
for (const [i, page] of VIEWER_PAGES.entries()) {
  await build({
    root,
    logLevel: 'warn',
    build: { emptyOutDir: i === 0, rollupOptions: { input: resolve(root, page) } },
  });
  console.log(`dist/${page}`);
}

#!/usr/bin/env node
// Builds every viewer page into its own self-contained file in dist/: index.html (the start page the
// bookmarklet opens), replay.html, fixture.html, team.html, plus bookmarklet.html. One build per
// page, as Rolldown can't inline several inputs into single files at once.
import { writeFileSync } from 'node:fs';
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

// For Apache: browsers revalidate the pages on every load instead of guessing how long they stay
// fresh, so a deploy shows at once, also in the frame over the ladder tab, which a reload of that
// tab doesn't refetch. Unchanged pages cost a 304.
writeFileSync(resolve(root, 'dist/.htaccess'), `<IfModule mod_headers.c>
  <FilesMatch "\\.(html|json)$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>
`);
console.log('dist/.htaccess');

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { parseProfile } from './src/parse/profile';
// @ts-expect-error plain JS helper shared with the CLI
import { installPage } from './scripts/bookmarklet-page.mjs';

/** Saved rider profile pages picked up from the project root. */
const RIDER_FILE = /^rider.*\.html$/i;

/**
 * Dev-only helper: serves /riders.json, parsed fresh on each request from every rider*.html in the
 * project root. Profile data is personal, so it never goes into the built page; in the build the
 * endpoint doesn't exist and the app simply runs without profiles.
 */
function riderProfiles(): Plugin {
  return {
    name: 'rider-profiles',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/riders.json', (_req, res) => {
        const root = server.config.root;
        const profiles = [];
        const errors = [];
        for (const file of readdirSync(root).filter((f) => RIDER_FILE.test(f)).sort()) {
          try {
            profiles.push(parseProfile(readFileSync(resolve(root, file), 'utf8')));
          } catch (e) {
            errors.push({ file, error: e instanceof Error ? e.message : String(e) });
          }
        }
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ profiles, errors }));
      });
    },
  };
}

/**
 * Bookmarklet install page next to the viewer: emitted as dist/bookmarklet.html by the build and
 * served at /bookmarklet.html by the dev server. It targets the index.html beside it at runtime.
 */
function bookmarkletPage(): Plugin {
  return {
    name: 'bookmarklet-page',
    configureServer(server) {
      server.middlewares.use('/bookmarklet.html', (_req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(installPage());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'bookmarklet.html', source: installPage() });
    },
  };
}

// Builds dist/index.html (the whole viewer in one file) and dist/bookmarklet.html. Upload both to
// any folder of any web host; all links are relative.
export default defineConfig({
  base: './',
  plugins: [riderProfiles(), bookmarkletPage(), viteSingleFile()],
  test: {
    environment: 'node',
  },
});

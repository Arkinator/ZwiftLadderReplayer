import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { parseProfile } from './src/kernel/ladder/profile';
import { ladderPath, PAGE_SOURCE } from './src/kernel/ladder/routes';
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
 * Dev-only stand-in for the ladder tab: /dev-ladder/<path> serves the saved page for a ladder path
 * (/profile/<id>, /flybyfitfiles/<id>, /fixture/<id>, /teamView/<team name or id>) from the *.html files in the project root and
 * in DEV_LADDER_DIR, if set. 404 when there's no such page, like a replay that was never saved.
 * Open the viewer with ?dev-ladder=/fixture/<id> to start as if the bookmarklet was clicked there.
 */
function devLadder(): Plugin {
  const index = new Map<string, { mtime: number; paths: string[] }>();
  const pathsOf = (file: string): string[] => {
    const html = readFileSync(file, 'utf8');
    // Team pages carry their id and name in the page script; the site addresses them by name.
    const team = /\bTEAMID\s*=\s*(\d+)/.exec(html)?.[1];
    if (team && /\bLadder\.roster\s*=/.test(html)) {
      const name = /\bLadder\.thisteam\s*=\s*\{"id":\d+,"name":"((?:[^"\\]|\\.)*)"/.exec(html)?.[1];
      return [`/teamView/${team}`, ...(name ? [`/teamView/${JSON.parse(`"${name}"`)}`] : [])];
    }
    const one = pathOf(html);
    return one ? [one] : [];
  };
  const pathOf = (html: string): string | null => {
    const saved = new RegExp(`saved from url=\\(\\d+\\)\\S*?(${PAGE_SOURCE})`).exec(html.slice(0, 2000))?.[1];
    if (saved) return decodeURIComponent(saved);
    if (/_ptData/.test(html)) {
      try { return ladderPath.profile(parseProfile(html).id); } catch { return null; }
    }
    const fixture = /<meta property="og:url" content="[^"]*(\/fixture\/\d+)"/.exec(html)?.[1];
    return fixture ?? null;
  };
  return {
    name: 'dev-ladder',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/dev-ladder', (req, res) => {
        const want = decodeURIComponent((req.url ?? '').split('?')[0]);
        const dirs = [server.config.root, process.env.DEV_LADDER_DIR].filter((d): d is string => !!d);
        for (const dir of dirs) {
          for (const f of readdirSync(dir).filter((x) => x.endsWith('.html'))) {
            const file = resolve(dir, f);
            const mtime = statSync(file).mtimeMs;
            let hit = index.get(file);
            if (!hit || hit.mtime !== mtime) index.set(file, (hit = { mtime, paths: pathsOf(file) }));
            if (hit.paths.includes(want)) {
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              // A little latency, like the real site, so pacing and progress can be seen.
              setTimeout(() => res.end(readFileSync(file)), 150);
              return;
            }
          }
        }
        res.statusCode = 404;
        res.end('not saved');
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
  plugins: [riderProfiles(), devLadder(), bookmarkletPage(), viteSingleFile()],
  test: {
    environment: 'node',
  },
});

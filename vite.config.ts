import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';
import postcss, { type Rule } from 'postcss';
import { parseProfile } from './src/kernel/ladder/profile';
import { ladderPath, PAGE_SOURCE, VIEWER_PAGES } from './src/kernel/ladder/routes';
import { devZwiftFile, ZWIFT_API_PATH } from './src/kernel/zwift/routes';
import { COLOR_RE, lightValue } from './src/ui/kit/tone';
// @ts-expect-error plain JS helper shared with the CLI
import { bookmarkletId, installPage } from './scripts/bookmarklet-page.mjs';

/** "1a2b3c4 2026-10-09": the commit built (with "+" for uncommitted changes) and the day; "dev" without git. */
function buildId(): string {
  try {
    const hash = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const dirty = execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() ? '+' : '';
    return `${hash}${dirty} ${new Date().toISOString().slice(0, 10)}`;
  } catch {
    return 'dev';
  }
}
const BUILD = buildId();
const BOOKMARKLET = bookmarkletId() as string;

/** Saved rider profile pages picked up from the project root (not the rider.html viewer page). */
const isRiderFile = (f: string) => /^rider.*\.html$/i.test(f) && !VIEWER_PAGES.includes(f);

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
        for (const file of readdirSync(root).filter(isRiderFile).sort()) {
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
 * in DEV_LADDER_DIR, if set, and a route's /path/<id> from path-<id>.json there. 404 when there's no such page, like a replay that was never saved.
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
        // A route's data (JSON) is saved as path-<route id>.json.
        const route = /^\/path\/(\d+)$/.exec(want)?.[1];
        if (route) {
          const file = dirs.map((d) => resolve(d, `path-${route}.json`)).find((f) => existsSync(f));
          if (file) {
            res.setHeader('Content-Type', 'application/json');
            res.end(readFileSync(file));
            return;
          }
        }
        for (const dir of dirs) {
          for (const f of readdirSync(dir).filter((x) => x.endsWith('.html') && !VIEWER_PAGES.includes(x))) {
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
 * Dev-only stand-in for the zwift.com tab: /dev-zwift/<api path> serves a saved Zwift API answer
 * from zwift-saved/ in the project root, or DEV_ZWIFT_DIR if set, named by devZwiftFile. 404 when
 * it isn't saved. Open the replay with ?dev-zwift=/events/view/<id>[/<category id>].
 */
function devZwift(): Plugin {
  return {
    name: 'dev-zwift',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/dev-zwift', (req, res) => {
        const want = req.url ?? '';
        const file = resolve(process.env.DEV_ZWIFT_DIR ?? resolve(server.config.root, 'zwift-saved'), devZwiftFile(want));
        let body: Buffer | null = null;
        try {
          if (ZWIFT_API_PATH.test(want)) body = readFileSync(file);
        } catch {
          body = null;
        }
        if (!body) {
          res.statusCode = 404;
          res.end('not saved');
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        setTimeout(() => res.end(body), 60);
      });
    },
  };
}

/**
 * Bookmarklet install page next to the viewer: emitted as dist/bookmarklet.html with the start page
 * and served at /bookmarklet.html by the dev server. It targets the index.html beside it at runtime.
 */
function bookmarkletPage(): Plugin {
  let withStartPage = false;
  return {
    name: 'bookmarklet-page',
    configResolved(config) {
      const input = config.build.rollupOptions.input;
      withStartPage = !input || (typeof input === 'string' && basename(input) === 'index.html');
    },
    configureServer(server) {
      server.middlewares.use('/bookmarklet.html', (_req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(installPage());
      });
    },
    generateBundle() {
      if (!withStartPage) return;
      this.emitFile({ type: 'asset', fileName: 'bookmarklet.html', source: installPage() });
      // What was built, for the deploy script (a new bookmarklet means everyone has to reinstall it) and for anyone asking.
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD, bookmarklet: BOOKMARKLET }) + '\n' });
    },
  };
}

/**
 * The light theme (src/ui/kit/settings.ts): after each stylesheet rule with colours in it, the same
 * rule for html[data-theme=light] with those colours light (src/ui/kit/tone.ts), at the same
 * specificity (:where), so the cascade is the dark one's. Left out: rules the planner has its own
 * light palette for (pl-light, its --pl- tokens) and keyframes.
 */
function lightTheme(): Plugin {
  const L = ':where([data-theme="light"])';
  const scoped = (sel: string) => (/^(:root|html)\b/.test(sel) ? sel.replace(/^(:root|html)/, `$1${L}`) : `${L} ${sel}`);
  const hasColor = (v: string) => { COLOR_RE.lastIndex = 0; return COLOR_RE.test(v); };
  return {
    name: 'light-theme',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/ui/kit/styles.css')) return null;
      const root = postcss.parse(code, { from: id });
      const rules: Rule[] = [];
      root.walkRules((rule: Rule) => { rules.push(rule); });
      for (const rule of rules) {
        if (rule.selector.includes('pl-light') || rule.parent?.type === 'atrule' && /keyframes$/.test((rule.parent as { name: string }).name)) continue;
        const light = rule.clone({ nodes: [] });
        rule.each((n) => {
          if (n.type !== 'decl' || n.prop.startsWith('--pl-') || !hasColor(n.value)) return;
          light.append(n.clone({ value: lightValue(n.value, /^(box-shadow|filter)$/.test(n.prop)) }));
        });
        if (!light.nodes.length) continue;
        light.selectors = rule.selectors.map(scoped);
        rule.after(light);
      }
      return { code: root.toString(), map: null };
    },
  };
}

// Builds one viewer page into one self-contained file in dist/; scripts/build.mjs runs it for each
// page (Rolldown can't inline several inputs at once), and the start page brings
// dist/bookmarklet.html along. Upload dist/ to any folder of any web host; all links are relative.
export default defineConfig({
  base: './',
  // The build and the bookmarklet it expects (src/kernel/version.ts).
  define: { __BUILD__: JSON.stringify(BUILD), __BOOKMARKLET_ID__: JSON.stringify(BOOKMARKLET) },
  plugins: [lightTheme(), riderProfiles(), devLadder(), devZwift(), bookmarkletPage(), viteSingleFile()],
  test: {
    environment: 'node',
  },
});

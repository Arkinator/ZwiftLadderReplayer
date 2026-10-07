import { log } from '../kernel/debug';
import { kindOf, PAGE_PATH } from '../kernel/ladder/routes';
import { NotFoundError, replayTtl, TTL, type Pages } from '../kernel/pages/pages';

// A viewer page fetches for the viewer pages it opened (a rider page from a replay or a scouting
// card), the way the bookmarklet's tab does for it: same messages, same paths, from this site only.
// So the rider page reaches the ladder tab (or the zwift.com tab) through the page it came from.

/** How long a ladder page fetched for another tab is kept. */
function ladderTtl(path: string): number | ((html: string) => number) {
  const kind = kindOf(path);
  return /^\/result\//.test(path) ? TTL.result : kind === 'replay' ? replayTtl : kind === 'profile' ? TTL.profile : 0;
}

/**
 * Answers fetch requests from this site's other tabs with `pages`, for the paths `allowed` (the
 * ladder's by default; zwift.com's API from a Zwift scouting page). Returns the function that stops it.
 */
export function serveTabs(pages: Pages, allowed: RegExp = PAGE_PATH, ttlOf: (path: string) => number | ((html: string) => number) = ladderTtl): () => void {
  const onMessage = (e: MessageEvent) => {
    const d = e.data as { type?: string; id?: unknown; path?: unknown } | null;
    if (e.origin !== location.origin || !e.source || e.source === window || d?.type !== 'zra-fetch') return;
    const { id, path } = d;
    if (typeof id !== 'number' || typeof path !== 'string') return;
    const to = e.source as Window;
    const answer = (m: object) => to.postMessage({ type: 'zra-page', id, ...m }, location.origin);
    if (!allowed.test(path)) { answer({ error: `${path} can't be fetched from here` }); return; }
    log(`fetching ${path} for another tab`);
    pages.get(path, ttlOf(path)).then(
      ({ html }) => answer({ html }),
      (err: unknown) => answer({ error: err instanceof NotFoundError ? `${path}: HTTP 404` : err instanceof Error ? err.message : String(err) }),
    );
  };
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}

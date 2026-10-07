import { log } from '../kernel/debug';
import { kindOf, PAGE_PATH } from '../kernel/ladder/routes';
import { NotFoundError, replayTtl, TTL, type Pages } from '../kernel/pages/pages';

// A viewer page fetches for the viewer pages it opened (a rider page from a replay or a scouting
// card), the way the bookmarklet's tab does for it: same messages, same paths, from this site only.
// So the rider page reaches the ladder tab through the page it came from.

/** Answers fetch requests from this site's other tabs with `pages`; returns the function that stops it. */
export function serveTabs(pages: Pages): () => void {
  const onMessage = (e: MessageEvent) => {
    const d = e.data as { type?: string; id?: unknown; path?: unknown } | null;
    if (e.origin !== location.origin || !e.source || e.source === window || d?.type !== 'zra-fetch') return;
    const { id, path } = d;
    if (typeof id !== 'number' || typeof path !== 'string' || !PAGE_PATH.test(path)) return;
    const to = e.source as Window;
    const kind = kindOf(path);
    log(`fetching ${path} for another tab`);
    pages.get(path, /^\/result\//.test(path) ? TTL.result : kind === 'replay' ? replayTtl : kind === 'profile' ? TTL.profile : 0).then(
      ({ html }) => to.postMessage({ type: 'zra-page', id, html }, location.origin),
      (err: unknown) => to.postMessage({ type: 'zra-page', id, error: err instanceof NotFoundError ? `${path}: HTTP 404` : err instanceof Error ? err.message : String(err) }, location.origin),
    );
  };
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}

// Race Replay bookmarklet. Runs on a ladder.cycleracing.club race replay, fixture or team page while
// you're logged in: opens the viewer and then fetches ladder pages for it (same origin, your
// cookies), so the viewer can use its own cache and only ask for what it doesn't have yet.
// It only fetches rider profiles, replays, fixtures and team pages, a few at a time, and only for
// the viewer window it opened. Nothing leaves your browser.
// Built into a javascript: URL by scripts/bookmarklet.mjs, which fills in the viewer URL.
(() => {
  const VIEWER = '__VIEWER_URL__';
  const LADDER = 'https://ladder.cycleracing.club';
  const READY_TIMEOUT_MS = 30000;
  // Team pages go by the team's name (/teamView/SRT%20Surfers): one path segment, percent-encoded.
  const PAGE = /^\/(?:(?:profile|flybyfitfiles|fixture)\/\d+|teamView\/[^/?#\s]+)$/;
  const START = /^\/(?:(?:flybyfitfiles|fixture)\/\d+|teamView\/[^/?#\s]+)$/;
  const PARALLEL = 2;
  const GAP_MS = 250;
  const fail = (msg) => alert('Race Replay: ' + msg);

  const page = location.pathname.replace(/\/+$/, '');
  if (location.origin !== LADDER || !START.test(page)) {
    fail('open a race replay (…/flybyfitfiles/<id>), a fixture (…/fixture/<id>) or a team (…/teamView/<team name>) on ladder.cycleracing.club first.');
    return;
  }

  // Open the viewer right away: pop-up blockers only allow it during the click.
  const viewerOrigin = new URL(VIEWER).origin;
  const viewer = window.open(VIEWER + (VIEWER.includes('?') ? '&' : '?') + 'source=ladder', '_blank');
  if (!viewer) {
    fail('the viewer window was blocked. Allow pop-ups for this site and try again.');
    return;
  }

  // Fetch queue: at most PARALLEL requests, GAP_MS apart, whatever the viewer asks for.
  const queue = [];
  let active = 0, lastStart = 0, timer = null;
  const pump = () => {
    timer = null;
    while (active < PARALLEL && queue.length) {
      const wait = lastStart + GAP_MS - Date.now();
      if (wait > 0) { timer = timer || setTimeout(pump, wait); return; }
      const job = queue.shift();
      lastStart = Date.now();
      active++;
      fetch(job.path, { credentials: 'include' })
        .then((r) => { if (!r.ok) throw new Error(job.path + ': HTTP ' + r.status); return r.text(); })
        .then((html) => ({ html }), (err) => ({ error: String((err && err.message) || err) }))
        .then((res) => {
          active--;
          if (!viewer.closed) viewer.postMessage(Object.assign({ type: 'zra-page', id: job.id }, res), viewerOrigin);
          pump();
        });
    }
  };

  let ready = false;
  const timeout = setTimeout(() => { if (!ready) fail('the viewer at ' + VIEWER + ' did not respond. Is it running?'); }, READY_TIMEOUT_MS);
  addEventListener('message', (e) => {
    if (e.origin !== viewerOrigin || e.source !== viewer || !e.data) return;
    const d = e.data;
    if (d.type === 'zra-ready') {
      // Also after the viewer reloads: it starts over from this page.
      ready = true;
      clearTimeout(timeout);
      viewer.postMessage({ type: 'zra-hello', version: 2, page }, viewerOrigin);
    } else if (d.type === 'zra-fetch' && typeof d.id === 'number' && typeof d.path === 'string' && PAGE.test(d.path)) {
      queue.push({ id: d.id, path: d.path });
      pump();
    } else if (d.type === 'zra-stop') {
      queue.length = 0;
    }
  });
})();

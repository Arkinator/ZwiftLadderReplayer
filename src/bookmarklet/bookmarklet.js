// Race Replay bookmarklet. Runs on a ladder.cycleracing.club race replay, fixture or team page, or on
// a zwift.com event or activity, while you're logged in: opens the viewer and then fetches for it
// (ladder pages with your cookies; Zwift's API with the login zwift.com put in its page), so the
// viewer can use its own cache and only ask for what it doesn't have yet.
// It only fetches the pages and API paths the viewer may ask for, a few at a time, and only for
// the viewer window it opened. Nothing leaves your browser.
// Built into a javascript: URL by scripts/bookmarklet-page.mjs, which fills in the paths and the viewer URL.
(() => {
  const VIEWER = '__VIEWER_URL__';
  const LADDER = 'https://ladder.cycleracing.club';
  const ZWIFT = '__ZWIFT_ORIGIN__';
  const ZWIFT_API = '__ZWIFT_API__';
  const READY_TIMEOUT_MS = 30000;
  // Filled in from src/kernel/ladder/routes.ts and src/kernel/zwift/routes.ts: what the viewer may
  // ask for, and the pages it can start on.
  const PAGE = __PAGE_PATH__;
  const START = __START_PATH__;
  const ZWIFT_PATH = __ZWIFT_API_PATH__;
  const PARALLEL = 2;
  const GAP_MS = 250;
  const fail = (msg) => alert('Race Replay: ' + msg);

  let site = null, page = null, token = null;
  if (location.origin === LADDER) {
    site = 'ladder';
    page = location.pathname.replace(/\/+$/, '');
    if (!START.test(page)) page = null;
  } else if (location.origin === ZWIFT) {
    site = 'zwift';
    // /uk/events/view/<event>/<category>/1 → /events/view/<event>/<category>
    const ev = /\/events\/view\/(\d+)(?:\/(\d+))?/.exec(location.pathname);
    const act = /\/activit(?:y|ies)\/(\d+)/.exec(location.pathname);
    page = ev ? '/events/view/' + ev[1] + (ev[2] ? '/' + ev[2] : '') : act ? '/activity/' + act[1] : null;
    // zwift.com puts the logged-in user's API login in every page it serves.
    const z = window.ZPageData;
    token = (z && z.sessionTokens && z.sessionTokens.accessToken) || null;
    if (page && !token) {
      fail('log in on zwift.com first, then reload this page and click the bookmark again.');
      return;
    }
  }
  if (!page) {
    fail('open a race replay (…/flybyfitfiles/<id>), a fixture (…/fixture/<id>) or a team (…/teamView/<team name>) on ladder.cycleracing.club, or an event or activity on zwift.com, first.');
    return;
  }

  /** Seconds until the zwift.com login runs out; it lasts six hours from loading the page. */
  const tokenLeft = () => {
    try {
      const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return p.exp - Date.now() / 1000;
    } catch (e) {
      return Infinity;
    }
  };

  // Open the viewer right away: pop-up blockers only allow it during the click.
  const viewerOrigin = new URL(VIEWER).origin;
  const viewer = window.open(VIEWER + (VIEWER.includes('?') ? '&' : '?') + 'source=' + site, '_blank');
  if (!viewer) {
    fail('the viewer window was blocked. Allow pop-ups for this site and try again.');
    return;
  }

  const get = (path) => {
    if (site === 'ladder') return fetch(path, { credentials: 'include' });
    if (tokenLeft() < 30) return Promise.reject(new Error('the zwift.com login ran out: reload the zwift.com page and click the bookmark again'));
    return fetch(ZWIFT_API + path, { headers: { Accept: 'application/json', Source: 'zwift-web', Authorization: 'Bearer ' + token } });
  };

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
      get(job.path)
        .then((r) => { if (!r.ok) throw new Error(job.path + ': HTTP ' + r.status); return r.text(); })
        .then((html) => ({ html }), (err) => ({ error: String((err && err.message) || err) }))
        .then((res) => {
          active--;
          if (!viewer.closed) viewer.postMessage(Object.assign({ type: 'zra-page', id: job.id }, res), viewerOrigin);
          pump();
        });
    }
  };

  const allowed = site === 'ladder' ? PAGE : ZWIFT_PATH;
  let ready = false;
  const timeout = setTimeout(() => { if (!ready) fail('the viewer at ' + VIEWER + ' did not respond. Is it running?'); }, READY_TIMEOUT_MS);
  addEventListener('message', (e) => {
    if (e.origin !== viewerOrigin || e.source !== viewer || !e.data) return;
    const d = e.data;
    if (d.type === 'zra-ready') {
      // Also after the viewer reloads: it starts over from this page.
      ready = true;
      clearTimeout(timeout);
      viewer.postMessage({ type: 'zra-hello', version: 3, page }, viewerOrigin);
    } else if (d.type === 'zra-fetch' && typeof d.id === 'number' && typeof d.path === 'string' && allowed.test(d.path)) {
      queue.push({ id: d.id, path: d.path });
      pump();
    } else if (d.type === 'zra-stop') {
      queue.length = 0;
    }
  });
})();

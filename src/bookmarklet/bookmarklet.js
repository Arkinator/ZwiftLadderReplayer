// Race Replay bookmarklet. Runs on a ladder.cycleracing.club race replay page while you're logged
// in: fetches the replay and every rider's profile page (same origin, your cookies) and hands the
// raw HTML to the viewer window, which parses it like dropped files. Nothing leaves your browser.
// Built into a javascript: URL by scripts/bookmarklet.mjs, which fills in the viewer URL.
(() => {
  const VIEWER = '__VIEWER_URL__';
  const LADDER = 'https://ladder.cycleracing.club';
  const READY_TIMEOUT_MS = 30000;
  const fail = (msg) => alert('Race Replay: ' + msg);

  if (location.origin !== LADDER || !/^\/flybyfitfiles\/\d+/.test(location.pathname)) {
    fail('open a race replay on ladder.cycleracing.club (…/flybyfitfiles/<id>) first.');
    return;
  }

  // Open the viewer right away: pop-up blockers only allow it during the click.
  const viewerOrigin = new URL(VIEWER).origin;
  const viewer = window.open(VIEWER + (VIEWER.includes('?') ? '&' : '?') + 'source=ladder', '_blank');
  if (!viewer) {
    fail('the viewer window was blocked. Allow pop-ups for this site and try again.');
    return;
  }

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the viewer at ' + VIEWER + ' did not respond. Is it running?')), READY_TIMEOUT_MS);
    const onMessage = (e) => {
      if (e.origin !== viewerOrigin || e.source !== viewer || !e.data || e.data.type !== 'zra-ready') return;
      clearTimeout(timer);
      removeEventListener('message', onMessage);
      resolve();
    };
    addEventListener('message', onMessage);
  });

  const get = (url) =>
    fetch(url, { credentials: 'include' }).then((r) => {
      if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
      return r.text();
    });
  const teamIds = (html, side) => {
    const m = new RegExp('Ladder\\.' + side + '\\s*=\\s*(\\[[^\\]]*\\])').exec(html);
    return m ? JSON.parse(m[1]) : [];
  };

  // Progress for the viewer's loading bar; sent once the viewer is listening, then on every page.
  const progress = { type: 'zra-progress', done: 0, total: 1, label: 'race replay' };
  let listening = false;
  const report = (change) => {
    Object.assign(progress, change);
    if (listening) viewer.postMessage(progress, viewerOrigin);
  };
  ready.then(() => { listening = true; report({}); }, () => {});

  (async () => {
    try {
      const replay = await get(location.pathname);
      const ids = [...new Set([...teamIds(replay, 'home'), ...teamIds(replay, 'away')])];
      report({ done: 1, total: 1 + ids.length, label: 'rider profiles' });
      const profiles = await Promise.all(
        ids.map((id) =>
          get('/profile/' + id)
            .then((html) => ({ id, html }), (err) => ({ id, error: String(err && err.message || err) }))
            .then((p) => { report({ done: progress.done + 1 }); return p; }),
        ),
      );
      await ready;
      viewer.postMessage({ type: 'zra-load', replay, profiles }, viewerOrigin);
    } catch (err) {
      fail(err && err.message ? err.message : String(err));
    }
  })();
})();

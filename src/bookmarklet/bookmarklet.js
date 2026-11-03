// Wattson bookmarklet. Runs on a ladder.cycleracing.club race replay, fixture or team page, or on
// a zwift.com event or activity, while you're logged in: opens the viewer and then fetches for it
// (ladder pages with your cookies; Zwift's API with the login zwift.com put in its page), so the
// viewer can use its own cache and only ask for what it doesn't have yet. On zwiftpower.com it opens
// nothing: it serves the replay or scouting page that opened that tab (its ZwiftPower button), with the
// riders' power profiles and races, and shows there how far that page is.
// It only fetches the pages and API paths the viewer may ask for, a few at a time, and only for
// the viewer window it opened. Nothing leaves your browser.
// Built into a javascript: URL by scripts/bookmarklet-page.mjs, which fills in the paths and the viewer URL.
(() => {
  // Its version, by hand, and the fingerprint of this very source as built (scripts/bookmarklet-page.mjs):
  // the viewer compares the fingerprint with its own build's and asks for a reinstall when they differ.
  const VERSION = 9;
  const BUILD = '__BOOKMARKLET_ID__';
  const VIEWER = '__VIEWER_URL__';
  const LADDER = 'https://ladder.cycleracing.club';
  const ZWIFT = '__ZWIFT_ORIGIN__';
  const ZWIFT_API = '__ZWIFT_API__';
  const ZP = '__ZP_ORIGIN__';
  const READY_TIMEOUT_MS = 30000;
  // Filled in from src/kernel/ladder/, zwift/ and zwiftpower/routes.ts: what the viewer may
  // ask for, and the pages it can start on.
  const PAGE = __PAGE_PATH__;
  const START = __START_PATH__;
  const ZWIFT_PATH = __ZWIFT_API_PATH__;
  const ZP_PATH = __ZP_PATH__;
  const ZP_START = __ZP_START__;
  const PARALLEL = 2;
  const GAP_MS = 250;
  const fail = (msg) => alert('Wattson: ' + msg);

  let site = null, page = null, token = null;
  if (location.origin === ZP) {
    site = 'zwiftpower';
    // A rider's profile opens their rider page here, a race its replay; otherwise the replay that opened this tab is served.
    const q = new URLSearchParams(location.search);
    const z = /^\/profile\.php$/.test(location.pathname) && q.get('z'), zid = /^\/events\.php$/.test(location.pathname) && q.get('zid');
    page = z && /^\d+$/.test(z) ? '/profile.php?z=' + z : zid && /^\d+$/.test(zid) ? '/events.php?zid=' + zid : '/';
  } else if (location.origin === LADDER) {
    site = 'ladder';
    page = location.pathname.replace(/\/+$/, '');
    if (!START.test(page)) page = null;
  } else if (location.origin === ZWIFT) {
    site = 'zwift';
    // /uk/events/view/<event>/<category>/1 → /events/view/<event>/<category>
    // /uk/events/view/<event>[/<category>], also from a tagged list (/events/tag/<tag>/view/<event>).
    const ev = /\/events\/(?:[^/]+\/)*?view\/(\d+)(?:\/(\d+))?/.exec(location.pathname);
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
    fail('open a race replay (…/flybyfitfiles/<id>) or result (…/result/<id>), a fixture (…/fixture/<id>), a team (…/teamView/<team name>) or a rider (…/profile/<id>) on ladder.cycleracing.club, or an event or activity on zwift.com, first.');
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

  const viewerOrigin = new URL(VIEWER).origin;
  let viewer;
  // On ZwiftPower: serve the replay that opened this tab (its ZwiftPower button), or on a rider's profile open their rider page here.
  const serveOpener = site === 'zwiftpower' && !!window.opener && !window.opener.closed;
  if (serveOpener) {
    // The replay opened this tab; a message for any other page that might be the opener is dropped.
    viewer = window.opener;
  } else if (site === 'zwiftpower' && !ZP_START.test(page)) {
    fail('open a rider\'s profile (…/profile.php?z=<id>) or a race (…/events.php?zid=<id>) on ZwiftPower, or open ZwiftPower from the replay: its ZwiftPower button opens the race here; then click the bookmark in that tab.');
    return;
  } else if (site === 'ladder' || site === 'zwiftpower') {
    // The viewer takes over this tab, in a frame over the ladder (or ZwiftPower) page: this page stays underneath
    // with the login and fetches for it as long as the tab is open, whatever is opened from there.
    // Clicked again, it starts over in the same frame; reloading the tab brings the ladder page back.
    const url = VIEWER + (VIEWER.includes('?') ? '&' : '?') + 'source=' + site;
    if (window.__zraFrame) {
      window.__zraFrame.src = url;
      return;
    }
    const frame = document.createElement('iframe');
    frame.src = url;
    frame.title = 'Wattson';
    frame.allow = 'clipboard-read; clipboard-write; fullscreen';
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;margin:0;z-index:2147483647;background:#05080F';
    document.documentElement.style.overflow = 'hidden';
    document.body.appendChild(frame);
    window.__zraFrame = frame;
    viewer = frame.contentWindow;
  } else {
    // Open the viewer right away: pop-up blockers only allow it during the click.
    viewer = window.open(VIEWER + (VIEWER.includes('?') ? '&' : '?') + 'source=' + site, '_blank');
    if (!viewer) {
      fail('the viewer window was blocked. Allow pop-ups for this site and try again.');
      return;
    }
  }

  const get = (path) => {
    if (site !== 'zwift') return fetch(path, { credentials: 'include' });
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

  // The progress window on ZwiftPower: the viewer's words, a bar and the count (none for 0 of 0: waiting, or what went wrong).
  let box = null;
  const status = (d) => {
    if (!box) {
      box = document.createElement('div');
      box.style.cssText = 'position:fixed;top:24px;left:50%;transform:translateX(-50%);z-index:2147483647;width:min(420px,calc(100vw - 32px));box-sizing:border-box;padding:16px 18px;background:#0B1220;color:#E6EEF8;border:1px solid rgba(110,160,210,.3);border-top:2px solid #FC6719;border-radius:6px;box-shadow:0 12px 40px rgba(0,0,0,.45);font:13px/1.45 system-ui,sans-serif;text-align:left';
      box.innerHTML = '<div style="font:700 11px/1 system-ui,sans-serif;letter-spacing:.16em;color:#FC6719;margin-bottom:8px">WATTSON</div><div></div><div style="height:4px;margin:10px 0 6px;background:#1A2A42;border-radius:2px;overflow:hidden"><i style="display:block;height:100%;width:0;background:#FC6719;transition:width .2s"></i></div><div style="font:12px ui-monospace,monospace;color:#8EA0BA"></div>';
      document.body.appendChild(box);
    }
    const [, text, bar, count] = box.children;
    const total = Number(d.total) || 0, done = Math.min(Number(d.done) || 0, total);
    text.textContent = d.label;
    bar.style.display = total ? '' : 'none';
    bar.firstChild.style.width = (total ? (done / total) * 100 : 0) + '%';
    count.textContent = total > 1 ? done + ' / ' + total : '';
  };

  const allowed = site === 'ladder' ? PAGE : site === 'zwift' ? ZWIFT_PATH : ZP_PATH;
  // What this bookmarklet is and what it fetches for the viewer: the viewer refuses at once what it won't.
  const hello = () => ({ type: 'zra-hello', version: VERSION, build: BUILD, allowed: allowed.source, page });
  let ready = serveOpener;
  const timeout = ready ? null : setTimeout(() => { if (!ready) fail('the viewer at ' + VIEWER + ' did not respond. Is it running?'); }, READY_TIMEOUT_MS);
  addEventListener('message', (e) => {
    if (e.origin !== viewerOrigin || e.source !== viewer || !e.data) return;
    const d = e.data;
    if (d.type === 'zra-ready') {
      // Also after the viewer reloads: it starts over from this page.
      ready = true;
      clearTimeout(timeout);
      viewer.postMessage(hello(), viewerOrigin);
    } else if (d.type === 'zra-fetch' && typeof d.id === 'number' && typeof d.path === 'string' && allowed.test(d.path)) {
      queue.push({ id: d.id, path: d.path });
      pump();
    } else if (d.type === 'zra-status' && site === 'zwiftpower' && typeof d.label === 'string') {
      status(d);
    } else if (d.type === 'zra-stop') {
      queue.length = 0;
    }
  });
  // The replay is already waiting for this tab: a small window here shows how far it is, from its zra-status messages.
  if (serveOpener) {
    viewer.postMessage(hello(), viewerOrigin);
    status({ label: 'Connected to Wattson: reading their races…', done: 0, total: 0 });
  }
})();

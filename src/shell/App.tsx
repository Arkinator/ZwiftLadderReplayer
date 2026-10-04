import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceData } from '../kernel/model/types';
import { keepInput, log, logError, logProfile, logRace, stage, StageError } from '../kernel/debug';
import type { RiderProfile } from '../kernel/model/types';
import { withEnergy } from '../kernel/model/wbal';
import { analyzeRace, type Analysis } from '../kernel/analysis';
import { ladderVar } from '../kernel/ladder/extract';
import { FixtureParseError, isFixturePage, parseFixture, type Fixture } from '../kernel/ladder/fixture';
import { isTeamPage, parseTeam } from '../kernel/ladder/team';
import { attachProfiles, parseProfile } from '../kernel/ladder/profile';
import { parseReplay, ReplayParseError } from '../kernel/ladder/replay';
import { LADDER_ORIGIN, START_PATH } from '../kernel/ladder/routes';
import { devFetcher, LadderLink, type Fetcher } from '../kernel/pages/link';
import { PACE, Pages, replayTtl, TTL } from '../kernel/pages/pages';
import { Replay } from '../features/replay/Replay';
import { FileButton, Logo } from '../ui/kit/Chrome';
import { Scout, type WatchRequest } from '../features/scout/Scout';
import { TooltipLayer } from '../ui/kit/Info';

const TOAST_MS = 5000;

/** Sent by the bookmarklet (version 2 on): the ladder page it was clicked on; it then fetches pages on request. */
interface LadderHello {
  type: 'zra-hello';
  version: number;
  page: string;
}

function isLadderHello(d: unknown): d is LadderHello {
  const p = d as LadderHello | null;
  return !!p && p.type === 'zra-hello' && typeof p.page === 'string' && START_PATH.test(p.page);
}

/** Sent by bookmarklets from before version 2: the replay and every profile in one message. */
interface LadderPayload {
  type: 'zra-load';
  replay: string;
  profiles: { id: number; html?: string; error?: string }[];
}

interface LadderProgress {
  type: 'zra-progress';
  done: number;
  total: number;
  label: string;
}

function isLadderProgress(d: unknown): d is LadderProgress {
  const p = d as LadderProgress | null;
  return !!p && p.type === 'zra-progress' && Number.isFinite(p.done) && Number.isFinite(p.total) && p.total > 0 && typeof p.label === 'string';
}

/** What the loading bar shows: a step and how far along, 0–1 (null: no idea yet). */
export interface Progress {
  label: string;
  frac: number | null;
}

/** Share of the bar for fetching pages in the ladder tab; the rest is parsing and analysis here. */
const FETCH_SHARE = 0.8;

/** Lets the browser paint the progress bar before the next synchronous step. */
function paint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

function isLadderPayload(d: unknown): d is LadderPayload {
  const p = d as LadderPayload | null;
  return !!p && p.type === 'zra-load' && typeof p.replay === 'string' && Array.isArray(p.profiles) && p.profiles.every((x) => typeof x?.id === 'number');
}

export function App() {
  const [race, setRace] = useState<RaceData | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [toast, setToast] = useState('');
  const [dragging, setDragging] = useState(false);
  // Opened by the bookmarklet: data is on its way from the ladder tab.
  const [waiting, setWaiting] = useState(() => new URLSearchParams(location.search).get('source') === 'ladder' || !!devPage());
  const [progress, setProgress] = useState<Progress | null>(() => (waiting ? { label: 'Waiting for the ladder tab', frac: null } : null));
  // Opponent scouting: the fixture and the page source it fetches through; the replay view sits on top when watching.
  const [scout, setScout] = useState<{ fixture: Fixture; pages: Pages } | null>(null);
  const [view, setView] = useState<'replay' | 'scout'>('replay');
  const [start, setStart] = useState<{ t: number; rider: number; seq: number } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showToast = (msg: string) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(''), TOAST_MS);
  };

  /** Shows a loading step, then yields so the bar is painted before the work starts. */
  const step = async (label: string, frac: number | null) => {
    setProgress({ label, frac });
    await paint();
  };

  /** Parses a replay, attaches profiles and W' estimates, analyses it, and shows it. */
  const show = async (replayHtml: string, profiles: RiderProfile[], skipped: number, quiet = false) => {
    await step('Reading the race', 0.84);
    const parsed = stage('parse replay', () => parseReplay(replayHtml));
    const withProfiles = stage('attach profiles', () => attachProfiles(parsed.riders, profiles, parsed.date));
    await step("Estimating W'", 0.9);
    const riders = stage("estimate W'", () => withEnergy(withProfiles, parsed.date));
    const matched = riders.filter((r) => r.profile).length;
    const unmatched = profiles.filter((p) => !riders.some((r) => r.id === p.id));
    if (unmatched.length) log(`profiles not in this race: ${unmatched.map((p) => p.id).join(', ')}`);
    const full = { ...parsed, riders };
    logRace(full);
    // The replay still works if the analysis fails; it just has no analysis panel.
    let an: Analysis | null = null;
    await step('Analysing tactics', 0.95);
    try {
      an = stage('analyse', () => analyzeRace(full));
      log(`analysis v${an.version}: ${an.events.length} events, ${an.interpretations.length} interpretations`);
    } catch (e) {
      logError('analysis', e);
    }
    setProgress({ label: 'Done', frac: 1 });
    setAnalysis(an);
    setRace(full);
    setView('replay');
    setWaiting(false);
    setTimeout(() => setProgress(null), 400);
    const note = profiles.length || skipped ? ` · ${matched} of ${riders.length} rider profiles` : '';
    if (!quiet) showToast(`Loaded ${parsed.teams.home.name} vs ${parsed.teams.away.name}${note}`);
  };

  const fail = (what: string, e: unknown) => {
    setWaiting(false);
    setProgress(null);
    logError(what, e);
    const cause = e instanceof StageError ? e.cause : e;
    showToast(cause instanceof ReplayParseError || cause instanceof FixtureParseError ? cause.message : `Could not read ${what}: ${e instanceof Error ? e.message : String(e)} (details in the console)`);
  };

  /** Opens the scouting view for a fixture or team page. */
  const openFixture = (html: string, pages: Pages) => {
    const fixture = isTeamPage(html) ? stage('parse team', () => parseTeam(html)) : stage('parse fixture', () => parseFixture(html));
    log(`${fixture.kind} ${fixture.id}: ${fixture.riders.length} riders`);
    setScout({ fixture, pages });
    setStart(null);
    setView('scout');
    setWaiting(false);
    setProgress(null);
  };

  const load = async (file: File) => {
    try {
      setProgress({ label: `Reading ${file.name}`, frac: 0.1 });
      const html = await file.text();
      log(`file ${file.name}: ${html.length} chars`);
      if (isFixturePage(html) || isTeamPage(html)) {
        // Scouting fetches every rider's races: that needs the ladder tab (or, in dev, the saved pages).
        if (!import.meta.env.DEV) throw new Error('scouting needs the bookmarklet: click it on the fixture or team page on ladder.cycleracing.club');
        openFixture(html, new Pages(devFetcher, PACE.normal));
        return;
      }
      const profiles = await fetchProfiles();
      keepInput({ source: `file ${file.name}`, replay: html, profiles: [] });
      setStart(null);
      await show(html, profiles, 0);
    } catch (e) {
      fail(file.name, e);
    }
  };

  /** Loads the page the bookmarklet was clicked on, fetching through it and this browser's cache. */
  const fromLadder = async (source: Fetcher, page: string) => {
    const pages = new Pages(source, PACE.normal);
    try {
      if (page.startsWith('/fixture/') || page.startsWith('/teamView/')) {
        await step(page.startsWith('/fixture/') ? 'Fetching the fixture' : 'Fetching the team', null);
        openFixture((await pages.get(page, TTL.fixture)).html, pages);
        return;
      }
      await step('Fetching the race replay', 0.05);
      const replay = (await pages.get(page, replayTtl)).html;
      const ids = [...new Set([...(ladderVar<number[]>(replay, 'home') ?? []), ...(ladderVar<number[]>(replay, 'away') ?? [])])];
      let done = 0;
      const tick = () => setProgress({ label: `Fetching rider profiles · ${done} / ${ids.length}`, frac: 0.1 + (done / Math.max(1, ids.length)) * (FETCH_SHARE - 0.1) });
      tick();
      const raw = await Promise.all(ids.map((id) =>
        pages.get(`/profile/${id}`, TTL.profile)
          .then((g) => ({ id, html: g.html }), (err: unknown) => ({ id, error: err instanceof Error ? err.message : String(err) }))
          .finally(() => { done++; tick(); }),
      ));
      log(`ladder page ${page}: ${pages.fetched} pages fetched, the rest from the cache`);
      keepInput({ source: 'bookmarklet', replay, profiles: raw });
      await step('Reading rider profiles', FETCH_SHARE);
      const { profiles, skipped } = readProfiles(raw);
      setStart(null);
      await show(replay, profiles, skipped);
    } catch (e) {
      fail(page.startsWith('/fixture/') ? 'the fixture' : page.startsWith('/teamView/') ? 'the team' : 'the race from the ladder page', e);
    }
  };

  /** From a scouting card: the replay of that race (cached by then), at that moment. */
  const watch = async (w: WatchRequest) => {
    if (!scout) return;
    try {
      await step('Opening the race', 0.3);
      const { html } = await scout.pages.get(`/flybyfitfiles/${w.eventId}`, replayTtl);
      setStart({ t: w.t, rider: w.rider, seq: Date.now() });
      await show(html, w.profiles, 0, true);
    } catch (e) {
      fail('the race', e);
    }
  };

  // Data from the bookmarklet on the ladder page: say we're ready, then follow its lead.
  useEffect(() => {
    const onMessage = async (e: MessageEvent) => {
      if (e.origin !== LADDER_ORIGIN) return;
      if (isLadderHello(e.data)) {
        log(`ladder tab is on ${e.data.page} (bookmarklet v${e.data.version})`);
        void fromLadder(new LadderLink(e.source as Window), e.data.page);
        return;
      }
      if (isLadderProgress(e.data)) {
        const p = e.data;
        const done = Math.min(p.done, p.total);
        setProgress({ label: `Fetching ${p.label} · ${done} / ${p.total}`, frac: (done / p.total) * FETCH_SHARE });
        return;
      }
      if (!isLadderPayload(e.data)) {
        if ((e.data as { type?: string } | null)?.type !== 'zra-page') log('ignored a message from the ladder tab that is not race data:', e.data);
        return;
      }
      // An older bookmarklet: everything arrives in one message, without the cache.
      const data = e.data;
      log(`received from ladder tab: replay ${data.replay.length} chars, ${data.profiles.length} profiles (${data.profiles.filter((p) => p.html).length} fetched, ${data.profiles.filter((p) => !p.html).length} failed)`);
      keepInput({ source: 'bookmarklet', replay: data.replay, profiles: data.profiles });
      try {
        await step('Reading rider profiles', FETCH_SHARE);
        const { profiles, skipped } = readProfiles(data.profiles);
        await show(data.replay, profiles, skipped);
      } catch (err) {
        fail('the race from the ladder page', err);
      }
    };
    window.addEventListener('message', onMessage);
    const dev = devPage();
    if (dev) {
      log(`dev: loading ${dev} from the saved pages`);
      void fromLadder(devFetcher, dev);
    } else if (window.opener) {
      log('opened from another tab: asking the ladder tab for race data');
      window.opener.postMessage({ type: 'zra-ready' }, LADDER_ORIGIN);
    }
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Accept a dropped file anywhere on the page.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setDragging(true); } };
    const leave = (e: DragEvent) => { if (hasFiles(e) && --depth <= 0) { depth = 0; setDragging(false); } };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) void load(file);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const showReplay = !!race && (view === 'replay' || !scout);
  useEffect(() => {
    document.title = pageTitle(showReplay ? race : null, scout?.fixture ?? null);
  }, [showReplay, race, scout]);
  return (
    <div class="app">
      {scout && <Scout fixture={scout.fixture} pages={scout.pages} hidden={showReplay} onWatch={(w) => void watch(w)} onFile={load} />}
      {showReplay ? (
        <Replay
          key={`${race.eventId}:${start?.seq ?? 0}`}
          race={race}
          analysis={analysis}
          onFile={load}
          start={start ?? undefined}
          onBack={scout ? () => { setView('scout'); setStart(null); } : undefined}
        />
      ) : (
        !scout && <Landing onFile={load} waiting={waiting} progress={progress} />
      )}
      {(race || scout) && progress && <div class="progtop" role="progressbar" aria-label={progress.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((progress.frac ?? 0) * 100)}><i style={{ width: `${(progress.frac ?? 0) * 100}%` }} /></div>}
      {toast && <div class="toast" role="status">{toast}</div>}
      {dragging && <div class="dropzone"><span>DROP RACE HTML</span></div>}
      <TooltipLayer />
    </div>
  );
}

/** Profiles from raw pages; the ones that fail are counted and skipped. */
function readProfiles(raw: { id: number; html?: string; error?: string }[]): { profiles: RiderProfile[]; skipped: number } {
  const profiles: RiderProfile[] = [];
  let skipped = 0;
  for (const p of raw) {
    try {
      if (typeof p.html !== 'string') throw new Error(p.error ?? 'no page');
      const profile = parseProfile(p.html, p.id);
      logProfile(profile);
      profiles.push(profile);
    } catch (err) {
      skipped++;
      console.warn('[race-replay]', `skipped profile ${p.id}:`, err);
    }
  }
  return { profiles, skipped };
}

/** The tab title for what's on screen: the replay's teams, the scouted fixture or team, or the app. */
export function pageTitle(race: RaceData | null, fixture: Fixture | null): string {
  const app = 'Race Replay';
  const vs = (t: Record<'home' | 'away', { name: string }>) => `${t.home.name || 'Home'} vs ${t.away.name || 'Away'}`;
  if (race) return `${vs(race.teams)} · ${app}`;
  if (fixture) return `Scouting ${fixture.kind === 'team' ? fixture.teams.home.name || 'team' : vs(fixture.teams)} · ${app}`;
  return app;
}

/** Dev only: ?dev-ladder=/fixture/<id> (or a replay path) loads from the saved pages as if the bookmarklet sent it. */
function devPage(): string | null {
  if (!import.meta.env.DEV) return null;
  let p = new URLSearchParams(location.search).get('dev-ladder');
  // The query string arrives decoded; team names go back to their encoded path form.
  const team = p && /^\/teamView\/(.+)$/.exec(p)?.[1];
  if (team) p = `/teamView/${encodeURIComponent(team)}`;
  return p && START_PATH.test(p) ? p : null;
}

/** Rider profiles from the dev server's /riders.json helper; none in the built page. */
async function fetchProfiles(): Promise<RiderProfile[]> {
  if (!import.meta.env.DEV) return [];
  try {
    const res = await fetch('/riders.json');
    if (!res.ok) return [];
    const body = (await res.json()) as { profiles?: RiderProfile[]; errors?: { file: string; error: string }[] };
    for (const e of body.errors ?? []) console.warn('[race-replay]', `skipped ${e.file}: ${e.error}`);
    log(`dev helper: ${body.profiles?.length ?? 0} rider profiles from rider*.html`);
    return body.profiles ?? [];
  } catch {
    return [];
  }
}

function Landing({ onFile, waiting, progress }: { onFile(file: File): void; waiting: boolean; progress: Progress | null }) {
  return (
    <>
      <div class="backdrop" />
      <section class="panel landing" aria-label="Load a race">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Logo />
          <span class="lbl" style={{ color: '#3FD7FF' }}>Zwift ladder race</span>
        </div>
        <h1>RACE REPLAY</h1>
        {waiting || progress ? (
          <LoadingBar progress={progress ?? { label: 'Loading', frac: null }} />
        ) : (
          <>
            <p>Replays a club ladder race from its saved replay page: map, groups, gaps and the live team score.</p>
            <ol>
              <li>Open the race replay on <code>ladder.cycleracing.club</code> (<code>/flybyfitfiles/…</code>), a fixture (<code>/fixture/…</code>) or a team (<code>/teamView/…</code>) to scout the riders.</li>
              <li>Click the Race Replay bookmarklet, or save the page as HTML and drop the file here.</li>
            </ol>
            <p style={{ fontSize: '12px', color: '#8EA0BA' }}>Everything is read in your browser and never uploaded.</p>
            <FileButton onFile={onFile} label="Load race HTML" wide />
            <p style={{ fontSize: '13px', margin: '14px 0 0' }}><a href="bookmarklet.html">Install the bookmarklet</a></p>
          </>
        )}
      </section>
    </>
  );
}

function LoadingBar({ progress }: { progress: Progress }) {
  const pct = progress.frac === null ? null : Math.round(progress.frac * 100);
  return (
    <div class="loading">
      <div class="loadbar" role="progressbar" aria-label="Loading the race" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} aria-valuetext={progress.label}>
        <i class={pct === null ? 'indet' : ''} style={pct === null ? undefined : { width: `${pct}%` }} />
      </div>
      <div class="loadlbl" role="status">
        <span>{progress.label}…</span>
        {pct !== null && <span class="mono">{pct}%</span>}
      </div>
    </div>
  );
}

import type { ComponentChildren } from 'preact';
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { keepInput, log, logError, StageError } from '../kernel/debug';
import { FixtureParseError } from '../kernel/ladder/fixture';
import { ReplayParseError } from '../kernel/ladder/replay';
import type { PageKind } from '../kernel/ladder/routes';
import { kindOfPage } from '../kernel/ladder/sniff';
import { FileButton, Logo } from '../ui/kit/Chrome';
import { TooltipLayer } from '../ui/kit/Info';
import { useSettings } from '../ui/kit/settings';
import '../ui/kit/styles.css';
import { BOOKMARKLET_ID, BUILD } from '../kernel/version';
import { bookmarklet, expectsInput, handOver, localPages, waitForInput, type Input, type Progress } from './start';

// The frame every viewer page shares: it waits for the page's input (start.ts), shows the landing
// page until there is some, a loading bar while the feature reads it, and toasts for what went
// wrong. A file dropped anywhere is read here; one for another kind of page is handed over to it.

const TOAST_MS = 5000;

/**
 * The race is on another site this tab can't read: the user carries on there with one more click of
 * the bookmarklet. Shown as a step-2 panel instead of an error toast. A bookmarklet only runs when
 * clicked, and zwift.com refuses to be framed (frame-ancestors *.zwift.com), so this is as far as
 * the viewer can take them.
 */
export class HandoffError extends Error {
  constructor(
    /** The step: "This race's ride data is on zwift.com". */
    readonly title: string,
    /** Why, in a sentence. */
    readonly why: string,
    /** Where to carry on. */
    readonly href: string,
    /** The link's label: "Open the event on zwift.com". */
    readonly action: string,
    /** What else would work, if anything. */
    readonly alt?: string,
  ) {
    super(`${title}: ${why}`);
    this.name = 'HandoffError';
  }
}

/** What a page can ask of the frame around it. */
export interface PageUi {
  /** Shows a loading step, then yields so the bar is painted before the work starts. */
  step(label: string, frac: number | null): Promise<void>;
  /** Moves the loading bar along while waiting for something else, e.g. pages. */
  progress(label: string, frac: number | null): void;
  /** Hides the loading bar. */
  done(): void;
  toast(msg: string): void;
  /** Logs the error and tells the user, briefly. */
  fail(what: string, e: unknown): void;
  /** A file the user picked: shown here if it's this page's kind, else on its own page. */
  openFile(file: File): void;
}

/** One kind of viewer page. */
export interface Feature<T> {
  kind: PageKind;
  /** What it loads, for error messages: "the race", "the fixture". */
  noun: string;
  /** Reads the page's input into what the view shows. */
  load(input: Input, ui: PageUi): Promise<T>;
  view(data: T, ui: PageUi): ComponentChildren;
}

/** Mounts a viewer page; `feature` null is the start page, which hands everything on. */
export function mountPage<T>(feature: Feature<T> | null) {
  render(<Page feature={feature} />, document.getElementById('app')!);
}

/** Lets the browser paint the progress bar before the next synchronous step. */
function paint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

function Page<T>({ feature }: { feature: Feature<T> | null }) {
  // The menu's settings: the whole page is drawn again in the new colours.
  useSettings();
  const [data, setData] = useState<T | null>(null);
  const [toast, setToast] = useState('');
  const [dragging, setDragging] = useState(false);
  const [waiting, setWaiting] = useState(expectsInput);
  const [progress, setProgress] = useState<Progress | null>(() => (waiting ? { label: new URLSearchParams(location.search).get('source') === 'zwift' ? 'Waiting for the zwift.com tab' : 'Waiting for the ladder tab', frac: null } : null));
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hasData = useRef(false);
  // The bookmarklet this page was opened by, when it isn't the one this build makes.
  const [outdated, setOutdated] = useState<string | null>(null);
  // The race is to be fetched on another site: where to go next.
  const [handoff, setHandoff] = useState<HandoffError | null>(null);

  const ui: PageUi = {
    async step(label, frac) {
      setProgress({ label, frac });
      await paint();
    },
    progress(label, frac) {
      setProgress({ label, frac });
    },
    done() {
      setProgress(null);
    },
    toast(msg) {
      clearTimeout(toastTimer.current);
      setToast(msg);
      toastTimer.current = setTimeout(() => setToast(''), TOAST_MS);
    },
    fail(what, e) {
      setWaiting(false);
      setProgress(null);
      const cause = e instanceof StageError ? e.cause : e;
      if (cause instanceof HandoffError && !hasData.current) {
        log(`hand-off: ${cause.message} → ${cause.href}`);
        setHandoff(cause);
        return;
      }
      logError(what, e);
      ui.toast(cause instanceof ReplayParseError || cause instanceof FixtureParseError ? cause.message : `Could not read ${what}: ${e instanceof Error ? e.message : String(e)} (details in the console)`);
    },
    openFile(file) {
      void openFile(file);
    },
  };

  const show = async (input: Input) => {
    if (!feature) return;
    const b = bookmarklet;
    if (b && b.build !== BOOKMARKLET_ID && BOOKMARKLET_ID !== 'dev') {
      log(`bookmarklet ${b.build ?? `v${b.version}`} is not this build's (${BOOKMARKLET_ID})`);
      setOutdated(b.build ?? `version ${b.version}`);
    }
    try {
      const d = await feature.load(input, ui);
      hasData.current = true;
      setData(() => d);
      setWaiting(false);
      setProgress({ label: 'Done', frac: 1 });
      setTimeout(() => setProgress(null), 400);
    } catch (e) {
      ui.fail(input.from === 'parcel' ? input.parcel.source.replace(/^file /, '') : feature.noun, e);
    }
  };

  const openFile = async (file: File) => {
    try {
      setProgress({ label: `Reading ${file.name}`, frac: 0.1 });
      const html = await file.text();
      log(`file ${file.name}: ${html.length} chars`);
      const kind = kindOfPage(html);
      // Scouting fetches every rider's races: that needs the ladder tab (or, in dev, the saved pages).
      if (kind !== 'replay' && !import.meta.env.DEV) throw new Error('scouting needs the bookmarklet: click it on the fixture or team page on ladder.cycleracing.club');
      const parcel = { html, source: `file ${file.name}` };
      if (kind === feature?.kind) {
        keepInput({ source: parcel.source, replay: html, profiles: [] });
        await show({ from: 'parcel', parcel, pages: localPages() });
        return;
      }
      // Another kind of page: on its own page, in a new tab if there's something here to keep.
      if (!(await handOver(kind, parcel, hasData.current))) throw new Error('this browser could not hand the file to its page; open it from there');
      setProgress(null);
    } catch (e) {
      ui.fail(file.name, e);
    }
  };

  useEffect(() => {
    log(`Wattson ${BUILD}, bookmarklet ${BOOKMARKLET_ID}`);
    void waitForInput(feature?.kind ?? null).then((input) => {
      if (input) void show(input);
      else {
        setWaiting(false);
        setProgress(null);
      }
    });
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
      if (file) void openFile(file);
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

  useEffect(() => {
    if (data === null) document.title = 'Wattson';
  }, [data]);

  return (
    <div class="app">
      {feature && data !== null ? feature.view(data, ui) : handoff ? <Handoff h={handoff} /> : <Landing onFile={ui.openFile} waiting={waiting} progress={progress} />}
      {data !== null && progress && <div class="progtop" role="progressbar" aria-label={progress.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((progress.frac ?? 0) * 100)}><i style={{ width: `${(progress.frac ?? 0) * 100}%` }} /></div>}
      {toast && <div class="toast" role="status">{toast}</div>}
      {outdated && (
        <div class="outdated" role="status">
          <span>Your Wattson bookmark is older than this viewer, so some things won't load.</span>
          <a href="bookmarklet.html" target="_blank" rel="noopener">Reinstall it</a>
          <button class="minbtn" onClick={() => setOutdated(null)} aria-label="Dismiss">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      )}
      {dragging && <div class="dropzone"><span>DROP RACE HTML</span></div>}
      <TooltipLayer />
    </div>
  );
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
        <h1>WATTSON</h1>
        {waiting || progress ? (
          <LoadingBar progress={progress ?? { label: 'Loading', frac: null }} />
        ) : (
          <>
            <p>Replays a club ladder race from its saved replay page: map, groups, gaps and the live team score.</p>
            <ol>
              <li>Open the race replay on <code>ladder.cycleracing.club</code> (<code>/flybyfitfiles/…</code>), a fixture (<code>/fixture/…</code>) or a team (<code>/teamView/…</code>) to scout the riders.</li>
              <li>Click the Wattson bookmarklet, or save the page as HTML and drop the file here.</li>
            </ol>
            <p style={{ fontSize: '12px', color: '#8EA0BA' }}>Everything is read in your browser and never uploaded.</p>
            <FileButton onFile={onFile} label="Load race HTML" wide />
            <p style={{ fontSize: '13px', margin: '14px 0 0' }}><a href="bookmarklet.html">Install the bookmarklet</a></p>
            <p class="mono" style={{ fontSize: '10px', color: '#5F7290', margin: '10px 0 0' }} title={`Viewer build ${BUILD}; bookmarklet ${BOOKMARKLET_ID}`}>build {BUILD} · bookmarklet {BOOKMARKLET_ID}</p>
          </>
        )}
      </section>
    </>
  );
}

/** Step 2 of 2: carry on where the race can be read, with one more click of the bookmarklet there. */
function Handoff({ h }: { h: HandoffError }) {
  return (
    <>
      <div class="backdrop" />
      <section class="panel landing handoff" aria-labelledby="handoff-title">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Logo />
          <span class="lbl" style={{ color: '#3FD7FF' }}>Step 2 of 2</span>
        </div>
        <h1 id="handoff-title">{h.title}</h1>
        <p>{h.why}</p>
        <ol>
          <li>Open it there: the button below takes this tab along.</li>
          <li>Click the <b>Wattson</b> bookmark once more on that page. The replay opens in a new tab.</li>
        </ol>
        {/* _top: the viewer is framed over the ZwiftPower page; the whole tab moves on, not just the frame. */}
        <a class="btn handoff-go" href={h.href} target="_top" rel="noopener">
          {h.action}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </a>
        <p class="mono handoff-url">{h.href.replace(/^https:\/\/(www\.)?/, '')}</p>
        {h.alt && <p style={{ fontSize: '13px', margin: '14px 0 0' }}>{h.alt}</p>}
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

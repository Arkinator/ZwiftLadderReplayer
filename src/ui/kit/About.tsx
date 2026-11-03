import { useEffect } from 'preact/hooks';
import { savedLogin } from '../../kernel/share/gist';
import { Choice, Modal } from './Dialog';
import { TokenForm, Who } from './GitHub';
import { RUN_SCALES, setRunScale, setTheme, setZpExplain, useSettings, type RunScale, type Theme } from './settings';
import { BOOKMARKLET_ID, BUILD } from '../../kernel/version';

// What the logo opens, on every page: what Wattson is, how to get a race into it, the bookmarklet's
// install page, and this browser's settings (settings.ts): the colours, the simulations' runs, the
// ZwiftPower button's explanation and the GitHub token.

/** The simulations' usual runs (Planner.tsx UI_RUNS, Judge.tsx RUNS), for the menu's words. */
const PLAN_RUNS = 1000, JUDGE_RUNS = 200;

const SCALE_TEXT: Record<RunScale, string> = { 0.25: '¼×', 0.5: '½×', 1: '1×', 2: '2×', 4: '4×' };

export function AboutWindow({ onClose }: { onClose(): void }) {
  const { theme, runScale, zpExplain } = useSettings();
  const me = savedLogin();
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  return (
    <Modal title="Wattson" onClose={onClose} class="about-panel">
      <p>Replays Zwift ladder races from <code>ladder.cycleracing.club</code>: the map, the groups and gaps, the live team score, and who attacked, followed or got dropped.</p>
      <ol>
        <li>Install the Wattson bookmarklet: drag it to your bookmarks bar.</li>
        <li>Open a race replay (<code>/flybyfitfiles/…</code>) on the ladder site and click the bookmarklet. On a fixture or team page it scouts the riders and plans the race.</li>
      </ol>
      <p class="dim" style={{ fontSize: '12px' }}>Everything is read in your browser and never uploaded, unless you share a race.</p>
      <p style={{ margin: '14px 0 0', display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
        <a class="btn primary" href="bookmarklet.html" target="_blank" rel="noopener">Install the bookmarklet ↗</a>
        <a href="index.html" target="_blank" rel="noopener">Load another race ↗</a>
      </p>

      <h3 class="lbl about-h">Settings</h3>
      <p class="dim about-note">Kept in this browser, for every page.</p>
      <div class="about-set">
        <Choice<Theme> label="Colours" value={theme} options={[['dark', 'Dark'], ['light', 'Light']]} onPick={setTheme} />
        <Choice<RunScale> label="Simulation runs" value={runScale} options={RUN_SCALES.map((s) => [s, SCALE_TEXT[s]])} onPick={setRunScale} />
      </div>
      <p class="dim about-note">
        The race planner rides {Math.round(PLAN_RUNS * runScale).toLocaleString('en')} runs per plan, the replay's judge {Math.round(JUDGE_RUNS * runScale).toLocaleString('en')} from every moment.
        More: steadier numbers, slower.
      </p>
      <label class="hint about-check">
        <input type="checkbox" checked={zpExplain} onChange={(e) => setZpExplain((e.currentTarget as HTMLInputElement).checked)} />
        Explain the ZwiftPower button (scouting, replays) before it opens ZwiftPower
      </label>
      <div class="lbl about-sub">GitHub token</div>
      {me ? (
        <>
          <p class="hint" style={{ margin: '4px 0 0' }}>Saved: sharing races and scouting reports, notes, reviews and the move model are on.</p>
          <Who l={me} onLogout={() => {}} />
        </>
      ) : (
        <TokenForm why="Sharing, notes, reviews or the move model" onLogin={() => {}} />
      )}
      <p class="mono" style={{ fontSize: '10px', color: '#5F7290', margin: '14px 0 0' }}>build {BUILD} · bookmarklet {BOOKMARKLET_ID}</p>
    </Modal>
  );
}

import { useEffect } from 'preact/hooks';
import { Modal } from './Dialog';
import { BOOKMARKLET_ID, BUILD } from '../../kernel/version';

// What the logo opens, on every page: what Wattson is, how to get a race into it, and the bookmarklet's install page.

export function AboutWindow({ onClose }: { onClose(): void }) {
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
      <p class="mono" style={{ fontSize: '10px', color: '#5F7290', margin: '12px 0 0' }}>build {BUILD} · bookmarklet {BOOKMARKLET_ID}</p>
    </Modal>
  );
}

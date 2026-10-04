import { useEffect, useRef, useState } from 'preact/hooks';

/** The scouting report as Markdown, to copy into an AI chat or save. */
export function ExportDialog({ text, name, onClose }: { text: string; name: string; onClose(): void }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = area.current; if (el) { el.focus(); el.select(); el.scrollTop = 0; } }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      area.current?.select();
      setCopied(false);
    }
  };
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    a.download = `scouting-${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'report'}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div class="scout-modal" role="dialog" aria-modal="true" aria-labelledby="scout-export-title" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section class="panel scout-setup scout-export">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <h2 class="h2" id="scout-export-title">Export for an AI chat</h2>
          <button class="xbtn" onClick={onClose} aria-label="Close" title="Close (Esc)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <p class="scout-hint">
          Everything on this page as Markdown, with a short glossary of the metrics. Paste it into a chat and ask, for example, how to race them.
          It holds other riders' race data: share it only where you mean to.
        </p>
        <textarea ref={area} class="mono scout-export-text" readOnly value={text} aria-label="Scouting report, Markdown" spellcheck={false} />
        <div class="scout-export-bar">
          <button class="btn primary" onClick={() => void copy()}>Copy</button>
          <button class="btn" onClick={save}>Download .md</button>
          <span class="mono dim" role="status">
            {copied === true ? 'Copied.' : copied === false ? 'Copying was blocked: the text is selected, press Ctrl/⌘ + C.' : `${Math.round(text.length / 1000)}k characters`}
          </span>
        </div>
      </section>
    </div>
  );
}

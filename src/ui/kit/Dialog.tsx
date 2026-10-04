import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

// Dialog pieces the pages share: a modal with a title and close button, a row of options, and the
// box an export lands in, to copy or download.

let ids = 0;

/** A modal over the page; clicking beside it or the × closes it. Escape is up to the page. */
export function Modal({ title, onClose, class: extra = '', children }: { title: ComponentChildren; onClose?(): void; class?: string; children: ComponentChildren }) {
  const [id] = useState(() => `dlg-${++ids}`);
  return (
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby={id} onClick={onClose ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}>
      <section class={'panel modal-panel ' + extra}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <h2 class="h2" id={id}>{title}</h2>
          {onClose && (
            <button class="xbtn" onClick={onClose} aria-label="Close" title="Close (Esc)">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          )}
        </div>
        {children}
      </section>
    </div>
  );
}

/** One choice out of a few, as a segmented button row. */
export function Choice<T>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick(v: T): void }) {
  return (
    <div class="choice" role="group" aria-label={label}>
      <div class="lbl">{label}</div>
      <div class="seg">
        {options.map(([v, text]) => <button key={text} class={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onPick(v)}>{text}</button>)}
      </div>
    </div>
  );
}

/** Exported text, selected on arrival, with Copy and Download. */
export function TextExport({ text, fileName, label, focus = true }: { text: string; fileName: string; label: string; focus?: boolean }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = area.current; if (el && focus) { el.focus(); el.select(); el.scrollTop = 0; } }, []);
  useEffect(() => setCopied(null), [text]);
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
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <>
      <textarea ref={area} class="mono export-text" readOnly value={text} aria-label={label} spellcheck={false} />
      <div class="export-bar">
        <button class="btn primary" onClick={() => void copy()}>Copy</button>
        <button class="btn" onClick={save}>Download .md</button>
        <span class="mono dim" role="status">
          {copied === true ? 'Copied.' : copied === false ? 'Copying was blocked: the text is selected, press Ctrl/⌘ + C.' : `${Math.round(text.length / 1000)}k characters`}
        </span>
      </div>
    </>
  );
}

import { createPortal } from 'preact/compat';
import { useState } from 'preact/hooks';
import { AboutWindow } from './About';

// Bits of chrome every page shares: the logo and the file picker.

/** The logo, a button opening what Wattson is, the bookmarklet's install link and the settings; `onClick` where the page opens that itself (the replay, to pause). */
export function Logo({ onClick }: { onClick?(): void } = {}) {
  const [about, setAbout] = useState(false);
  return (
    <>
      <button type="button" class="logobtn" onClick={onClick ?? (() => setAbout(!about))} aria-label="Wattson: about and settings" title="About Wattson, and settings">
        <LogoMark />
      </button>
      {/* On the page's body: a header's blur would hold a fixed window inside the header. */}
      {about && createPortal(<AboutWindow onClose={() => setAbout(false)} />, document.body)}
    </>
  );
}

function LogoMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true" style={{ flex: '0 0 26px' }}>
      <path d="M13 1.5 23 7.25v11.5L13 24.5 3 18.75V7.25z" stroke="#FC6719" stroke-width="1.6" />
      <path d="M9 9.5h8l-8 7h8" stroke="#3FD7FF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

/** File picker styled as a button; `wide` fills its container (the landing page). */
export function FileButton({ onFile, label, wide = false }: { onFile(file: File): void; label: string; wide?: boolean }) {
  return (
    <label class="btn file" style={wide ? { marginTop: '14px', width: '100%', height: '44px' } : undefined}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 15v5h16v-5" /></svg>
      {label}
      <input
        type="file"
        accept=".html,.htm,text/html"
        onChange={(e) => {
          const input = e.currentTarget as HTMLInputElement;
          const file = input.files?.[0];
          if (file) onFile(file);
          input.value = '';
        }}
        aria-label="Load a saved race replay HTML file"
      />
    </label>
  );
}

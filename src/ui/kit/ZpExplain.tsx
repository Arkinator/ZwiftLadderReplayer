import { useState } from 'preact/hooks';
import { Modal } from './Dialog';

// What a ZwiftPower button (the scouting page's, the replay's) does, before it opens ZwiftPower.
// Switched off with its checkbox; back on in the logo's menu (settings.ts zpExplain).

/** `why`: what their ZwiftPower races are good for here; `kept`: what happens to them after. `off`: not explained again. */
export function ZpExplain({ why, kept, onGo, onClose }: { why: string; kept: string; onGo(off: boolean): void; onClose(): void }) {
  const [off, setOff] = useState(false);
  return (
    <Modal title="Their races on ZwiftPower" onClose={onClose} class="zp-panel">
      <p class="hint">{why}</p>
      <ol class="zp-steps">
        <li>ZwiftPower opens in a new tab.</li>
        <li>There, log in if you need to, then click the Wattson bookmark.</li>
        <li>Wattson reads each rider's races there, one at a time, showing how far it is in that tab, then closes it.</li>
      </ol>
      <p class="hint">{kept}</p>
      <label class="hint zp-off"><input type="checkbox" checked={off} onChange={(e) => setOff((e.currentTarget as HTMLInputElement).checked)} /> Don't explain this again (it can be turned back on in the menu behind the logo)</label>
      <div class="found-acts">
        <button class="btn primary" onClick={() => onGo(off)}>Go to ZwiftPower ↗</button>
        <button class="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

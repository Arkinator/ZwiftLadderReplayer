import { Modal, TextExport } from '../../ui/kit/Dialog';

/** The scouting report as Markdown, to copy into an AI chat or save. */
export function ExportDialog({ text, name, onClose }: { text: string; name: string; onClose(): void }) {
  const file = `scouting-${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'report'}.md`;
  return (
    <Modal title="Export for an AI chat" onClose={onClose} class="export-panel">
      <p class="hint">
        Everything on this page as Markdown, with a short glossary of the metrics. Paste it into a chat and ask, for example, how to race them.
        It holds other riders' race data: share it only where you mean to.
      </p>
      <TextExport text={text} fileName={file} label="Scouting report, Markdown" />
    </Modal>
  );
}

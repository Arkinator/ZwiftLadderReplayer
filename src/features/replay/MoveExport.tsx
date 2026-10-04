import { useMemo, useState } from 'preact/hooks';
import { computeFrame } from '../../kernel/model/frame';
import type { RaceData } from '../../kernel/model/types';
import { Choice, Modal, TextExport } from '../../ui/kit/Dialog';
import * as fmt from '../../ui/kit/format';
import { TEAM_COLOR } from '../../ui/kit/theme';
import { ACTION_STYLE, type Action } from './actions';
import { groupLabel } from './Card';
import { defaultMoveRiders, MOVE_DEFAULT_S, MOVE_DURATIONS, MOVE_STEPS, moveFileName, moveMarkdown, moveWindow, type MoveStep } from './move';

/** Longest window the custom field takes, s. */
const MAX_S = 3600;

/** "Export move": the last stretch up to where the replay is, for the chosen riders, as Markdown for an AI chat. */
export function MoveExport({ race, actions, t, tracked, onClose }: { race: RaceData; actions: Action[]; t: number; tracked: number; onClose(): void }) {
  const [durS, setDurS] = useState(MOVE_DEFAULT_S);
  const [custom, setCustom] = useState('');
  const [stepS, setStepS] = useState<MoveStep>(1);
  const defaults = useMemo(() => defaultMoveRiders(race, actions, tracked, t, durS), [durS]);
  const [picked, setPicked] = useState<number[] | null>(null);
  const riders = picked ?? defaults;
  const [t0, t1] = moveWindow(t, durS);

  // Riders by group where the replay is, so the one followed and the riders around them come first.
  const fr = useMemo(() => computeFrame(race, t1), [t1]);
  const trackedGroup = fr.rows.find((r) => r.rider.id === tracked)?.group ?? 0;
  const groups = [...fr.groups].sort((a, b) => Number(b.idx === trackedGroup) - Number(a.idx === trackedGroup) || a.idx - b.idx);
  const ref = riders.includes(tracked) ? tracked : riders[0];
  const ordered = [...riders].sort((a, b) => Number(b === ref) - Number(a === ref));

  const text = useMemo(() => (riders.length ? moveMarkdown(race, actions, { t1: t, durS, riders: ordered, stepS, ref }) : ''), [riders.join(','), durS, stepS]);
  const toggle = (id: number) => setPicked(riders.includes(id) ? riders.filter((x) => x !== id) : [...riders, id]);
  const pickDur = (s: number) => { setDurS(s); setCustom(''); setPicked(null); };

  return (
    <Modal title="Export move" onClose={onClose} class="export-panel move-export">
      <p class="hint">
        The <b class="mono">{fmt.clock(t1 - t0)}</b> up to where the replay is (<span class="mono">{fmt.clock(t0)} → {fmt.clock(t1)}</span>) as Markdown for an AI chat:
        each rider's weight, FTP and W′ estimate, what the analysis saw, the road's gradient, and their power in watts second by second.
        Ticked at first: the rider you follow and everyone in their group with an attack, follow, sprint or solo spell in the window.
      </p>

      <div class="scout-opts">
        <Choice label="Last" value={custom ? -1 : durS} options={MOVE_DURATIONS.map((s) => [s, fmt.clock(s)])} onPick={pickDur} />
        <label class="choice">
          <div class="lbl">Or seconds</div>
          <input
            class="mono move-secs"
            type="number"
            min={10}
            max={MAX_S}
            step={10}
            value={custom}
            placeholder={String(durS)}
            onInput={(e) => {
              const v = (e.currentTarget as HTMLInputElement).value;
              setCustom(v);
              const n = Math.round(Number(v));
              if (n >= 10 && n <= MAX_S) { setDurS(n); setPicked(null); }
            }}
            aria-label="Window length in seconds"
          />
        </label>
        <Choice label="Rows every" value={stepS} options={MOVE_STEPS.map((s) => [s, `${s} s`])} onPick={setStepS} />
      </div>

      <div class="move-riders">
        <div class="move-bar">
          <span class="lbl">Riders · {riders.length}</span>
          <button class="btn sm" onClick={() => setPicked(null)}>Defaults</button>
          <button class="btn sm" onClick={() => setPicked([...new Set([...riders, ...(fr.groups[trackedGroup]?.members.map((m) => m.rider.id) ?? [])])])}>Whole group</button>
          <button class="btn sm" onClick={() => setPicked([])}>None</button>
        </div>
        {groups.filter((g) => g.kind !== 'out').map((g) => (
          <fieldset key={g.idx} class="scout-col">
            <legend class="lbl">{groupLabel(g.kind)} {g.members.length}{g.idx === trackedGroup ? ' · yours' : ''}</legend>
            {g.members.map((m) => {
              const id = m.rider.id;
              const act = actions.find((a) => a.rider === id && a.t1 >= t0 && a.t0 <= t1);
              return (
                <label key={id} class="pick">
                  <input type="checkbox" checked={riders.includes(id)} onChange={() => toggle(id)} />
                  <span class="sw" style={{ background: TEAM_COLOR[m.rider.side] }} />
                  <span class="nm">{m.rider.name}</span>
                  {id === tracked && <span class="tag">following</span>}
                  {act && <span class="abadge" style={{ background: ACTION_STYLE[act.type].color }}>{ACTION_STYLE[act.type].short}</span>}
                  <span class="mono dim">{m.rider.weightKg ? `${m.rider.weightKg.toFixed(0)} kg` : '— kg'}</span>
                </label>
              );
            })}
          </fieldset>
        ))}
      </div>

      {riders.length ? (
        <TextExport text={text} fileName={moveFileName(race, t, durS)} label="Move export, Markdown" focus={false} />
      ) : (
        <p class="hint">Tick at least one rider.</p>
      )}
    </Modal>
  );
}

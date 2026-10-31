import { useEffect, useRef, useState } from 'preact/hooks';
import { bundledMoveModel } from '../../kernel/moves';
import type { RaceData } from '../../kernel/model/types';
import { addNote, savedLogin, type GistRef, type Note } from '../../kernel/share/gist';
import * as fmt from '../../ui/kit/format';
import { ACTION_STYLE, type Action, type ActionType } from './actions';
import { FORM_SHORT } from './moveActions';
import { TokenForm, Who, errText } from './Share';

// Review (TASK-19, first part): judge one of the move model's readings: right, wrong (and what it
// was), or unsure, with a note. Saved as a comment on the race's gist in Wattson's note format, so
// the notes show it and Ladder Buddy's ml/notes.py reads it: the free text, then a tail
//   #review model=<version> seg=<t0>-<t1> verdict=<right|wrong|unsure|no-move> tactic=<…> form=<…> read=<tactic>/<form>
// tactic and form are what it was (the model's own on right); read is what the model said.
// analysis.md ("Move model", Reviews) has the format.

export type Verdict = 'right' | 'wrong' | 'unsure' | 'no-move';

/** Keys for the tactics, when the reading was wrong; N: it wasn't a move. */
const TACTIC_KEYS: Record<string, string> = { escape: 'e', counter: 'c', follow: 'f', hold: 'h', bridge: 'b', chase: 'a', pull: 'p', joint: 'j', sprint: 's' };

export interface Review {
  model: string;
  t0: number;
  t1: number;
  verdict: Verdict;
  tactic: string | null;
  form: string | null;
  read: string | null;
}

/** The tail of a review note. */
export function reviewTail(r: Review): string {
  return `#review model=${r.model} seg=${r.t0}-${r.t1} verdict=${r.verdict} tactic=${r.tactic ?? 'none'} form=${r.form ?? 'none'}${r.read ? ` read=${r.read}` : ''}`;
}

/** A review in a note's text, if it has one. */
export function parseReview(text: string): Review | null {
  const m = /#review\s+(.*)$/m.exec(text);
  if (!m) return null;
  const kv = Object.fromEntries(m[1].trim().split(/\s+/).map((x) => x.split('=') as [string, string]));
  const seg = /^(\d+)-(\d+)$/.exec(kv.seg ?? '');
  if (!kv.model || !seg || !['right', 'wrong', 'unsure', 'no-move'].includes(kv.verdict)) return null;
  const v = (x: string | undefined) => (x && x !== 'none' ? x : null);
  return { model: kv.model, t0: Number(seg[1]), t1: Number(seg[2]), verdict: kv.verdict as Verdict, tactic: v(kv.tactic), form: v(kv.form), read: kv.read ?? null };
}

export function ReviewPanel({ race, move, wattson, gist, notes, right, onAdded, onReplay, onClose }: {
  race: RaceData;
  /** The move model's reading to judge. */
  move: Action;
  /** Wattson's actions, to show its reading of the same stretch. */
  wattson: Action[];
  /** Where reviews are kept; null when the race isn't shared. */
  gist: GistRef | null;
  notes: Note[];
  /** px from the right edge of the screen. */
  right: number;
  onAdded(n: Note): void;
  onReplay(): void;
  onClose(): void;
}) {
  const m = move.move!;
  const model = bundledMoveModel();
  const tactics = model.heads.tactic.classes.filter((c) => c !== 'none');
  const forms = model.heads.form.classes;
  const [me, setMe] = useState(savedLogin);
  // The verdict, and on wrong what it was; also in a ref, so keys pressed before the next render see it.
  const [pickState, setPick] = useState<{ verdict: Verdict | null; tactic: string | null; form: string | null }>({ verdict: null, tactic: null, form: null });
  const cur = useRef(pickState);
  const set = (next: Partial<typeof pickState>) => { cur.current = { ...cur.current, ...next }; setPick(cur.current); };
  const { verdict, tactic, form } = pickState;
  const setVerdict = (verdict: Verdict | null) => set({ verdict });
  const setTactic = (tactic: string | null) => set({ tactic });
  const setForm = (form: string | null) => set({ form });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  // A new move to judge starts over.
  useEffect(() => { set({ verdict: null, tactic: null, form: null }); setText(''); setErr(''); }, [move.id]);

  const rider = race.riders.find((r) => r.id === move.rider);
  const st = ACTION_STYLE[move.type];
  // Wattson's reading of the same stretch: its action of this rider that overlaps most.
  const overlap = (a: Action) => Math.min(a.t1, move.t1) - Math.max(a.t0, move.t0) + 1;
  const w = wattson.filter((a) => a.rider === move.rider && overlap(a) > 0).sort((a, b) => overlap(b) - overlap(a))[0] ?? null;
  const done = notes.map((n) => ({ n, r: parseReview(n.text) })).filter((x) => x.r && x.r.model === m.model && x.r.t0 === move.t0 && x.r.t1 === move.t1);
  const isReady = (v: typeof pickState) => v.verdict === 'right' || v.verdict === 'unsure' || v.verdict === 'no-move' || (v.verdict === 'wrong' && !!v.tactic && !!v.form);
  const ready = isReady(pickState);

  const save = async () => {
    const { verdict, tactic, form } = cur.current;
    if (!isReady(cur.current) || !gist || !me || busy) return;
    setBusy(true);
    setErr('');
    const r: Review = {
      model: m.model, t0: move.t0, t1: move.t1, verdict: verdict!,
      tactic: verdict === 'right' ? m.tactic : verdict === 'wrong' ? tactic : null,
      form: verdict === 'right' ? m.form : verdict === 'wrong' ? form : null,
      read: `${m.tactic}/${m.form}`,
    };
    try {
      const body = (text.trim() ? text.trim() + '\n' : '') + reviewTail(r);
      onAdded(await addNote(gist, me, { t: move.t0, rider: rider ? { id: rider.id, name: rider.name } : null, text: body }));
      onClose();
      return;
    } catch (x) {
      setErr(errText(x));
    }
    setBusy(false);
  };

  // 1 / 2 / 3: right, wrong, unsure; on wrong a letter for the tactic (N: no move), then 1–5 for the form; Enter saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) return;
      const k = e.key.toLowerCase();
      const { verdict, tactic, form } = cur.current;
      if (k === 'enter') { e.preventDefault(); void save(); return; }
      if (verdict === 'wrong' && !tactic) {
        if (k === 'n') { e.preventDefault(); setVerdict('no-move'); return; }
        const t = tactics.find((c) => TACTIC_KEYS[c] === k);
        if (t) { e.preventDefault(); setTactic(t); }
        return;
      }
      if (verdict === 'wrong' && tactic && !form && /^[1-9]$/.test(k)) {
        const f = forms[Number(k) - 1];
        if (f) { e.preventDefault(); setForm(f); }
        return;
      }
      if (k === '1' || k === '2' || k === '3') {
        e.preventDefault();
        set({ verdict: k === '1' ? 'right' : k === '2' ? 'wrong' : 'unsure', tactic: null, form: null });
      }
    };
    // Before the replay's keys, so a key used here (N: not a move) doesn't also open the notes.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const pct = (p: number) => `${Math.round(p * 100)} %`;
  const pick = (v: Verdict) => set({ verdict: v, tactic: null, form: null });
  return (
    <section class="panel review" style={{ right: `${right}px` }} aria-label="Review the move">
      <div class="an-head">
        <span class="lbl" style={{ color: '#fff' }}>Review</span>
        <span class="mono rv-model" title="The move model's version">{m.model}</span>
        <button class="xbtn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close" title="Close (Esc)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <div class="rv-move">
        <b>{rider?.name ?? move.rider}</b>
        <button class="linkbtn mono" onClick={onReplay} title="Play it again from just before">{fmt.clock(move.t0)}–{fmt.clock(move.t1)} ▸</button>
      </div>
      <div class="rv-reads">
        <div><span class="rv-src">Model</span><i class={`lg-${move.type}`} /> <b>{st.label}</b> {pct(m.tacticP)} · <b>{m.form}</b> {pct(m.formP)} <span class="dim">({m.src})</span></div>
        <div><span class="rv-src">Wattson</span>{w ? <><i class={`lg-${w.type}`} /> <b>{ACTION_STYLE[w.type].label}</b> <span class="mono dim">{fmt.clock(w.t0)}–{fmt.clock(w.t1)}</span></> : <span class="dim">nothing here</span>}</div>
      </div>
      {done.map(({ n, r }) => (
        <p key={n.id} class="hint rv-done">{n.author}: {r!.verdict}{r!.verdict === 'wrong' ? ` → ${r!.tactic} / ${r!.form}` : ''}</p>
      ))}

      <div class="seg rv-verdict" role="group" aria-label="Verdict">
        {([['right', '1 Right'], ['wrong', '2 Wrong'], ['unsure', '3 Unsure']] as [Verdict, string][]).map(([v, label]) => (
          <button key={v} class={verdict === v || (v === 'wrong' && verdict === 'no-move') ? 'on' : ''} aria-pressed={verdict === v} onClick={() => pick(v)}>{label}</button>
        ))}
      </div>
      {(verdict === 'wrong' || verdict === 'no-move') && (
        <>
          <div class="lbl rv-lbl">It was</div>
          <div class="rv-tags" role="group" aria-label="The tactic it was">
            {tactics.map((c) => (
              <button key={c} class={'an-chip' + (tactic === c ? ' on' : '')} aria-pressed={tactic === c} onClick={() => set({ verdict: 'wrong', tactic: c })}>
                {c in ACTION_STYLE && <i class={`lg-${c as ActionType}`} />}{c} <kbd>{TACTIC_KEYS[c]?.toUpperCase()}</kbd>
              </button>
            ))}
            <button class={'an-chip' + (verdict === 'no-move' ? ' on' : '')} aria-pressed={verdict === 'no-move'} onClick={() => set({ verdict: 'no-move', tactic: null, form: null })}>not a move <kbd>N</kbd></button>
          </div>
          {verdict === 'wrong' && tactic && (
            <div class="rv-tags" role="group" aria-label="The form it had">
              {forms.map((f, i) => (
                <button key={f} class={'an-chip' + (form === f ? ' on' : '')} aria-pressed={form === f} onClick={() => setForm(f)}>{FORM_SHORT[f] ?? ''} {f} <kbd>{i + 1}</kbd></button>
              ))}
            </div>
          )}
        </>
      )}
      <textarea ref={box} class="share-input note-input" rows={2} maxLength={2000} placeholder="Why (optional)" value={text}
        onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save(); }} aria-label="Why" />
      {!gist ? (
        <p class="hint">Reviews are kept as notes on the race's gist: share the race first.</p>
      ) : me ? (
        <div class="share-row">
          <span class="hint">{ready ? 'Enter saves' : verdict === 'wrong' ? (tactic ? 'Its form: 1–5' : 'What was it? A letter, or N') : '1 right · 2 wrong · 3 unsure'}</span>
          <button class="btn" disabled={!ready || busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save review'}</button>
        </div>
      ) : (
        <TokenForm why="Saving reviews" onLogin={setMe} />
      )}
      {err && <p class="hint share-err" role="alert">{err}</p>}
      {me && gist && <Who l={me} onLogout={() => setMe(null)} />}
    </section>
  );
}

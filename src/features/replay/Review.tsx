import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceData } from '../../kernel/model/types';
import { addNote, editNote, savedLogin, type GistRef, type Note } from '../../kernel/share/gist';
import * as fmt from '../../ui/kit/format';
import { ACTION_STYLE, type Action, type ActionType } from './actions';
import { TokenForm, Who, errText } from '../../ui/kit/GitHub';

// Review (TASK-19, first part): who read the move right, the model or Wattson, or neither (and then
// what it was, from the whole vocabulary), or unsure, with a note. Saved as a comment on the race's
// gist in Wattson's note format, so the notes show it and Ladder Buddy's ml/notes.py reads it: the
// free text, then a tail
//   #review model=<version> seg=<t0>-<t1> verdict=<right|wrong|unsure|no-move> tactic=<…> form=<…> read=<tactic>/<form> wattson=<reading|none> pick=<model|wattson|unsure|other> [start=<s>] [end=<s>]
// verdict is about the model's reading; tactic and form are what it was (none: not known or no move);
// read is what the model said, wattson what Wattson read, pick the row chosen; start and end, race
// seconds, where the move really started and ended, when that isn't the segment's (set with [ and ]);
// also, more tactics that are true of it too (an escape, aborted), and quality, how it went: both
// from the vocabulary, any number, comma-separated, only when given.
// analysis.md ("In the replay, and reviews") has the format.

export type Verdict = 'right' | 'wrong' | 'unsure' | 'no-move';
export type Pick = 'model' | 'wattson' | 'unsure' | 'other';

/**
 * Ladder Buddy's move vocabulary (ml/moves_vocab.json, v0): every tactic and form a note can name,
 * more than the model's classes. Keys for the tactics; N: not a move.
 */
const TACTICS: [string, string, string][] = [
  ['escape', 'e', 'an honest try to get clear of the group'],
  ['counter', 'c', 'goes when a move is caught or right on top of it'],
  ['follow', 'f', "answers someone else's move to stay with it"],
  ['hold', 'h', 'a hard spell inside the group just to keep up with the pace'],
  ['bridge', 'b', 'closes a gap to a rider or group ahead'],
  ['chase', 'a', 'dropped, and fighting back on'],
  ['pull', 'p', 'sets the pace on the front for the group'],
  ['joint', 'j', 'the group goes hard together where everyone expects it (a climb)'],
  ['sprint', 's', 'contests a sprint'],
  ['gap_control', 'g', 'rides to hold a gap where it is, no more'],
  ['disrupt', 'd', 'a move meant to make others spend, not to win: feint, stirring the pot, baiting a lead-out'],
  ['abort', 'o', 'starts a move and stops it on purpose'],
  ['give_up', 'u', 'stops contesting while still able to'],
];
const FORMS: [string, string][] = [
  ['steady', 'nothing that stands out: riding in, holding the wheel'],
  ['jump', 'sharp rise to well over CP within a few seconds, short'],
  ['push', 'gradual rise, sustained clearly above CP for tens of seconds'],
  ['tempo', 'sustained near or above CP, usually on the front, for half a minute or more'],
  ['sprint', 'all-out, short, at a banner or the finish'],
  ['ease', 'power drops right after an effort: letting up, stopping the move'],
  ['let_go', 'loses the wheel or the group without fighting it'],
];
/** The vocabulary's quality layer: how it went. */
const QUALITY: [string, string][] = [
  ['good_timing', 'the moment was right'],
  ['wasted', 'cost more than it gained'],
  ['half_hearted', 'started but not committed'],
  ['uneven', 'power all over the place for no tactical reason'],
  ['fast_reaction', 'answered within a second or two'],
  ['hard', 'hard (tempo, dig)'],
  ['moderate', 'less than hard'],
];

/** Wattson's readings as tactics (the vocabulary's own map, plus its sprint); being dropped is a form. */
const WATTSON_TACTIC: Partial<Record<ActionType, string>> = { attack: 'escape', counter: 'counter', follow: 'follow', hold: 'hold', chase: 'chase', group: 'joint', sprint: 'sprint' };
const words = (x: string) => x.replace(/_/g, ' ');

export interface Review {
  model: string;
  t0: number;
  t1: number;
  verdict: Verdict;
  tactic: string | null;
  form: string | null;
  read: string | null;
  /** Wattson's reading of the stretch ('none': nothing); the row picked. */
  wattson?: string;
  pick?: Pick;
  /** Where the move really started and ended, race s; only when marked. */
  start?: number;
  end?: number;
  /** More tactics true of it too, and quality tags; only when given. */
  also?: string[];
  quality?: string[];
}

/** The extra tags of a review: more tactics, and how it went. */
export interface Tags { also: string[]; quality: string[] }

/** The tail of a review note. */
export function reviewTail(r: Review): string {
  return `#review model=${r.model} seg=${r.t0}-${r.t1} verdict=${r.verdict} tactic=${r.tactic ?? 'none'} form=${r.form ?? 'none'}${r.read ? ` read=${r.read}` : ''}${r.wattson ? ` wattson=${r.wattson}` : ''}${r.pick ? ` pick=${r.pick}` : ''}${r.start !== undefined ? ` start=${r.start}` : ''}${r.end !== undefined ? ` end=${r.end}` : ''}${r.also?.length ? ` also=${r.also.join(',')}` : ''}${r.quality?.length ? ` quality=${r.quality.join(',')}` : ''}`;
}

/** A review in a note's text, if it has one. */
export function parseReview(text: string): Review | null {
  const m = /#review\s+(.*)$/m.exec(text);
  if (!m) return null;
  const kv = Object.fromEntries(m[1].trim().split(/\s+/).map((x) => x.split('=') as [string, string]));
  const seg = /^(\d+)-(\d+)$/.exec(kv.seg ?? '');
  if (!kv.model || !seg || !['right', 'wrong', 'unsure', 'no-move'].includes(kv.verdict)) return null;
  const v = (x: string | undefined) => (x && x !== 'none' ? x : null);
  return {
    model: kv.model, t0: Number(seg[1]), t1: Number(seg[2]), verdict: kv.verdict as Verdict, tactic: v(kv.tactic), form: v(kv.form), read: kv.read ?? null,
    ...(kv.wattson ? { wattson: kv.wattson } : {}), ...(['model', 'wattson', 'unsure', 'other'].includes(kv.pick) ? { pick: kv.pick as Pick } : {}),
    ...(/^\d+$/.test(kv.start ?? '') ? { start: Number(kv.start) } : {}), ...(/^\d+$/.test(kv.end ?? '') ? { end: Number(kv.end) } : {}),
    ...(kv.also ? { also: kv.also.split(',').filter(Boolean) } : {}), ...(kv.quality ? { quality: kv.quality.split(',').filter(Boolean) } : {}),
  };
}

export interface Choice { pick: Pick | null; tactic: string | null; form: string | null; noMove: boolean }

/** What a choice says about the move model's reading, given Wattson's; null until it's complete. */
export function judge(c: Choice, read: { tactic: string; form: string }, w: ActionType | null): Omit<Review, 'model' | 't0' | 't1' | 'read'> | null {
  const wattson = w ?? 'none';
  if (c.pick === 'model') return { verdict: 'right', tactic: read.tactic, form: read.form, wattson, pick: 'model' };
  if (c.pick === 'unsure') return { verdict: 'unsure', tactic: null, form: null, wattson, pick: 'unsure' };
  if (c.pick === 'wattson') {
    if (!w) return { verdict: 'no-move', tactic: null, form: null, wattson, pick: 'wattson' };
    const t = WATTSON_TACTIC[w] ?? null;
    if (t === read.tactic) return { verdict: 'right', tactic: t, form: read.form, wattson, pick: 'wattson' };
    return { verdict: 'wrong', tactic: t, form: w === 'dropped' ? 'let_go' : null, wattson, pick: 'wattson' };
  }
  if (c.pick === 'other') {
    if (c.noMove) return { verdict: 'no-move', tactic: null, form: null, wattson, pick: 'other' };
    if (!c.tactic || !c.form) return null;
    return { verdict: c.tactic === read.tactic && c.form === read.form ? 'right' : 'wrong', tactic: c.tactic, form: c.form, wattson, pick: 'other' };
  }
  return null;
}

/** A saved review back in the form, to change it: its row, what it was, its marks and its note's text. */
export function reviewForm(r: Review, text: string): { choice: Choice; marks: { start?: number; end?: number }; tags: Tags; text: string } {
  const pick: Pick = r.pick ?? (r.verdict === 'right' ? 'model' : r.verdict === 'unsure' ? 'unsure' : 'other');
  const choice: Choice = pick === 'other'
    ? { pick, tactic: r.verdict === 'no-move' ? null : r.tactic, form: r.verdict === 'no-move' ? null : r.form, noMove: r.verdict === 'no-move' }
    : { pick, tactic: null, form: null, noMove: false };
  const marks = { ...(r.start !== undefined ? { start: r.start } : {}), ...(r.end !== undefined ? { end: r.end } : {}) };
  return { choice, marks, tags: { also: r.also ?? [], quality: r.quality ?? [] }, text: text.replace(/\n?#review\s.*$/m, '').trim() };
}

/** A review begun and not saved yet, kept in this browser per move (it survives a reload). */
interface Draft { choice: Choice; marks: { start?: number; end?: number }; tags?: Tags; text: string }
const draftKey = (model: string, id: string) => `zra-review-draft:${model}:${id}`;
function loadDraft(model: string, id: string): Draft | null {
  try { const v = localStorage.getItem(draftKey(model, id)); return v ? (JSON.parse(v) as Draft) : null; } catch { return null; }
}
function saveDraft(model: string, id: string, d: Draft | null) {
  try {
    if (d) localStorage.setItem(draftKey(model, id), JSON.stringify(d));
    else localStorage.removeItem(draftKey(model, id));
  } catch { /* per-viewer convenience only */ }
}

export function ReviewPanel({ race, move, wattson, gist, notes, right, t, embedded = false, onAdded, onSaved, onReplay, onClose }: {
  race: RaceData;
  /** Now in the replay: [ and ] mark the move's real start and end here. */
  t: number;
  /** The move model's reading to judge. */
  move: Action;
  /** Wattson's actions, to show its reading of the same stretch. */
  wattson: Action[];
  /** Where reviews are kept; null when the race isn't shared. */
  gist: GistRef | null;
  notes: Note[];
  /** px from the right edge of the screen. */
  right: number;
  /** Inside the move review window: no frame of its own, and saving moves on (onSaved) instead of closing. */
  embedded?: boolean;
  onAdded(n: Note): void;
  onSaved?(): void;
  onReplay(): void;
  onClose(): void;
}) {
  const m = move.move!;
  const [me, setMe] = useState(savedLogin);
  // The row picked, and under "something else" what it was; also in a ref, so keys pressed before the next render see it.
  const none: Choice = { pick: null, tactic: null, form: null, noMove: false };
  const [choice, setChoice] = useState<Choice>(none);
  const cur = useRef(choice);
  const set = (next: Partial<Choice>) => { cur.current = { ...cur.current, ...next }; setChoice(cur.current); };
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Where the move really started and ended, when marked; in a ref too, for the keys.
  const [marks, setMarksState] = useState<{ start?: number; end?: number }>({});
  const markRef = useRef(marks);
  const setMarks = (m: { start?: number; end?: number }) => { markRef.current = m; setMarksState(m); };
  const noTags: Tags = { also: [], quality: [] };
  const [tags, setTags] = useState<Tags>(noTags);
  const tagRef = useRef(tags);
  tagRef.current = tags;
  const toggle = (k: keyof Tags, v: string) => setTags({ ...tags, [k]: tags[k].includes(v) ? tags[k].filter((x) => x !== v) : [...tags[k], v] });
  const now = useRef(t);
  now.current = Math.round(t);
  // Your own saved review of this move, if there is one: the form edits it.
  const mine = me ? [...notes].reverse().find((n) => n.author === me.login && n.rider === move.rider && (() => {
    const r = parseReview(n.text);
    return !!r && r.model === m.model && r.t0 === move.t0 && r.t1 === move.t1;
  })()) ?? null : null;
  // A new move to judge: its unsaved draft, if there is one, else your saved review, else a clean form.
  const loaded = useRef('');
  useEffect(() => {
    const saved = mine ? reviewForm(parseReview(mine.text)!, mine.text) : null;
    const d = loadDraft(m.model, move.id) ?? saved;
    set(d?.choice ?? none); setText(d?.text ?? ''); setMarks(d?.marks ?? {}); setTags(d?.tags ?? noTags); setErr('');
    loaded.current = move.id;
  }, [move.id, mine?.id]);
  // Kept as it's filled in.
  useEffect(() => {
    if (loaded.current !== move.id) return;
    const empty = !choice.pick && !text.trim() && marks.start === undefined && marks.end === undefined && !tags.also.length && !tags.quality.length;
    saveDraft(m.model, move.id, empty ? null : { choice, marks, tags, text });
  }, [choice, marks, tags, text]);

  const rider = race.riders.find((r) => r.id === move.rider);
  const st = ACTION_STYLE[move.type];
  // Wattson's reading of the same stretch: its action of this rider that overlaps most.
  const overlap = (a: Action) => Math.min(a.t1, move.t1) - Math.max(a.t0, move.t0) + 1;
  const w = wattson.filter((a) => a.rider === move.rider && overlap(a) > 0).sort((a, b) => overlap(b) - overlap(a))[0] ?? null;
  const done = notes.map((n) => ({ n, r: parseReview(n.text) })).filter((x) => x.r && x.r.model === m.model && x.r.t0 === move.t0 && x.r.t1 === move.t1);
  const verdictOf = (c: Choice) => judge(c, m, w?.type ?? null);
  const ready = !!verdictOf(choice);
  const agrees = !!w && WATTSON_TACTIC[w.type] === m.tactic;

  const save = async () => {
    const j = verdictOf(cur.current);
    if (!j || !gist || !me || busy) return;
    setBusy(true);
    setErr('');
    const tg = tagRef.current;
    const r: Review = {
      model: m.model, t0: move.t0, t1: move.t1, read: `${m.tactic}/${m.form}`, ...j, ...markRef.current,
      ...(tg.also.length ? { also: tg.also.filter((x) => x !== j.tactic) } : {}), ...(tg.quality.length ? { quality: tg.quality } : {}),
    };
    try {
      const body = (text.trim() ? text.trim() + '\n' : '') + reviewTail(r);
      const draft = { t: move.t0, rider: rider ? { id: rider.id, name: rider.name } : null, text: body };
      onAdded(mine ? await editNote(gist, me, mine.id, draft) : await addNote(gist, me, draft));
      saveDraft(m.model, move.id, null);
      loaded.current = '';
      setBusy(false);
      (onSaved ?? onClose)();
      return;
    } catch (x) {
      setErr(errText(x));
    }
    setBusy(false);
  };

  // 1–4 pick a row; under "something else" a letter for the tactic (N: not a move), then 1–7 for the form; Enter saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) return;
      const k = e.key.toLowerCase();
      const c = cur.current;
      if (k === 'enter') { e.preventDefault(); void save(); return; }
      if (k === '[' || k === ']') { e.preventDefault(); setMarks({ ...markRef.current, [k === '[' ? 'start' : 'end']: now.current }); return; }
      if (c.pick === 'other' && !c.tactic && !c.noMove) {
        if (k === 'n') { e.preventDefault(); set({ noMove: true }); return; }
        const t = TACTICS.find(([, key]) => key === k);
        if (t) { e.preventDefault(); set({ tactic: t[0] }); return; }
      }
      if (c.pick === 'other' && c.tactic && !c.form && /^[1-9]$/.test(k)) {
        const f = FORMS[Number(k) - 1];
        if (f) { e.preventDefault(); set({ form: f[0] }); }
        return;
      }
      const row = (['model', 'wattson', 'unsure', 'other'] as Pick[])[Number(k) - 1];
      if (/^[1-4]$/.test(k) && row) { e.preventDefault(); set({ ...none, pick: row }); }
    };
    // Before the replay's keys, so a key used here (N: not a move) doesn't also open the notes.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const pct = (p: number) => `${Math.round(p * 100)} %`;
  const { pick, tactic, form, noMove } = choice;
  const row = (p: Pick, key: number, title: ComponentChildren, sub: ComponentChildren) => (
    <button class={'rv-row' + (pick === p ? ' on' : '')} role="radio" aria-checked={pick === p} onClick={() => set({ ...none, pick: p })}>
      <kbd>{key}</kbd><span><span class="rv-title">{title}</span><span class="rv-sub">{sub}</span></span>
    </button>
  );
  const hint = ready ? 'Enter saves'
    : pick === 'other' ? (tactic ? 'Its form: 1–7' : 'What was it? A letter, or N for not a move')
    : '1 model · 2 Wattson · 3 unsure · 4 something else';
  return (
    <section class={embedded ? 'review embedded' : 'panel review'} style={embedded ? undefined : { right: `${right}px` }} aria-label="Review the move">
      {!embedded && (
        <div class="an-head">
          <span class="lbl" style={{ color: '#fff' }}>Review</span>
          <span class="mono rv-model" title="The move model's version">{m.model}</span>
          <button class="xbtn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close" title="Close (Esc)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      )}
      <div class="rv-move">
        <b>{rider?.name ?? move.rider}</b>
        <button class="linkbtn mono" onClick={onReplay} title="Play it again from just before">{fmt.clock(move.t0)}–{fmt.clock(move.t1)} ▸</button>
      </div>
      {done.map(({ n, r }) => (
        <p key={n.id} class="hint rv-done" title={n === mine ? 'Yours: the form below changes it' : undefined}>{n === mine ? 'You' : n.author}{n === mine ? ' (change it below)' : ''}: {r!.pick ? `${r!.pick} · ` : ''}{r!.verdict}{r!.tactic || r!.form ? ` → ${words(r!.tactic ?? '–')} / ${words(r!.form ?? '–')}` : ''}{r!.also?.length ? ` + ${r!.also.map(words).join(', ')}` : ''}{r!.quality?.length ? ` · ${r!.quality.map(words).join(', ')}` : ''}</p>
      ))}

      <div class="lbl rv-lbl">Who read it right?</div>
      <div class="rv-rows" role="radiogroup" aria-label="Who read it right">
        {row('model', 1, <>The model: <i class={`lg-${move.type}`} /><b>{m.tactic === 'none' ? 'no tactic' : st.label}</b> · <b>{m.form}</b></>,
          <>{pct(m.tacticP)} sure of the tactic, {pct(m.formP)} of the form · found by the {m.src} proposer</>)}
        {row('wattson', 2, w ? <>Wattson: <i class={`lg-${w.type}`} /><b>{ACTION_STYLE[w.type].label}</b></> : <>Wattson: <b>nothing here</b></>,
          w ? <>{fmt.clock(w.t0)}–{fmt.clock(w.t1)}{agrees ? ' · the same tactic as the model' : WATTSON_TACTIC[w.type] ? ` · tactic ${WATTSON_TACTIC[w.type]}` : w.type === 'dropped' ? ' · let go' : ''}</> : 'so it was not a move')}
        {row('unsure', 3, 'Unsure', "can't tell from the replay")}
        {row('other', 4, 'Something else', 'pick what it was, or not a move')}
      </div>
      {pick === 'other' && (
        <>
          <div class="rv-tags" role="radiogroup" aria-label="The tactic it was">
            {TACTICS.map(([c, key, about]) => (
              <button key={c} class={'an-chip' + (tactic === c ? ' on' : '')} role="radio" aria-checked={tactic === c} title={about} onClick={() => set({ tactic: c, noMove: false })}>
                {c in ACTION_STYLE && <i class={`lg-${c as ActionType}`} />}{words(c)} <kbd>{key.toUpperCase()}</kbd>
              </button>
            ))}
            <button class={'an-chip' + (noMove ? ' on' : '')} role="radio" aria-checked={noMove} onClick={() => set({ noMove: true, tactic: null, form: null })}>not a move <kbd>N</kbd></button>
          </div>
          {tactic && (
            <div class="rv-tags" role="radiogroup" aria-label="The form it had">
              {FORMS.map(([f, about], i) => (
                <button key={f} class={'an-chip' + (form === f ? ' on' : '')} role="radio" aria-checked={form === f} title={about} onClick={() => set({ form: f })}>{words(f)} <kbd>{i + 1}</kbd></button>
              ))}
            </div>
          )}
        </>
      )}
      <details class="rv-more" open={tags.also.length + tags.quality.length > 0}>
        <summary class="lbl">Also, and how it went{tags.also.length + tags.quality.length ? ` · ${[...tags.also, ...tags.quality].map(words).join(', ')}` : ''}</summary>
        <div class="rv-tags" role="group" aria-label="Tactics true of it too">
          {TACTICS.map(([c, , about]) => (
            <button key={c} class={'an-chip' + (tags.also.includes(c) ? ' on' : '')} aria-pressed={tags.also.includes(c)} title={`Also ${words(c)}: ${about}`} onClick={() => toggle('also', c)}>
              {c in ACTION_STYLE && <i class={`lg-${c as ActionType}`} />}{words(c)}
            </button>
          ))}
        </div>
        <div class="rv-tags" role="group" aria-label="How it went">
          {QUALITY.map(([q, about]) => (
            <button key={q} class={'an-chip' + (tags.quality.includes(q) ? ' on' : '')} aria-pressed={tags.quality.includes(q)} title={about} onClick={() => toggle('quality', q)}>{words(q)}</button>
          ))}
        </div>
      </details>
      <div class="rv-marks" role="group" aria-label="Where it really started and ended">
        {(['start', 'end'] as const).map((k) => (
          <span key={k} class="rv-mark">
            <button class={'an-chip' + (marks[k] !== undefined ? ' on' : '')} onClick={() => setMarks({ ...marks, [k]: Math.round(t) })}
              title={`The move really ${k === 'start' ? 'started' : 'ended'} now, at ${fmt.clock(t)} (the segment ${k === 'start' ? 'starts' : 'ends'} at ${fmt.clock(k === 'start' ? move.t0 : move.t1)})`}>
              {k === 'start' ? 'Starts here' : 'Ends here'} <kbd>{k === 'start' ? '[' : ']'}</kbd>
            </button>
            {marks[k] !== undefined && (
              <span class="mono rv-at">{fmt.clock(marks[k]!)} <button class="linkbtn" onClick={() => setMarks({ ...marks, [k]: undefined })} aria-label={`Clear the ${k}`}>×</button></span>
            )}
          </span>
        ))}
      </div>
      <textarea class="share-input note-input" rows={2} maxLength={2000} placeholder="Why (optional)" value={text}
        onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save(); }} aria-label="Why" />
      {!gist ? (
        <p class="hint">Reviews are kept as notes on the race's gist: share the race first.</p>
      ) : me ? (
        <div class="share-row">
          <span class="hint">{hint}</span>
          <button class="btn" disabled={!ready || busy} onClick={() => void save()}>{busy ? 'Saving…' : mine ? 'Update review' : 'Save review'}</button>
        </div>
      ) : (
        <TokenForm why="Saving reviews" onLogin={setMe} />
      )}
      {err && <p class="hint share-err" role="alert">{err}</p>}
      {me && gist && <Who l={me} onLogout={() => setMe(null)} />}
    </section>
  );
}

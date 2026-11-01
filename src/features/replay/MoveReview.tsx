import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { POWER_AVG_S } from '../../kernel/model/frame';
import type { RaceData } from '../../kernel/model/types';
import { zoneThreshold } from '../../kernel/model/wbal';
import { zoneOf } from '../../ui/kit/zones';
import type { GistRef, Note } from '../../kernel/share/gist';
import * as fmt from '../../ui/kit/format';
import { ACTION_STYLE, type Action } from './actions';
import { FORM_SHORT, type ModelActions } from './moveActions';
import { parseReview, ReviewPanel } from './Review';

// The move review window (TASK-19): every rider the move model reads, their power big and side by
// side, the model's moves under it and Wattson's actions under those, around the replay's moment;
// the review of the picked move beside it. Click a move to review it (the replay jumps there), the
// trace to jump the replay, , and . for the previous and next move (S: skip the reviewed ones).
// The view scrolls on its own (the scrollbar under the time axis, a trackpad, or Shift + wheel) and
// follows the replay again once the replay leaves it.

/** How much of the race the window shows, s (0: all of it). */
const SPANS: [number, string][] = [[60, '1 min'], [180, '3 min'], [600, '10 min'], [0, 'Race']];
const SPAN_KEY = 'zra-review-span';
/** Power drawn up to this many times CP. */
const Y_MAX = 2;
/** Where the replay's moment sits in the window, share of its width. */
const AT = 0.35;
/** Height of a lane of moves under a trace, px. */
const LANE_PX = 16;

function savedSpan(): number {
  try {
    const v = localStorage.getItem(SPAN_KEY);
    return v !== null && SPANS.some(([s]) => s === Number(v)) ? Number(v) : 180;
  } catch { return 180; }
}

/** Is this move reviewed in these notes (by this model, on this rider and segment)? */
export function reviewed(notes: Note[], a: Action): boolean {
  return notes.some((n) => {
    if (n.rider !== a.rider) return false;
    const r = parseReview(n.text);
    return !!r && r.model === a.move?.model && r.t0 === a.t0 && r.t1 === a.t1;
  });
}

/** Overlapping moves of a rider (one per move allows half a window's overlap) on lanes 0, 1, …: the first free. */
export function lanes(actions: Action[]): Map<string, number> {
  const out = new Map<string, number>(), ends: number[] = [];
  for (const a of [...actions].sort((x, y) => x.t0 - y.t0 || y.t1 - x.t1)) {
    let k = ends.findIndex((e) => e < a.t0);
    if (k < 0) { k = ends.length; ends.push(0); }
    ends[k] = a.t1;
    out.set(a.id, k);
  }
  return out;
}

/**
 * Power over CP in (s, 0–1 from the top) coordinates, as the rider card draws it: the POWER_AVG_S
 * trailing mean, filled in bands coloured by power zone (of `zoneW`, the card's threshold) under a
 * white line; gaps where the rider is off the road.
 */
function trace(power: Float64Array, cp: number, zoneW: number | null): { line: string; bands: { d: string; color: string }[] } {
  let line = '', pen = false;
  const bands: { d: string; color: string }[] = [];
  let cur: { color: string; pts: [number, number][] } | null = null;
  const flush = () => {
    if (cur && cur.pts.length > 1) {
      const f = cur.pts[0], l = cur.pts[cur.pts.length - 1];
      bands.push({ color: cur.color, d: 'M' + cur.pts.map((q) => `${q[0]} ${q[1].toFixed(4)}`).join('L') + `L${l[0]} 1L${f[0]} 1Z` });
    }
    cur = null;
  };
  let prev: [number, number] | null = null;
  for (let t = 0; t < power.length; t++) {
    let s = 0, n = 0;
    for (let k = Math.max(0, t - POWER_AVG_S + 1); k <= t; k++) if (Number.isFinite(power[k])) { s += power[k]; n++; }
    if (!n || !Number.isFinite(power[t])) { pen = false; prev = null; flush(); continue; }
    const w = s / n, y = 1 - Math.min(w / cp, Y_MAX) / Y_MAX;
    line += `${pen ? 'L' : 'M'}${t} ${y.toFixed(4)}`;
    pen = true;
    const color = zoneW ? zoneOf(w / zoneW)[2] : '#5B6B82';
    if (!cur || cur.color !== color) { flush(); cur = { color, pts: prev ? [prev] : [] }; }
    cur.pts.push([t, y]);
    prev = [t, y];
  }
  flush();
  return { line, bands };
}

export function MoveReview({ race, model, wattson, T, t, selAct, notes, gist, left, right, skip, onSkip, onSeek, onPick, onStep, onAdded, onNext, onClose }: {
  race: RaceData;
  model: ModelActions;
  wattson: Action[];
  T: number;
  t: number;
  selAct: string | null;
  notes: Note[];
  gist: GistRef | null;
  left: number;
  right: number;
  /** Stepping skips moves already reviewed. */
  skip: boolean;
  onSkip(): void;
  onSeek(t: number): void;
  onPick(a: Action): void;
  onStep(dir: -1 | 1): void;
  onAdded(n: Note): void;
  /** After a review is saved: on to the next move. */
  onNext(): void;
  onClose(): void;
}) {
  const [span, setSpanState] = useState(savedSpan);
  const setSpan = (s: number) => { setSpanState(s); try { localStorage.setItem(SPAN_KEY, String(s)); } catch { /* per-viewer convenience only */ } };
  const tracks = useRef<HTMLDivElement>(null);
  const names = new Map(race.riders.map((r) => [r.id, r]));
  // Riders in finishing order, as the timeline's lanes.
  const rows = useMemo(() => {
    const pos = (id: number) => names.get(id)?.finishPos ?? Infinity;
    return [...model.riders].sort((a, b) => pos(a.id) - pos(b.id) || a.id - b.id).map((r) => {
      const lane = lanes(model.actions.filter((a) => a.rider === r.id && a.type !== 'move'));
      const rider = names.get(r.id);
      const thr = rider ? zoneThreshold(rider) : null;
      return { ...r, ...trace(r.power, r.cp, thr?.w ?? null), cpY: 1 - 1 / Y_MAX, lane, nLanes: lane.size ? Math.max(...lane.values()) + 1 : 1 };
    });
  }, [model]);
  const w = span || T;
  const clampV = (v: number) => Math.max(0, Math.min(T - w, v));
  // Where the view starts: scrolled there, or (null) following the replay's moment.
  const [scrolled, setScrolled] = useState<number | null>(null);
  const v0 = !span ? 0 : scrolled !== null ? clampV(scrolled) : clampV(t - AT * w);
  // The replay left the scrolled view (played on, or jumped): follow it again.
  useEffect(() => { if (scrolled !== null && (t < v0 || t > v0 + w)) setScrolled(null); }, [t]);
  useEffect(() => setScrolled(null), [span]);
  const bar = useRef<HTMLDivElement>(null);
  // The rows' vertical scrollbar, px: the time axis, its scrollbar and the playhead leave it out too.
  const sb = tracks.current ? tracks.current.offsetWidth - tracks.current.clientWidth : 0;
  const fromBar = useRef(false);
  // The scrollbar shows where the view is.
  useEffect(() => {
    const el = bar.current;
    if (!el || fromBar.current) { fromBar.current = false; return; }
    el.scrollLeft = (v0 / T) * el.scrollWidth;
  }, [v0, span]);
  const onBar = () => {
    const el = bar.current;
    if (!el) return;
    const v = clampV((el.scrollLeft / el.scrollWidth) * T);
    if (Math.abs(v - v0) < 0.5) return;
    fromBar.current = true;
    setScrolled(v);
  };
  // Sideways on a trackpad, or Shift + wheel: scroll the view.
  const onWheel = (e: WheelEvent) => {
    if (!span) return;
    const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!dx) return;
    e.preventDefault();
    const width = tracks.current?.clientWidth ?? 800;
    setScrolled(clampV(v0 + (dx / width) * w));
  };
  const x = (s: number) => ((s - v0) / w) * 100;
  const shown = (a: Action) => a.t1 >= v0 && a.t0 <= v0 + w;
  const sel = selAct ? model.actions.find((a) => a.id === selAct) ?? null : null;
  const done = useMemo(() => new Set(model.actions.filter((a) => reviewed(notes, a)).map((a) => a.id)), [model, notes]);
  const step = Math.max(10, [10, 30, 60, 120, 300, 600].find((s) => w / s <= 8) ?? 600);
  const ticks: number[] = [];
  for (let s = Math.ceil(v0 / step) * step; s <= v0 + w; s += step) ticks.push(s);

  const seekAt = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    onSeek(v0 + ((e.clientX - r.left) / r.width) * w);
  };

  return (
    <section class="panel mrev" style={{ left: `${left}px`, right: `${right}px` }} aria-label="Move review">
      <div class="an-head">
        <span class="lbl" style={{ color: '#fff' }}>Move review</span>
        <span class="mono rv-model" title="The move model's version">{model.model}</span>
        <span class="mono dim mrev-count">{done.size} of {model.actions.length} reviewed</span>
        <div class="seg" role="group" aria-label="How much of the race">
          {SPANS.map(([s, label]) => <button key={s} class={span === s ? 'on' : ''} aria-pressed={span === s} onClick={() => setSpan(s)}>{label}</button>)}
        </div>
        <div class="seg" role="group" aria-label="Step through the moves">
          <button onClick={() => onStep(-1)} title="Previous move (,)" aria-label="Previous move">‹</button>
          <span class="segl">Move</span>
          <button onClick={() => onStep(1)} title="Next move (.)" aria-label="Next move">›</button>
        </div>
        <label class="hint mrev-skip"><input type="checkbox" checked={skip} onChange={onSkip} /> skip reviewed <kbd>S</kbd></label>
        <button class="xbtn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close" title="Close (Esc)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <div class="mrev-body">
        <div class="mrev-graph" style={{ '--mrev-sb': `${sb}px` }}>
          <div class="mrev-axis">
            <span class="mrev-name" />
            <div class="mrev-ticks">{ticks.map((s) => <span key={s} style={{ left: `${x(s)}%` }}>{fmt.clock(s)}</span>)}</div>
          </div>
          {span > 0 && (
            <div class="mrev-scrollrow">
              <span class="mrev-name" />
              <div class="mrev-scroll" ref={bar} onScroll={onBar} aria-label="Scroll the view through the race">
                <div style={{ width: `${(T / w) * 100}%`, height: '1px' }} />
              </div>
            </div>
          )}
          {/* The playhead sits on a frame that doesn't scroll, so it stays over every row as they scroll. */}
          <div class="mrev-frame">
          <div class="mrev-rows" ref={tracks} onWheel={onWheel}>
            {rows.map((r) => {
              const rider = names.get(r.id);
              return (
                <div key={r.id} class={'mrev-row' + (sel?.rider === r.id ? ' on' : '')}>
                  <span class="mrev-name" title={rider?.name}>{rider?.name ?? r.id}<span class="mono dim" title={r.cpFrom === 'd90' ? 'CP from their ladder races of the 90 days before' : r.cpFrom === 'zp' ? 'CP from their ladder and ZwiftPower races of the 90 days before' : `No races in the 90 days before: CP from ${r.cpFrom === 'ftp' ? 'their profile FTP' : r.cpFrom === 'zftp' ? "Zwift's estimated FTP" : '3.4 W/kg'}`}>CP {Math.round(r.cp)}{r.cpFrom !== 'd90' && r.cpFrom !== 'zp' ? ` (${r.cpFrom === 'default' ? '3.4 W/kg' : r.cpFrom.toUpperCase()})` : ''}</span></span>
                  <div class="mrev-track" onClick={seekAt}>
                    <svg class="mrev-svg" viewBox={`${v0} 0 ${w} 1`} preserveAspectRatio="none" aria-hidden="true">
                      {r.bands.map((b, k) => <path key={k} d={b.d} fill={b.color} fill-opacity="0.85" />)}
                      <path d={r.line} class="mrev-line" vector-effect="non-scaling-stroke" />
                      <line x1={v0} x2={v0 + w} y1={r.cpY} y2={r.cpY} class="mrev-cp" vector-effect="non-scaling-stroke" />
                    </svg>
                    <div class="mrev-moves" style={{ height: `${r.nLanes * LANE_PX}px` }}>
                      {model.actions.filter((a) => a.rider === r.id && a.type !== 'move' && shown(a)).map((a) => {
                        const st = ACTION_STYLE[a.type];
                        const wd = ((a.t1 - a.t0 + 1) / w) * 100;
                        return (
                          <button key={a.id} class={`bar ${a.type}${a.id === selAct ? ' on' : ''}${done.has(a.id) ? ' done' : ''}`}
                            style={{ left: `${x(a.t0)}%`, width: `${Math.max(0.3, wd)}%`, top: `${(r.lane.get(a.id) ?? 0) * LANE_PX + 1}px`, height: `${LANE_PX - 2}px`, opacity: a.move ? (0.35 + 0.65 * a.move.tacticP).toFixed(2) : undefined }}
                            onClick={(e) => { e.stopPropagation(); onPick(a); }}
                            title={`${st.label} · ${fmt.clock(a.t0)}–${fmt.clock(a.t1)}\n${a.note}${done.has(a.id) ? '\nReviewed' : ''}`}>
                            {wd * (tracks.current?.clientWidth ?? 800) / 100 > 34 ? `${st.short} ${a.move ? FORM_SHORT[a.move.form] ?? '' : ''}` : ''}
                          </button>
                        );
                      })}
                    </div>
                    <div class="mrev-plain">
                      {model.actions.filter((a) => a.rider === r.id && a.type === 'move' && shown(a)).map((a) => (
                        <button key={a.id} class={`bar move${a.id === selAct ? ' on' : ''}${done.has(a.id) ? ' done' : ''}`}
                          style={{ left: `${x(a.t0)}%`, width: `${Math.max(0.3, ((a.t1 - a.t0 + 1) / w) * 100)}%` }}
                          onClick={(e) => { e.stopPropagation(); onPick(a); }}
                          title={`Move, no tactic · ${fmt.clock(a.t0)}–${fmt.clock(a.t1)}\n${a.note}`} aria-label={`Move without a tactic at ${fmt.clock(a.t0)}`} />
                      ))}
                    </div>
                    <div class="mrev-wattson" aria-hidden="true">
                      {wattson.filter((a) => a.rider === r.id && shown(a)).map((a) => (
                        <i key={a.id} style={{ left: `${x(a.t0)}%`, width: `${Math.max(0.3, ((a.t1 - a.t0 + 1) / w) * 100)}%`, background: ACTION_STYLE[a.type].color }} title={`Wattson: ${ACTION_STYLE[a.type].label}`} />
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
            {t >= v0 && t <= v0 + w && <div class="mrev-now" style={{ left: `calc(var(--mrev-name) + (100% - var(--mrev-name) - var(--mrev-sb, 0px)) * ${(x(t) / 100).toFixed(5)})` }} aria-hidden="true" />}
          </div>
          <div class="hint mrev-legend">
            Power over CP, coloured by zone as in the rider card (the cyan line: CP), the model's moves under it (thin: no tactic), Wattson's below those. Click a move to review it, the trace to jump there; <kbd>,</kbd> <kbd>.</kbd> previous / next move with a tactic.
          </div>
        </div>
        <div class="mrev-side">
          {sel ? (
            <ReviewPanel race={race} move={sel} wattson={wattson} gist={gist} notes={notes} right={0} t={t} embedded
              onAdded={onAdded} onSaved={onNext} onReplay={() => onSeek(sel.t0 - 4)} onClose={onClose} />
          ) : (
            <p class="hint">Click a move, or press <kbd>.</kbd> for the next one.</p>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * The move with a tactic before or after the picked one (else the replay's moment), in race order
 * (by start, then rider); with `skip`, past the reviewed ones.
 */
export function stepMove(actions: Action[], notes: Note[], skip: boolean, sel: Action | null, t: number, dir: -1 | 1): Action | null {
  const order = (a: Action, b: { t0: number; rider: number }) => a.t0 - b.t0 || a.rider - b.rider;
  const at = sel ?? { t0: t, rider: dir > 0 ? Infinity : -Infinity };
  // Moves without a tactic are most of them: clicked, not stepped through.
  const list = actions.filter((a) => a !== sel && a.type !== 'move' && (!skip || !reviewed(notes, a)));
  const after = list.filter((a) => order(a, at) * dir > 0).sort((a, b) => order(a, b) * dir);
  return after[0] ?? null;
}

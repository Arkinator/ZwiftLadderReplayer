import { useState } from 'preact/hooks';
import { interp } from '../../kernel/model/course';
import type { RaceData } from '../../kernel/model/types';
import type { ColorOf } from '../../ui/kit/theme';
import { ACTION_STYLE, MODEL_KINDS, WATTSON_KINDS, type Action } from './actions';
import { FORM_SHORT } from './moveActions';
import { MinButton, titleCase } from './Card';
import * as fmt from '../../ui/kit/format';
import type { Note } from '../../kernel/share/gist';

export const SPEEDS = [1, 5, 10, 30, 60];
export type Mode = 'rider' | 'group' | 'race' | 'free';
export const MODES: [Mode, string][] = [['rider', 'Follow rider'], ['group', 'Follow group'], ['race', 'Whole race'], ['free', 'Free camera']];

/** Fixed parts of the timeline, px: header, ruler + terrain, padding; plus one row per lane. */
const TL_HEAD = 52, TL_RULER = 72, TL_PAD = 22, LANE_H = 20;

export function timelineHeight(open: boolean, lanesOpen: boolean, lanes: number): number {
  if (!open) return 64;
  return TL_PAD + TL_HEAD + TL_RULER + (lanesOpen ? lanes * LANE_H : 22);
}

/**
 * The timeline's x axis is course distance: the profile from start to finish, then a dashed
 * stretch after the line so the playhead (the race leader) keeps moving while the others finish.
 * Positions are fractions 0–1 of that whole length.
 */
export interface Axis {
  total: number; // course length, m
  /** Dashed run-out after the finish: the time the last riders still need, at the winner's average speed, m; at most EXT_MAX of the axis. */
  extM: number;
  /** Where the playhead is at race time t. */
  xOfT(t: number): number;
  /** Race time for a playhead position (the first second it gets there). */
  tOfX(x: number): number;
  xOfD(d: number): number;
  bands: { d: string; color: string }[];
  zones: { x: number; w: number; label: string; color: string }[];
  laps: number[]; // 0–1
  ticks: { x: number; label: string }[];
}

const TERRAIN_SAMPLES = 400;
/** Largest share of the timeline the run-out takes; beyond it the time after the finish runs faster, so the course keeps its width. */
const EXT_MAX = 0.15;
const steelColor = (g: number) => (g >= 5 ? '#9DBCDD' : g >= 2.5 ? '#6E92BA' : g >= -1 ? '#3A5677' : '#2A425E');

export function buildAxis(race: RaceData, T: number): Axis {
  const c = race.course;
  const streams = race.riders.map((r) => r.stream).filter((s) => !!s);
  // The leader's course position each second (positions only grow, so this does too).
  const lead = new Float64Array(T + 1);
  for (let t = 0; t <= T; t++) lead[t] = Math.min(c.total, Math.max(0, ...streams.map((s) => interp(s!.t, s!.d, t))));
  const lines = race.riders.map((r) => r.lineTime).filter((x): x is number => x !== null);
  const first = lines.length ? Math.min(...lines) : null;
  const vWin = first ? c.total / first : 0;
  const extM = first ? Math.min(Math.max(0, (T - first) * vWin), (c.total * EXT_MAX) / (1 - EXT_MAX)) : 0;
  const v = first && T > first ? extM / (T - first) : vWin;
  const D = c.total + extM;
  const xOfD = (d: number) => d / D;
  const secs = Float64Array.from(lead, (_, i) => i);
  const xOfT = (t: number) => {
    if (first !== null && t >= first) return (c.total + (t - first) * v) / D;
    return interp(secs, lead, Math.max(0, Math.min(T, t))) / D;
  };
  const tOfX = (x: number) => {
    let lo = 0, hi = T;
    while (hi - lo > 0.25) { const mid = (lo + hi) / 2; if (xOfT(mid) < x) lo = mid; else hi = mid; }
    return Math.round(hi);
  };

  let e0 = Infinity, e1 = -Infinity;
  for (const e of c.ele) { e0 = Math.min(e0, e); e1 = Math.max(e1, e); }
  const W = 1000;
  const smp: { x: number; y: number; g: number }[] = [];
  for (let k = 0; k <= TERRAIN_SAMPLES; k++) {
    const d = (k / TERRAIN_SAMPLES) * c.total;
    const e = interp(c.d, c.ele, d);
    const prev = smp[k - 1];
    const g = prev ? ((e - interp(c.d, c.ele, d - c.total / TERRAIN_SAMPLES)) / (c.total / TERRAIN_SAMPLES)) * 100 : 0;
    smp.push({ x: xOfD(d) * W, y: 29 - ((e - e0) / Math.max(1, e1 - e0)) * 26, g });
  }
  const bands: Axis['bands'] = [];
  let cur: { color: string; pts: [number, number][] } | null = null;
  for (let k = 0; k + 1 < smp.length; k++) {
    const a = smp[k], b = smp[k + 1], color = steelColor(b.g);
    if (!cur || cur.color !== color) {
      if (cur) bands.push(poly(cur));
      cur = { color, pts: [[a.x, a.y]] };
    }
    cur.pts.push([b.x, b.y]);
  }
  if (cur) bands.push(poly(cur));

  const zones = c.climbs.map((cl) => ({ x: xOfD(cl.from), w: xOfD(cl.to) - xOfD(cl.from), label: climbName(race, cl), color: '#FF4D6D' }));
  const laps = c.lapStarts.slice(1).map(xOfD);
  const km = c.total / 1000;
  const step = km > 40 ? 10 : km > 15 ? 2 : 1;
  const ticks: Axis['ticks'] = [];
  for (let k = step; k * 1000 < c.total - step * 300; k += step) ticks.push({ x: xOfD(k * 1000), label: `${k} km` });
  ticks.push({ x: xOfD(c.total), label: 'FINISH' });
  return { total: c.total, extM, xOfT, tOfX, xOfD, bands, zones, laps, ticks };
}

function climbName(race: RaceData, cl: { from: number; to: number }): string {
  const banner = race.course.marks.find((m) => m.kind === 'banner' && m.d >= cl.from - 150 && m.d <= cl.to + 150);
  return banner ? titleCase(banner.label).toUpperCase() : 'CLIMB';
}

function poly(b: { color: string; pts: [number, number][] }) {
  const f = b.pts[0], l = b.pts[b.pts.length - 1];
  return { color: b.color, d: 'M' + b.pts.map((q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' L') + ` L${l[0].toFixed(1)} 30 L${f[0].toFixed(1)} 30 Z` };
}

interface Props {
  race: RaceData;
  actions: Action[];
  /** Per rider, course stretches spent leading a group, m. */
  leading: Map<number, [number, number][]>;
  axis: Axis;
  T: number;
  t: number;
  playing: boolean;
  speed: number;
  mode: Mode;
  zoomText: string;
  tracked: number;
  /** Notes on the shared race: pins on their rider's row, or on the ruler for the race as a whole. */
  notes: Note[];
  onNote(n: Note): void;
  /** Rider id → finishing order position now, and course position, m. */
  positions: Map<number, { pos: number; d: number }>;
  selAct: string | null;
  open: boolean;
  lanesOpen: boolean;
  height: number | undefined;
  colorOf: ColorOf;
  sprintOpen: boolean;
  analysisOpen: boolean;
  hasAnalysis: boolean;
  /** Moves judged: null where it can't be (an open race, no teams). */
  judgeOpen: boolean | null;
  onPlay(): void;
  onSpeed(v: number): void;
  onMode(m: Mode): void;
  onZoom(f: number): void;
  onScrub(t: number): void;
  onPick(rider: number): void;
  onJump(a: Action): void;
  onStep(dir: -1 | 1): void;
  onSprint(): void;
  onAnalysis(): void;
  onJudge(): void;
  /** In the move model's mode the Moves button opens the move review window instead. */
  reviewOpen: boolean;
  onReview(): void;
  onToggle(): void;
  onToggleLanes(): void;
  /** The draft drawn on the map. */
  draftMap: boolean;
  onDraftMap(): void;
  /** Whose moves are shown, the move model's version (null until it has read the race, or when it can't), and the switch (M). */
  moves: 'wattson' | 'model';
  model: string | null;
  /** The Wattson | Model switch: only for those reviewing moves (a GitHub token saved). */
  canModel: boolean;
  onMoves(): void;
}

/** The action colours: a small chip that opens on hover, or on a click (which keeps it open). */
function Key({ model }: { model: boolean }) {
  const [open, setOpen] = useState(false);
  const kinds = model ? MODEL_KINDS : WATTSON_KINDS;
  return (
    <div class={'key' + (open ? ' open' : '')}>
      <button class="btn keybtn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Key to the action colours" title="What the colours mean">
        <span class="keysw" aria-hidden="true">{kinds.map((k) => <i key={k} class={`lg-${k}`} />)}</span>
        Key
      </button>
      <div class="keypop panel" role="list" aria-label="Action types">
        {kinds.map((k) => <span key={k} role="listitem"><i class={`lg-${k}`} />{ACTION_STYLE[k].label}</span>)}
        {model && <span role="listitem" class="key-forms">Form: {Object.entries(FORM_SHORT).filter(([f]) => f !== 'steady').map(([f, k]) => `${k} ${f}`).join(' · ')}; fainter: less sure</span>}
        <span role="listitem"><i class="lg-shel2" />Leading</span>
      </div>
    </div>
  );
}

export function Timeline(p: Props) {
  const { T } = p;
  return (
    <section class={'panel tl' + (p.open ? '' : ' min')} aria-label="Race timeline" style={p.height ? { height: `${p.height}px` } : undefined}>
      <div class="tlhead">
        {!p.playing && p.t >= T ? (
          <button class="play" onClick={p.onPlay} aria-label="Replay from the start" title="Replay from the start">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 3v6h6" /></svg>
          </button>
        ) : (
          <button class="play" onClick={p.onPlay} aria-label={p.playing ? 'Pause' : 'Play'} title={`${p.playing ? 'Pause' : 'Play'} (Space) · ← → skip 30 s`}>
            {p.playing
              ? <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" /><rect x="14" y="5" width="4" height="14" /></svg>
              : <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>}
          </button>
        )}
        <div class="mono" style={{ fontSize: '13px', color: '#8EA0BA', minWidth: '104px' }}><span style={{ color: '#fff', fontWeight: 700 }}>{fmt.clock(p.t)}</span> / {fmt.clock(T)}</div>
        <div class="seg" role="group" aria-label="Playback speed">
          {SPEEDS.map((v) => <button key={v} class={p.speed === v ? 'on' : ''} onClick={() => p.onSpeed(v)} aria-pressed={p.speed === v}>{v}×</button>)}
        </div>
        <div class="selwrap">
          <select id="rr-camera" aria-label="Camera" title="Camera" class="sel" value={p.mode} onChange={(e) => p.onMode((e.currentTarget as HTMLSelectElement).value as Mode)}>
            {MODES.map(([m, label]) => <option key={m} value={m}>{label}</option>)}
          </select>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </div>
        <div class="seg" role="group" aria-label="Map zoom">
          <button onClick={() => p.onZoom(1 / 1.4)} aria-label="Zoom out"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14" /></svg></button>
          <span class="segl" style={{ minWidth: '34px', justifyContent: 'center' }}>{p.zoomText}</span>
          <button onClick={() => p.onZoom(1.4)} aria-label="Zoom in"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
        </div>
        <div class="tlright" style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          {p.canModel && <div class="seg" role="group" aria-label="Whose moves">
            <button class={p.moves === 'wattson' ? 'on' : ''} aria-pressed={p.moves === 'wattson'} onClick={() => p.moves !== 'wattson' && p.onMoves()} title="Wattson's readings of the moves (M switches)">Wattson</button>
            <button class={p.moves === 'model' ? 'on' : ''} aria-pressed={p.moves === 'model'} onClick={() => p.moves !== 'model' && p.onMoves()}
              title={p.moves === 'model' ? `Ladder Buddy's learned move model, ${p.model}: click a move to review it (M switches)` : "Ladder Buddy's learned move model; it reads riders with a CP from their ladder races (M switches)"}>
              Model{p.moves === 'model' && p.model ? <span class="mono mm-ver">{p.model.replace(/^classifier-/, '')}</span> : ''}
            </button>
          </div>}
          <Key model={p.moves === 'model'} />
          <button class={'btn' + (p.draftMap ? ' on' : '')} onClick={p.onDraftMap} aria-pressed={p.draftMap}
            title="The draft on the map: how much less air drag a rider would have on each patch of road behind the riders, from the riders ahead (Zwift's draft, as much of it as shows in the speed)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#3FD7FF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h4M9 8l12-4v16L9 16z" /></svg>
            Draft
          </button>
          {p.hasAnalysis && (
            <>
              <button class={'btn' + (p.sprintOpen ? ' on' : '')} onClick={p.onSprint} aria-pressed={p.sprintOpen}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B8F23A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
                Sprint
              </button>
              <button class={'btn' + (p.analysisOpen ? ' on' : '')} onClick={p.onAnalysis} aria-pressed={p.analysisOpen} title="Events, rider summary and draft, with JSON export">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
                Analysis
              </button>
              {p.moves === 'model' ? (
                <button class={'btn' + (p.reviewOpen ? ' on' : '')} onClick={p.onReview} aria-pressed={p.reviewOpen}
                  title="Review the move model's moves: every rider's power side by side, the moves under it, the review beside it (R)">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8M3 21h18" /></svg>
                  Review
                </button>
              ) : p.judgeOpen !== null && (
                <button class={'btn' + (p.judgeOpen ? ' on' : '')} onClick={p.onJudge} aria-pressed={p.judgeOpen}
                  title="Every attack judged: the win chance just before it and after it, and what it was worth (the race as it stood ridden on to the line many times)">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8M15 7h6v6" /></svg>
                  Moves
                </button>
              )}
              <div class="seg" role="group" aria-label="Step through actions">
                <button onClick={() => p.onStep(-1)} aria-label="Jump to previous action" title="Previous action"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg></button>
                <span class="segl">Action</span>
                <button onClick={() => p.onStep(1)} aria-label="Jump to next action" title="Next action"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg></button>
              </div>
            </>
          )}
          {p.open && (
            <button class="btn sq36" onClick={p.onToggleLanes} aria-expanded={p.lanesOpen} aria-label={p.lanesOpen ? 'Collapse rider rows' : 'Expand rider rows'} title={p.lanesOpen ? 'Collapse rider rows' : 'Expand rider rows'}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={p.lanesOpen ? 'M4 6h16M4 12h16M4 18h16M9 3l3 3 3-3' : 'M4 12h16M8 8l4-4 4 4M8 16l4 4 4-4'} /></svg>
            </button>
          )}
          <MinButton open={p.open} onClick={p.onToggle} what="timeline" up={false} />
        </div>
      </div>

      {p.open && <TimelineBody {...p} />}
    </section>
  );
}

type BodyProps = Pick<Props, 'race' | 'actions' | 'leading' | 'axis' | 't' | 'tracked' | 'notes' | 'onNote' | 'positions' | 'selAct' | 'lanesOpen' | 'colorOf' | 'onScrub' | 'onPick' | 'onJump'> & {
  /** Narrow (the phone): every other distance label, and the finish. */
  compact?: boolean;
};

/** The ruler, course profile, scrubber and a lane of actions per rider; also the phone's timeline sheet. */
export function TimelineBody(p: BodyProps) {
  const { race, actions } = p;
  const lanes = race.riders
    .filter((r) => r.stream)
    // Finishing order; DQ'd and riders who didn't finish at the bottom.
    .sort((a, b) => (a.finishPos ?? Infinity) - (b.finishPos ?? Infinity) || Number(a.dq) - Number(b.dq) || (b.lineTime === null ? 0 : 1) - (a.lineTime === null ? 0 : 1) || a.id - b.id);
  const { axis } = p;
  const riderD = new Map(race.riders.filter((r) => r.stream).map((r) => [r.id, (t: number) => Math.min(axis.total, interp(r.stream!.t, r.stream!.d, t))]));
  // Bars span the road the rider covered during the action, so they line up with the profile.
  const bar = (a: Action, withText: boolean) => {
    const at = riderD.get(a.rider)!;
    const x0 = axis.xOfD(at(a.t0)), x1 = axis.xOfD(at(a.t1));
    const w = (x1 - x0) * 100;
    const st = ACTION_STYLE[a.type];
    const r = race.riders.find((x) => x.id === a.rider);
    return (
      <button
        key={a.id}
        class={`bar ${a.type}${a.id === p.selAct ? ' on' : ''}`}
        // The move model's: as sure as it is of the tactic.
        style={{ left: `${(x0 * 100).toFixed(3)}%`, width: `${Math.max(0.35, w).toFixed(3)}%`, ...(a.move ? { opacity: (0.35 + 0.65 * a.move.tacticP).toFixed(2) } : {}) }}
        onClick={() => p.onJump(a)}
        aria-label={`${st.label}, ${r?.name ?? a.rider}, km ${(at(a.t0) / 1000).toFixed(1)}`}
        title={`${st.label} · ${r?.name ?? ''} · km ${(at(a.t0) / 1000).toFixed(1)}–${(at(a.t1) / 1000).toFixed(1)} · ${fmt.clock(a.t0)}\n${a.note}`}
      >
        {withText && a.type !== 'move' ? (w > 5 ? st.label.toUpperCase() : w > 1.8 ? st.short : '') + (a.move && w > 1.8 ? ` ${FORM_SHORT[a.move.form] ?? ''}` : '') : ''}
      </button>
    );
  };
  // A note sits where its rider was at its moment; one about no rider where the leader was.
  const timed = p.notes.filter((n) => n.t !== null);
  const onRider = (n: Note) => n.rider !== null && riderD.has(n.rider);
  const pin = (n: Note) => {
    const x = onRider(n) ? axis.xOfD(riderD.get(n.rider!)!(n.t!)) : axis.xOfT(n.t!);
    const who = n.rider !== null ? race.riders.find((r) => r.id === n.rider)?.name : null;
    return (
      <button
        key={`n${n.id}`}
        class="npin"
        style={{ left: `${(x * 100).toFixed(3)}%` }}
        onClick={() => p.onNote(n)}
        aria-label={`Note by ${n.author} at ${fmt.clock(n.t!)}`}
        title={`${n.author} · ${fmt.clock(n.t!)}${who ? ` · ${who}` : ''}\n${n.text}`}
      >
        <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
      </button>
    );
  };
  const finX = axis.xOfD(axis.total) * 100;
  const SCRUB_STEPS = 10000;

  return (
    <div class="tlbody">
      <div style={{ position: 'relative' }}>
        <div class="tlgrid">
          <span class="tllab">Distance</span>
          <div class="ruler">
            {axis.ticks.filter((_, i) => !p.compact || i % 2 === 1 || i === axis.ticks.length - 1).map((k) => <span key={k.label} class="rtick" style={{ left: `${(k.x * 100).toFixed(2)}%` }}>{k.label}</span>)}
            {timed.filter((n) => !onRider(n)).map(pin)}
            {100 - finX > 8 && <span class="rtick ext" style={{ left: `${((finX + 100) / 2).toFixed(2)}%` }}>still finishing</span>}
          </div>
          <span class="tllab">Course</span>
          <div class="terrain">
            <svg viewBox="0 0 1000 30" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden="true">
              {axis.zones.map((z, i) => <rect key={i} x={(z.x * 1000).toFixed(1)} y="0" width={Math.max(2, z.w * 1000).toFixed(1)} height="30" fill={z.color} fill-opacity="0.14" />)}
              {axis.bands.map((b, i) => <path key={i} d={b.d} fill={b.color} />)}
              {axis.laps.map((x) => <line key={x} x1={x * 1000} y1="0" x2={x * 1000} y2="30" stroke="#3FD7FF" stroke-opacity="0.5" stroke-dasharray="2 2" vector-effect="non-scaling-stroke" />)}
              {axis.extM > 0 && <line x1={finX * 10} y1="27" x2="1000" y2="27" stroke="#5F7FA3" stroke-width="1.5" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" />}
              <line x1={finX * 10} y1="0" x2={finX * 10} y2="30" stroke="#F5F5F5" stroke-width="2" stroke-dasharray="3 2" vector-effect="non-scaling-stroke" />
            </svg>
            {axis.zones.map((z, i) => <span key={i} class="zlab" style={{ left: `${(z.x * 100).toFixed(2)}%`, color: z.color }}>{z.label}</span>)}
          </div>
        </div>
        <div class="scrubwrap">
          <input
            class="scrub"
            type="range"
            min="0"
            max={SCRUB_STEPS}
            step="1"
            value={Math.round(axis.xOfT(p.t) * SCRUB_STEPS)}
            onInput={(e) => p.onScrub(axis.tOfX(Number((e.currentTarget as HTMLInputElement).value) / SCRUB_STEPS))}
            aria-label="Replay position, by the leader's distance"
            aria-valuetext={fmt.clock(p.t)}
          />
        </div>
      </div>

      <div class="lanes">
        {p.lanesOpen ? lanes.map((r) => (
          <div key={r.id} class={'lane' + (r.id === p.tracked ? ' on' : '')}>
            <button class="lane-name" onClick={() => p.onPick(r.id)} aria-label={`Track ${r.name}`}>
              <span class="sw" style={{ background: p.colorOf(r) }} />
              <span class="nm">{r.isViewer ? `${r.name} (you)` : r.name}</span>
              <span class="lpos">{p.positions.has(r.id) ? `P${p.positions.get(r.id)!.pos}` : ''}</span>
            </button>
            <div class="track">
              {(p.leading.get(r.id) ?? []).map(([d0, d1]) => <span key={d0} class="shel" style={{ left: `${(axis.xOfD(d0) * 100).toFixed(3)}%`, width: `${((axis.xOfD(d1) - axis.xOfD(d0)) * 100).toFixed(3)}%` }} aria-hidden="true" />)}
              {actions.filter((a) => a.rider === r.id).map((a) => bar(a, true))}
              {timed.filter((n) => n.rider === r.id).map(pin)}
              {p.positions.has(r.id) && <span class="lanedot" style={{ left: `${(axis.xOfD(p.positions.get(r.id)!.d) * 100).toFixed(2)}%`, background: p.colorOf(r) }} aria-hidden="true" />}
            </div>
          </div>
        )) : (
          <div class="lane all">
            <span class="lane-name"><span class="nm">All riders</span><span class="lpos">{actions.length} actions</span></span>
            <div class="track">{actions.map((a) => bar(a, false))}{timed.filter(onRider).map(pin)}</div>
          </div>
        )}
      </div>

      {axis.extM > 0 && <div class="runout" style={{ left: `calc(var(--tll) + (100% - var(--tll)) * ${(finX / 100).toFixed(5)})` }} aria-hidden="true" />}
      <div class="playhead" style={{ left: `calc(var(--tll) + (100% - var(--tll)) * ${axis.xOfT(p.t).toFixed(5)})` }} />
    </div>
  );
}

import { Component } from 'preact';
import { FileButton, Logo } from '../../ui/kit/Chrome';
import type { Analysis, StateRun } from '../../kernel/analysis';
import { interp, pathBetween, pointAt } from '../../kernel/model/course';
import { computeFrame, raceDuration, topPoints, type Frame, type GroupKind, type RiderFrame } from '../../kernel/model/frame';
import type { Course, RaceData } from '../../kernel/model/types';
import { ACTION_STYLE, buildActions, liveAction, type Action } from './actions';
import { AnalysisPanel } from './Analysis';
import { CorrectionWindow } from './Correction';
import { Corrections } from './corrections';
import type { RaceSource } from './load';
import { NotesPanel, ShareWindow } from './Share';
import { fetchNotes, savedLogin, type GistRef, type Note } from '../../kernel/share/gist';
import { groupLabel, MinButton, RiderCard } from './Card';
import * as fmt from '../../ui/kit/format';
import { SprintPanel } from './SprintPanel';
import { Tally } from './Tally';
import { TEAM_COLOR } from '../../ui/kit/theme';
import { buildAxis, MODES, timelineHeight, Timeline, type Axis, type Mode } from './Timeline';

const ACCENT = TEAM_COLOR.home;
const CLIMB_COLOR = '#C93E58';
const BANNER_COLOR = '#4ADE80';
const LINE_COLOR = '#E6EEF8';

const GROUP_COLOR: Record<GroupKind, string> = {
  lead: '#FFD166', solo: '#FFD166', break: '#FFD166', peloton: '#E6EEF8', chase: '#A3B3C8', dropped: '#7C8AA3', finished: ACCENT, out: '#6B7A90',
};

// The camera works in a 1600×1000 view box at zoom 1; the course is scaled to fill most of it.
const VIEW_W = 1600, VIEW_H = 1000, FIT_W = 1300, FIT_H = 800;
/** Map marks closer than this (view units) are merged into one label. */
const MARK_MERGE = 25;
/** Side panels and top bar, px, for keeping the camera's subject in the open middle. */
const CARD_W = 336, LIST_W = 352, TOP_H = 76;
/** Panels redraw this often while playing; the map and playhead stay smooth. */
const PANEL_REFRESH_MS = 450;
/** The final-sprint chip shows once the leader has less than this to go, m. */
const SPRINT_CHIP_M = 1500;
const NARROW_PX = 860;
/** ←/→ skip this far, s; finer in the sprint view. */
const SKIP_S = 30, SPRINT_SKIP_S = 5;
/** Rider states as the tracking card words them; "following" there means following an attack. */
const STATE_WORDS = { following: 'on a wheel', front: 'on the front', solo: 'solo' } as const;
/** A note pops up on the map from just before its moment for this long, s of race time; longer at high speeds. */
const NOTE_LEAD_S = 2, NOTE_SHOW_S = 15, NOTE_SHOW_REAL_S = 4;
/** A note on the map shows this much of its text. */
const NOTE_CHARS = 140;

interface MapMark { x: number; y: number; label: string; color: string }

interface Geometry {
  toView(x: number, y: number): [number, number];
  routeD: string;
  climbDs: string[];
  marks: MapMark[];
}

interface Props {
  race: RaceData;
  analysis: Analysis | null;
  onFile(file: File): void;
  /** Opened from scouting: start here, following this rider. */
  start?: { t: number; rider: number };
  /** Back to the scouting view. */
  onBack?(): void;
  /** What the race was read from, for sharing it. */
  source?: RaceSource;
}

type PanelKey = 'card' | 'list' | 'tl' | 'lanes';

interface State {
  t: number;
  playing: boolean;
  speed: number;
  zoom: number; // rider mode zoom
  bias: number; // group/race mode zoom multiplier
  mode: Mode;
  tracked: number; // rider id
  selAct: string | null;
  open: Record<PanelKey, boolean>;
  overlay: 'none' | 'sprint' | 'analysis' | 'tally' | 'share' | 'notes' | 'correct';
  /** The gist the race is shared in: where its notes are. */
  gist: GistRef | null;
  /** Its notes; null while loading or when not shared. */
  notes: Note[] | null;
  notesErr: string;
  /** Bumped after a power correction is saved, so the ghost and card note redraw. */
  corrSaved: number;
  /** The sprint chip was closed while these riders came in: it shows again for the next group. */
  chipGone: number[];
}

export class Replay extends Component<Props, State> {
  private geo: Geometry;
  private T: number;
  private actions: Action[];
  private axis: Axis;
  /** Per rider, the course stretches spent leading a group, m. */
  private leading: Map<number, [number, number][]>;
  /** Power corrections: what-if rides, and the saved ones shown as ghosts. */
  private corrections: Corrections;
  private cam = { x: VIEW_W / 2, y: VIEW_H / 2, z: 1 };
  private snap = true;
  private svgEl: SVGSVGElement | null = null;
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  private justDragged = false;
  private u = 1; // view units per screen px
  private cw = 1440;
  private ch = 900;
  private raf = 0;
  private last = 0;
  private panelT = 0;
  private panelAt = 0;
  private frames: Frame[] = [];
  /** The tally opens by itself once, when playback reaches the end. */
  private tallyShown = false;

  constructor(props: Props) {
    super(props);
    const race = props.race;
    this.geo = buildGeometry(race);
    this.T = raceDuration(race);
    this.actions = props.analysis ? buildActions(race, props.analysis) : [];
    this.axis = buildAxis(race, this.T);
    this.leading = leadingStretches(race, props.analysis);
    this.corrections = new Corrections(race);
    const start = props.start && race.riders.some((r) => r.id === props.start!.rider && r.stream) ? props.start : null;
    const first = (start && race.riders.find((r) => r.id === start.rider)) ?? race.riders.find((r) => r.isViewer && r.stream) ?? race.riders.find((r) => r.stream);
    this.state = {
      // A few seconds of run-up before the moment to watch.
      t: start ? Math.max(0, Math.min(this.T, start.t - 8)) : 0, playing: true, speed: start ? 1 : 5, zoom: 3.4, bias: 1, mode: 'group', tracked: first?.id ?? 0, selAct: null,
      open: { card: true, list: true, tl: true, lanes: true }, overlay: 'none', chipGone: [], corrSaved: 0,
      gist: props.source?.gist ?? null, notes: null, notesErr: '',
    };
  }

  componentDidMount() {
    if (this.state.gist) this.loadNotes(this.state.gist);
    this.raf = requestAnimationFrame(this.tick);
    window.addEventListener('keydown', this.onKey);
  }

  componentWillUnmount() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKey);
  }

  /** Space plays/pauses, ←/→ skip SKIP_S (SPRINT_SKIP_S in the sprint view), N opens the notes to write one, Escape closes the open window; anywhere except while typing or choosing in a field. */
  private onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement | null;
    const typing = !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !['range', 'checkbox', 'file'].includes((el as HTMLInputElement).type)));
    if (typing) return;
    // Sharing, notes and the power correction work on the stopped replay: only Escape, to close them.
    if ((this.state.overlay === 'share' || this.state.overlay === 'notes' || this.state.overlay === 'correct') && e.key !== 'Escape') return;
    if (e.key === ' ') {
      e.preventDefault(); // also stops the space from clicking a focused button
      // At the end Space does nothing: starting over takes the replay button.
      if (this.state.playing || this.state.t < this.T) this.togglePlay();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const step = this.state.overlay === 'sprint' ? SPRINT_SKIP_S : SKIP_S;
      this.seek(this.state.t + (e.key === 'ArrowLeft' ? -step : step));
    } else if ((e.key === 'n' || e.key === 'N') && this.state.gist && this.state.overlay !== 'notes') {
      // N: a note on this moment (on a shared race).
      e.preventDefault();
      this.setState({ overlay: 'notes', playing: false });
    } else if (e.key === 'Escape' && this.state.overlay !== 'none') {
      // Closes the open window (sprint view, final tally, analysis) as its close button would.
      this.setState({ overlay: 'none', ...(this.state.overlay === 'sprint' ? { chipGone: this.arriving() } : {}) });
    }
  };

  /** Play/pause; at the end, the play button (now a replay button) starts over. */
  private togglePlay() {
    const st = this.state;
    if (!st.playing && st.t >= this.T) { this.panelAt = 0; this.setState({ t: 0, playing: true }); }
    else this.setState({ playing: !st.playing });
  }

  private frameAt(t: number): Frame {
    let f = this.frames.find((x) => x.t === t);
    if (!f) {
      f = computeFrame(this.props.race, t);
      this.frames.unshift(f);
      this.frames.length = Math.min(this.frames.length, 3);
    }
    return f;
  }

  private trackedRow(fr: Frame): RiderFrame | undefined {
    return fr.rows.find((r) => r.rider.id === this.state.tracked) ?? fr.rows[0];
  }

  private get wide() { return this.cw > NARROW_PX; }

  private tlHeight(): number {
    const o = this.state.open;
    const lanes = this.props.race.riders.filter((r) => r.stream).length;
    // Leave the map most of the screen; lanes scroll beyond that.
    return Math.min(timelineHeight(o.tl, o.lanes, lanes), Math.max(200, this.ch * 0.45));
  }

  private tick = (now: number) => {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    let { t, playing } = this.state;
    let overlay = this.state.overlay;
    if (playing) {
      t = Math.min(this.T, t + dt * this.state.speed);
      if (t >= this.T) {
        playing = false;
        if (this.props.analysis && !this.tallyShown && overlay === 'none') { overlay = 'tally'; this.tallyShown = true; }
      }
    }
    if (!playing || now - this.panelAt > PANEL_REFRESH_MS || Math.abs(t - this.panelT) > 40) { this.panelT = t; this.panelAt = now; }
    this.measure();
    this.updateCam(this.frameAt(t), dt);
    this.setState({ t, playing, overlay });
    this.raf = requestAnimationFrame(this.tick);
  };

  private measure() {
    const vw = VIEW_W / this.cam.z, vh = VIEW_H / this.cam.z;
    const b = this.svgEl?.getBoundingClientRect();
    if (b && b.width > 0) { this.cw = b.width; this.ch = b.height; }
    this.u = 1 / Math.max(this.cw / vw, this.ch / vh);
  }

  private updateCam(fr: Frame, dt: number) {
    const st = this.state;
    if (st.mode === 'free' || !fr.rows.length) return;
    const tr = this.trackedRow(fr)!;
    const toView = this.geo.toView;
    const o = st.open;
    // Centre the subject in the open map area between the panels and above the timeline.
    const L0 = this.wide ? (o.card ? CARD_W : 16) : 0, R0 = this.wide ? (o.list ? LIST_W : 16) : 0;
    const T0 = this.wide ? TOP_H : 0, B0 = this.wide ? this.tlHeight() + 44 : 0;
    const offX = (L0 + (this.cw - R0)) / 2 - this.cw / 2, offY = (T0 + (this.ch - B0)) / 2 - this.ch / 2;
    const k0 = Math.max(this.cw / VIEW_W, this.ch / VIEW_H);
    let tx: number, ty: number, tz: number;
    if (st.mode === 'rider') {
      [tx, ty] = toView(tr.x, tr.y);
      tz = st.zoom;
    } else {
      const set = st.mode === 'group' ? fr.groups[tr.group].members : fr.rows;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const r of set) {
        const [x, y] = toView(r.x, r.y);
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
      const availW = Math.max(200, this.cw - L0 - R0 - 80), availH = Math.max(160, this.ch - T0 - B0 - 80);
      tz = Math.min(availW / ((x1 - x0 + 60) * k0), availH / ((y1 - y0 + 60) * k0));
      tz = Math.max(0.8, Math.min(7, tz)) * st.bias;
      tx = (x0 + x1) / 2;
      ty = (y0 + y1) / 2;
    }
    const ut = 1 / (k0 * tz);
    tx -= offX * ut;
    ty -= offY * ut;
    const c = this.cam;
    if (this.snap) { c.x = tx; c.y = ty; c.z = tz; this.snap = false; return; }
    const k = 1 - Math.exp(-dt * 3.5);
    c.x += (tx - c.x) * k;
    c.y += (ty - c.y) * k;
    c.z = Math.exp(Math.log(c.z) + (Math.log(tz) - Math.log(c.z)) * k);
  }

  private zoomBy(f: number) {
    const st = this.state;
    if (st.mode === 'rider') this.setState({ zoom: Math.max(1, Math.min(14, st.zoom * f)) });
    else if (st.mode === 'free') this.cam.z = Math.max(0.6, Math.min(14, this.cam.z * f));
    else this.setState({ bias: Math.max(0.3, Math.min(3, st.bias * f)) });
  }

  private loadNotes(g: GistRef) {
    fetchNotes(g, savedLogin()).then(
      (notes) => this.setState({ notes, notesErr: '' }),
      (e: unknown) => this.setState({ notes: null, notesErr: e instanceof Error ? e.message : String(e) }),
    );
  }

  /** To a note's moment, a few seconds early, following its rider. */
  private pickNote(n: Note) {
    if (n.t === null) return;
    this.panelAt = 0;
    const rider = n.rider !== null && this.props.race.riders.some((r) => r.id === n.rider && r.stream) ? n.rider : null;
    this.setState({ t: Math.max(0, n.t - 5), overlay: 'none', ...(rider !== null ? { tracked: rider, mode: this.followMode(), selAct: null } : {}) });
  }

  /** The group nearest the line still racing, by rider id: whose sprint the chip is about now. */
  private arriving(): number[] {
    const fr = this.frameAt(this.panelT);
    const next = fr.rows.find((r) => r.state === 'racing');
    return next ? fr.groups[next.group].members.map((m) => m.rider.id) : [];
  }

  private followMode(): Mode {
    const m = this.state.mode;
    return m === 'free' || m === 'race' ? 'rider' : m;
  }

  private pickRider(id: number) {
    if (this.justDragged) return;
    this.panelAt = 0;
    this.setState({ tracked: id, mode: this.followMode(), selAct: null });
  }

  private seek(t: number) {
    this.panelAt = 0;
    this.setState({ t: Math.max(0, Math.min(this.T, t)) });
  }

  private jumpTo(a: Action) {
    this.panelAt = 0;
    this.setState({ t: Math.max(0, a.t0 - 4), tracked: a.rider, selAct: a.id, mode: this.followMode() });
  }

  private step(dir: -1 | 1) {
    const t = this.state.t;
    const a = dir < 0 ? this.actions.filter((x) => x.t0 < t - 6).pop() : this.actions.find((x) => x.t0 > t + 5);
    if (a) this.jumpTo(a);
  }

  private toggle(k: PanelKey) {
    this.setState({ open: { ...this.state.open, [k]: !this.state.open[k] } });
  }

  render() {
    const { race, analysis } = this.props;
    const st = this.state;
    const geo = this.geo;
    const t = st.t;
    const fr = this.frameAt(t);
    const fp = this.frameAt(this.panelT); // panels: throttled
    const u = this.u, c = this.cam;
    const vw = VIEW_W / c.z, vh = VIEW_H / c.z;
    const scaled = (x: number, y: number) => `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${u.toFixed(4)})`;
    const tracked = this.trackedRow(fr);
    const trackedP = this.trackedRow(fp);
    const o = st.open;
    const tlH = this.tlHeight();
    const live = (id: number, at: number) => liveAction(this.actions, id, at);

    // Map overlays
    const dots = [...fr.rows].sort((a, b) => Number(a === tracked) - Number(b === tracked)).map((r) => {
      const isT = r === tracked;
      const act = live(r.rider.id, t);
      const who = r.rider.isViewer ? 'YOU' : r.rider.name.toUpperCase();
      const label = isT || r.rider.isViewer ? who + (act ? ' · ' + ACTION_STYLE[act.type].label.toUpperCase() : ` · P${r.pos}`) : '';
      const [x, y] = geo.toView(r.x, r.y);
      return { r, isT, act, label, x, y };
    });
    // Saved power corrections ride along as ghosts.
    const ghosts = this.corrections.ghosts(t).map((g) => {
      const [x, y] = geo.toView(...pointAt(race.course, Math.min(race.course.total, g.d)));
      return { id: g.id, x, y, label: 'GHOST ' + (race.riders.find((r) => r.id === g.id)?.name ?? '').toUpperCase() };
    });
    // Notes whose moment is now: on their rider on the map, or over the map for the race as a whole.
    const showS = Math.max(NOTE_SHOW_S, NOTE_SHOW_REAL_S * st.speed);
    const liveNotes = (st.notes ?? []).filter((n) => n.t !== null && t >= n.t - NOTE_LEAD_S && t <= n.t + showS);
    const riderNotes = liveNotes.flatMap((n) => {
      const d = n.rider !== null ? dots.find((x) => x.r.rider.id === n.rider) : undefined;
      return d ? [{ n, x: d.x, y: d.y }] : [];
    });
    const raceNotes = liveNotes.filter((n) => !riderNotes.some((x) => x.n === n));
    const callouts = fp.groups
      .filter((g) => g.kind !== 'finished' && g.kind !== 'out' && g.members.length > 1)
      .slice(0, 4)
      .map((g) => {
        const h = fr.rows.find((x) => x.rider.id === g.members[0].rider.id) ?? g.members[0];
        const text = `${groupLabel(g.kind)} ${g.members.length}${g.idx === 0 ? '' : ' ' + fmt.gap(g.members[0].gapLeader)}`;
        const [x, y] = geo.toView(h.x, h.y);
        return { key: g.idx, text, x, y, w: fmt.labelWidth(text) };
      });

    // Score and race progress
    const top = topPoints(race);
    const N = fp.rows.filter((r) => !r.rider.dq).length;
    const allFin = N > 0 && fp.rows.every((r) => r.state !== 'racing');
    const anyFin = fp.rows.some((r) => r.state === 'finished');
    const diff = fp.score.home - fp.score.away;
    const lead = fp.rows[0];
    const ld = lead ? lead.d : 0;
    const lapsDone = race.course.lapStarts.filter((d) => d <= ld).length;
    const lapText = lapsDone === 0 ? 'Lead-in' : `${Math.min(race.course.laps, lapsDone)} / ${race.course.laps}`;
    const leadToGo = lead && lead.state !== 'finished' ? race.course.total - lead.d : 0;

    // Tracked rider's action: the one picked on the timeline, else the live one, else the next.
    const selected = st.selAct ? this.actions.find((a) => a.id === st.selAct && a.rider === st.tracked) ?? null : null;
    const shown = selected ?? (trackedP ? live(trackedP.rider.id, this.panelT) : null);
    const next = trackedP ? this.actions.find((a) => a.rider === trackedP.rider.id && a.t0 > this.panelT) ?? null : null;
    const sec = Math.floor(this.panelT);
    const runs = analysis && trackedP ? analysis.states[trackedP.rider.id] ?? [] : [];
    const stateNow = runs.find((x) => x.t0 <= sec && sec <= x.t1)?.state ?? null;
    const leading = analysis && trackedP && runs.length ? leadingOf(analysis, trackedP.rider.id, runs, sec, trackedP, fp) : null;

    const sideL = this.wide ? (o.card ? CARD_W : 16) : 16, sideR = this.wide ? (o.list ? LIST_W : 16) : 16;
    // The chip shows for each group nearing the line, the winner's and every one after it.
    const comingIn = fp.rows.find((r) => r.state === 'racing');
    const comingToGo = comingIn ? race.course.total - comingIn.d : 0;
    const chip = !!analysis && st.overlay !== 'sprint' && !!comingIn && !st.chipGone.includes(comingIn.rider.id) && comingToGo > 0 && comingToGo < SPRINT_CHIP_M;

    return (
      <div class="replay" style={{ '--tlh': `${tlH + 32}px` }}>
        <div class="map">
          <svg
            class="mapsvg"
            ref={(el) => { this.svgEl = el; }}
            viewBox={`${(c.x - vw / 2).toFixed(2)} ${(c.y - vh / 2).toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`}
            preserveAspectRatio="xMidYMid slice"
            onPointerDown={(e) => { this.justDragged = false; this.drag = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y, moved: false }; }}
            onPointerMove={(e) => {
              const d = this.drag;
              if (!d) return;
              const dx = e.clientX - d.x, dy = e.clientY - d.y;
              if (!d.moved && Math.hypot(dx, dy) > 5) {
                d.moved = true;
                (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
                if (st.mode !== 'free') this.setState({ mode: 'free' });
              }
              if (d.moved) { c.x = d.cx - dx * this.u; c.y = d.cy - dy * this.u; }
            }}
            onPointerUp={() => { if (this.drag) this.justDragged = this.drag.moved; this.drag = null; }}
            onPointerLeave={() => { if (this.drag) this.justDragged = this.drag.moved; this.drag = null; }}
            onWheel={(e) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * 0.0016)); }}
            role="img"
            aria-label="Race map with live rider positions"
          >
            <defs>
              <pattern id="rr-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#10283F" stroke-width={u.toFixed(4)} />
              </pattern>
            </defs>
            <rect x="-3000" y="-3000" width="8000" height="7000" fill="#05080F" />
            <rect x="-3000" y="-3000" width="8000" height="7000" fill="url(#rr-grid)" opacity="0.55" />
            <path d={geo.routeD} fill="none" stroke="#0D1828" stroke-width="11" stroke-linejoin="round" />
            <path d={geo.routeD} fill="none" stroke="#263F5B" stroke-width="7" stroke-linejoin="round" />
            {geo.climbDs.map((d, i) => <path key={i} d={d} fill="none" stroke={CLIMB_COLOR} stroke-width="7" stroke-linecap="round" />)}
            <path d={geo.routeD} fill="none" stroke="#6FB6E8" stroke-opacity="0.4" stroke-width={u.toFixed(4)} stroke-dasharray={`${(u * 6).toFixed(3)} ${(u * 6).toFixed(3)}`} />

            {geo.marks.map((m) => (
              <g key={m.label} transform={scaled(m.x, m.y)}>
                <circle r="3.5" fill={m.color} />
                <line x1="0" y1="0" x2="0" y2="-26" stroke={m.color} stroke-opacity="0.7" stroke-width="1" />
                <rect x="-2" y="-46" width={fmt.labelWidth(m.label)} height="20" fill="#060C17" stroke={m.color} stroke-opacity="0.7" stroke-width="1" />
                <text x="6" y="-32" class="maptxt" fill={m.color}>{m.label}</text>
              </g>
            ))}

            {callouts.map((co) => (
              <g key={co.key} transform={scaled(co.x, co.y)}>
                <line x1="0" y1="0" x2="-22" y2="-34" stroke="#E6EEF8" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="3 3" />
                <rect x={-22 - co.w} y="-54" width={co.w} height="20" fill="#060C17" fill-opacity="0.9" stroke="#E6EEF8" stroke-opacity="0.35" stroke-width="1" />
                <text x={-22 - co.w + 7} y="-40" class="maptxt" fill="#D5DFEC">{co.text}</text>
              </g>
            ))}

            {dots.map(({ r, isT, act, label, x, y }) => {
              const fill = TEAM_COLOR[r.rider.side];
              return (
                <g key={r.rider.id} transform={scaled(x, y)} class="dot" opacity={r.state === 'out' ? 0.4 : 1} onClick={() => this.pickRider(r.rider.id)}>
                  {isT && <circle r="11" fill="none" stroke="#FFFFFF" stroke-width="1.5" />}
                  {act && <circle r="8.5" fill="none" stroke={ACTION_STYLE[act.type].color} stroke-width="2" />}
                  <circle r={isT ? 6.5 : 5} fill={fill} stroke="#04070D" stroke-width="1.5" />
                  {label && (
                    <>
                      <line x1="5" y1="-5" x2="14" y2="-16" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="1" />
                      <rect x="14" y="-35" width={fmt.labelWidth(label)} height="19" fill="#060C17" stroke={fill} stroke-width="1" />
                      <text x="20" y="-22" class="maptxt" fill="#FFFFFF">{label}</text>
                    </>
                  )}
                </g>
              );
            })}

            {ghosts.map((g) => (
              <g key={`ghost-${g.id}`} transform={scaled(g.x, g.y)} style={{ pointerEvents: 'none' }}>
                <circle r="7" fill="none" stroke="#FFFFFF" stroke-width="1.5" stroke-dasharray="2 2" />
                <circle r="2" fill="#FFFFFF" />
                <text x="11" y="15" class="maptxt" fill="#FFFFFF" fill-opacity="0.85">{g.label}</text>
              </g>
            ))}

            {riderNotes.map(({ n, x, y }, i) => (
              <g key={`note-${n.id}`} transform={scaled(x, y)} class="mapnote-g">
                <line x1="0" y1="0" x2="-18" y2={-40 - i * 8} stroke="#FFD166" stroke-opacity="0.8" stroke-width="1" />
                <foreignObject x="-278" y={-160 - i * 8} width="260" height="120">
                  <div class="mapnote-wrap">
                    <div class="mapnote" onClick={() => this.setState({ overlay: 'notes', playing: false })}>
                      <b>{n.author}</b> <span class="mono">{fmt.clock(n.t!)}</span>
                      <div>{n.text.length > NOTE_CHARS ? n.text.slice(0, NOTE_CHARS - 1) + '…' : n.text}</div>
                    </div>
                  </div>
                </foreignObject>
              </g>
            ))}
          </svg>
          <div class="vignette" />
          {raceNotes.length > 0 && (
            <div class="mapnote-bar" role="status">
              {raceNotes.map((n) => (
                <button key={n.id} class="mapnote" onClick={() => this.setState({ overlay: 'notes', playing: false })}>
                  <b>{n.author}</b> <span class="mono">{fmt.clock(n.t!)}</span>
                  <div>{n.text.length > NOTE_CHARS ? n.text.slice(0, NOTE_CHARS - 1) + '…' : n.text}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        <header class="topbar" aria-label="Race overview">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
              <Logo />
              <div style={{ minWidth: 0 }}>
                <div class="ttl" title={race.eventName}>{race.teams.home.name} vs {race.teams.away.name}</div>
                <div class="mono sub" title={`${race.eventName} · ${fmt.date(race.date)}`}>{race.routeName} · {race.world} · {race.laps} {race.laps === 1 ? 'lap' : 'laps'} · {fmt.km(race.distance)}</div>
              </div>
          </div>

          <div class="scorebox" aria-label="Ladder live score">
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <span class="tname" style={{ color: TEAM_COLOR.home }} title={race.teams.home.name}>{race.teams.home.tag}</span>
              <span class="mono tscore" style={{ color: diff >= 0 ? '#FFFFFF' : '#6B7A90' }}>{fp.score.home}</span>
              <span class="lbl" style={{ fontSize: '9px', color: allFin ? ACCENT : '#8EA0BA' }} title={`P1 ${top} pts … P${N} ${Math.max(0, top + 1 - N)} pts`}>{allFin ? 'FINAL' : anyFin ? 'FINISHING' : 'LIVE'}</span>
              <span class="mono tscore" style={{ color: diff <= 0 ? '#FFFFFF' : '#6B7A90' }}>{fp.score.away}</span>
              <span class="tname" style={{ color: TEAM_COLOR.away }} title={race.teams.away.name}>{race.teams.away.tag}</span>
            </div>
            <div style={{ display: 'flex', gap: '2px', width: '100%' }} aria-hidden="true">
              {fp.rows.map((r) => <div key={r.rider.id} style={{ flex: '1 1 0', height: '3px', background: TEAM_COLOR[r.rider.side], opacity: r.state === 'finished' ? 1 : 0.5 }} />)}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: '10px 18px' }}>
            <div><div class="lbl" style={{ fontSize: '9px' }}>Lap</div><div class="mono" style={{ fontSize: '15px', fontWeight: 700 }}>{lapText}</div></div>
            <div><div class="lbl" style={{ fontSize: '9px' }}>Leader to go</div><div class="mono" style={{ fontSize: '15px', fontWeight: 700 }}>{lead?.state === 'finished' ? 'FIN' : fmt.km(leadToGo)}</div></div>
            <div title="Race clock: time since the start"><div class="lbl" style={{ fontSize: '9px' }}>Elapsed</div><div class="mono" style={{ fontSize: '15px', fontWeight: 700, minWidth: '5ch' }}>{fmt.clock(t)}</div></div>
            {this.props.source && (
              <button
                class={'btn' + (st.overlay === 'share' ? ' on' : '')}
                onClick={() => this.setState({ overlay: st.overlay === 'share' ? 'none' : 'share', playing: false })}
                aria-pressed={st.overlay === 'share'}
                title="A link to this race, for anyone to watch: shared through GitHub"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
                Share
              </button>
            )}
            {st.gist && (
              <button
                class={'btn sq36' + (st.overlay === 'notes' ? ' on' : '')}
                onClick={() => this.setState({ overlay: st.overlay === 'notes' ? 'none' : 'notes', playing: false })}
                aria-pressed={st.overlay === 'notes'}
                aria-label="Notes"
                title="Notes on this race, from everyone it's shared with (N)"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
              </button>
            )}
            {analysis && (
              <button class={'btn' + (st.overlay === 'tally' ? ' on' : '')} onClick={() => { this.tallyShown = true; this.setState({ overlay: st.overlay === 'tally' ? 'none' : 'tally' }); }} aria-pressed={st.overlay === 'tally'}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3" /></svg>
                Results
              </button>
            )}
            {this.props.onBack ? (
              <button class="btn" onClick={this.props.onBack} title="Back to scouting">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
                Scouting
              </button>
            ) : (
              <FileButton onFile={this.props.onFile} label="Load" />
            )}
          </div>
        </header>

        {trackedP && (
          <RiderCard
            race={race}
            fr={fp}
            tracked={trackedP}
            t={this.panelT}
            modeLabel={MODES.find((m) => m[0] === st.mode)![1].replace(/^Follow /, '')}
            stateLabel={stateNow ? STATE_WORDS[stateNow] : null}
            leading={leading}
            shown={shown}
            selected={!!selected}
            next={next}
            open={o.card}
            teamColor={TEAM_COLOR[trackedP.rider.side]}
            teamTag={race.teams[trackedP.rider.side].tag}
            onPrev={() => this.pickRider(fp.rows[Math.max(0, trackedP.pos - 2)].rider.id)}
            onNext={() => this.pickRider(fp.rows[Math.min(fp.rows.length - 1, trackedP.pos)].rider.id)}
            onToggle={() => this.toggle('card')}
            onClearSel={() => this.setState({ selAct: null })}
            onCorrect={() => this.setState({ overlay: 'correct', playing: false })}
            ghost={ghostNote(this.corrections, trackedP.rider.id)}
          />
        )}

        <section class={'panel list' + (o.list ? '' : ' min')} aria-label="Riders by group">
          <div class="lhead">
            <span class="lbl">Standings</span>
            <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}>{fp.groups.length} {fp.groups.length === 1 ? 'group' : 'groups'}</span>
            <span style={{ marginLeft: 'auto' }} />
            <MinButton open={o.list} onClick={() => this.toggle('list')} what="standings" />
          </div>
          {o.list && (
            <>
              <div class="rhead">
                <span class="lbl" style={{ textAlign: 'right' }}>#</span>
                <span class="lbl">Rider</span>
                <span class="lbl" style={{ textAlign: 'right' }}>W/kg</span>
                <span class="lbl" style={{ textAlign: 'right' }} title="Estimated W' left">W'</span>
                <span class="lbl" style={{ textAlign: 'right' }}>Gap</span>
              </div>
              <div class="rlist">
                {fp.groups.map((g) => (
                  <div key={g.idx}>
                    <div class="ghead">
                      <span class="gname" style={{ color: GROUP_COLOR[g.kind] }}>{groupLabel(g.kind)}</span>
                      <span class="gcount">{g.members.length}</span>
                      <span class="ggap" style={{ color: g.idx === 0 ? ACCENT : '#D5DFEC' }}>{g.idx === 0 ? 'LEADS' : g.kind === 'out' ? '' : fmt.gap(g.gapPrev)}</span>
                      {g.kind !== 'out' && <button class="gtrack" onClick={() => this.setState({ tracked: g.members[0].rider.id, mode: 'group', selAct: null })} aria-label={`Track ${groupLabel(g.kind).toLowerCase()}`}>TRACK</button>}
                    </div>
                    {g.members.map((r) => {
                      const act = live(r.rider.id, this.panelT);
                      return (
                        <button key={r.rider.id} class={'row' + (r === trackedP ? ' on' : '') + (r.rider.isViewer ? ' you' : '')} onClick={() => this.pickRider(r.rider.id)} aria-pressed={r === trackedP}>
                          <span class="c-pos">{r.rider.dq ? 'DQ' : r.pos}</span>
                          <span class="c-name" title={r.rider.fullName}>
                            <span class="sw" style={{ background: TEAM_COLOR[r.rider.side] }} />
                            <span class="nm">{r.rider.isViewer ? `${r.rider.name} (you)` : r.rider.name}</span>
                            {act && <span class="abadge" style={{ background: ACTION_STYLE[act.type].color }}>{ACTION_STYLE[act.type].short}</span>}
                          </span>
                          <span class="c-num">{r.state === 'racing' && r.wkg !== null ? r.wkg.toFixed(1) : '—'}</span>
                          <Battery frac={r.wbal} racing={r.state === 'racing'} />
                          <span class="c-gap">{r.pos === 1 ? (r.state === 'finished' ? fmt.clock(r.rider.finishTime!) : '—') : r.state === 'out' ? 'DNF' : fmt.gap(r.gapLeader)}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
                {fp.missing.length > 0 && (
                  <div>
                    <div class="ghead"><span class="gname" style={{ color: '#6B7A90' }}>NO DATA</span><span class="gcount">{fp.missing.length}</span></div>
                    {fp.missing.map((rider) => (
                      <div key={rider.id} class="row nodata">
                        <span class="c-pos">—</span>
                        <span class="c-name"><span class="sw" style={{ background: TEAM_COLOR[rider.side] }} /><span class="nm">{rider.name}</span></span>
                        <span class="c-num">—</span>
                        <span />
                        <span class="c-gap">{rider.finishPos === null ? 'DNF' : '—'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {chip && (
          <button class="schip" onClick={() => this.setState({ overlay: 'sprint' })}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B8F23A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
            {anyFin ? 'Next group to the line' : 'Final kilometre'} · open sprint view
          </button>
        )}

        {analysis && st.overlay === 'sprint' && (
          <SprintPanel
            race={race}
            sprint={analysis.finalSprint}
            t={t}
            tracked={st.tracked}
            teamColor={TEAM_COLOR}
            left={sideL}
            right={sideR}
            onPick={(id) => this.pickRider(id)}
            onReplay={(g) => { this.panelAt = 0; this.setState({ t: Math.max(0, g.startT - 12), speed: 1, playing: true, tracked: g.riders[0].rider, mode: 'group', selAct: null }); }}
            onShift={(at) => { this.seek(at); this.setState({ playing: false }); }}
            onClose={() => this.setState({ overlay: 'none', chipGone: this.arriving() })}
          />
        )}

        {analysis && st.overlay === 'tally' && (
          <Tally
            race={race}
            analysis={analysis}
            teamColor={TEAM_COLOR}
            tracked={st.tracked}
            left={16}
            right={16}
            onPick={(id) => this.pickRider(id)}
            onClose={() => this.setState({ overlay: 'none' })}
          />
        )}

        {st.overlay === 'correct' && trackedP && (
          <CorrectionWindow
            race={race}
            corrections={this.corrections}
            rider={trackedP.rider.id}
            t={t}
            selected={st.selAct}
            actions={this.actions}
            onClose={() => this.setState({ overlay: 'none' })}
            onSaved={() => this.setState({ corrSaved: st.corrSaved + 1 })}
          />
        )}

        {st.overlay === 'share' && this.props.source && (
          <ShareWindow race={race} source={this.props.source} onShared={(gist) => { this.setState({ gist }); this.loadNotes(gist); }} onClose={() => this.setState({ overlay: 'none' })} />
        )}
        {st.overlay === 'notes' && st.gist && (
          <NotesPanel
            gist={st.gist}
            notes={st.notes}
            loadErr={st.notesErr}
            t={t}
            rider={tracked ? { id: tracked.rider.id, name: tracked.rider.name } : null}
            nameOf={(id) => race.riders.find((r) => r.id === id)?.name ?? `rider ${id}`}
            onAdded={(n) => this.setState({ notes: [...(st.notes ?? []), n] })}
            onRemoved={(id) => this.setState({ notes: (st.notes ?? []).filter((n) => n.id !== id) })}
            onPick={(n) => { this.pickNote(n); this.setState({ playing: true }); }}
            onClose={() => this.setState({ overlay: 'none' })}
          />
        )}

        {analysis && st.overlay === 'analysis' && (
          <AnalysisPanel
            analysis={analysis}
            race={race}
            teamColor={TEAM_COLOR}
            tracked={st.tracked}
            left={sideL}
            right={sideR}
            onPick={(at, rider) => { this.seek(at - 5); this.setState({ tracked: rider, mode: this.followMode(), overlay: 'none' }); }}
            onClose={() => this.setState({ overlay: 'none' })}
          />
        )}

        <Timeline
          race={race}
          actions={this.actions}
          leading={this.leading}
          axis={this.axis}
          T={this.T}
          t={t}
          playing={st.playing}
          speed={st.speed}
          mode={st.mode}
          zoomText={`${c.z.toFixed(1)}×`}
          tracked={st.tracked}
          notes={st.notes ?? []}
          onNote={(n) => this.pickNote(n)}
          positions={new Map(fr.rows.map((r) => [r.rider.id, { pos: r.pos, d: r.d }]))}
          selAct={st.selAct}
          open={o.tl}
          lanesOpen={o.lanes}
          height={this.wide ? tlH : undefined}
          teamColor={TEAM_COLOR}
          sprintOpen={st.overlay === 'sprint'}
          analysisOpen={st.overlay === 'analysis'}
          hasAnalysis={!!analysis}
          onPlay={() => this.togglePlay()}
          onSpeed={(v) => this.setState({ speed: v })}
          onMode={(m) => this.setState({ mode: m, bias: 1 })}
          onZoom={(f) => this.zoomBy(f)}
          onScrub={(v) => this.seek(v)}
          onPick={(id) => this.pickRider(id)}
          onJump={(a) => this.jumpTo(a)}
          onStep={(d) => this.step(d)}
          onSprint={() => this.setState({ overlay: st.overlay === 'sprint' ? 'none' : 'sprint', chipGone: this.arriving() })}
          onAnalysis={() => this.setState({ overlay: st.overlay === 'analysis' ? 'none' : 'analysis' })}
          onToggle={() => this.toggle('tl')}
          onToggleLanes={() => this.toggle('lanes')}
        />
      </div>
    );
  }
}

/** Small W' battery with its percentage; blank without an estimate. */
function Battery({ frac, racing }: { frac: number | null; racing: boolean }) {
  if (frac === null) return <span />;
  if (!racing) return <span class="c-num" style={{ fontWeight: 400, color: '#8EA0BA' }}>—</span>;
  const pct = Math.round(frac * 100);
  const color = frac > 0.5 ? '#4ADE80' : frac > 0.25 ? '#F2B630' : '#FF3B5C';
  return (
    <span class="c-batt" title={`Estimated W' left: ${pct}%`}>
      <span class="mbatt"><i style={{ width: `${pct}%`, background: color }} /></span>
      <span class="mono">{pct}</span>
    </span>
  );
}

/** Course stretches each rider spent leading a group, m. */
function leadingStretches(race: RaceData, a: Analysis | null): Map<number, [number, number][]> {
  const out = new Map<number, [number, number][]>();
  if (!a) return out;
  for (const r of race.riders) {
    const s = r.stream;
    if (!s) continue;
    out.set(r.id, (a.leading[r.id] ?? []).map((x) => [interp(s.t, s.d, x.t0), interp(s.t, s.d, x.t1 + 1)]));
  }
  return out;
}

/** Live numbers for the tracking card: leading a group now, and the share of racing spent leading. */
function leadingOf(a: Analysis, id: number, runs: StateRun[], sec: number, tr: RiderFrame, fr: Frame) {
  let all = 0, raceAll = 0;
  for (const x of runs) {
    const len = x.t1 - x.t0 + 1;
    raceAll += len;
    all += Math.max(0, Math.min(x.t1, sec) - x.t0 + 1);
  }
  let on = 0, raceOn = 0;
  for (const x of a.leading[id] ?? []) {
    raceOn += x.t1 - x.t0 + 1;
    on += Math.max(0, Math.min(x.t1, sec) - x.t0 + 1);
  }
  const g = fr.groups[tr.group];
  const now = (a.leading[id] ?? []).some((x) => x.t0 <= sec && sec <= x.t1);
  return {
    now,
    behind: now && g ? g.members.length - 1 : 0,
    solo: !!g && g.members.length === 1 && tr.state === 'racing',
    sharePct: all ? (on / all) * 100 : 0,
    racePct: raceAll ? (raceOn / raceAll) * 100 : 0,
  };
}

/** The tracking card's line for a saved correction: "Ghost from 14:30: −12.3 s · P5 → P3". */
function ghostNote(c: Corrections, id: number): string | null {
  const e = c.effect(id);
  if (!e) return null;
  const a = Math.abs(e.dS);
  const time = Number.isFinite(e.dS) ? `${e.dS < 0 ? '−' : '+'}${a >= 60 ? fmt.clock(a) : `${a.toFixed(1)} s`}` : 'more than 15 min slower';
  return `Ghost from ${fmt.clock(e.start)}: ${time}${e.before && e.after ? ` · P${e.before} → P${e.after}` : ''}`;
}

function buildGeometry(race: RaceData): Geometry {
  const c = race.course;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [xs, ys] of [[c.x, c.y], [c.mapX, c.mapY]]) {
    for (let i = 0; i < xs.length; i++) {
      x0 = Math.min(x0, xs[i]); x1 = Math.max(x1, xs[i]);
      y0 = Math.min(y0, ys[i]); y1 = Math.max(y1, ys[i]);
    }
  }
  const k = Math.min(FIT_W / Math.max(1, x1 - x0), FIT_H / Math.max(1, y1 - y0));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const toView = (x: number, y: number): [number, number] => [VIEW_W / 2 + (x - cx) * k, VIEW_H / 2 + (y - cy) * k];

  const vx = new Float64Array(c.x.length), vy = new Float64Array(c.y.length);
  for (let i = 0; i < c.x.length; i++) [vx[i], vy[i]] = toView(c.x[i], c.y[i]);
  const view: Course = { ...c, x: vx, y: vy };
  // Draw the clean route polyline; the course itself is a rider's track with lane changes in it.
  const routeD = Array.from(c.mapX, (mx, i) => {
    const [vx0, vy0] = toView(mx, c.mapY[i]);
    return (i ? 'L' : 'M') + vx0.toFixed(1) + ' ' + vy0.toFixed(1);
  }).join(' ');
  const climbDs = c.climbs.map((cl) => pathBetween(view, cl.from, cl.to));

  const marks: MapMark[] = [];
  const addMark = (dv: number, label: string, color: string) => {
    const [x, y] = pointAt(view, dv);
    const near = marks.find((m) => Math.hypot(m.x - x, m.y - y) < MARK_MERGE);
    if (!near) marks.push({ x, y, label, color });
    else if (!near.label.split(' · ').includes(label)) near.label += ' · ' + label;
  };
  for (const m of c.marks) addMark(m.d, m.label, m.kind === 'banner' ? BANNER_COLOR : LINE_COLOR);
  for (const cl of c.climbs) addMark(cl.to, `CLIMB ${cl.grade.toFixed(1)}%`, '#FF6B86');

  return { toView, routeD, climbDs, marks };
}

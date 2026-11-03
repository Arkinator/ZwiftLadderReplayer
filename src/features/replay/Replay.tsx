import { DRAFT_COLORS, DRAFT_OPACITY, DRAFT_STEPS, draftPaths } from './draftMap';
import { DRAFT_AHEAD_M } from '../../kernel/model/draft';
import { eraNote, physicsEra } from '../../kernel/model/era';
import { Component } from 'preact';
import { FileButton, Logo } from '../../ui/kit/Chrome';
import { framed } from '../../shell/start';
import type { Analysis, StateRun } from '../../kernel/analysis';
import { interp, makeProjection, pathBetween, pointAt } from '../../kernel/model/course';
import { computeFrame, raceDuration, topPoints, type Frame, type GroupKind, type RiderFrame } from '../../kernel/model/frame';
import type { Course, RaceData } from '../../kernel/model/types';
import { batteryOptions } from '../../kernel/model/battery';
import { ACTION_STYLE, buildActions, liveAction, type Action } from './actions';
import { buildModelActions, type ModelActions } from './moveActions';
import { ReviewPanel } from './Review';
import { MoveReview, stepMove } from './MoveReview';
import { AnalysisPanel } from './Analysis';
import { JudgePanel } from './Judge';
import { CorrectionWindow } from './Correction';
import { GearWindow } from './Gear';
import { AboutWindow } from '../../ui/kit/About';
import { Corrections } from './corrections';
import { raceName, type RaceSource, type Start } from './load';
import { NotesPanel, raceShare, ShareWindow } from './Share';
import { fetchNotes, savedLogin, type GistRef, type Note } from '../../kernel/share/gist';
import { groupLabel, MinButton, RiderCard } from './Card';
import * as fmt from '../../ui/kit/format';
import { SprintPanel, SprintSheet } from './SprintPanel';
import { Tally } from './Tally';
import { CATEGORY_COLOR, colorOf, tagOf, TEAM_COLOR, type ColorOf } from '../../ui/kit/theme';
import { bundledRoute, worldMap, worldRoads, type RouteMeta } from '../../kernel/zwift/routeData';
import { courseOfRace, type RaceCourse } from '../../kernel/scout/course';
import { RouteName } from '../scout/RouteInfo';
import type { PowerRace } from '../../kernel/zwiftpower/history';
import { getTheme, getZpExplain, setZpExplain, type Theme } from '../../ui/kit/settings';
import { ZpExplain } from '../../ui/kit/ZpExplain';
import { ZpSearchMark } from '../../ui/kit/ZpMark';
import { lightColor } from '../../ui/kit/tone';
import { buildAxis, MODES, SPEEDS, timelineHeight, Timeline, TimelineBody, type Axis, type Mode } from './Timeline';

const ACCENT = TEAM_COLOR.home;
const CLIMB_COLOR = '#C93E58';
const BANNER_COLOR = '#4ADE80';
const LINE_COLOR = '#E6EEF8';
/** The click a browser sends at the end of a drag comes within this long of the pointer going up, ms. */
const DRAG_CLICK_MS = 300;
/** The route on the map: a road's width in Zwift, m, and at least this many pixels. */
const ROAD_M = 10, ROAD_MIN_PX = 3;
/**
 * The race's route, bright in a dark casing and a faint glow; the world's other rideable roads
 * thinner and dim, so the route stands out from the roads it doesn't take.
 */
const ROAD_COLORS = {
  dark: { routeFill: '#9FB6D0', routeEdge: '#03060C', routeGlow: '#8CC4FF', roadsFill: '#243A55', roadsEdge: '#070D18' },
  // Light: a white road in a slate casing, as on a paper map; not the dark ones made light (ui/kit/tone.ts), which turn it dark.
  light: { routeFill: '#FFFFFF', routeEdge: '#5A6E8A', routeGlow: '#3B82C4', roadsFill: '#F4F7FB', roadsEdge: '#B4C2D4' },
} as const;
/** Other roads' width, as a share of the route's. */
const ROADS_SHARE = 0.56;
/** Around the route the world's roads are hidden this many route widths wide: theirs and the route's data can be metres apart. */
const ROUTE_CLEAR = 1.6;
/** A direction chevron on the route every this many metres. */
const CHEVRON_M = 150;
/** The finish line across the road: chequers across it, and rows along it. */
const FINISH_CHECKS = 6, FINISH_ROWS = 2;
/**
 * Zwift's world maps in navy, for every world's style (islands, cities): three masks from the
 * image's colours, then each mask pulls the colour from land towards its own, 0–1.
 * Water: blue over red. Light: brightness above the grass, squared, so city streets stand out from
 * their blocks. Dark: Zwift's darker roads and buildings, sunk into the land: the roads are drawn
 * over the map from ZwiftMap's road network instead.
 */
const WORLD_MASKS = '-3 0 3 0 -0.6  0.4677 1.5734 0.1588 0 -0.99  -1.667 -1.667 -1.667 0 2  0 0 0 1 0';
/** The tint, in the page's colours: the light theme's are the dark ones made light (ui/kit/tone.ts). */
function worldTint(theme: Theme): string {
  const rgb = (c: string) => (theme === 'light' ? lightColor(c) : c).match(/[0-9A-F]{2}/gi)!.map((x) => parseInt(x, 16));
  const land = rgb('#0F1E32'), water = rgb('#060B16'), light = rgb('#3A587A'), dark = land;
  return [0, 1, 2].map((i) => `${(water[i] - land[i]) / 255} ${(light[i] - land[i]) / 255} ${(dark[i] - land[i]) / 255} 0 ${land[i] / 255}`).join('  ') + '  0 0 0 1 0';
}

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
/** Up to this viewport width the replay takes the phone layout: map, bottom sheet, dock and tabs. */
const PHONE_PX = 600;
/** Phone layout, px: map area below the camera tools, above the dock and tab bar; the peek card; the sheet's share of the height and its cap. */
const PHONE_TOP = 136, PHONE_DOCK = 176, PHONE_PEEK = 76, SHEET_SHARE = 0.46, SHEET_MAX = 420;
/** ←/→ skip this far, s; finer in the sprint view. */
const SKIP_S = 30, SPRINT_SKIP_S = 5;
/** Rider states as the tracking card words them; "following" there means following an attack. */
const STATE_WORDS = { following: 'on a wheel', front: 'on the front', solo: 'solo' } as const;
/** A note pops up on the map from just before its moment for this long, s of race time; longer at high speeds. */
const NOTE_LEAD_S = 2, NOTE_SHOW_S = 15, NOTE_SHOW_REAL_S = 4;
/** A note on the map shows this much of its text. */
const NOTE_CHARS = 140;

interface MapMark { x: number; y: number; label: string; color: string }

/** The world's map image, where it sits in view units. */
interface WorldImage { href: string; x: number; y: number; w: number; h: number }

interface Geometry {
  toView(x: number, y: number): [number, number];
  routeD: string;
  /** Stretches drawn over the route: the route's KOMs and sprints where known, else the climbs found in it. */
  stretches: { d: string; color: string }[];
  marks: MapMark[];
  world: WorldImage | null;
  /** View units per metre. */
  perM: number;
  /** The world's other rideable roads. */
  roadsD: string;
  /** Direction chevrons along the route: where, and its heading in degrees. */
  chevrons: { x: number; y: number; deg: number }[];
  /** The finish line, where it crosses the road, and the road's heading there in degrees. */
  finish: { x: number; y: number; deg: number };
}

interface Props {
  race: RaceData;
  analysis: Analysis | null;
  onFile(file: File): void;
  /** Opened from scouting: start here, following this rider; or reopened where it was. */
  start?: Start;
  /** Get the riders' power from ZwiftPower (an open race's power profiles, their races for the move model), then reopen here. */
  onZwiftPower?(at: Start): void;
  /** The riders' ZwiftPower races this browser has, for the move model's CP. */
  zp?: Map<number, PowerRace[]>;
  /** An open race's categories left out of the replay (their riders aren't in `race`), and to change them, reopening here. */
  hiddenCategories?: string[];
  onCategories?(hidden: string[], at: Start): void;
  /** Back to the page it was opened from: scouting, or a rider page. */
  onBack?(): void;
  /** What onBack goes back to, for its button. */
  backTo?: string;
  /** What the race was read from, for sharing it. */
  source?: RaceSource;
  /** A ladder race: scout its two line-ups as they stood before it (null: can't from here, and why). */
  onScout?: (() => void) | string;
}

type PanelKey = 'card' | 'list' | 'tl' | 'lanes';

/** The phone layout's tabs: the map alone, or a bottom sheet over it. */
type PhoneTab = 'map' | 'rider' | 'standings' | 'timeline' | 'sprint';
const PHONE_TABS: [PhoneTab, string, string][] = [
  ['map', 'Map', 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14'],
  ['rider', 'Rider', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6'],
  ['standings', 'Riders', 'M4 6h16M4 12h16M4 18h10'],
  ['timeline', 'Timeline', 'M3 12h18M7 7v10M12 9v6M17 5v14'],
  ['sprint', 'Sprint', 'M5 21V4M5 4h11l-2 4 2 4H5'],
];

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
  overlay: 'none' | 'sprint' | 'analysis' | 'judge' | 'tally' | 'share' | 'notes' | 'correct' | 'gear' | 'about' | 'review' | 'moves' | 'zp';
  /** The move review window steps past moves already reviewed. */
  skipReviewed: boolean;
  /** Whose moves the timeline and map show: Wattson's readings or the move model's (M switches). */
  moves: MoveSource;
  /** The gist the race is shared in: where its notes are. */
  gist: GistRef | null;
  /** Its notes; null while loading or when not shared. */
  notes: Note[] | null;
  notesErr: string;
  /** Bumped after a power correction is saved, so the ghost and card note redraw. */
  corrSaved: number;
  /** The sprint chip was closed while these riders came in: it shows again for the next group. */
  chipGone: number[];
  /** Phone layout: the open tab, and whether the menu of the other views is open. */
  tab: PhoneTab;
  menu: boolean;
  /** The draft drawn on the map. */
  draftMap: boolean;
  /** The world's map image didn't load (offline, or blocked): the map is drawn without it. */
  noWorld: boolean;
}

export type MoveSource = 'wattson' | 'model';
const MOVES_KEY = 'zra-moves';
function savedMoves(): MoveSource {
  try { return localStorage.getItem(MOVES_KEY) === 'model' ? 'model' : 'wattson'; } catch { return 'wattson'; }
}

/** The move review in progress on a race, kept in this browser so a reload opens it where it was. */
interface ReviewSession { open: boolean; sel: string | null; t: number; tracked: number; skip: boolean }
const sessionKey = (eventId: number) => `zra-review-session:${eventId}`;
function savedSession(eventId: number): ReviewSession | null {
  try { const v = localStorage.getItem(sessionKey(eventId)); return v ? (JSON.parse(v) as ReviewSession) : null; } catch { return null; }
}

export class Replay extends Component<Props, State> {
  private geo: Geometry;
  private T: number;
  /** The actions shown: Wattson's, or the move model's. */
  private actions: Action[];
  private wattsonActions: Action[];
  /** The move model's, worked out the first time they're shown; null when the race can't be read. */
  private modelActions: ModelActions | null | undefined;
  private axis: Axis;
  /** Per rider, the course stretches spent leading a group, m. */
  private leading: Map<number, [number, number][]>;
  /** Power corrections: what-if rides, and the saved ones shown as ghosts. */
  private corrections: Corrections;
  /** Phone: the actions as ticks under the dock's scrubber, where on the course they were. */
  private dockTicks: { id: string; left: number; width: number; color: string; op: number }[];
  private cam = { x: VIEW_W / 2, y: VIEW_H / 2, z: 1 };
  private snap = true;
  private svgEl: SVGSVGElement | null = null;
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  /** When a drag of the map last ended (performance.now()): the click that ends a drag picks no rider. */
  private dragEndAt = -Infinity;
  private u = 1; // view units per screen px
  private cw = 1440;
  private vw = 1440;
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
    this.wattsonActions = this.actions = props.analysis ? buildActions(race, props.analysis) : [];
    this.axis = buildAxis(race, this.T);
    this.leading = leadingStretches(race, props.analysis);
    this.corrections = new Corrections(race);
    this.dockTicks = [];
    // A move review open when the page was left: back to it, on the same move and moment.
    const session = props.analysis ? savedSession(race.eventId) : null;
    const resumeReview = !!session?.open && this.canReview();
    const moves = resumeReview || (savedMoves() === 'model' && this.canReview()) ? 'model' : 'wattson';
    this.useActions(moves);
    // Reopened where it was (resume) holds its time even when its rider is gone (their category hidden); the viewer is followed then.
    const start = props.start && (props.start.resume || race.riders.some((r) => r.id === props.start!.rider && r.stream)) ? props.start : null;
    const first = (start && race.riders.find((r) => r.id === start.rider && r.stream)) ?? race.riders.find((r) => r.isViewer && r.stream) ?? race.riders.find((r) => r.stream);
    this.state = {
      // A few seconds of run-up before the moment to watch.
      t: start ? Math.max(0, Math.min(this.T, start.resume ? start.t : start.t - 8)) : 0, playing: start?.resume?.playing ?? true, speed: start?.resume?.speed ?? (start ? 1 : 5), zoom: 3.4, bias: 1, mode: 'group', tracked: first?.id ?? 0, selAct: null,
      open: { card: true, list: true, tl: true, lanes: true }, overlay: 'none', moves, skipReviewed: true, chipGone: [], corrSaved: 0, tab: 'map', menu: false, draftMap: false, noWorld: false,
      gist: props.source?.gist ?? null, notes: null, notesErr: '',
    };
    if (resumeReview && session) {
      const sel = session.sel && this.actions.some((a) => a.id === session.sel) ? session.sel : null;
      Object.assign(this.state, {
        overlay: 'moves', selAct: sel, playing: false, skipReviewed: session.skip,
        t: Math.max(0, Math.min(this.T, session.t)),
        ...(race.riders.some((r) => r.id === session.tracked && r.stream) ? { tracked: session.tracked } : {}),
      });
    }
  }

  /** Keeps the move review's state for a reload (see savedSession). */
  private saveSession = () => {
    if (!this.props.analysis) return;
    const st = this.state;
    const open = st.overlay === 'moves';
    try {
      if (!open && !savedSession(this.props.race.eventId)?.open) return;
      localStorage.setItem(sessionKey(this.props.race.eventId), JSON.stringify({ open, sel: st.selAct, t: Math.round(st.t), tracked: st.tracked, skip: st.skipReviewed } satisfies ReviewSession));
    } catch { /* per-viewer convenience only */ }
  };

  componentDidUpdate(_: Props, prev: State) {
    const st = this.state;
    if (prev.overlay !== st.overlay || prev.selAct !== st.selAct || prev.skipReviewed !== st.skipReviewed || (st.overlay === 'moves' && Math.abs(prev.t - st.t) >= 5)) this.saveSession();
  }

  componentDidMount() {
    window.addEventListener('pagehide', this.saveSession);
    if (this.state.gist) this.loadNotes(this.state.gist);
    this.raf = requestAnimationFrame(this.tick);
    window.addEventListener('keydown', this.onKey);
  }

  componentWillUnmount() {
    this.saveSession();
    window.removeEventListener('pagehide', this.saveSession);
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKey);
  }

  /** Space plays/pauses, ←/→ skip SKIP_S (SPRINT_SKIP_S in the sprint view), N opens the notes to write one, M switches whose moves, R opens the move review, Escape closes the open window; anywhere except while typing or choosing in a field. */
  private onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const el = e.target as HTMLElement | null;
    const typing = !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !['range', 'checkbox', 'file'].includes((el as HTMLInputElement).type)));
    // Escape closes the open window even while typing in it (the notes' box has the focus).
    if (typing && !(e.key === 'Escape' && this.state.overlay !== 'none')) return;
    // Sharing, notes and the power correction work on the stopped replay: only Escape, to close them.
    if ((this.state.overlay === 'share' || this.state.overlay === 'notes' || this.state.overlay === 'correct' || this.state.overlay === 'gear' || this.state.overlay === 'zp') && e.key !== 'Escape') return;
    // Reviewing a move: its panel takes the letters and numbers; play, skip, M and Escape still work.
    if (this.state.overlay === 'review' && ![' ', 'ArrowLeft', 'ArrowRight', 'Escape', 'm', 'M', 'n', 'N', 'r', 'R'].includes(e.key)) return;
    // The move review window: , and . step through the moves, S skips the reviewed ones (keys its review form didn't take).
    if (this.state.overlay === 'moves' && (e.key === ',' || e.key === '.')) {
      e.preventDefault();
      this.stepModel(e.key === ',' ? -1 : 1);
      return;
    }
    if (this.state.overlay === 'moves' && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      this.setState({ skipReviewed: !this.state.skipReviewed });
      return;
    }
    if (this.state.overlay === 'moves' && ![' ', 'ArrowLeft', 'ArrowRight', 'Escape', 'm', 'M', 'n', 'N', 'r', 'R'].includes(e.key)) return;
    if (e.key === ' ') {
      e.preventDefault(); // also stops the space from clicking a focused button
      // At the end Space does nothing: starting over takes the replay button.
      if (this.state.playing || this.state.t < this.T) this.togglePlay();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const step = this.state.overlay === 'sprint' ? SPRINT_SKIP_S : SKIP_S;
      this.seek(this.state.t + (e.key === 'ArrowLeft' ? -step : step));
    } else if ((e.key === 'r' || e.key === 'R') && this.props.analysis) {
      // R: the move review window (in the model's mode; switching to it first).
      e.preventDefault();
      this.toggleReview();
    } else if ((e.key === 'm' || e.key === 'M') && this.props.analysis) {
      // M: Wattson's moves or the move model's.
      e.preventDefault();
      this.switchMoves();
    } else if ((e.key === 'n' || e.key === 'N') && this.state.gist && this.state.overlay !== 'notes') {
      // N: a note on this moment (on a shared race).
      e.preventDefault();
      this.setState({ overlay: 'notes', playing: false });
    } else if (e.key === 'Escape' && this.state.overlay !== 'none') {
      // Closes the open window (sprint view, final tally, analysis) as its close button would.
      if (typing) el!.blur();
      this.setState({ overlay: 'none', ...(this.state.overlay === 'sprint' ? { chipGone: this.arriving() } : {}) });
    }
  };

  /** The move model's actions, worked out once; null when it can't read the race. */
  /**
   * The move model and its reviews are for those reviewing moves: with a GitHub token saved (the
   * reviews are notes on the share). Without one the replay is Wattson's alone, and the model isn't run.
   */
  private canReview(): boolean {
    return !!this.props.analysis && !!savedLogin() && !!this.model();
  }

  private model(): ModelActions | null {
    if (this.modelActions === undefined) this.modelActions = buildModelActions(this.props.race, this.props.analysis, this.props.zp);
    return this.modelActions;
  }

  /** Shows one source's actions on the timeline, the map and the dock. */
  private useActions(src: MoveSource) {
    const race = this.props.race;
    this.actions = src === 'model' ? this.model()?.actions ?? [] : this.wattsonActions;
    this.dockTicks = this.actions.map((a) => {
      const s = race.riders.find((r) => r.id === a.rider)!.stream!;
      const d0 = Math.min(race.course.total, interp(s.t, s.d, a.t0)), d1 = Math.min(race.course.total, interp(s.t, s.d, a.t1));
      const faint = a.move ? a.move.tacticP < 0.6 : a.type === 'follow' || a.type === 'hold' || a.type === 'group';
      return { id: a.id, left: this.axis.xOfD(d0) * 100, width: Math.max(0.6, (this.axis.xOfD(d1) - this.axis.xOfD(d0)) * 100), color: ACTION_STYLE[a.type].color, op: faint ? 0.5 : 0.95 };
    });
  }

  /** M: Wattson's readings ⇄ the move model's (remembered in this browser). */
  private switchMoves() {
    const next: MoveSource = this.state.moves === 'model' ? 'wattson' : 'model';
    if (next === 'model' && !this.canReview()) return;
    this.useActions(next);
    try { localStorage.setItem(MOVES_KEY, next); } catch { /* per-viewer convenience only */ }
    this.setState({ moves: next, selAct: null, overlay: this.state.overlay === 'review' || this.state.overlay === 'moves' ? 'none' : this.state.overlay });
  }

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

  private get wide() { return this.cw > NARROW_PX && !this.phone; }

  private get phone() { return this.vw <= PHONE_PX; }

  /** Phone: the bottom sheet's height, px. */
  private sheetH() { return Math.min(this.ch * SHEET_SHARE, SHEET_MAX); }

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
    this.vw = window.innerWidth;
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
    const T0 = this.wide ? TOP_H : this.phone ? PHONE_TOP : 0;
    const B0 = this.wide ? this.tlHeight() + 44 : this.phone ? PHONE_DOCK + (st.tab === 'map' ? PHONE_PEEK : this.sheetH()) : 0;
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

  /** The logo: the about window as one of the replay's windows, pausing it. */
  private logo() {
    return <Logo onClick={() => this.setState({ overlay: this.state.overlay === 'about' ? 'none' : 'about', playing: false })} />;
  }

  private followMode(): Mode {
    const m = this.state.mode;
    return m === 'free' || m === 'race' ? 'rider' : m;
  }

  private endDrag = () => {
    if (this.drag?.moved) this.dragEndAt = performance.now();
    this.drag = null;
  };

  private pickRider(id: number) {
    // Only the click that ends a drag of the map; it used to block every later pick until the map was pressed again.
    if (performance.now() - this.dragEndAt < DRAG_CLICK_MS) return;
    this.panelAt = 0;
    this.setState({ tracked: id, mode: this.followMode(), selAct: null });
  }

  private seek(t: number) {
    this.panelAt = 0;
    this.setState({ t: Math.max(0, Math.min(this.T, t)) });
  }

  private jumpTo(a: Action) {
    this.panelAt = 0;
    // A move model reading opens its review, playing behind it.
    const review = a.move && (this.state.overlay === 'none' || this.state.overlay === 'review') ? { overlay: 'review' as const } : {};
    // In the move review window it stays open, on that move.
    this.setState({ t: Math.max(0, a.t0 - 4), tracked: a.rider, selAct: a.id, mode: this.followMode(), ...review });
  }

  /** Opens the move review window (in the move model's mode, switching to it first), or closes it. */
  private toggleReview() {
    if (this.state.overlay === 'moves') { this.setState({ overlay: 'none' }); return; }
    if (this.state.moves !== 'model') {
      if (!this.canReview()) return;
      this.useActions('model');
      try { localStorage.setItem(MOVES_KEY, 'model'); } catch { /* per-viewer convenience only */ }
    }
    this.setState({ moves: 'model', selAct: null, overlay: 'moves', playing: false });
  }

  /** The model's previous or next move, in the move review window. */
  private stepModel(dir: -1 | 1) {
    const st = this.state, all = this.modelActions?.actions ?? [];
    const sel = st.selAct ? all.find((a) => a.id === st.selAct) ?? null : null;
    const a = stepMove(all, st.notes ?? [], st.skipReviewed, sel, st.t, dir);
    if (a) this.jumpTo(a);
  }

  private step(dir: -1 | 1) {
    const t = this.state.t;
    const a = dir < 0 ? this.actions.filter((x) => x.t0 < t - 6).pop() : this.actions.find((x) => x.t0 > t + 5);
    if (a) this.jumpTo(a);
  }

  private toggle(k: PanelKey) {
    this.setState({ open: { ...this.state.open, [k]: !this.state.open[k] } });
  }

  /** The draft on the map at t, every frame, from the riders on screen (or near it); kept while t and the view stay. */
  private draftCache: { key: string; paths: string[] } | null = null;
  private draftAt(t: number, rows: RiderFrame[], view: [number, number, number, number]): string[] {
    const key = `${t}|${view.map((v) => v.toFixed(1)).join(',')}`;
    if (this.draftCache?.key === key) return this.draftCache.paths;
    // A rider's draft reaches DRAFT_AHEAD_M back: riders that far off screen still draw onto it.
    const [x0, y0, w, h] = view, m = (DRAFT_AHEAD_M + 5) * this.geo.perM;
    const shown = (r: RiderFrame) => { const [x, y] = this.geo.toView(r.x, r.y); return x > x0 - m && x < x0 + w + m && y > y0 - m && y < y0 + h + m; };
    const paths = draftPaths(this.props.race.course, this.geo, rows, physicsEra(this.props.race.date), shown);
    this.draftCache = { key, paths };
    return paths;
  }

  render() {
    const { race, analysis } = this.props;
    const color = colorOf(race);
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
    const withWorld = !!geo.world && !st.noWorld;
    // The route as wide as Zwift's road, and never thinner than a few pixels when zoomed out.
    const roadW = Math.max(ROAD_M * geo.perM, ROAD_MIN_PX * u);
    const roadsW = roadW * ROADS_SHARE;
    const road = ROAD_COLORS[getTheme()];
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
    const draft = st.draftMap ? this.draftAt(t, fr.rows, [c.x - vw / 2, c.y - vh / 2, vw, vh]) : null;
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
    const reviewed = st.selAct ? this.actions.find((a) => a.id === st.selAct && a.move) ?? null : null;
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

    const mapEl = (
    <div class="map">
      <svg
        class="mapsvg"
        ref={(el) => { this.svgEl = el; }}
        viewBox={`${(c.x - vw / 2).toFixed(2)} ${(c.y - vh / 2).toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`}
        preserveAspectRatio="xMidYMid slice"
        onPointerDown={(e) => { this.drag = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y, moved: false }; }}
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
        onPointerUp={this.endDrag}
        onPointerLeave={this.endDrag}
        onPointerCancel={this.endDrag}
        onWheel={(e) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * 0.0016)); }}
        role="img"
        aria-label="Race map with live rider positions"
      >
        <defs>
          <pattern id="rr-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#10283F" stroke-width={u.toFixed(4)} />
          </pattern>
          <mask id="rr-offroute" maskUnits="userSpaceOnUse" x="-3000" y="-3000" width="8000" height="7000">
            <rect x="-3000" y="-3000" width="8000" height="7000" fill="#fff" data-tone="keep" />
            <path d={geo.routeD} fill="none" stroke="#000" data-tone="keep" stroke-width={(roadW * ROUTE_CLEAR + 14 * u).toFixed(4)} stroke-linejoin="round" stroke-linecap="round" />
          </mask>
          <filter id="rr-world" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
            <feColorMatrix type="matrix" values={WORLD_MASKS} />
            <feComponentTransfer><feFuncG type="gamma" amplitude="1" exponent="2" offset="0" /></feComponentTransfer>
            <feColorMatrix type="matrix" values={worldTint(getTheme())} />
          </filter>
        </defs>
        <rect x="-3000" y="-3000" width="8000" height="7000" fill="#05080F" />
        {withWorld && geo.world && (
          <image
            href={geo.world.href} x={geo.world.x} y={geo.world.y} width={geo.world.w} height={geo.world.h}
            preserveAspectRatio="none" filter="url(#rr-world)" style={{ pointerEvents: 'none' }}
            onError={() => this.setState({ noWorld: true })}
          />
        )}
        <rect x="-3000" y="-3000" width="8000" height="7000" fill="url(#rr-grid)" opacity={withWorld ? 0.3 : 0.55} />
        {/* Over a world map the route needs more contrast than over the plain grid. */}
        {/* The world's other roads under the route: thin and dim, outline first so crossings join up. */}
        {/* The two road networks don't quite line up: hide the world's roads along the route, where they'd peek out beside it. */}
        {geo.roadsD && (
          <g mask="url(#rr-offroute)">
            <path d={geo.roadsD} fill="none" stroke={road.roadsEdge} data-tone="keep" stroke-width={(roadsW + 2.5 * u).toFixed(4)} stroke-linejoin="round" stroke-linecap="round" />
            <path d={geo.roadsD} fill="none" stroke={road.roadsFill} data-tone="keep" stroke-width={roadsW.toFixed(4)} stroke-linejoin="round" stroke-linecap="round" />
          </g>
        )}
        <path d={geo.routeD} fill="none" stroke={road.routeGlow} data-tone="keep" stroke-opacity="0.09" stroke-width={(roadW + 14 * u).toFixed(4)} stroke-linejoin="round" />
        <path d={geo.routeD} fill="none" stroke={road.routeEdge} data-tone="keep" stroke-width={(roadW + 5 * u).toFixed(4)} stroke-linejoin="round" />
        <path d={geo.routeD} fill="none" stroke={road.routeFill} data-tone="keep" stroke-width={roadW.toFixed(4)} stroke-linejoin="round" />
        {geo.stretches.map((x, i) => <path key={i} d={x.d} fill="none" stroke={x.color} stroke-width={roadW.toFixed(4)} stroke-linecap="round" />)}
        {/* The finish line on the road: chequers across it, a little wider than the road. */}
        <g transform={`translate(${geo.finish.x.toFixed(1)} ${geo.finish.y.toFixed(1)}) rotate(${geo.finish.deg.toFixed(1)})`}>
          {Array.from({ length: FINISH_CHECKS * FINISH_ROWS }, (_, i) => {
            const sq = (roadW + 5 * u) / FINISH_CHECKS, row = Math.floor(i / FINISH_CHECKS), col = i % FINISH_CHECKS;
            return <rect key={i} x={((row - FINISH_ROWS / 2) * sq).toFixed(4)} y={((col - FINISH_CHECKS / 2) * sq).toFixed(4)} width={sq.toFixed(4)} height={sq.toFixed(4)} fill={(row + col) % 2 ? '#04070D' : '#F5F7FA'} />;
          })}
        </g>
        {geo.chevrons.map((v, i) => (
          <path key={i} transform={`translate(${v.x.toFixed(1)} ${v.y.toFixed(1)}) rotate(${v.deg.toFixed(1)}) scale(${(roadW / 8).toFixed(4)})`} d="M-1 -1.6 L0.8 0 L-1 1.6"
            fill="none" stroke="#0B1626" stroke-opacity="0.6" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" />
        ))}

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

        {draft && (
          <g style={{ pointerEvents: 'none' }} opacity={DRAFT_OPACITY} aria-hidden="true">
            {draft.map((d, i) => d && <path key={i} d={d} fill={DRAFT_COLORS[i]} />)}
          </g>
        )}

        {dots.map(({ r, isT, act, label, x, y }) => {
          const fill = color(r.rider);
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
            <foreignObject x={this.phone ? -110 : -278} y={(this.phone ? -170 : -160) - i * 8} width={this.phone ? 220 : 260} height="120">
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
      {st.draftMap && (
        <div class="draftkey" style={{ bottom: `${this.wide ? tlH + 76 : this.phone ? PHONE_DOCK + (st.tab === 'map' ? PHONE_PEEK : this.sheetH()) + 30 : 32}px` }}
          title="How much less air drag a rider there would have, from the riders ahead now (Zwift's draft, as much of it as shows in the speed)">
          <span class="dk-t">Draft</span>
          {DRAFT_STEPS.map((x, i) => <span key={x}><i style={{ background: DRAFT_COLORS[i], opacity: DRAFT_OPACITY }} />{Math.round(x * 100)}%{i === DRAFT_STEPS.length - 1 ? '+' : ''}</span>)}
          <span class="dk-u">less air drag</span>
        </div>
      )}
      {withWorld && <div class="mapcredit" style={{ bottom: `${this.wide ? tlH + 52 : this.phone ? PHONE_DOCK + (st.tab === 'map' ? PHONE_PEEK : this.sheetH()) + 6 : 8}px` }}>Map © Zwift · roads: ZwiftMap · routes: zwift-data (MIT)</div>}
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
    );

    const standings = (
      <>
        <div class="rhead">
          <span class="lbl" style={{ textAlign: 'right' }}>#</span>
          <span class="lbl">Rider</span>
          <span class="lbl" style={{ textAlign: 'right' }}>W/kg</span>
          <span class="lbl" style={{ textAlign: 'right' }} title={batteryLabel().title}>{batteryLabel().short}</span>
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
                      <span class="sw" style={{ background: color(r.rider) }} />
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
                  <span class="c-name"><span class="sw" style={{ background: color(rider) }} /><span class="nm">{rider.name}</span></span>
                  <span class="c-num">—</span>
                  <span />
                  <span class="c-gap">{rider.finishPos === null ? 'DNF' : '—'}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </>
    );

    const card = trackedP && (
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
        teamColor={color(trackedP.rider)}
        teamTag={tagOf(race, trackedP.rider)}
        onPrev={() => this.pickRider(fp.rows[Math.max(0, trackedP.pos - 2)].rider.id)}
        onNext={() => this.pickRider(fp.rows[Math.min(fp.rows.length - 1, trackedP.pos)].rider.id)}
        onToggle={() => this.toggle('card')}
        onClearSel={() => this.setState({ selAct: null })}
        onCorrect={() => this.setState({ overlay: 'correct', playing: false })}
        onGear={() => this.setState({ overlay: 'gear', playing: false })}
        ghost={ghostNote(this.corrections, trackedP.rider.id)}
        sheet={this.phone}
      />
    );

    const overlays = (
      <>
        {analysis && st.overlay === 'tally' && (
          <Tally
            race={race}
            analysis={analysis}
            colorOf={color}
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

        {st.overlay === 'review' && reviewed && (
          <ReviewPanel
            race={race}
            move={reviewed}
            wattson={this.wattsonActions}
            gist={st.gist}
            notes={st.notes ?? []}
            right={sideR}
            t={t}
            onAdded={(n) => this.setState({ notes: [...(st.notes ?? []).filter((x) => x.id !== n.id), n] })}
            onReplay={() => { this.seek(reviewed.t0 - 4); this.setState({ playing: true }); }}
            onClose={() => this.setState({ overlay: 'none' })}
          />
        )}

        {st.overlay === 'moves' && this.modelActions && (
          <MoveReview
            race={race}
            model={this.modelActions}
            wattson={this.wattsonActions}
            T={this.T}
            t={t}
            selAct={st.selAct}
            notes={st.notes ?? []}
            gist={st.gist}
            left={16}
            right={16}
            skip={st.skipReviewed}
            onSkip={() => this.setState({ skipReviewed: !st.skipReviewed })}
            onSeek={(at) => this.seek(at)}
            onPick={(a) => this.jumpTo(a)}
            onStep={(d) => this.stepModel(d)}
            onAdded={(n) => this.setState({ notes: [...(st.notes ?? []).filter((x) => x.id !== n.id), n] })}
            onNext={() => this.stepModel(1)}
            onClose={() => this.setState({ overlay: 'none' })}
          />
        )}

        {st.overlay === 'about' && <AboutWindow onClose={() => this.setState({ overlay: 'none' })} />}
        {st.overlay === 'zp' && (
          <ZpExplain onGo={(off) => { if (off) setZpExplain(false); this.setState({ overlay: 'none' }); this.zwiftPower(); }} onClose={() => this.setState({ overlay: 'none' })}
            why="The ladder only has the riders' ladder races, and a zwift.com race their public rides. Their best power from all their races on ZwiftPower in the 90 days before this race gives a closer CP and W′: in the rider card, the W′ bars, the analysis and the move model."
            kept="Their races are kept in this browser for a month: this race and others with the same riders use them when opened." />
        )}
        {st.overlay === 'gear' && trackedP && (
          <GearWindow race={race} rider={trackedP.rider.id} onClose={() => this.setState({ overlay: 'none' })} />
        )}

        {st.overlay === 'share' && this.props.source && (
          <ShareWindow what={raceShare(race, this.props.source)} onShared={(gist) => { this.setState({ gist }); this.loadNotes(gist); }} onClose={() => this.setState({ overlay: 'none' })} />
        )}
        {st.overlay === 'notes' && st.gist && (
          <NotesPanel
            gist={st.gist}
            notes={st.notes}
            loadErr={st.notesErr}
            t={t}
            rider={tracked ? { id: tracked.rider.id, name: tracked.rider.name } : null}
            nameOf={(id) => race.riders.find((r) => r.id === id)?.name ?? `rider ${id}`}
            onAdded={(n) => this.setState({ notes: [...(st.notes ?? []).filter((x) => x.id !== n.id), n] })}
            onRemoved={(id) => this.setState({ notes: (st.notes ?? []).filter((n) => n.id !== id) })}
            onPick={(n) => { this.pickNote(n); this.setState({ playing: true }); }}
            onClose={() => this.setState({ overlay: 'none' })}
          />
        )}

        {analysis && st.overlay === 'judge' && (
          <JudgePanel
            race={race}
            analysis={analysis}
            t={st.t}
            left={sideL}
            right={sideR}
            onPick={(at, rider) => { this.seek(at - 5); this.setState({ tracked: rider, mode: this.followMode(), overlay: 'none' }); }}
            onClose={() => this.setState({ overlay: 'none' })}
          />
        )}

        {analysis && st.overlay === 'analysis' && (
          <AnalysisPanel
            analysis={analysis}
            race={race}
            colorOf={color}
            tracked={st.tracked}
            left={sideL}
            right={sideR}
            onPick={(at, rider) => { this.seek(at - 5); this.setState({ tracked: rider, mode: this.followMode(), overlay: 'none' }); }}
            onClose={() => this.setState({ overlay: 'none' })}
          />
        )}
      </>
    );

    if (this.phone) return this.renderPhone({ mapEl, standings, card, overlays, fp, trackedP, shown, stateNow, chip, anyFin, allFin, diff, lapText, lead, leadToGo });

    return (
      <div class="replay" style={{ '--tlh': `${tlH + 32}px` }}>
        {mapEl}

        <header class="topbar" aria-label="Race overview">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
              {this.logo()}
              <div style={{ minWidth: 0 }}>
                <div class="ttl" title={race.eventName}>{raceName(race)}</div>
                <div class="mono sub sub-route">
                  <RouteName name={race.routeName} world={race.world} meta={this.routeMeta()} course={this.routeCourse()} distanceM={race.course.total || race.distance} laps={race.laps || null} powerups={[]} teams={[]} />
                  <span class="sub-rest" title={`${race.eventName} · ${fmt.date(race.date)}`}>&nbsp;· {race.world} · {race.laps} {race.laps === 1 ? 'lap' : 'laps'} · {fmt.km(race.distance)}
                    {physicsEra(race.date) !== 'current' && <> · <span class="era-chip" title={eraNote(physicsEra(race.date))!}>{physicsEra(race.date) === 'old' ? 'old physics' : 'physics update week'}</span></>}
                    {this.props.onScout && <> · <button type="button" class="sub-link" onClick={typeof this.props.onScout === 'function' ? this.props.onScout : undefined} aria-disabled={typeof this.props.onScout === 'string'}
                      title={typeof this.props.onScout === 'string' ? this.props.onScout : `Scout both teams as they were before this race, ${framed() ? 'here (Back comes back to the race)' : 'in a new tab'}: their riders, power bests and the race planner`}>Scout the teams{framed() ? '' : ' ↗'}</button></>}
                  </span>
                </div>
              </div>
          </div>

          {race.categories ? <CategoryScore race={race} fp={fp} color={color} allFin={allFin} anyFin={anyFin} hidden={this.props.hiddenCategories ?? []} onToggle={this.props.onCategories ? (k) => this.toggleCategory(k) : undefined} /> : <div class="scorebox" aria-label="Ladder live score">
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <span class="tname" style={{ color: TEAM_COLOR.home }} title={race.teams.home.name}>{race.teams.home.tag}</span>
              <span class="mono tscore" style={{ color: diff >= 0 ? '#FFFFFF' : '#6B7A90' }}>{fp.score.home}</span>
              <span class="lbl" style={{ fontSize: '9px', color: allFin ? ACCENT : '#8EA0BA' }} title={`P1 ${top} pts … P${N} ${Math.max(0, top + 1 - N)} pts`}>{allFin ? 'FINAL' : anyFin ? 'FINISHING' : 'LIVE'}</span>
              <span class="mono tscore" style={{ color: diff <= 0 ? '#FFFFFF' : '#6B7A90' }}>{fp.score.away}</span>
              <span class="tname" style={{ color: TEAM_COLOR.away }} title={race.teams.away.name}>{race.teams.away.tag}</span>
            </div>
            <div style={{ display: 'flex', gap: '2px', width: '100%' }} aria-hidden="true">
              {fp.rows.map((r) => <div key={r.rider.id} style={{ flex: '1 1 0', height: '3px', background: color(r.rider), opacity: r.state === 'finished' ? 1 : 0.5 }} />)}
            </div>
          </div>}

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
            {this.zpWanted() && (
              <button class="btn sq36 zpbtn" onClick={() => this.zpClick()} aria-label="Their races on ZwiftPower"
                title="Their races on ZwiftPower: their best power there in the 90 days before this race, for W′ and CP (the card, the W′ bars, the analysis and the move model); in an open race their power profiles too">
                <ZpSearchMark />
              </button>
            )}
            {analysis && (
              <button class={'btn' + (st.overlay === 'tally' ? ' on' : '')} onClick={() => { this.tallyShown = true; this.setState({ overlay: st.overlay === 'tally' ? 'none' : 'tally' }); }} aria-pressed={st.overlay === 'tally'}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3" /></svg>
                Results
              </button>
            )}
            {this.props.onBack ? (
              <button class="btn" onClick={this.props.onBack} title={`Back to ${(this.props.backTo ?? 'Scouting').toLowerCase()}`}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
                {this.props.backTo ?? 'Scouting'}
              </button>
            ) : (
              <FileButton onFile={this.props.onFile} label="Load" />
            )}
          </div>
        </header>

        {!this.phone && card}

        <section class={'panel list' + (o.list ? '' : ' min')} aria-label="Riders by group">
          <div class="lhead">
            <span class="lbl">Standings</span>
            <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}>{fp.groups.length} {fp.groups.length === 1 ? 'group' : 'groups'}</span>
            <span style={{ marginLeft: 'auto' }} />
            <MinButton open={o.list} onClick={() => this.toggle('list')} what="standings" />
          </div>
          {o.list && (
            <>
              {standings}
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
            colorOf={color}
            left={sideL}
            right={sideR}
            onPick={(id) => this.pickRider(id)}
            onReplay={(g) => { this.panelAt = 0; this.setState({ t: Math.max(0, g.startT - 12), speed: 1, playing: true, tracked: g.riders[0].rider, mode: 'group', selAct: null }); }}
            onShift={(at) => { this.seek(at); this.setState({ playing: false }); }}
            onClose={() => this.setState({ overlay: 'none', chipGone: this.arriving() })}
          />
        )}

        {overlays}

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
          colorOf={color}
          sprintOpen={st.overlay === 'sprint'}
          analysisOpen={st.overlay === 'analysis'}
          hasAnalysis={!!analysis}
          judgeOpen={race.categories ? null : st.overlay === 'judge'}
          onJudge={() => this.setState({ overlay: st.overlay === 'judge' ? 'none' : 'judge', playing: false })}
          reviewOpen={st.overlay === 'moves'}
          onReview={() => this.toggleReview()}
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
          draftMap={st.draftMap}
          onDraftMap={() => this.setState({ draftMap: !st.draftMap })}
          moves={st.moves}
          model={this.modelActions?.model ?? null}
          canModel={st.moves === 'model' || this.canReview()}
          onMoves={() => this.switchMoves()}
        />
      </div>
    );
  }
  /** An open race with riders still lacking a power profile, and a page that can fetch them. */
  private route: { race: RaceData; meta: RouteMeta | null; course: RaceCourse | null } | null = null;

  /** The route card's facts: zwift-data's, and the race's own profile from the finishers' track. */
  private routeInfo() {
    const { race } = this.props;
    if (this.route?.race !== race) {
      const meta = bundledRoute(race.routeName, race.world);
      this.route = { race, meta, course: courseOfRace(race.course, meta ? meta.distanceKm * 1000 : null) };
    }
    return this.route;
  }

  private routeMeta() { return this.routeInfo().meta; }

  private routeCourse() { return this.routeInfo().course; }

  /** An open race's riders without power profiles, or riders whose ZwiftPower races this browser hasn't read. */
  private zpWanted(): boolean {
    const { race, onZwiftPower, zp } = this.props;
    if (!onZwiftPower) return false;
    return (!!race.categories && race.riders.some((r) => r.stream && !r.profile)) || race.riders.some((r) => r.stream && !zp?.has(r.id));
  }

  /** The ZwiftPower button: what it does first (unless switched off), else straight there. */
  private zpClick() {
    if (getZpExplain()) this.setState({ overlay: 'zp', playing: false });
    else this.zwiftPower();
  }

  /** Off to ZwiftPower; the race comes back with profiles, opened where it is now. Must run in the click, for the tab. */
  private zwiftPower() {
    const at = this.here();
    this.setState({ playing: false });
    this.props.onZwiftPower?.(at);
  }

  /** Shows or hides a category's riders (an open race's header); one stays shown (one with ride data: ReplayPage). */
  toggleCategory(k: string) {
    const { race, hiddenCategories: hidden = [], onCategories } = this.props;
    const next = hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k];
    if (onCategories && next.length < (race.categories ?? []).length) onCategories(next, this.here());
  }

  /** Where the replay is, to reopen it right here. */
  here(): Start {
    const st = this.state;
    return { t: st.t, rider: st.tracked, resume: { speed: st.speed, playing: st.playing } };
  }

  /** Phone: the map with a bottom sheet per tab, a playback dock and a tab bar (design: Race Replay — mobile). */
  private renderPhone(v: {
    mapEl: preact.JSX.Element; standings: preact.JSX.Element; card: preact.JSX.Element | null | undefined; overlays: preact.JSX.Element;
    fp: Frame; trackedP: RiderFrame | undefined; shown: Action | null; stateNow: keyof typeof STATE_WORDS | null; chip: boolean;
    anyFin: boolean; allFin: boolean; diff: number; lapText: string; lead: RiderFrame | undefined; leadToGo: number;
  }) {
    const { race, analysis } = this.props;
    const color = colorOf(race);
    const st = this.state;
    const { fp, trackedP: tr } = v;
    const tab = st.tab === 'sprint' && !analysis ? 'map' : st.tab;
    const setTab = (k: PhoneTab) => this.setState({ tab: k, menu: false, ...(st.tab === 'sprint' && k !== 'sprint' ? { chipGone: this.arriving() } : {}) });
    const modeLabel = MODES.find((m) => m[0] === st.mode)![1].replace(/^Follow /, '');
    const act = v.shown ? ACTION_STYLE[v.shown.type] : null;
    const wb = tr?.wbal ?? null;
    const wbColor = wb === null ? '#8EA0BA' : wb > 0.5 ? '#4ADE80' : wb > 0.25 ? '#F2B630' : '#FF3B5C';
    const x = this.axis.xOfT(st.t);
    const ended = !st.playing && st.t >= this.T;
    const menuItem = (label: string, on: () => void, d: string) => (
      <button class="mmenu-i" onClick={() => { this.setState({ menu: false }); on(); }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>
        {label}
      </button>
    );
    const sheetTitle = PHONE_TABS.find((k) => k[0] === tab)![1];

    return (
      <div class="replay phone" style={{ '--sheet': `${Math.round(this.sheetH())}px` }}>
        {v.mapEl}

        <header class="panel mtop" aria-label="Race overview">
          {this.logo()}
          <div class="mscore" aria-label={race.categories ? 'Riders home by category' : 'Ladder live score'}>
            <div class="msrow">
              {race.categories ? (
                <>
                  {race.categories.map((k) => {
                    const rows = fp.rows.filter((r) => r.rider.category === k), off = (this.props.hiddenCategories ?? []).includes(k);
                    return (
                      <button key={k} type="button" class={`mtag cattoggle${off ? ' off' : ''}`} style={{ color: CATEGORY_COLOR[k] ?? (rows[0] ? color(rows[0].rider) : undefined) }} aria-pressed={!off}
                        disabled={!this.props.onCategories} onClick={() => this.toggleCategory(k)} title={off ? `${k}: hidden; tap to show` : `${k}: ${rows.filter((r) => r.state === 'finished').length} of ${rows.length} home; tap to hide`}>
                        {k}{!off && <span class="mono" style={{ color: '#8EA0BA', marginLeft: '3px', fontWeight: 400 }}>{rows.length}</span>}
                      </button>
                    );
                  })}
                  <span class="lbl" style={{ fontSize: '9px', color: v.allFin ? ACCENT : '#8EA0BA' }}>{v.allFin ? 'FINAL' : v.anyFin ? 'FINISHING' : 'LIVE'}</span>
                </>
              ) : (
                <>
                  <span class="mtag" style={{ color: TEAM_COLOR.home }}>{race.teams.home.tag}</span>
                  <span class="mono mpts" style={{ color: v.diff >= 0 ? '#FFFFFF' : '#6B7A90' }}>{fp.score.home}</span>
                  <span class="lbl" style={{ fontSize: '9px', color: v.allFin ? ACCENT : '#8EA0BA' }}>{v.allFin ? 'FINAL' : v.anyFin ? 'FINISHING' : 'LIVE'}</span>
                  <span class="mono mpts" style={{ color: v.diff <= 0 ? '#FFFFFF' : '#6B7A90' }}>{fp.score.away}</span>
                  <span class="mtag" style={{ color: TEAM_COLOR.away }}>{race.teams.away.tag}</span>
                </>
              )}
            </div>
            <div class="mpips" aria-hidden="true">
              {fp.rows.map((r) => <div key={r.rider.id} style={{ flex: '1 1 0', height: '3px', background: color(r.rider), opacity: r.state === 'finished' ? 1 : 0.5 }} />)}
            </div>
            <div class="mono msub">LAP {v.lapText} · {v.lead?.state === 'finished' ? 'LEADER FINISHED' : `${fmt.km(v.leadToGo)} TO GO`}</div>
          </div>
          <div style={{ display: 'flex', gap: '4px' }}>
            <button class={'ibtn' + (st.menu ? ' on' : '')} onClick={() => this.setState({ menu: !st.menu })} aria-expanded={st.menu} aria-label="More: results, analysis, sharing">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
            </button>
            {this.props.onBack ? (
              <button class="ibtn" onClick={this.props.onBack} aria-label={`Back to ${(this.props.backTo ?? 'Scouting').toLowerCase()}`}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
              </button>
            ) : (
              <label class="ibtn file" aria-label="Load a saved race replay HTML file">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 15v5h16v-5" /></svg>
                <input type="file" accept=".html,.htm,text/html" onChange={(e) => { const i = e.currentTarget as HTMLInputElement; const f = i.files?.[0]; if (f) this.props.onFile(f); i.value = ''; }} />
              </label>
            )}
          </div>
        </header>

        {st.menu && (
          <nav class="panel mmenu" aria-label="More views">
            {analysis && menuItem('Results', () => { this.tallyShown = true; this.setState({ overlay: 'tally' }); }, 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3')}
            {this.zpWanted() && menuItem('ZwiftPower', () => this.zpClick(), 'M13 2 4 14h7l-1 8 9-12h-7z')}
            {analysis && menuItem('Analysis', () => this.setState({ overlay: 'analysis' }), 'M4 20V10M10 20V4M16 20v-7M22 20H2')}
            {analysis && !race.categories && menuItem('Judge the moves', () => this.setState({ overlay: 'judge', playing: false }), 'M3 17l6-6 4 4 8-8M15 7h6v6')}
            {typeof this.props.onScout === 'function' && menuItem('Scout the teams', this.props.onScout, 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5')}
            {this.props.source && menuItem('Share', () => this.setState({ overlay: 'share', playing: false }), 'M8.6 13.5l6.8 4M15.4 6.5l-6.8 4M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0z')}
            {analysis && (st.moves === 'model' || this.canReview()) && menuItem(st.moves === 'model' ? "Wattson's moves" : 'Move model', () => this.switchMoves(), 'M4 6h16M4 12h10M4 18h13')}
            {analysis && st.moves === 'model' && menuItem('Review the moves', () => this.toggleReview(), 'M3 17l6-6 4 4 8-8')}
            {menuItem(st.draftMap ? 'Hide the draft' : 'Show the draft', () => this.setState({ draftMap: !st.draftMap }), 'M3 12h4M9 8l12-4v16L9 16z')}
            {st.gist && menuItem('Notes', () => this.setState({ overlay: 'notes', playing: false }), 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z')}
          </nav>
        )}

        <div class="mtools">
          <div class="selwrap">
            <select aria-label="Camera" class="sel" value={st.mode} onChange={(e) => this.setState({ mode: (e.currentTarget as HTMLSelectElement).value as Mode, bias: 1 })}>
              {MODES.map(([m, label]) => <option key={m} value={m}>{label}</option>)}
            </select>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </div>
          <div class="seg" role="group" aria-label="Map zoom">
            <button onClick={() => this.zoomBy(1 / 1.4)} aria-label="Zoom out"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14" /></svg></button>
            <span class="segl" style={{ minWidth: '34px', justifyContent: 'center' }}>{this.cam.z.toFixed(1)}×</span>
            <button onClick={() => this.zoomBy(1.4)} aria-label="Zoom in"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
          </div>
        </div>

        {v.chip && tab !== 'sprint' && (
          <button class="mchip" onClick={() => setTab('sprint')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B8F23A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
            {v.anyFin ? 'Next group to the line' : 'Final kilometre'}
          </button>
        )}

        {tab === 'map' && tr && (
          <button class="panel mpeek" onClick={() => setTab('rider')} aria-label={`Open rider details for ${tr.rider.name}`}>
            <span class="mpk-l">
              <span class="lbl" style={{ fontSize: '9px' }}>Tracking · {modeLabel}</span>
              <span class="mpk-n">{tr.rider.isViewer ? `${tr.rider.name} (you)` : tr.rider.name} <span class="mono" style={{ fontSize: '10px', fontWeight: 400, color: color(tr.rider) }}>{tagOf(race, tr.rider)}</span></span>
              <span class="acttype" style={{ fontSize: '10px', color: act ? act.color : '#8EA0BA' }}>{act ? act.label.toUpperCase() : v.stateNow ? STATE_WORDS[v.stateNow].toUpperCase() : tr.state === 'finished' ? 'FINISHED' : 'RIDING'}</span>
            </span>
            <span class="mpk-s"><span class="mpk-v">{tr.state === 'racing' && tr.wkg !== null ? tr.wkg.toFixed(1) : '—'}</span><span class="slbl">W/kg</span></span>
            {wb !== null && <span class="mpk-s"><span class="mpk-v" style={{ color: wbColor }}>{Math.round(wb * 100)}%</span><span class="slbl">{batteryLabel().short}</span></span>}
            <span class="mpk-p">P{tr.pos}</span>
          </button>
        )}

        {tab !== 'map' && (
          <section class="panel msheet" aria-label={sheetTitle}>
            {tab === 'rider' && <div class="sbody">{v.card}</div>}
            {tab === 'standings' && (
              <>
                <div class="shd">
                  <span class="lbl">Standings</span>
                  <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}>{fp.groups.length} {fp.groups.length === 1 ? 'group' : 'groups'}</span>
                </div>
                <div class="sbody flexcol">{v.standings}</div>
              </>
            )}
            {tab === 'timeline' && (
              <>
                <div class="shd">
                  <span class="lbl">Timeline</span>
                  <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}>{this.actions.length} actions · tap one to jump there</span>
                </div>
                <div class="sbody mtl">
                  <TimelineBody
                    race={race}
                    actions={this.actions}
                    leading={this.leading}
                    axis={this.axis}
                    t={st.t}
                    tracked={st.tracked}
                    notes={st.notes ?? []}
                    onNote={(n) => this.pickNote(n)}
                    positions={new Map(this.frameAt(st.t).rows.map((r) => [r.rider.id, { pos: r.pos, d: r.d }]))}
                    selAct={st.selAct}
                    lanesOpen
                    compact
                    colorOf={color}
                    onScrub={(at) => this.seek(at)}
                    onPick={(id) => this.pickRider(id)}
                    onJump={(a) => this.jumpTo(a)}
                  />
                </div>
              </>
            )}
            {tab === 'sprint' && analysis && (
              <>
                <div class="shd">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B8F23A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
                  <span class="stitle" style={{ fontSize: '13px' }}>FINAL SPRINT</span>
                  <span class="mono" style={{ marginLeft: 'auto', fontSize: '11px', color: '#8EA0BA' }}>{analysis.finalSprint?.groups.length ?? 0} group sprints</span>
                </div>
                <div class="sbody">
                  <SprintSheet
                    race={race}
                    sprint={analysis.finalSprint}
                    t={st.t}
                    tracked={st.tracked}
                    colorOf={color}
                    onPick={(id) => this.pickRider(id)}
                    onReplay={(g) => { this.panelAt = 0; this.setState({ t: Math.max(0, g.startT - 12), speed: 1, playing: true, tracked: g.riders[0].rider, mode: 'group', selAct: null }); }}
                    onShift={(at) => { this.seek(at); this.setState({ playing: false }); }}
                  />
                </div>
              </>
            )}
          </section>
        )}

        <section class="panel dock" aria-label="Playback">
          <div class="drow">
            <button class="play" onClick={() => this.togglePlay()} aria-label={ended ? 'Replay from the start' : st.playing ? 'Pause' : 'Play'}>
              {ended
                ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 3v6h6" /></svg>
                : st.playing
                  ? <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" /><rect x="14" y="5" width="4" height="14" /></svg>
                  : <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>}
            </button>
            <div class="mono" style={{ fontSize: '13px', color: '#8EA0BA', whiteSpace: 'nowrap' }}><span style={{ color: '#fff', fontWeight: 700 }}>{fmt.clock(st.t)}</span> / {fmt.clock(this.T)}</div>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: '4px' }}>
              {this.actions.length > 0 && (
                <>
                  <button class="ibtn" onClick={() => this.step(-1)} aria-label="Jump to previous action"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg></button>
                  <button class="ibtn" onClick={() => this.step(1)} aria-label="Jump to next action"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg></button>
                </>
              )}
              <button class="ibtn spd" onClick={() => this.setState({ speed: SPEEDS[(SPEEDS.indexOf(st.speed) + 1) % SPEEDS.length] })} aria-label={`Playback speed ${st.speed}×, tap to change`}>{st.speed}×</button>
            </div>
          </div>
          <div class="dscrub">
            <svg class="dterr" viewBox="0 0 1000 30" preserveAspectRatio="none" aria-hidden="true">
              {this.axis.zones.map((z, i) => <rect key={i} x={(z.x * 1000).toFixed(1)} y="0" width={Math.max(2, z.w * 1000).toFixed(1)} height="30" fill={z.color} fill-opacity="0.14" />)}
              {this.axis.bands.map((b, i) => <path key={i} d={b.d} fill={b.color} />)}
              {this.axis.laps.map((lx) => <line key={lx} x1={lx * 1000} y1="0" x2={lx * 1000} y2="30" stroke="#3FD7FF" stroke-opacity="0.5" stroke-dasharray="2 2" vector-effect="non-scaling-stroke" />)}
            </svg>
            <div class="dticks" aria-hidden="true">
              {this.dockTicks.map((k) => <span key={k.id} style={{ left: `${k.left.toFixed(3)}%`, width: `${k.width.toFixed(3)}%`, background: k.color, opacity: k.op }} />)}
            </div>
            <div class="dhead" style={{ left: `${(x * 100).toFixed(3)}%` }} />
            <input
              class="scrub"
              type="range"
              min="0"
              max="10000"
              step="1"
              value={Math.round(x * 10000)}
              onInput={(e) => this.seek(this.axis.tOfX(Number((e.currentTarget as HTMLInputElement).value) / 10000))}
              aria-label="Replay position, by the leader's distance"
              aria-valuetext={fmt.clock(st.t)}
            />
          </div>
        </section>

        <nav class="mtabs" aria-label="Views" style={{ gridTemplateColumns: `repeat(${analysis ? 5 : 4}, minmax(0, 1fr))` }}>
          {PHONE_TABS.filter((k) => k[0] !== 'sprint' || analysis).map(([k, label, d]) => (
            <button key={k} class={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)} aria-current={tab === k ? 'page' : undefined}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {v.overlays}
      </div>
    );
  }
}

/** The battery column's name and tooltip: the effort battery, or W' behind the switch (battery.ts). */
function batteryLabel(): { short: string; title: string } {
  return batteryOptions().display === 'effort'
    ? { short: 'EFF', title: 'Effort battery: drains with the work above CP, refills fast below it (half back in about 26 s). It reads high and is not a drop or blow-up prediction' }
    : { short: "W'", title: "Estimated W' left" };
}

/** Small battery with its percentage; blank without an estimate. */
function Battery({ frac, racing }: { frac: number | null; racing: boolean }) {
  if (frac === null) return <span />;
  if (!racing) return <span class="c-num" style={{ fontWeight: 400, color: '#8EA0BA' }}>—</span>;
  const pct = Math.round(frac * 100);
  const color = frac > 0.5 ? '#4ADE80' : frac > 0.25 ? '#F2B630' : '#FF3B5C';
  return (
    <span class="c-batt" title={`${batteryLabel().title}: ${pct}%`}>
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
  // The route's KOMs and sprints, on every lap, if its data is bundled; else the climbs found in it.
  const route = bundledRoute(race.routeName, race.world);
  const known = route?.segments.filter((sg) => sg.type !== 'segment') ?? [];
  const stretches = known.length
    ? Array.from({ length: c.laps }, (_, k) => c.lapStarts[k] ?? c.lapStarts[0] + k * route!.distanceKm * 1000).flatMap((at) =>
      known.map((sg) => ({ from: at + sg.fromKm * 1000, to: Math.min(c.total, at + sg.toKm * 1000), color: sg.type === 'climb' ? CLIMB_COLOR : BANNER_COLOR })))
      .filter((x) => x.from < x.to)
      .map((x) => ({ d: pathBetween(view, x.from, x.to), color: x.color }))
    : c.climbs.map((cl) => ({ d: pathBetween(view, cl.from, cl.to), color: CLIMB_COLOR }));

  // The route polyline in view coords: marks sit on the road's centre line, not on the rider's lane.
  const rx = Array.from(c.mapX, (mx, i) => toView(mx, c.mapY[i]));
  const onRoute = ([x, y]: [number, number]): { p: [number, number]; deg: number } => {
    let best = Infinity, p: [number, number] = [x, y], deg = 0;
    for (let i = 1; i < rx.length; i++) {
      const [ax, ay] = rx[i - 1], [bx, by] = rx[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
      const qx = ax + dx * f, qy = ay + dy * f, dist = Math.hypot(qx - x, qy - y);
      if (dist < best) { best = dist; p = [qx, qy]; deg = (Math.atan2(dy, dx) * 180) / Math.PI; }
    }
    return { p, deg };
  };

  const marks: MapMark[] = [];
  const addMark = (dv: number, label: string, color: string, at?: [number, number]) => {
    const [x, y] = onRoute(at ? toView(...at) : pointAt(view, dv)).p;
    const near = marks.find((m) => Math.hypot(m.x - x, m.y - y) < MARK_MERGE);
    if (!near) marks.push({ x, y, label, color });
    else if (!near.label.split(' · ').includes(label)) near.label += ' · ' + label;
  };
  for (const m of c.marks) addMark(m.d, m.label, m.kind === 'banner' ? BANNER_COLOR : LINE_COLOR, m.at);
  for (const cl of c.climbs) addMark(cl.to, `CLIMB ${cl.grade.toFixed(1)}%`, '#FF6B86');

  // Zwift's map image of the world, placed at its corners (latitude and longitude) like the riders.
  const map = c.origin ? worldMap(race.world) : null;
  let world: WorldImage | null = null;
  if (map && c.origin) {
    const project = makeProjection(c.origin[0], c.origin[1]);
    const [[n, w], [so, e]] = map.bounds;
    const [x0v, y0v] = toView(...project(n, w)), [x1v, y1v] = toView(...project(so, e));
    world = { href: map.imageUrl, x: x0v, y: y0v, w: x1v - x0v, h: y1v - y0v };
  }

  // Every rideable road of the world, in the same projection.
  let roadsD = '';
  if (c.origin) {
    const project = makeProjection(c.origin[0], c.origin[1]);
    roadsD = worldRoads(race.world).map((line) => {
      let d = '';
      for (let i = 0; i < line.length; i += 2) {
        const [vx0, vy0] = toView(...project(line[i], line[i + 1]));
        d += (i ? 'L' : 'M') + vx0.toFixed(1) + ' ' + vy0.toFixed(1);
      }
      return d;
    }).join(' ');
  }

  // Which way the route runs: a chevron every CHEVRON_M along it.
  const chevrons: Geometry['chevrons'] = [];
  for (let i = 1, run = CHEVRON_M / 2; i < c.mapX.length; i++) {
    const [ax, ay] = toView(c.mapX[i - 1], c.mapY[i - 1]), [bx, by] = toView(c.mapX[i], c.mapY[i]);
    const m = Math.hypot(bx - ax, by - ay) / k;
    for (run -= m; run <= 0; run += CHEVRON_M) {
      const f = 1 + run / (m || 1);
      chevrons.push({ x: ax + (bx - ax) * f, y: ay + (by - ay) * f, deg: (Math.atan2(by - ay, bx - ax) * 180) / Math.PI });
    }
  }

  // The finish line where its banner is, if it is one, across the road's centre line.
  const finAt = c.marks.find((m) => m.kind === 'finish')?.at;
  const fin = onRoute(finAt ? toView(...finAt) : pointAt(view, c.total));
  const finish = { x: fin.p[0], y: fin.p[1], deg: fin.deg };

  return { toView, routeD, stretches, marks, world, perM: k, roadsD, chevrons, finish };
}

/** An open race's header: each category with how many of its riders are home, over the same pips; a click hides or shows it. */
function CategoryScore({ race, fp, color, allFin, anyFin, hidden, onToggle }: { race: RaceData; fp: Frame; color: ColorOf; allFin: boolean; anyFin: boolean; hidden: string[]; onToggle?(k: string): void }) {
  return (
    <div class="scorebox" aria-label="Riders home by category">
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
        {(race.categories ?? []).map((k) => {
          const rows = fp.rows.filter((r) => r.rider.category === k), off = hidden.includes(k);
          const home = rows.filter((r) => r.state === 'finished').length;
          return (
            <button key={k} type="button" class={`catscore cattoggle${off ? ' off' : ''}`} aria-pressed={!off} disabled={!onToggle} onClick={() => onToggle?.(k)}
              title={off ? `${k}: hidden. Click to show its riders` : `${k}: ${home} of ${rows.length} riders home. Click to hide its riders`}>
              <span class="tname" style={{ color: CATEGORY_COLOR[k] ?? (rows[0] ? color(rows[0].rider) : undefined) }}>{k}</span>
              {off ? <span class="mono">–</span> : <span class="mono">{home}<span style={{ color: '#6B7A90' }}>/{rows.length}</span></span>}
            </button>
          );
        })}
        <span class="lbl" style={{ fontSize: '9px', color: allFin ? ACCENT : '#8EA0BA' }}>{allFin ? 'FINAL' : anyFin ? 'FINISHING' : 'LIVE'}</span>
      </div>
      <div style={{ display: 'flex', gap: '2px', width: '100%' }} aria-hidden="true">
        {fp.rows.map((r) => <div key={r.rider.id} style={{ flex: '1 1 0', height: '3px', background: color(r.rider), opacity: r.state === 'finished' ? 1 : 0.5 }} />)}
      </div>
    </div>
  );
}


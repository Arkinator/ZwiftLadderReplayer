import { eraNote, physicsEra } from '../../kernel/model/era';
import { useMemo, useRef, useState } from 'preact/hooks';
import { BAR_S, BARS, CHECK_M, distanceAt, standingWith, WINDOW_S, type Capped, type Changes, type CorrectionModel } from '../../kernel/model/correction';
import { interp } from '../../kernel/model/course';
import type { RaceData, Side } from '../../kernel/model/types';
import { Choice } from '../../ui/kit/Dialog';
import * as fmt from '../../ui/kit/format';
import { tipHandlers } from '../../ui/kit/Info';
import { colorOf } from '../../ui/kit/theme';
import { ZONE_INFO, zoneOf, ZONES, zoneRange } from '../../ui/kit/zones';
import { ACTION_STYLE, liveAction, type Action } from './actions';
import type { Corrections } from './corrections';

// Power correction: how would the race have ended if a rider had judged an effort differently?
// A 2:30 window, one bar per 2 s coloured by Zwift power zone: drag the bars up or down. Changes
// stay where they are when the window moves. The stretch being worked on (the window and every
// change) may not spend more W′ above CP than the rider did there in the race, nor run W′ empty,
// nor go above their peak power. Above, the whole race's power with the window in it and the
// rider's actions to jump to; below, the gap to the race winner from the window to the line.

const ACCENT = '#FC6719';
const CAP_COLOR = '#FF3B5C';
const CP_COLOR = '#3FD7FF';
const WBAL_COLOR = '#4ADE80';
const RACED = '#E6EEF8';
const GOOD = '#4ADE80', WARN = '#FFB020', BAD = '#FF7A2F', MUTED = '#8EA0BA';
/** Editor and graph drawing sizes, in their view boxes. */
const EW = 1000, EH = 230, GW = 1000, GH = 200, OH = 30;
/** Arrow keys on a handle change a bar by this much, W. */
const KEY_STEP_W = 10;
/** An action's window starts this long before it, s; with nothing to anchor on, the window is centred on the replay's moment. */
const LEAD_S = 30;
/** The arrows beside the editor move the window this far, s. */
const SCROLL_S = 30;
/** The whole-race strip averages power over this long, s. */
const BLOCK_S = 15;
/** The gap graph starts this long before the window, s, and its zooms. */
const GAP_LEAD_S = 30;
type GapZoom = 'window' | 'next' | 'line' | 'race';
const GAP_ZOOMS: [GapZoom, string][] = [['window', 'Window'], ['next', '+5 km'], ['line', 'To the line'], ['race', 'Whole race']];
type GapFit = 'near' | 'all';
const GAP_FITS: [GapFit, string][] = [['near', 'Near me'], ['all', 'Everyone']];
/** "Near me": the height fits other riders where they are this close to the rider, s. */
const NEAR_S = 30;
/** "+5 km": that far past the window, m. */
const NEXT_M = 5000;
/** The course profile behind the gap graph: points across, and the share of the height it may take. */
const PROFILE_N = 240, PROFILE_H = 0.4;

interface Props {
  race: RaceData;
  corrections: Corrections;
  rider: number;
  /** Where the replay is, s, and the action picked on the timeline, if any: where the window opens. */
  t: number;
  selected: string | null;
  actions: Action[];
  onClose(): void;
  /** After a save, so the map and card show the ghost. */
  onSaved(): void;
}

/** "+12.3 s", "−1:04". */
function signed(s: number): string {
  if (!Number.isFinite(s)) return '—';
  if (Math.abs(s) < 0.05) return '0.0 s';
  const a = Math.abs(s);
  return (s < 0 ? '−' : '+') + (a >= 60 ? fmt.clock(a) : `${a.toFixed(1)} s`);
}

const sameChanges = (a: Changes, b: Changes) => {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => b[Number(k)] !== undefined && Math.abs(a[Number(k)] - b[Number(k)]) < 0.5);
};

export function CorrectionWindow({ race, corrections: c, rider: first, t, selected, actions, onClose, onSaved }: Props) {
  const [riderId, setRiderId] = useState(() => (c.model(first) ? first : c.riders.find((x) => c.model(x.id))?.id ?? first));
  // The changes being worked on, per rider, kept while switching between riders.
  const [drafts, setDrafts] = useState<Map<number, Changes>>(new Map());
  const m = c.model(riderId);
  if (!m) {
    return (
      <Shell onClose={onClose} head={null}>
        <p class="hint">No rider in this race can be corrected: that needs a rider who reached the line with power data, after at least {fmt.clock(WINDOW_S)} of racing.</p>
      </Shell>
    );
  }
  /** Where the window opens: at the changes, else around the picked or ongoing action, else around the replay's moment. */
  const opening = () => {
    const ch = drafts.get(riderId) ?? c.saved.get(riderId);
    const first = ch && m.changed(ch);
    if (first) return m.clampStart(m.barStart(first[0]) - LEAD_S);
    const sel = selected ? actions.find((a) => a.id === selected && a.rider === riderId) : null;
    const anchor = sel ?? liveAction(actions, riderId, t);
    return m.clampStart(anchor ? anchor.t0 - LEAD_S : t - WINDOW_S / 2);
  };
  return (
    <Editor
      key={riderId}
      race={race} c={c} m={m} actions={actions.filter((a) => a.rider === riderId)} drafts={drafts} opening={opening}
      onDraft={(e) => setDrafts(new Map(drafts).set(riderId, e))}
      onSavedDraft={() => { const d = new Map(drafts); d.delete(riderId); setDrafts(d); onSaved(); }}
      onRider={setRiderId}
      onClose={onClose}
    />
  );
}

function Editor({ race, c, m, actions, drafts, opening, onDraft, onSavedDraft, onRider, onClose }: {
  race: RaceData;
  c: Corrections;
  m: CorrectionModel;
  actions: Action[];
  drafts: Map<number, Changes>;
  opening(): number;
  onDraft(ch: Changes): void;
  onSavedDraft(): void;
  onRider(id: number): void;
  onClose(): void;
}) {
  const r = m.rider, riderId = r.id;
  const color = colorOf(race);
  const [capped, setCapped] = useState<Capped | null>(null);
  const [hover, setHover] = useState(-1);
  const [dragK, setDragK] = useState(-1);
  // The bar last changed (place in the window): its new value is shown above it.
  const [touched, setTouched] = useState(-1);
  const [gapZoom, setGapZoom] = useState<GapZoom>('line');
  const [gapFit, setGapFit] = useState<GapFit>('near');
  const gapScale = useRef<{ key: string; lo: number; hi: number } | null>(null);
  // Where the window is; the changes don't depend on it.
  const [start, setStart] = useState(opening);
  const drag = useRef<{ k: number; w: number; rect: DOMRect; ymax: number } | null>(null);
  const total = race.course.total;
  const winner = race.riders.filter((x) => x.finishTime !== null && x.lineTime !== null && !x.dq).sort((a, b) => a.finishTime! - b.finishTime!)[0] ?? r;

  const saved = c.saved.get(riderId) ?? null;
  const draft = drafts.get(riderId);
  const changes: Changes = draft ?? saved ?? {};
  const unsaved = !!draft && !sameChanges(draft, saved ?? {});
  const span = m.changed(changes);
  const k0 = m.barAt(start), end = start + WINDOW_S;
  // The window's bars: raced, and with the changes.
  const base = Array.from({ length: BARS }, (_, i) => m.raced(k0 + i));
  const watts = Array.from({ length: BARS }, (_, i) => m.watts(changes, k0 + i));
  const ride = c.ride(riderId, changes)!;
  const ev = m.stretch(changes, start);
  const bal = m.balance(changes, start);

  const update = (next: Changes, cap: Capped | null = null) => {
    onDraft(next);
    setCapped(cap);
  };
  /** Sets window bars (by their place in the window) to new watts. */
  const setBars = (list: [number, number][]) => {
    const next = { ...changes };
    let cap: Capped | null = null;
    for (const [i, w] of list) cap = m.setBar(next, k0 + i, w, start) ?? cap;
    update(next, cap);
  };
  const moveTo = (s0: number) => { setStart(m.clampStart(s0)); setCapped(null); setHover(-1); setTouched(-1); };
  const cappedAt = capped ? capped.k - k0 : -1;

  // Whole-race strip: power by zone, with the window and the changed stretch
  const raceS = Math.max(1, m.tLine - m.t0);
  // With the changes, so a changed stretch shows its new zones.
  const over = m.blocks(BLOCK_S, changes).map((b) => ({ x: ((b.t - m.t0) / raceS) * EW, w: (BLOCK_S / raceS) * EW + 0.6, color: zoneOf(b.w / m.ftp)[2] }));
  /** Centres the window where the pointer is on the strip. */
  const stripTo = (clientX: number, el: HTMLElement) => {
    const rc = el.getBoundingClientRect();
    moveTo(m.t0 + ((clientX - rc.left) / rc.width) * raceS - WINDOW_S / 2);
  };
  const stripDrag = useRef(false);
  const chips = actions.map((a) => ({
    a,
    on: Math.abs(m.clampStart(a.t0 - LEAD_S) - start) < 3,
    label: `${ACTION_STYLE[a.type].label} ${fmt.clock(a.t0)}`,
  }));

  // Editor geometry
  const xOf = (k: number) => (k / BARS) * EW;
  // One scale for the whole race, so the graph holds still while bars are dragged or the window
  // moves: the hardest 2 s of the race with room above, up to the rider's peak (the most a bar may take).
  const raceTop = useMemo(() => {
    let top = 0;
    for (let k = 0, n = m.barAt(m.lastStart) + BARS; k < n; k++) top = Math.max(top, m.raced(k));
    return top;
  }, [m]);
  const ymax = Math.ceil(Math.max(m.cp * 1.8, Math.min(m.peak * 1.05, raceTop * 1.3), raceTop * 1.05) / 100) * 100;
  const Y = (w: number) => EH - (Math.min(w, ymax) / ymax) * EH;
  const zone = (w: number) => zoneOf(w / m.ftp);
  /** A zone's hint: its range for this rider, and how much of the window is in it. */
  const zoneTip = (name: string) => {
    const [a, b] = zoneRange(name);
    const z = ZONES.find((x) => x[1] === name)!;
    const pct = b === Infinity ? `${Math.round(a * 100)} % and up` : `${Math.round(a * 100)}–${Math.round(b * 100) - 1} %`;
    const w = (f: number) => Math.round(f * m.ftp);
    const watt = b === Infinity ? `${w(a)} W and up` : `${w(a)}–${w(b) - 1} W`;
    const wkg = kg ? (b === Infinity ? `${(w(a) / kg).toFixed(1)} and up` : `${(w(a) / kg).toFixed(1)}–${((w(b) - 1) / kg).toFixed(1)}`) : '—';
    const n = watts.filter((x) => zone(x)[1] === name).length, nRaced = base.filter((x) => zone(x)[1] === name).length;
    return {
      title: `${name} · ${ZONE_INFO[name].name}`,
      text: ZONE_INFO[name].text,
      color: z[2],
      rows: [
        ['Share of FTP', pct],
        ['Watts', watt],
        ['W/kg', wkg],
        ['In this window', `${n * BAR_S} s${n !== nRaced ? ` (raced ${nRaced * BAR_S} s)` : ''}`],
      ] as [string, string][],
    };
  };
  const iAt = (clientX: number, rect: DOMRect) => Math.max(0, Math.min(BARS - 1, Math.floor(((clientX - rect.left) / rect.width) * BARS)));
  const wAt = (clientY: number, rect: DOMRect, ym: number) => (1 - (clientY - rect.top) / rect.height) * ym;
  const xlabels = [0, 30, 60, 90, 120, 150].map((s) => ({ left: (s / WINDOW_S) * 100, text: fmt.clock(start + s), color: s === 0 || s === WINDOW_S ? RACED : MUTED }));
  const wgrid: number[] = [];
  for (let w = 200; w < ymax; w += ymax > 1200 ? 400 : 200) wgrid.push(w);
  const WY = (b: number) => EH - (Math.max(0, b) / m.wPrime) * (EH - 5);
  const wline = (ser: Float64Array) => 'M' + Array.from(ser, (b, s) => `${((s / (ser.length - 1)) * EW).toFixed(1)} ${WY(b).toFixed(1)}`).join(' L');
  const kg = r.weightKg;
  // The course under the window, by where the corrected ride is each moment, behind the bars.
  const eProfile = (() => {
    const c0 = race.course;
    const eles = Array.from({ length: PROFILE_N + 1 }, (_, k) => interp(c0.d, c0.ele, distanceAt(m.xs, ride.t, start + (k / PROFILE_N) * WINDOW_S)));
    const elo = Math.min(...eles), ehi = Math.max(...eles), rise = Math.max(10, ehi - elo);
    const py = (e: number) => EH - ((e - elo) / rise) * EH * PROFILE_H;
    const line = eles.map((e, k) => `${k ? 'L' : 'M'}${((k / PROFILE_N) * EW).toFixed(1)} ${py(e).toFixed(1)}`).join(' ');
    const d0 = distanceAt(m.xs, ride.t, start), d1 = distanceAt(m.xs, ride.t, end);
    const grade = d1 - d0 > 1 ? ((interp(c0.d, c0.ele, d1) - interp(c0.d, c0.ele, d0)) / (d1 - d0)) * 100 : 0;
    return { line, fill: `${line} L${EW} ${EH} L0 ${EH} Z`, elo, ehi, grade };
  })();

  // Finish, place, ladder
  const dS = ride.t[ride.t.length - 1] - m.tRaced[m.tRaced.length - 1];
  const before = standingWith(race, riderId), after = standingWith(race, riderId, dS);
  const side = r.side, other: Side = side === 'home' ? 'away' : 'home';
  const swing = (after.score[side] - after.score[other]) - (before.score[side] - before.score[other]);
  const finRaced = r.finishTime ?? r.lineTime!;

  // Gap to the race winner by when each reached each point (line times, not the official ones),
  // over the stretch the zoom shows.
  const winA = Math.max(0, m.racedAt(start - GAP_LEAD_S)), winB = Math.min(total, m.racedAt(end + GAP_LEAD_S));
  const [xA, xB] = gapZoom === 'window' ? [winA, winB]
    : gapZoom === 'next' ? [winA, Math.min(total, m.racedAt(end) + NEXT_M)]
    : gapZoom === 'line' ? [winA, total]
    : [0, total];
  const gap = useMemo(() => {
    const idx: number[] = [];
    for (let k = 0; k < m.xs.length; k++) if (m.xs[k] >= xA - CHECK_M && m.xs[k] <= xB + CHECK_M) idx.push(k);
    const tW = idx.map((k) => c.arrival(winner.id, m.xs[k]));
    const othersG = race.riders.filter((x) => x.id !== riderId && x.stream).map((x) => ({ r: x, g: idx.map((k, j) => c.arrival(x.id, m.xs[k]) - tW[j]) }));
    // The last point in view, for the labels on the right.
    let last = idx.length - 1;
    while (last > 0 && m.xs[idx[last]] > xB) last--;
    return { idx, tW, othersG, last };
  }, [xA, xB]);
  const X = (x: number) => ((x - xA) / Math.max(1, xB - xA)) * GW;
  const gRaced = gap.idx.map((k, j) => m.tRaced[k] - gap.tW[j]);
  const gCorr = gap.idx.map((k, j) => ride.t[k] - gap.tW[j]);
  const inView = (j: number) => m.xs[gap.idx[j]] >= xA && m.xs[gap.idx[j]] <= xB;
  // The height fits this rider's lines and the others' where they are in view: every rider's
  // ("Everyone", the winner always in), or only where they ride within NEAR_S of this rider ("Near me").
  const near = gapFit === 'near';
  const own = [gRaced, gCorr].flatMap((arr) => arr.filter((g, j) => Number.isFinite(g) && inView(j)));
  const others = gap.othersG.filter((o) => !o.r.dq).flatMap((o) => o.g.filter((g, j) => Number.isFinite(g) && inView(j)
    && (!near || Math.min(Math.abs(g - gCorr[j]), Math.abs(g - gRaced[j])) <= NEAR_S)));
  const ref = [...own, ...others];
  const gmin = Math.min(...(near ? [] : [0]), ...ref), gmax = Math.max(gmin + 10, ...ref);
  const pad = Math.max(gapZoom === 'window' ? 2 : 5, (gmax - gmin) * 0.35);
  // The scale holds still while a bar is dragged, and afterwards only grows (for this rider, window
  // and zoom), so the graph doesn't jump about while a correction is worked out.
  let lo = gmin - pad * 0.5, hi = gmax + pad;
  const scaleKey = `${riderId}|${start}|${gapZoom}|${gapFit}`;
  const was = gapScale.current;
  if (was && was.key === scaleKey) {
    if (dragK >= 0) { lo = was.lo; hi = was.hi; }
    else { lo = Math.min(lo, was.lo); hi = Math.max(hi, was.hi); }
  }
  gapScale.current = { key: scaleKey, lo, hi };
  const GY = (g: number) => Math.max(0, Math.min(GH, 6 + ((g - lo) / (hi - lo)) * (GH - 12)));
  const gpath = (arr: number[]) => {
    let d = '', pen = false;
    arr.forEach((g, j) => {
      if (!Number.isFinite(g)) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${X(m.xs[gap.idx[j]]).toFixed(1)} ${GY(g).toFixed(1)} `;
      pen = true;
    });
    return d;
  };
  const range = hi - lo;
  const gStep = range > 120 ? 30 : range > 50 ? 10 : range > 20 ? 5 : range > 8 ? 2 : 1;
  const ggrid: number[] = [];
  for (let g = Math.ceil(lo / gStep) * gStep; g <= hi; g += gStep) ggrid.push(g);
  const winLine = winner.lineTime!, myLine = r.lineTime!;
  // Labels on the right: the gaps where the view ends (the line, unless zoomed in).
  const at = gap.last, atLine = xB >= total;
  const ends: { g: number; text: string; color: string; top?: number }[] = [{ g: gCorr[at], text: `${r.name} ${signed(gCorr[at])}`, color: ACCENT }];
  if (Math.abs(gCorr[at] - gRaced[at]) > 0.3) ends.push({ g: gRaced[at], text: 'raced', color: RACED });
  gap.othersG
    .filter((o) => !o.r.dq && Number.isFinite(o.g[at]) && o.g[at] >= lo && o.g[at] <= hi)
    .sort((p, q) => Math.abs(p.g[at] - gCorr[at]) - Math.abs(q.g[at] - gCorr[at]))
    .slice(0, 4)
    .forEach((o) => ends.push({ g: o.g[at], text: o.r.name, color: color(o.r) }));
  ends.sort((p, q) => p.g - q.g);
  let lastTop = -100;
  for (const e of ends) { let tp = (GY(e.g) / GH) * 100; if (tp - lastTop < 8) tp = lastTop + 8; lastTop = tp; e.top = Math.min(100, tp); }
  // Near me: the riders off the scale where the view ends, ahead and behind.
  const off = near ? gap.othersG.filter((o) => !o.r.dq && Number.isFinite(o.g[at])) : [];
  const offAhead = off.filter((o) => o.g[at] < lo).length, offBehind = off.filter((o) => o.g[at] > hi).length;
  const gxlabels = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ left: f * 100, text: f === 1 && atLine ? 'finish' : `km ${((xA + f * (xB - xA)) / 1000).toFixed(1)}`, color: f === 1 ? RACED : MUTED }));
  const wx0 = X(m.racedAt(start)), wx1 = X(m.racedAt(end));
  // The bar being dragged, or the last one changed: where the corrected ride is while riding it.
  const markK = dragK >= 0 ? dragK : touched;
  const mark = markK >= 0 && markK < BARS ? (() => {
    const t = start + markK * BAR_S, x0 = X(distanceAt(m.xs, ride.t, t)), x1 = X(distanceAt(m.xs, ride.t, t + BAR_S));
    return { x: x0, w: Math.max(3, x1 - x0) };
  })() : null;
  // The course profile over the stretch in view, along the bottom, and its climbs.
  const profile = useMemo(() => {
    const c0 = race.course;
    const eles = Array.from({ length: PROFILE_N + 1 }, (_, k) => interp(c0.d, c0.ele, xA + (k / PROFILE_N) * (xB - xA)));
    const elo = Math.min(...eles), ehi = Math.max(...eles), rise = Math.max(10, ehi - elo);
    const py = (e: number) => GH - ((e - elo) / rise) * GH * PROFILE_H;
    const line = eles.map((e, k) => `${k ? 'L' : 'M'}${((k / PROFILE_N) * GW).toFixed(1)} ${py(e).toFixed(1)}`).join(' ');
    const climbs = c0.climbs.filter((cl) => cl.to > xA && cl.from < xB).map((cl) => ({ x: X(Math.max(xA, cl.from)), w: X(Math.min(xB, cl.to)) - X(Math.max(xA, cl.from)), grade: cl.grade }));
    return { line, fill: `${line} L${GW} ${GH} L0 ${GH} Z`, elo, ehi, climbs };
  }, [xA, xB]);

  const save = () => {
    c.save(riderId, changes);
    setCapped(null);
    onSavedDraft();
  };

  const head = (
    <>
      <div class="selwrap">
        <label class="lbl" for="corr-rider" style={{ marginRight: '8px' }}>Rider</label>
        <select id="corr-rider" class="sel" value={String(riderId)} onChange={(e) => onRider(Number((e.currentTarget as HTMLSelectElement).value))}>
          {c.riders.map((x) => <option key={x.id} value={String(x.id)}>{x.name}{c.saved.has(x.id) ? '  · saved' : ''}</option>)}
        </select>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </div>
      <span class="cstat" style={{ color: unsaved ? WARN : saved ? GOOD : MUTED, borderColor: unsaved ? WARN : saved ? GOOD : MUTED }}>{unsaved ? 'UNSAVED' : saved ? 'SAVED' : 'AS RACED'}</span>
      <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px' }}>
        <button class="btn" onClick={() => { update({}); setTouched(-1); }} disabled={!span} title="Back to the race: every change of this rider">Reset</button>
        <button class="btn primary" onClick={save} disabled={!unsaved}>Save</button>
      </div>
    </>
  );

  // W′: what is left at the hardest point from the stretch's start to the finish. This is the
  // limit itself, so the meter and the caps always agree.
  const spare = ev.low - ev.floor;
  const atCap = spare < 300;
  const budPct = Math.max(0, Math.min(100, (Math.max(0, ev.low) / m.wPrime) * 100));
  const budColor = atCap ? CAP_COLOR : spare < 1500 ? WARN : GOOD;
  const wEnd = bal.now[bal.now.length - 1], wLow = Math.min(...bal.now);
  const pct = (b: number) => `${Math.round((Math.max(0, b) / m.wPrime) * 100)}%`;
  const kj = (j: number) => (Math.max(0, j) / 1000).toFixed(1);
  const capWhy = capped
    ? capped.why === 'empty'
      ? `capped: W′ would run empty${capped.at !== undefined ? ` at ${fmt.clock(capped.at)}` : ''}; ease off somewhere first`
      : `capped at the rider’s peak power (${Math.round(m.peak)} W)`
    : '';
  const hk = hover;
  const hoverText = hk >= 0 && hk < BARS
    ? `${dragK >= 0 ? 'Painting · ' : ''}${fmt.clock(start + hk * BAR_S)}–${fmt.clock(start + (hk + 1) * BAR_S)} · ${Math.round(watts[hk])} W${kg ? ` · ${(watts[hk] / kg).toFixed(1)} W/kg` : ''} · ${Math.round((watts[hk] / m.ftp) * 100)}% FTP ${zone(watts[hk])[1]} · raced ${Math.round(base[hk])} W`
    : 'Drag up or down to set a bar; sweep sideways while dragging to paint several bars at once. Arrow keys work on a focused handle.';

  return (
    <Shell onClose={onClose} head={head} era={eraNote(physicsEra(race.date))}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
          <span class="lbl">Window · {fmt.clock(WINDOW_S)}</span>
          <span class="mono" style={{ fontSize: '13px', fontWeight: 700, color: '#fff' }}>{fmt.clock(start)} – {fmt.clock(end)}</span>
          <span class="mono" style={{ fontSize: '11px', color: MUTED }}>km {(m.racedAt(start) / 1000).toFixed(1)} – {(Math.min(total, m.racedAt(end)) / 1000).toFixed(1)}</span>
          {chips.length > 0 && (
            <div role="group" aria-label="Move the window to an action" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {chips.map((ch) => <button key={ch.a.id} class={'chip' + (ch.on ? ' on' : '')} aria-pressed={ch.on} onClick={() => moveTo(ch.a.t0 - LEAD_S)}>{ch.label}</button>)}
            </div>
          )}
        </div>
        <div
          class="cover"
          role="slider"
          tabIndex={0}
          aria-label="Window position on the whole race’s power by zone: drag or click to move it, arrow keys move it 30 s"
          aria-valuemin={m.t0}
          aria-valuemax={m.lastStart}
          aria-valuenow={start}
          aria-valuetext={`${fmt.clock(start)} to ${fmt.clock(end)}`}
          onPointerDown={(e) => {
            const el = e.currentTarget as HTMLDivElement;
            try { el.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
            stripDrag.current = true;
            stripTo(e.clientX, el);
          }}
          onPointerMove={(e) => { if (stripDrag.current) stripTo(e.clientX, e.currentTarget as HTMLDivElement); }}
          onPointerUp={() => { stripDrag.current = false; }}
          onPointerCancel={() => { stripDrag.current = false; }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            e.stopPropagation();
            moveTo(start + (e.key === 'ArrowLeft' ? -SCROLL_S : SCROLL_S));
          }}
        >
          <svg viewBox={`0 0 ${EW} ${OH}`} preserveAspectRatio="none" class="cfill" aria-hidden="true">
            {over.map((o, j) => <rect key={j} x={o.x} y={0} width={o.w} height={OH} fill={o.color} fill-opacity="0.75" />)}
          </svg>
          {span && <span class="cspan" style={{ left: `${((m.barStart(span[0]) - m.t0) / raceS) * 100}%`, width: `${((m.barStart(span[1] + 1) - m.barStart(span[0])) / raceS) * 100}%` }} />}
          <span class="cwinbox" style={{ left: `${((start - m.t0) / raceS) * 100}%`, width: `${(WINDOW_S / raceS) * 100}%` }} />
        </div>
        <div class="mono" style={{ fontSize: '11px', color: span ? WARN : MUTED, marginTop: '4px', minHeight: '14px' }}>
          {span
            ? `Changed: ${fmt.clock(m.barStart(span[0]))} – ${fmt.clock(m.barStart(span[1] + 1))}${m.barStart(span[0]) < start || m.barStart(span[1] + 1) > end ? ' · partly outside this window; it stays as it is when the window moves' : ''}`
            : 'Nothing changed yet. Move the window with the arrows, an action, or by dragging along the strip; changes stay put.'}
        </div>
      </div>

      <div class="cbud">
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '5px', gap: '8px' }}>
            <span class="lbl cbud-l">W′ left at the hardest point · {fmt.clock(ev.from)} to the finish</span>
            <span class="mono cbud-v" style={{ fontSize: '12px', color: '#D5DFEC' }}><b style={{ color: budColor }}>{kj(ev.low)}</b> kJ at {fmt.clock(ev.lowAt)} · raced {kj(ev.racedLow)} kJ at {fmt.clock(ev.racedLowAt)}</span>
          </div>
          <div class="cmeter" aria-hidden="true"><i style={{ width: `${budPct}%`, background: budColor }} /></div>
        </div>
        <span class="mono" style={{ fontSize: '12px', fontWeight: 700, color: budColor, minWidth: '120px', textAlign: 'right' }}>{atCap ? 'EMPTY' : `${kj(spare)} kJ to spare`}</span>
        <span class="mono cbud-x" style={{ fontSize: '11px', color: MUTED }}>
          W′ {pct(bal.now[0])} at the window’s start → {pct(wEnd)} at its end (raced {pct(bal.raced[bal.raced.length - 1])}) · lowest {pct(wLow)} · {kj(ev.spent)} kJ above CP {fmt.clock(ev.from)} – {fmt.clock(ev.to)} (raced {kj(ev.racedSpent)}) · CP {Math.round(m.cp)} W · FTP {Math.round(m.ftp)} W
          {m.energyFrom === 'race' ? ' · CP and W′ from this race only' : ''}{m.assumedBody ? ` · ${r.weightKg === null ? 'weight' : 'height'} unknown, assumed` : ''}
        </span>
        <span class="mono cbud-v" style={{ fontSize: '11px', color: CAP_COLOR, textAlign: 'right' }}>{capped ? `${fmt.clock(m.barStart(capped.k))} · ${capWhy}` : ''}</span>
      </div>

      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '8px' }}>
          <span class="lbl">Power per {BAR_S} s · drag to set, sweep to paint</span>
          <span class="legend" style={{ flexWrap: 'wrap' }}>
            {ZONES.map((z) => <button key={z[1]} type="button" class="zl" style={{ background: z[2], color: z[1] === 'Z6' ? '#fff' : undefined, marginRight: 0 }} aria-label={`${z[1]} ${ZONE_INFO[z[1]].name}`} {...tipHandlers(zoneTip(z[1]))}>{z[1]}</button>)}
            <span><i style={{ background: 'transparent', borderTop: `2px dashed ${RACED}`, height: 0 }} />raced</span>
            <span><i style={{ background: 'transparent', borderTop: `1.5px dashed ${CP_COLOR}`, height: 0 }} />CP</span>
            <span><i style={{ background: 'transparent', borderTop: `2px solid ${WBAL_COLOR}`, height: 0 }} />W′ balance</span>
          </span>
        </div>
        <div class="cscroll">
        <button class="carrow" onClick={() => moveTo(start - SCROLL_S)} disabled={start <= m.t0} aria-label={`Window ${SCROLL_S} seconds earlier`} title={`${SCROLL_S} s earlier`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <div
          class="cedit"
          onPointerDown={(e) => {
            const el = e.currentTarget as HTMLDivElement;
            const rect = el.getBoundingClientRect();
            const k = iAt(e.clientX, rect), w = wAt(e.clientY, rect, ymax);
            try { el.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
            drag.current = { k, w, rect, ymax };
            setDragK(k);
            setHover(k);
            setBars([[k, w]]);
            setTouched(k);
          }}
          onPointerMove={(e) => {
            const g = drag.current;
            const rect = g?.rect ?? (e.currentTarget as HTMLDivElement).getBoundingClientRect();
            const k = iAt(e.clientX, rect);
            if (!g) { if (k !== hover) setHover(k); return; }
            // Paint: every bar between the last and the current pointer snaps to the line between them.
            const w = wAt(e.clientY, g.rect, g.ymax);
            const n = Math.abs(k - g.k), dir = k >= g.k ? 1 : -1;
            const list: [number, number][] = [];
            for (let j = 0; j <= n; j++) list.push([g.k + dir * j, n ? g.w + ((w - g.w) * j) / n : w]);
            g.k = k; g.w = w;
            setDragK(k);
            setHover(k);
            setBars(list);
            setTouched(k);
          }}
          onPointerUp={() => { drag.current = null; setDragK(-1); }}
          onPointerCancel={() => { drag.current = null; setDragK(-1); }}
          onPointerLeave={() => { if (!drag.current) setHover(-1); }}
          aria-label="Power editor for the window"
        >
          <svg viewBox={`0 0 ${EW} ${EH}`} preserveAspectRatio="none" class="cfill" aria-hidden="true">
            <path d={eProfile.fill} fill="#FFFFFF" fill-opacity="0.07" />
            {wgrid.map((w) => <line key={w} x1={0} y1={Y(w)} x2={EW} y2={Y(w)} stroke="#FFFFFF" stroke-opacity="0.06" vector-effect="non-scaling-stroke" />)}
            {watts.map((w, k) => (
              <rect key={k} x={xOf(k) + 0.6} y={Y(w)} width={Math.max(0, EW / BARS - 1.2)} height={Math.max(0, EH - Y(w))} fill={cappedAt === k ? CAP_COLOR : zone(w)[2]} fill-opacity="0.85" />
            ))}
            <path d={eProfile.line} fill="none" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="1.2" vector-effect="non-scaling-stroke" />
            <path d={base.map((b, k) => `${k ? 'L' : 'M'}${xOf(k).toFixed(1)} ${Y(b).toFixed(1)} L${xOf(k + 1).toFixed(1)} ${Y(b).toFixed(1)}`).join(' ')} fill="none" stroke={RACED} stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />
            <line x1={0} y1={Y(m.cp)} x2={EW} y2={Y(m.cp)} stroke={CP_COLOR} stroke-width="1.2" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />
            <path d={wline(bal.raced)} fill="none" stroke={WBAL_COLOR} stroke-opacity="0.5" stroke-width="1.2" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />
            <path d={wline(bal.now)} fill="none" stroke={WBAL_COLOR} stroke-width="2" vector-effect="non-scaling-stroke" />
          </svg>
          {/* Watts on the left, the same lines in W/kg on the right; W′ is marked inside the right edge. */}
          {wgrid.map((w) => <span key={w} class="cyl" style={{ top: `${(Y(w) / EH) * 100}%` }}>{w} W</span>)}
          {kg && wgrid.map((w) => <span key={w} class="cyr" style={{ top: `${(Y(w) / EH) * 100}%` }}>{(w / kg).toFixed(1)}</span>)}
          {kg && <span class="cyr unit" style={{ top: '-6%' }}>W/kg</span>}
          <span class="cprof mono" style={{ bottom: 'auto', top: '4px' }}>profile {Math.round(eProfile.elo)}–{Math.round(eProfile.ehi)} m · {eProfile.grade >= 0 ? '+' : '−'}{Math.abs(eProfile.grade).toFixed(1)} % avg</span>
          <span class="cwl" style={{ top: '2%' }}>W′ 100%</span>
          <span class="cwl" style={{ top: '97%' }}>W′ 0%</span>
          {watts.map((w, k) => (
            <button
              key={k}
              class={'chd' + (cappedAt === k ? ' capped' : '') + (dragK === k ? ' on' : '')}
              style={{ left: `${((k + 0.5) / BARS) * 100}%`, top: `${(Y(w) / EH) * 100}%` }}
              onPointerDown={(e) => e.preventDefault()}
              onFocus={() => setHover(k)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                e.stopPropagation();
                setBars([[k, w + (e.key === 'ArrowUp' ? KEY_STEP_W : -KEY_STEP_W)]]);
                setTouched(k);
              }}
              aria-label={`${fmt.clock(start + k * BAR_S)} to ${fmt.clock(start + (k + 1) * BAR_S)}: ${Math.round(w)} watts, zone ${zone(w)[1]}, raced ${Math.round(base[k])}. Arrow keys change by ${KEY_STEP_W} watts.`}
            />
          ))}
          {touched >= 0 && touched < BARS && (() => {
            // One label, above the last bar changed; it is wider than a bar, so near an edge it is
            // anchored to that side, and near the top it goes just under the bar's top instead.
            const w = watts[touched], z = zone(w);
            const left = ((touched + 0.5) / BARS) * 100, top = (Y(w) / EH) * 100;
            const tx = left < 12 ? '-6px' : left > 88 ? 'calc(-100% + 6px)' : '-50%';
            const ty = top < 16 ? '10px' : 'calc(-100% - 10px)';
            return (
              <span class="cval mono" style={{ left: `${left}%`, top: `${top}%`, transform: `translate(${tx}, ${ty})`, borderColor: z[2] }} role="status">
                <b>{Math.round(w)} W</b>{kg ? ` · ${(w / kg).toFixed(1)} W/kg` : ''} · {z[1]}
                {Math.abs(w - base[touched]) >= 0.5 && <span class="dim"> · raced {Math.round(base[touched])}</span>}
              </span>
            );
          })()}
          {xlabels.map((x) => <span key={x.text} class="cxl" style={{ left: `${x.left}%`, color: x.color }}>{x.text}</span>)}
        </div>
        <button class="carrow" onClick={() => moveTo(start + SCROLL_S)} disabled={start >= m.lastStart} aria-label={`Window ${SCROLL_S} seconds later`} title={`${SCROLL_S} s later`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
        </button>
        </div>
        <div class="mono" style={{ fontSize: '11px', color: '#D5DFEC', marginTop: '24px', minHeight: '16px' }}>{hoverText}</div>
      </div>

      <div class="csum">
        <div>
          <div class="lbl" style={{ fontSize: '9px' }}>Finish time</div>
          <div class="csv">{Number.isFinite(dS) ? fmt.clock(finRaced + dS) : '—'}</div>
          <div class="csd" style={{ color: dS < -0.05 ? GOOD : dS > 0.05 ? BAD : MUTED }}>
            {!Number.isFinite(dS) ? 'more than 15 min slower' : Math.abs(dS) < 0.05 ? 'same as raced' : `${signed(dS)} vs raced ${fmt.clock(finRaced)}`}
          </div>
        </div>
        <div>
          <div class="lbl" style={{ fontSize: '9px' }}>Position</div>
          <div class="csv">{before.line ? `P${before.line} → P${after.line}` : '—'}</div>
          <div class="csd" style={{ color: MUTED }}>
            {r.dq ? `disqualified${before.line ? ' · ' : ''}` : ''}
            {before.line && after.line ? (after.line < before.line ? `gains ${before.line - after.line} ${before.line - after.line === 1 ? 'place' : 'places'}` : after.line > before.line ? `loses ${after.line - before.line} ${after.line - before.line === 1 ? 'place' : 'places'}` : 'no change') : ''}
          </div>
        </div>
        {!race.categories && (
          <div>
            <div class="lbl" style={{ fontSize: '9px' }}>Ladder score</div>
            <div class="csv">{race.teams.home.tag} {after.score.home} : {after.score.away} {race.teams.away.tag}</div>
            <div class="csd" style={{ color: swing > 0 ? GOOD : swing < 0 ? BAD : MUTED }}>
              was {before.score.home} : {before.score.away}{swing ? ` · ${swing > 0 ? '+' : '−'}${Math.abs(swing)} swing for ${race.teams[side].tag}` : ''}
            </div>
          </div>
        )}
        <div>
          <div class="lbl" style={{ fontSize: '9px' }}>Time in the draft</div>
          <div class="csv">{Math.round(ride.draft * 100)}%</div>
          <div class="csd" style={{ color: MUTED }}>raced {Math.round(ride.draftRaced * 100)}% · a wheel within about 8 m</div>
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '8px' }}>
          <span class="lbl">Time gap to the race winner</span>
          <span class="mono" style={{ fontSize: '11px', color: MUTED }}>other riders as raced · they don’t react to the correction</span>
          <Choice label="Zoom" value={gapZoom} options={GAP_ZOOMS} onPick={setGapZoom} />
          <Choice label="Height" value={gapFit} options={GAP_FITS} onPick={setGapFit} />
          <span class="legend" style={{ marginLeft: 'auto' }}>
            <span><i style={{ background: ACCENT }} />{r.name} corrected</span>
            <span><i style={{ background: 'transparent', borderTop: `2px dashed ${RACED}`, height: 0 }} />{r.name} raced</span>
            <span><i style={{ background: 'rgba(255,255,255,.14)' }} />profile</span>
          </span>
        </div>
        <div class="cgap">
          <svg viewBox={`0 0 ${GW} ${GH}`} preserveAspectRatio="none" class="cfill" role="img" aria-label={`${r.name} reaches the line ${signed(myLine + dS - winLine)} after the winner with the correction, ${signed(myLine - winLine)} as raced`}>
            <defs><clipPath id="cgap-view"><rect x={0} y={0} width={GW} height={GH} /></clipPath></defs>
            {profile.climbs.map((cl, j) => <rect key={j} x={cl.x} y={0} width={Math.max(1, cl.w)} height={GH} fill="#FF4D6D" fill-opacity="0.06" />)}
            <path d={profile.fill} fill="#FFFFFF" fill-opacity="0.06" />
            <path d={profile.line} fill="none" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="1" vector-effect="non-scaling-stroke" />
            <rect x={wx0} y={0} width={Math.max(2, wx1 - wx0)} height={GH} fill="#FFFFFF" fill-opacity="0.07" />
            {mark && <rect x={mark.x} y={0} width={mark.w} height={GH} fill={ACCENT} fill-opacity="0.45" />}
            {ggrid.map((g) => <line key={g} x1={0} y1={GY(g)} x2={GW} y2={GY(g)} stroke="#FFFFFF" stroke-opacity={g === 0 ? 0.18 : 0.06} vector-effect="non-scaling-stroke" />)}
            <g clip-path="url(#cgap-view)">
              {gap.othersG.map((o) => <path key={o.r.id} d={gpath(o.g)} fill="none" stroke={color(o.r)} stroke-opacity="0.35" stroke-width="1" vector-effect="non-scaling-stroke" />)}
              <path d={gpath(gRaced)} fill="none" stroke={RACED} stroke-width="1.6" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" />
              <path d={gpath(gCorr)} fill="none" stroke={ACCENT} stroke-width="2.6" vector-effect="non-scaling-stroke" />
            </g>
          </svg>
          {ggrid.map((g) => <span key={g} class="cyl" style={{ top: `${(GY(g) / GH) * 100}%` }}>{g === 0 ? 'winner' : `${g > 0 ? '+' : '−'}${Math.abs(g)} s`}</span>)}
          <span class="cprof mono">{Math.round(profile.elo)}–{Math.round(profile.ehi)} m{profile.climbs.length ? ` · climb ${profile.climbs.map((cl) => `${cl.grade.toFixed(1)} %`).join(', ')}` : ''}</span>
          {offAhead > 0 && <span class="coff mono" style={{ top: '4px' }}>↑ {offAhead} {offAhead === 1 ? 'rider' : 'riders'} further ahead</span>}
          {offBehind > 0 && <span class="coff mono" style={{ bottom: '18px' }}>↓ {offBehind} {offBehind === 1 ? 'rider' : 'riders'} further back</span>}
          {ends.map((e) => <span key={e.text} class="cend" style={{ top: `${e.top}%`, color: e.color }}>{e.text}</span>)}
          {gxlabels.map((x) => <span key={x.text} class="cxl" style={{ left: `${x.left}%`, color: x.color }}>{x.text}</span>)}
        </div>
      </div>
    </Shell>
  );
}

function Shell({ onClose, head, era, children }: { onClose(): void; head: preact.ComponentChildren; era?: string | null; children: preact.ComponentChildren }) {
  return (
    <div class="cbg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section class="panel cmodal" role="dialog" aria-modal="true" aria-label="Power correction">
        <div class="chead">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={ACCENT} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 18c3-8 5-11 8-6s5 2 8-6" /><circle cx="12" cy="12" r="2" /></svg>
          <span class="ctitle">POWER CORRECTION</span>
          {head}
          <button class="minbtn" onClick={onClose} aria-label="Close power correction" style={head ? undefined : { marginLeft: 'auto' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        {era && <p class="era-note">{era}</p>}
        {children}
      </section>
    </div>
  );
}

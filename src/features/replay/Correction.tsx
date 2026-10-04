import { useMemo, useRef, useState } from 'preact/hooks';
import { BAR_S, standingWith, type Capped, type CorrectionModel, type Edit } from '../../kernel/model/correction';
import { interp } from '../../kernel/model/course';
import type { RaceData, Side } from '../../kernel/model/types';
import { Choice } from '../../ui/kit/Dialog';
import * as fmt from '../../ui/kit/format';
import { TEAM_COLOR } from '../../ui/kit/theme';
import { zoneOf } from '../../ui/kit/zones';
import type { Corrections } from './corrections';

// Power correction: how would the race have ended if a rider had judged an effort differently?
// A window of a few minutes around the moment the replay stopped, one bar per 5 s, coloured by
// Zwift power zone: drag the bars up or down. The power curve caps any stretch of them, and W′ may
// not run out anywhere in the race, the sprint after the window included. Below, the gap to the
// race winner along the course, raced and corrected.

const ACCENT = '#FC6719';
const CAP_COLOR = '#FF3B5C';
const CP_COLOR = '#3FD7FF';
const WBAL_COLOR = '#B98CFF';
const RACED = '#E6EEF8';
const GOOD = '#4ADE80', WARN = '#FFB020', BAD = '#FF7A2F', MUTED = '#8EA0BA';
/** Editor and graph drawing sizes, in their view boxes. */
const EW = 1000, EH = 230, GW = 1000, GH = 200;
/** Gap graph points every this many checkpoints (500 m). */
const GAP_EVERY = 5;
/** Arrow keys on a handle change a bar by this much, W. */
const KEY_STEP_W = 10;
/** Window lengths offered, s, the default, and how much of it comes before the replay's moment. */
const LENGTHS = [60, 150, 300];
const DEFAULT_LEN = 150;
const LEAD_S = 30;
/** The nudge buttons move the window this far, s. */
const NUDGE_S = 15;

interface Props {
  race: RaceData;
  corrections: Corrections;
  rider: number;
  /** Where the replay is, s: the window starts a little before it. */
  t: number;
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

const sameWatts = (a: number[], b: number[]) => a.length === b.length && a.every((x, k) => Math.abs(x - b[k]) < 0.5);

export function CorrectionWindow({ race, corrections: c, rider: first, t, onClose, onSaved }: Props) {
  const [riderId, setRiderId] = useState(() => (c.model(first) ? first : c.riders[0]?.id ?? first));
  // The edits being worked on, per rider, kept while switching between riders.
  const [drafts, setDrafts] = useState<Map<number, Edit>>(new Map());
  const m = c.model(riderId);
  if (!m) {
    return (
      <Shell onClose={onClose} head={null}>
        <p class="hint">No rider in this race can be corrected: that needs a rider who reached the line with power data.</p>
      </Shell>
    );
  }
  return (
    <Editor
      key={riderId}
      race={race} c={c} m={m} at={t} drafts={drafts}
      onDraft={(e) => setDrafts(new Map(drafts).set(riderId, e))}
      onSavedDraft={() => { const d = new Map(drafts); d.delete(riderId); setDrafts(d); onSaved(); }}
      onRider={setRiderId}
      onClose={onClose}
    />
  );
}

function Editor({ race, c, m, at, drafts, onDraft, onSavedDraft, onRider, onClose }: {
  race: RaceData;
  c: Corrections;
  m: CorrectionModel;
  at: number;
  drafts: Map<number, Edit>;
  onDraft(e: Edit): void;
  onSavedDraft(): void;
  onRider(id: number): void;
  onClose(): void;
}) {
  const r = m.rider, riderId = r.id;
  const [capped, setCapped] = useState<Capped | null>(null);
  const [hover, setHover] = useState(-1);
  const [dragK, setDragK] = useState(-1);
  const drag = useRef<{ k: number; w: number; rect: DOMRect; ymax: number } | null>(null);
  const total = race.course.total;
  const winner = race.riders.filter((x) => x.finishTime !== null && x.lineTime !== null && !x.dq).sort((a, b) => a.finishTime! - b.finishTime!)[0] ?? r;

  // The edit: being worked on, else saved, else the race around the replay's moment.
  const saved = c.saved.get(riderId) ?? null;
  const edit = drafts.get(riderId) ?? (saved ? { start: saved.start, watts: saved.watts.slice() } : m.asRaced(at - LEAD_S, DEFAULT_LEN));
  const n = edit.watts.length, len = n * BAR_S;

  // As raced in this window: power per bar, W′, and the road under it.
  const raced = useMemo(() => {
    const e = m.asRaced(edit.start, len);
    const ds = Array.from({ length: 101 }, (_, k) => m.racedAt(edit.start + (k / 100) * len));
    const eles = ds.map((d) => interp(race.course.d, race.course.ele, d));
    const lo = Math.min(...eles), hi = Math.max(...eles, lo + 5);
    const terrain = 'M' + eles.map((el, k) => `${k * (EW / 100)} ${(EH - ((el - lo) / (hi - lo)) * 50).toFixed(1)}`).join(' L') + ` L${EW} ${EH} L0 ${EH} Z`;
    const climbs = race.course.climbs.flatMap((cl) => {
      const inside = ds.map((d) => d >= cl.from && d <= cl.to);
      const a = inside.indexOf(true), b = inside.lastIndexOf(true);
      return a < 0 ? [] : [{ x: a * (EW / 100), w: Math.max(2, (b - a) * (EW / 100)) }];
    });
    return { base: e.watts, bal: m.balance(e), terrain, climbs, from: ds[0], to: ds[100] };
  }, [edit.start, len]);
  const base = raced.base;

  // Everyone's gap to the winner at the checkpoints the graph uses, as raced.
  const gap = useMemo(() => {
    const idx: number[] = [];
    for (let k = 0; k < m.xs.length; k += GAP_EVERY) idx.push(k);
    if (idx.at(-1) !== m.xs.length - 1) idx.push(m.xs.length - 1);
    const tW = idx.map((k) => c.arrival(winner.id, m.xs[k]));
    const othersG = race.riders.filter((x) => x.id !== riderId && x.stream).map((x) => ({ side: x.side, g: idx.map((k, j) => c.arrival(x.id, m.xs[k]) - tW[j]) }));
    return { idx, tW, othersG };
  }, []);

  const changed = !sameWatts(edit.watts, base);
  const unsaved = drafts.has(riderId) && (saved ? !(saved.start === edit.start && sameWatts(saved.watts, edit.watts)) : changed);
  const ride = c.ride(riderId, edit)!;
  const bal = m.balance(edit);

  const update = (next: Edit, cap: Capped | null = null) => {
    onDraft(next);
    setCapped(cap);
  };
  const setBars = (list: [number, number][]) => {
    const next = { start: edit.start, watts: edit.watts.slice() };
    let cap: Capped | null = null;
    for (const [k, w] of list) cap = m.setBar(next, k, w) ?? cap;
    update(next, cap);
  };
  /** A new window starts from the race again. */
  const moveWindow = (start: number, l: number) => update(m.asRaced(start, l));

  // Editor geometry
  const xOf = (k: number) => (k / n) * EW;
  const ymax = Math.ceil((Math.max(m.curve(BAR_S) * 0.9, ...edit.watts, ...base) * 1.08) / 100) * 100;
  const Y = (w: number) => EH - (Math.min(w, ymax) / ymax) * EH;
  const zone = (w: number) => zoneOf(w / m.ftp);
  const kAt = (clientX: number, rect: DOMRect) => Math.max(0, Math.min(n - 1, Math.floor(((clientX - rect.left) / rect.width) * n)));
  const wAt = (clientY: number, rect: DOMRect, ym: number) => (1 - (clientY - rect.top) / rect.height) * ym;
  const tickS = len > 200 ? 60 : 30;
  const xlabels = Array.from({ length: Math.floor(len / tickS) + 1 }, (_, j) => j * tickS).map((s) => ({ left: (s / len) * 100, text: fmt.clock(edit.start + s) }));
  const wgrid: number[] = [];
  for (let w = 100; w < ymax; w += ymax > 900 ? 200 : 100) wgrid.push(w);
  const WY = (b: number) => EH - (Math.max(0, b) / m.wPrime) * EH;
  const wbalPath = 'M' + Array.from(bal.window, (b, s) => `${(((s + 1) / len) * EW).toFixed(1)} ${WY(b).toFixed(1)}`).join(' L');
  const kg = r.weightKg;

  // Finish, place, ladder
  const dS = ride.t[ride.t.length - 1] - m.tRaced[m.tRaced.length - 1];
  const before = standingWith(race, riderId), after = standingWith(race, riderId, dS);
  const side = r.side, other: Side = side === 'home' ? 'away' : 'home';
  const swing = (after.score[side] - after.score[other]) - (before.score[side] - before.score[other]);
  const finRaced = r.finishTime ?? r.lineTime!;

  // Gap to the race winner, every 500 m, by when they reached each point (line times, not the official ones)
  const gxOf = (d: number) => (d / total) * GW;
  const gRaced = gap.idx.map((k, j) => m.tRaced[k] - gap.tW[j]);
  const gCorr = gap.idx.map((k, j) => ride.t[k] - gap.tW[j]);
  const finite = [...gRaced, ...gCorr].filter(Number.isFinite);
  const gMax = Math.max(20, Math.max(...finite) * 1.25 + 5);
  const gMin = Math.min(0, Math.min(...finite) * 1.25 - 2);
  const GY = (g: number) => Math.max(0, Math.min(GH, 6 + ((g - gMin) / (gMax - gMin)) * (GH - 12)));
  const gpath = (arr: number[]) => {
    let d = '', pen = false;
    arr.forEach((g, j) => {
      if (!Number.isFinite(g)) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${gxOf(m.xs[gap.idx[j]]).toFixed(1)} ${GY(g).toFixed(1)} `;
      pen = true;
    });
    return d;
  };
  const gStep = gMax - gMin > 120 ? 60 : gMax - gMin > 60 ? 20 : gMax - gMin > 25 ? 10 : 5;
  const ggrid: number[] = [];
  for (let g = Math.ceil(gMin / gStep) * gStep; g <= gMax; g += gStep) ggrid.push(g);
  const winLine = winner.lineTime!, myLine = r.lineTime!;
  const ends: { g: number; text: string; color: string; top?: number }[] = [{ g: myLine + dS - winLine, text: `${r.name} ${signed(myLine + dS - winLine)}`, color: ACCENT }];
  if (Math.abs(dS) > 0.3) ends.push({ g: myLine - winLine, text: 'raced', color: RACED });
  for (const x of race.riders) {
    if (x.id === riderId || x.lineTime === null || x.dq || ends.length >= 5) continue;
    if (Math.abs((x.lineTime - winLine) - (myLine + dS - winLine)) < (gMax - gMin) * 0.12) ends.push({ g: x.lineTime - winLine, text: x.name, color: TEAM_COLOR[x.side] });
  }
  ends.sort((p, q) => p.g - q.g);
  let lastTop = -100;
  for (const e of ends) { let tp = (GY(e.g) / GH) * 100; if (tp - lastTop < 8) tp = lastTop + 8; lastTop = tp; e.top = Math.min(100, tp); }
  const kmStep = total > 45000 ? 10 : 5;
  const gxlabels = [
    ...Array.from({ length: Math.floor(total / 1000 / kmStep) + 1 }, (_, j) => j * kmStep).filter((km) => km * 1000 < total - 1500).map((km) => ({ left: ((km * 1000) / total) * 100, text: `${km} km`, color: MUTED })),
    { left: 100, text: 'finish', color: RACED },
  ];

  const save = () => {
    c.save(riderId, changed ? edit : null);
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
        <button class="btn" onClick={() => update({ start: edit.start, watts: base.slice() })}>Reset</button>
        <button class="btn primary" onClick={save} disabled={!unsaved}>Save</button>
      </div>
    </>
  );

  // W′: the lowest point over the race, and where it is.
  const left = bal.lowest - m.floor, racedLeft = raced.bal.lowest - m.floor;
  const leftPct = Math.max(0, Math.min(100, (left / (m.wPrime - m.floor)) * 100));
  const balColor = left < 300 ? CAP_COLOR : left < 1500 ? WARN : GOOD;
  const end = edit.start + len;
  const lowWhere = bal.lowestAt >= edit.start && bal.lowestAt <= end ? 'in the window' : `at ${fmt.clock(bal.lowestAt)}, ${bal.lowestAt > end ? 'after' : 'before'} the window`;
  const dLeft = (left - racedLeft) / 1000;
  const capMsg = capped
    ? capped.why === 'balance'
      ? `${fmt.clock(edit.start + capped.k * BAR_S)}: W′ would run out ${capped.at !== undefined && capped.at > end ? `at ${fmt.clock(capped.at)}, later in the race` : 'in the window'}; ease off somewhere first`
      : `${fmt.clock(edit.start + capped.k * BAR_S)}: capped by the rider’s power curve for that effort`
    : '';
  const hk = hover;
  const hoverText = hk >= 0 && hk < n
    ? `${dragK >= 0 ? 'Painting · ' : ''}${fmt.clock(edit.start + hk * BAR_S)}–${fmt.clock(edit.start + (hk + 1) * BAR_S)} · ${Math.round(edit.watts[hk])} W${kg ? ` (${(edit.watts[hk] / kg).toFixed(1)} W/kg)` : ''} · ${zone(edit.watts[hk])[1]} · raced ${Math.round(base[hk])} W · W′ left ${(Math.max(0, bal.window[Math.min(len - 1, (hk + 1) * BAR_S - 1)]) / 1000).toFixed(1)} kJ`
    : 'Drag a bar up or down to set it; sweep sideways while dragging to paint several at once. Arrow keys work on a focused handle.';

  return (
    <Shell onClose={onClose} head={head}>
      <div class="cwin">
        <Choice label="Window" value={LENGTHS.includes(len) ? len : -1} options={LENGTHS.map((s) => [s, fmt.clock(s)])} onPick={(l) => moveWindow(edit.start + (len - l) / 2, l)} />
        <div class="choice">
          <div class="lbl">From</div>
          <div class="seg">
            <button onClick={() => moveWindow(edit.start - NUDGE_S, len)} aria-label={`Window ${NUDGE_S} s earlier`}>◀ {NUDGE_S} s</button>
            <span class="segl">{fmt.clock(edit.start)} → {fmt.clock(end)}</span>
            <button onClick={() => moveWindow(edit.start + NUDGE_S, len)} aria-label={`Window ${NUDGE_S} s later`}>{NUDGE_S} s ▶</button>
          </div>
        </div>
        <span class="mono" style={{ fontSize: '11px', color: MUTED, alignSelf: 'flex-end' }}>
          km {(raced.from / 1000).toFixed(1)}–{(raced.to / 1000).toFixed(1)} as raced{raced.climbs.length ? ' · on a climb' : ''} · moving the window starts it over
        </span>
      </div>

      <div class="cbud">
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '5px', gap: '8px' }}>
            <span class="lbl">W′ at its lowest</span>
            <span class="mono" style={{ fontSize: '12px', color: '#D5DFEC' }}><b style={{ color: balColor }}>{(Math.max(0, bal.lowest) / 1000).toFixed(1)}</b> kJ left {lowWhere} · raced {(Math.max(0, raced.bal.lowest) / 1000).toFixed(1)} kJ</span>
          </div>
          <div class="cmeter" aria-hidden="true"><i style={{ width: `${leftPct}%`, background: balColor }} /></div>
        </div>
        <span class="mono" style={{ fontSize: '12px', fontWeight: 700, color: balColor, minWidth: '120px', textAlign: 'right' }}>
          {left < 300 ? 'EMPTY' : Math.abs(dLeft) < 0.05 ? 'as raced' : `${dLeft > 0 ? '+' : '−'}${Math.abs(dLeft).toFixed(1)} kJ vs raced`}
        </span>
        <span class="mono" style={{ fontSize: '11px', color: MUTED }}>
          CP {Math.round(m.cp)} W · W′ {(m.wPrime / 1000).toFixed(1)} kJ{m.energyFrom === 'race' ? ' (from this race only)' : ''} · FTP {Math.round(m.ftp)} W · W′ may not run out anywhere in the race; any stretch is capped by the rider’s power curve
          {m.assumedBody ? ` · ${r.weightKg === null ? 'weight' : 'height'} unknown, assumed` : ''}
        </span>
        <span class="mono" style={{ fontSize: '11px', color: CAP_COLOR, textAlign: 'right' }}>{capMsg}</span>
      </div>

      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '8px' }}>
          <span class="lbl">Power every {BAR_S} s · drag to set, sweep to paint</span>
          <span class="legend" style={{ flexWrap: 'wrap' }}>
            <span><i style={{ background: zone(m.ftp * 0.95)[2] }} />corrected, by Zwift zone</span>
            <span><i style={{ background: 'transparent', borderTop: `2px dashed ${RACED}`, height: 0 }} />raced</span>
            <span><i style={{ background: 'transparent', borderTop: `1.5px dashed ${CP_COLOR}`, height: 0 }} />CP</span>
            <span><i style={{ background: 'transparent', borderTop: `2px solid ${WBAL_COLOR}`, height: 0 }} />W′ left</span>
          </span>
        </div>
        <div
          class="cedit"
          onPointerDown={(e) => {
            const el = e.currentTarget as HTMLDivElement;
            const rect = el.getBoundingClientRect();
            const k = kAt(e.clientX, rect), w = wAt(e.clientY, rect, ymax);
            try { el.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
            drag.current = { k, w, rect, ymax };
            setDragK(k);
            setHover(k);
            setBars([[k, w]]);
          }}
          onPointerMove={(e) => {
            const g = drag.current;
            const rect = g?.rect ?? (e.currentTarget as HTMLDivElement).getBoundingClientRect();
            const k = kAt(e.clientX, rect);
            if (!g) { if (k !== hover) setHover(k); return; }
            // Paint: every bar between the last and the current pointer snaps to the line between them.
            const w = wAt(e.clientY, g.rect, g.ymax);
            const span = Math.abs(k - g.k), dir = k >= g.k ? 1 : -1;
            const list: [number, number][] = [];
            for (let j = 0; j <= span; j++) list.push([g.k + dir * j, span ? g.w + ((w - g.w) * j) / span : w]);
            g.k = k; g.w = w;
            setDragK(k);
            setHover(k);
            setBars(list);
          }}
          onPointerUp={() => { drag.current = null; setDragK(-1); }}
          onPointerCancel={() => { drag.current = null; setDragK(-1); }}
          onPointerLeave={() => { if (!drag.current) setHover(-1); }}
          aria-label="Power editor, one bar per 5 seconds"
        >
          <svg viewBox={`0 0 ${EW} ${EH}`} preserveAspectRatio="none" class="cfill" aria-hidden="true">
            {raced.climbs.map((z, j) => <rect key={j} x={z.x} y={0} width={z.w} height={EH} fill="#FF4D6D" fill-opacity="0.07" />)}
            <path d={raced.terrain} fill="#FFFFFF" fill-opacity="0.035" />
            {wgrid.map((w) => <line key={w} x1={0} y1={Y(w)} x2={EW} y2={Y(w)} stroke="#FFFFFF" stroke-opacity="0.06" vector-effect="non-scaling-stroke" />)}
            {edit.watts.map((w, k) => (
              <rect key={k} x={xOf(k) + 1} y={Y(w)} width={Math.max(0, EW / n - 2)} height={Math.max(0, EH - Y(w))} fill={capped?.k === k ? CAP_COLOR : zone(w)[2]} fill-opacity={hover === k ? 0.95 : 0.7} />
            ))}
            <path d={base.map((b, k) => `${k ? 'L' : 'M'}${xOf(k).toFixed(1)} ${Y(b).toFixed(1)} L${xOf(k + 1).toFixed(1)} ${Y(b).toFixed(1)}`).join(' ')} fill="none" stroke={RACED} stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />
            <line x1={0} y1={Y(m.cp)} x2={EW} y2={Y(m.cp)} stroke={CP_COLOR} stroke-width="1.2" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />
            <path d={wbalPath} fill="none" stroke={WBAL_COLOR} stroke-width="1.6" stroke-opacity="0.85" vector-effect="non-scaling-stroke" />
          </svg>
          {wgrid.map((w) => <span key={w} class="cyl" style={{ top: `${(Y(w) / EH) * 100}%` }}>{w} W</span>)}
          {edit.watts.map((w, k) => (
            <button
              key={k}
              class={'chd sm' + (capped?.k === k ? ' capped' : '') + (dragK === k ? ' on' : '')}
              style={{ left: `${((k + 0.5) / n) * 100}%`, top: `${(Y(w) / EH) * 100}%`, background: capped?.k === k || dragK === k ? undefined : zone(w)[2] }}
              onPointerDown={(e) => e.preventDefault()}
              onFocus={() => setHover(k)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                e.stopPropagation();
                setBars([[k, w + (e.key === 'ArrowUp' ? KEY_STEP_W : -KEY_STEP_W)]]);
              }}
              aria-label={`${fmt.clock(edit.start + k * BAR_S)}: ${Math.round(w)} watts, ${zone(w)[1]}, raced ${Math.round(base[k])}. Arrow keys change it by ${KEY_STEP_W} watts.`}
            />
          ))}
          {xlabels.map((x) => <span key={x.text} class="cxl" style={{ left: `${x.left}%`, color: MUTED }}>{x.text}</span>)}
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
          <div class="csv">{before.place ? `P${before.place} → P${after.place}` : '—'}</div>
          <div class="csd" style={{ color: MUTED }}>
            {before.place && after.place ? (after.place < before.place ? `gains ${before.place - after.place} ${before.place - after.place === 1 ? 'place' : 'places'}` : after.place > before.place ? `loses ${after.place - before.place} ${after.place - before.place === 1 ? 'place' : 'places'}` : 'no change') : r.dq ? 'disqualified' : ''}
          </div>
        </div>
        <div>
          <div class="lbl" style={{ fontSize: '9px' }}>Ladder score</div>
          <div class="csv">{race.teams.home.tag} {after.score.home} : {after.score.away} {race.teams.away.tag}</div>
          <div class="csd" style={{ color: swing > 0 ? GOOD : swing < 0 ? BAD : MUTED }}>
            was {before.score.home} : {before.score.away}{swing ? ` · ${swing > 0 ? '+' : '−'}${Math.abs(swing)} swing for ${race.teams[side].tag}` : ''}
          </div>
        </div>
        <div>
          <div class="lbl" style={{ fontSize: '9px' }}>Time in the draft</div>
          <div class="csv">{Math.round(ride.draft * 100)} %</div>
          <div class="csd" style={{ color: MUTED }}>raced {Math.round(m.draftRaced * 100)} % · a wheel within 12 m</div>
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '8px' }}>
          <span class="lbl">Time gap to the race winner</span>
          <span class="mono" style={{ fontSize: '11px', color: MUTED }}>other riders as raced · they don’t react to the correction</span>
          <span class="legend" style={{ marginLeft: 'auto' }}>
            <span><i style={{ background: ACCENT }} />{r.name} corrected</span>
            <span><i style={{ background: 'transparent', borderTop: `2px dashed ${RACED}`, height: 0 }} />raced</span>
            <span><i style={{ background: 'rgba(252,103,25,.25)' }} />the window</span>
          </span>
        </div>
        <div class="cgap">
          <svg viewBox={`0 0 ${GW} ${GH}`} preserveAspectRatio="none" class="cfill" role="img" aria-label={`${r.name} reaches the line ${signed(myLine + dS - winLine)} after the winner with the correction, ${signed(myLine - winLine)} as raced`}>
            <rect x={gxOf(raced.from)} y={0} width={Math.max(2, gxOf(raced.to) - gxOf(raced.from))} height={GH} fill={ACCENT} fill-opacity="0.14" />
            {ggrid.map((g) => <line key={g} x1={0} y1={GY(g)} x2={GW} y2={GY(g)} stroke="#FFFFFF" stroke-opacity={g === 0 ? 0.18 : 0.06} vector-effect="non-scaling-stroke" />)}
            {gap.othersG.map((o, j) => <path key={j} d={gpath(o.g.map((g) => Math.max(gMin, Math.min(gMax, g))))} fill="none" stroke={TEAM_COLOR[o.side]} stroke-opacity="0.3" stroke-width="1" vector-effect="non-scaling-stroke" />)}
            <path d={gpath(gRaced)} fill="none" stroke={RACED} stroke-width="1.6" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" />
            <path d={gpath(gCorr)} fill="none" stroke={ACCENT} stroke-width="2.6" vector-effect="non-scaling-stroke" />
          </svg>
          {ggrid.map((g) => <span key={g} class="cyl" style={{ top: `${(GY(g) / GH) * 100}%` }}>{g === 0 ? 'winner' : `${g > 0 ? '+' : '−'}${Math.abs(g)} s`}</span>)}
          {ends.map((e) => <span key={e.text} class="cend" style={{ top: `${e.top}%`, color: e.color }}>{e.text}</span>)}
          {gxlabels.map((x) => <span key={x.text} class="cxl" style={{ left: `${x.left}%`, color: x.color }}>{x.text}</span>)}
        </div>
      </div>
    </Shell>
  );
}

function Shell({ onClose, head, children }: { onClose(): void; head: preact.ComponentChildren; children: preact.ComponentChildren }) {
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
        {children}
      </section>
    </div>
  );
}

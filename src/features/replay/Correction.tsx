import { useMemo, useRef, useState } from 'preact/hooks';
import { SEG_M, standingWith, type Capped, type CorrectionModel } from '../../kernel/model/correction';
import { interp } from '../../kernel/model/course';
import type { RaceData, Side } from '../../kernel/model/types';
import * as fmt from '../../ui/kit/format';
import { TEAM_COLOR } from '../../ui/kit/theme';
import type { Corrections } from './corrections';

// Power correction: drag a rider's power per kilometre up or down and see where they would have
// finished. Each kilometre is capped by the rider's power curve, the whole race by the work above
// CP they did in it. Below, the gap to the race winner along the course, raced and corrected.

const ACCENT = '#FC6719';
const CAP_COLOR = '#FF3B5C';
const CP_COLOR = '#3FD7FF';
const RACED = '#E6EEF8';
const GOOD = '#4ADE80', WARN = '#FFB020', BAD = '#FF7A2F', MUTED = '#8EA0BA';
/** Editor and graph drawing sizes, in their view boxes. */
const EW = 1000, EH = 230, GW = 1000, GH = 200;
/** Gap graph points every this many checkpoints (500 m). */
const GAP_EVERY = 5;
/** Arrow keys on a handle change a km by this much, W. */
const KEY_STEP_W = 10;

interface Props {
  race: RaceData;
  corrections: Corrections;
  rider: number;
  onClose(): void;
  /** After a save, so the map and card show the ghost. */
  onSaved(): void;
}

const ones = (m: CorrectionModel) => new Array<number>(m.K).fill(1);
const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, k) => Math.abs(x - b[k]) < 1e-4);

/** "+12.3 s", "−1:04". */
function signed(s: number): string {
  if (!Number.isFinite(s)) return '—';
  if (Math.abs(s) < 0.05) return '0.0 s';
  const a = Math.abs(s);
  return (s < 0 ? '−' : '+') + (a >= 60 ? fmt.clock(a) : `${a.toFixed(1)} s`);
}

export function CorrectionWindow({ race, corrections: c, rider: first, onClose, onSaved }: Props) {
  const choices = c.riders;
  const [riderId, setRiderId] = useState(() => (c.model(first) ? first : choices[0]?.id ?? first));
  const [drafts, setDrafts] = useState<Map<number, number[]>>(new Map());
  const [capped, setCapped] = useState<Capped | null>(null);
  const [hover, setHover] = useState(-1);
  const [dragK, setDragK] = useState(-1);
  const [, setSavedTick] = useState(0);
  const drag = useRef<{ k: number; w: number; rect: DOMRect; ymax: number } | null>(null);

  const m = c.model(riderId);
  const r = race.riders.find((x) => x.id === riderId)!;
  const total = race.course.total;
  const winner = race.riders.filter((x) => x.finishTime !== null && x.lineTime !== null && !x.dq).sort((a, b) => a.finishTime! - b.finishTime!)[0] ?? r;

  // The course's elevation as a silhouette under the bars.
  const terrain = useMemo(() => {
    const c0 = race.course;
    const eles = Array.from({ length: 201 }, (_, k) => interp(c0.d, c0.ele, (k / 200) * total));
    const lo = Math.min(...eles), hi = Math.max(...eles, lo + 1);
    return 'M' + eles.map((e, k) => `${(k * EW) / 200} ${(EH - ((e - lo) / (hi - lo)) * 60).toFixed(1)}`).join(' L') + ` L${EW} ${EH} L0 ${EH} Z`;
  }, [race]);

  // Everyone's gap to the winner at the checkpoints the graph uses, as raced.
  const gap = useMemo(() => {
    if (!m) return null;
    const idx: number[] = [];
    for (let k = 0; k < m.xs.length; k += GAP_EVERY) idx.push(k);
    if (idx.at(-1) !== m.xs.length - 1) idx.push(m.xs.length - 1);
    const tW = idx.map((k) => c.arrival(winner.id, m.xs[k]));
    const othersG = race.riders.filter((x) => x.id !== riderId && x.stream).map((x) => ({ side: x.side, g: idx.map((k, n) => c.arrival(x.id, m.xs[k]) - tW[n]) }));
    return { idx, tW, othersG };
  }, [riderId]);

  if (!m || !gap) {
    return (
      <Shell onClose={onClose} head={null}>
        <p class="hint">No rider in this race can be corrected: that needs a rider who reached the line with power data.</p>
      </Shell>
    );
  }

  const saved = c.saved.get(riderId) ?? null;
  const ratios = drafts.get(riderId) ?? saved ?? ones(m);
  const unsaved = drafts.has(riderId) && !same(ratios, saved ?? ones(m));
  const changed = ratios.some((x) => Math.abs(x - 1) > 1e-3);
  const ride = c.ride(riderId, ratios)!;

  // Budget
  const spent = m.spent(ratios);
  const budPct = Math.min(100, (spent / Math.max(1, m.budget)) * 100);
  const atCap = spent >= m.budget - 50;
  const budColor = atCap ? CAP_COLOR : budPct > 90 ? WARN : GOOD;

  const setSegments = (list: [number, number][]) => {
    const next = ratios.slice();
    let cap: Capped | null = null;
    for (const [k, w] of list) cap = m.setSegment(next, k, w) ?? cap;
    setDrafts(new Map(drafts).set(riderId, next));
    setCapped(cap);
  };

  // Editor geometry: bars by distance, the last km shorter.
  const xOf = (d: number) => (d / total) * EW;
  const watts = (k: number) => m.base[k] * ratios[k];
  const ymax = Math.ceil((Math.max(...m.cap, ...m.base.map((_, k) => watts(k))) * 1.08) / 100) * 100;
  const Y = (w: number) => EH - (w / ymax) * EH;
  const segs = m.base.map((b, k) => {
    const x0 = xOf(k * SEG_M), x1 = xOf(Math.min(total, (k + 1) * SEG_M));
    return { k, x0, x1, b, w: watts(k), cap: m.cap[k] };
  });
  const kAt = (clientX: number, rect: DOMRect) => Math.max(0, Math.min(m.K - 1, Math.floor((((clientX - rect.left) / rect.width) * total) / SEG_M)));
  const wAt = (clientY: number, rect: DOMRect, ym: number) => (1 - (clientY - rect.top) / rect.height) * ym;
  const climbs = race.course.climbs.map((cl) => ({ x: xOf(cl.from), w: Math.max(2, xOf(cl.to) - xOf(cl.from)) }));
  const kmStep = total > 45000 ? 10 : 5;
  const xlabels = [
    ...Array.from({ length: Math.floor(total / 1000 / kmStep) + 1 }, (_, n) => n * kmStep).filter((km) => km * 1000 < total - 1500).map((km) => ({ left: (km * 1000 / total) * 100, text: `${km} km`, color: MUTED })),
    { left: 100, text: 'finish', color: RACED },
  ];
  const wgrid: number[] = [];
  for (let w = 100; w < ymax; w += ymax > 900 ? 200 : 100) wgrid.push(w);
  const kg = r.weightKg;

  // Finish, place, ladder
  const tLine = ride.t[ride.t.length - 1];
  const dS = tLine - m.tRaced[m.tRaced.length - 1];
  const before = standingWith(race, riderId), after = standingWith(race, riderId, dS);
  const side = r.side, other: Side = side === 'home' ? 'away' : 'home';
  const swing = (after.score[side] - after.score[other]) - (before.score[side] - before.score[other]);
  const finRaced = r.finishTime ?? r.lineTime!;

  // Gap to the race winner, every 500 m, by when they reached each point (line times, not the official ones)
  const gRaced = gap.idx.map((k, n) => m.tRaced[k] - gap.tW[n]);
  const gCorr = gap.idx.map((k, n) => ride.t[k] - gap.tW[n]);
  const finite = [...gRaced, ...gCorr].filter(Number.isFinite);
  const gMax = Math.max(20, Math.max(...finite) * 1.25 + 5);
  const gMin = Math.min(0, Math.min(...finite) * 1.25 - 2);
  const GY = (g: number) => Math.max(0, Math.min(GH, 6 + ((g - gMin) / (gMax - gMin)) * (GH - 12)));
  const gpath = (arr: number[]) => {
    let d = '', pen = false;
    arr.forEach((g, n) => {
      if (!Number.isFinite(g)) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${xOf(m.xs[gap.idx[n]]).toFixed(1)} ${GY(g).toFixed(1)} `;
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

  const save = () => {
    c.save(riderId, changed ? ratios : null);
    const d = new Map(drafts);
    d.delete(riderId);
    setDrafts(d);
    setCapped(null);
    setSavedTick((n) => n + 1);
    onSaved();
  };

  const head = (
    <>
      <div class="selwrap">
        <label class="lbl" for="corr-rider" style={{ marginRight: '8px' }}>Rider</label>
        <select id="corr-rider" class="sel" value={String(riderId)} onChange={(e) => { setRiderId(Number((e.currentTarget as HTMLSelectElement).value)); setCapped(null); setHover(-1); }}>
          {choices.map((x) => <option key={x.id} value={String(x.id)}>{x.name}{c.saved.has(x.id) ? '  · saved' : ''}</option>)}
        </select>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </div>
      <span class="cstat" style={{ color: unsaved ? WARN : saved ? GOOD : MUTED, borderColor: unsaved ? WARN : saved ? GOOD : MUTED }}>{unsaved ? 'UNSAVED' : saved ? 'SAVED' : 'AS RACED'}</span>
      <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px' }}>
        <button class="btn" onClick={() => { setDrafts(new Map(drafts).set(riderId, ones(m))); setCapped(null); }}>Reset</button>
        <button class="btn primary" onClick={save} disabled={!unsaved}>Save</button>
      </div>
    </>
  );

  const capMsg = capped ? (capped.why === 'budget' ? `km ${capped.k + 1}: capped by the W′ budget, lower power elsewhere first` : `km ${capped.k + 1}: capped by the power curve for ${m.secs[capped.k]} s`) : '';
  const hk = hover;
  const hoverText = hk >= 0 && m.base[hk]
    ? `${dragK >= 0 ? 'Painting · ' : ''}km ${hk}–${hk + 1 > total / 1000 ? 'finish' : hk + 1} · ${Math.round(watts(hk))} W${kg ? ` (${(watts(hk) / kg).toFixed(1)} W/kg)` : ''} · raced ${Math.round(m.base[hk])} W · cap ${Math.round(m.cap[hk])} W for ${m.secs[hk]} s`
    : 'Drag a bar up or down to set it; sweep sideways while dragging to paint several at once. Arrow keys work on a focused handle.';

  return (
    <Shell onClose={onClose} head={head}>
      <div class="cbud">
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '5px', gap: '8px' }}>
            <span class="lbl">W′ budget</span>
            <span class="mono" style={{ fontSize: '12px', color: '#D5DFEC' }}><b style={{ color: budColor }}>{(spent / 1000).toFixed(1)}</b> of {(m.budget / 1000).toFixed(1)} kJ spent above CP in the race</span>
          </div>
          <div class="cmeter" aria-hidden="true"><i style={{ width: `${budPct}%`, background: budColor }} /></div>
        </div>
        <span class="mono" style={{ fontSize: '12px', fontWeight: 700, color: budColor, minWidth: '120px', textAlign: 'right' }}>{atCap ? 'AT CAP' : `${((m.budget - spent) / 1000).toFixed(1)} kJ left`}</span>
        <span class="mono" style={{ fontSize: '11px', color: MUTED }}>
          CP {Math.round(m.cp)} W · W′ {(m.wPrime / 1000).toFixed(1)} kJ{m.energyFrom === 'race' ? ' (from this race only)' : ''} · peak {Math.round(m.peak)} W · each km is capped by the rider’s power curve (CP + W′/duration)
          {m.assumedBody ? ` · ${r.weightKg === null ? 'weight' : 'height'} unknown, assumed` : ''}
        </span>
        <span class="mono" style={{ fontSize: '11px', color: CAP_COLOR, textAlign: 'right' }}>{capMsg}</span>
      </div>

      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '8px' }}>
          <span class="lbl">Power per km · drag to set, sweep to paint</span>
          <span class="legend" style={{ flexWrap: 'wrap' }}>
            <span><i style={{ background: ACCENT }} />corrected</span>
            <span><i style={{ background: 'transparent', borderTop: `2px dashed ${RACED}`, height: 0 }} />raced</span>
            <span><i style={{ background: 'transparent', borderTop: `2px solid ${CAP_COLOR}`, height: 0 }} />power-curve cap</span>
            <span><i style={{ background: 'transparent', borderTop: `1.5px dashed ${CP_COLOR}`, height: 0 }} />CP</span>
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
            setSegments([[k, w]]);
          }}
          onPointerMove={(e) => {
            const g = drag.current;
            const rect = g?.rect ?? (e.currentTarget as HTMLDivElement).getBoundingClientRect();
            const k = kAt(e.clientX, rect);
            if (!g) { if (k !== hover) setHover(k); return; }
            // Paint: every bar between the last and the current pointer snaps to the line between them.
            const w = wAt(e.clientY, g.rect, g.ymax);
            const n = Math.abs(k - g.k), dir = k >= g.k ? 1 : -1;
            const list: [number, number][] = [];
            for (let j = 0; j <= n; j++) list.push([g.k + dir * j, n ? g.w + ((w - g.w) * j) / n : w]);
            g.k = k; g.w = w;
            setDragK(k);
            setHover(k);
            setSegments(list);
          }}
          onPointerUp={() => { drag.current = null; setDragK(-1); }}
          onPointerCancel={() => { drag.current = null; setDragK(-1); }}
          onPointerLeave={() => { if (!drag.current) setHover(-1); }}
          aria-label="Power per kilometre editor"
        >
          <svg viewBox={`0 0 ${EW} ${EH}`} preserveAspectRatio="none" class="cfill" aria-hidden="true">
            {climbs.map((z, n) => <rect key={n} x={z.x} y={0} width={z.w} height={EH} fill="#FF4D6D" fill-opacity="0.07" />)}
            <path d={terrain} fill="#FFFFFF" fill-opacity="0.035" />
            {wgrid.map((w) => <line key={w} x1={0} y1={Y(w)} x2={EW} y2={Y(w)} stroke="#FFFFFF" stroke-opacity="0.06" vector-effect="non-scaling-stroke" />)}
            {segs.map((s) => (
              <g key={s.k}>
                <rect x={s.x0 + 1.5} y={Y(s.w)} width={Math.max(0, s.x1 - s.x0 - 3)} height={Math.max(0, EH - Y(s.w))} fill={capped?.k === s.k ? CAP_COLOR : ACCENT} fill-opacity="0.55" />
                <line x1={s.x0 + 1.5} y1={Y(s.cap)} x2={s.x1 - 1.5} y2={Y(s.cap)} stroke={CAP_COLOR} stroke-width="2" vector-effect="non-scaling-stroke" />
              </g>
            ))}
            <path d={segs.map((s, n) => `${n ? 'L' : 'M'}${s.x0.toFixed(1)} ${Y(s.b).toFixed(1)} L${s.x1.toFixed(1)} ${Y(s.b).toFixed(1)}`).join(' ')} fill="none" stroke={RACED} stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />
            <line x1={0} y1={Y(m.cp)} x2={EW} y2={Y(m.cp)} stroke={CP_COLOR} stroke-width="1.2" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />
          </svg>
          {wgrid.map((w) => <span key={w} class="cyl" style={{ top: `${(Y(w) / EH) * 100}%` }}>{w} W</span>)}
          {segs.map((s) => s.b > 0 && (
            <button
              key={s.k}
              class={'chd' + (capped?.k === s.k ? ' capped' : '') + (dragK === s.k ? ' on' : '')}
              style={{ left: `${(((s.x0 + s.x1) / 2) / EW) * 100}%`, top: `${(Y(s.w) / EH) * 100}%` }}
              onPointerDown={(e) => e.preventDefault()}
              onFocus={() => setHover(s.k)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                e.stopPropagation();
                setSegments([[s.k, s.w + (e.key === 'ArrowUp' ? KEY_STEP_W : -KEY_STEP_W)]]);
              }}
              aria-label={`km ${s.k} to ${s.k + 1}: ${Math.round(s.w)} watts, raced ${Math.round(s.b)}, cap ${Math.round(s.cap)}. Arrow keys change it by ${KEY_STEP_W} watts.`}
            />
          ))}
          {xlabels.map((x) => <span key={x.text} class="cxl" style={{ left: `${x.left}%`, color: x.color }}>{x.text}</span>)}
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
          </span>
        </div>
        <div class="cgap">
          <svg viewBox={`0 0 ${GW} ${GH}`} preserveAspectRatio="none" class="cfill" role="img" aria-label={`${r.name} reaches the line ${signed(myLine + dS - winLine)} after the winner with the correction, ${signed(myLine - winLine)} as raced`}>
            {climbs.map((z, n) => <rect key={n} x={z.x} y={0} width={z.w} height={GH} fill="#FF4D6D" fill-opacity="0.07" />)}
            {ggrid.map((g) => <line key={g} x1={0} y1={GY(g)} x2={GW} y2={GY(g)} stroke="#FFFFFF" stroke-opacity={g === 0 ? 0.18 : 0.06} vector-effect="non-scaling-stroke" />)}
            {gap.othersG.map((o, n) => <path key={n} d={gpath(o.g.map((g) => Math.max(gMin, Math.min(gMax, g))))} fill="none" stroke={TEAM_COLOR[o.side]} stroke-opacity="0.3" stroke-width="1" vector-effect="non-scaling-stroke" />)}
            <path d={gpath(gRaced)} fill="none" stroke={RACED} stroke-width="1.6" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" />
            <path d={gpath(gCorr)} fill="none" stroke={ACCENT} stroke-width="2.6" vector-effect="non-scaling-stroke" />
          </svg>
          {ggrid.map((g) => <span key={g} class="cyl" style={{ top: `${(GY(g) / GH) * 100}%` }}>{g === 0 ? 'winner' : `${g > 0 ? '+' : '−'}${Math.abs(g)} s`}</span>)}
          {ends.map((e) => <span key={e.text} class="cend" style={{ top: `${e.top}%`, color: e.color }}>{e.text}</span>)}
          {xlabels.map((x) => <span key={x.text} class="cxl" style={{ left: `${x.left}%`, color: x.color }}>{x.text}</span>)}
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

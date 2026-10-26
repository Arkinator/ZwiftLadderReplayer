import { useRef, useState } from 'preact/hooks';
import type { PlanResult, Timeline } from '../../kernel/plan/plan';
import type { RaceCourse } from '../../kernel/scout/course';
import { altAt, clock, gradeAtKm, km, MOVE_TAG, pct, short, startM, where, type Pick, type UiMove } from './planText';

// The course panel: the profile as the planner's control (click a climb, drag a km range, or pick the
// finish), the plan's moves on it, and under it the race as the runs rode it: how many groups, and
// the gap from the front group to the next, plan against baseline.

const W = 1000, PH = 160, LH = 64;

export type Mode = 'climb' | 'range' | 'finish';

export function finishPick(c: RaceCourse): Pick {
  const L = c.distanceKm * 1000;
  return { fromM: Math.max(0, L - 1000), toM: L, climb: null, finish: true };
}

export function climbPick(c: RaceCourse, i: number): Pick {
  const x = c.climbs[i];
  return { fromM: x.fromKm * 1000, toM: x.toKm * 1000, climb: i };
}

export function pickName(p: Pick): string {
  return p.finish ? 'the finish' : p.climb !== null ? `climb ${p.climb + 1}` : `km ${km(p.fromM)}–${km(p.toM)}`;
}

export function pickText(c: RaceCourse, p: Pick, flat: boolean): string {
  if (p.finish) return `Finish · last ${km(p.toM - p.fromM)} km · ${(((altAt(c, p.toM / 1000) - altAt(c, p.fromM / 1000)) / Math.max(1, p.toM - p.fromM)) * 100).toFixed(1)}% avg`;
  if (p.climb !== null) {
    const x = c.climbs[p.climb];
    return `Climb ${p.climb + 1} · km ${x.fromKm.toFixed(1)}–${x.toKm.toFixed(1)} · +${x.gain} m · ${x.grade.toFixed(1)}% avg`;
  }
  return `km ${km(p.fromM)}–${km(p.toM)}${flat ? '' : ` · ${Math.round(altAt(c, p.toM / 1000) - altAt(c, p.fromM / 1000))} m net`}`;
}

/** Where a move ends on the course, m. */
function endM(m: UiMove, L: number): number {
  if (m.type === 'attack') return Math.min(L, 'm' in m.until ? m.until.m : m.fromM + m.until.s * 11);
  if (m.type === 'test') return m.toM;
  return L;
}

/** The timeline with its start: everyone together at 0. */
function points(t: Timeline): { m: number; g: number[]; med: number; lo: number; hi: number }[] {
  return [{ m: 0, g: [1, 0, 0, 0], med: 0, lo: 0, hi: 0 }, ...t.atM.map((m, i) => ({ m, g: t.groups[i], med: t.gap[i].med || 0, lo: t.gap[i].lo || 0, hi: t.gap[i].hi || 0 }))];
}

const nearest = (t: Timeline, m: number) => {
  let best = 0;
  t.atM.forEach((x, i) => { if (Math.abs(x - m) < Math.abs(t.atM[best] - m)) best = i; });
  return best;
};

export function CoursePanel({ course: c, flat, pick, onPick, mode, onMode, moves, sel, onSel, result, hasMoves, running, name }: {
  course: RaceCourse;
  /** No altitude profile: the course is taken as flat. */
  flat: boolean;
  pick: Pick;
  onPick(p: Pick): void;
  mode: Mode;
  onMode(m: Mode): void;
  moves: UiMove[];
  sel: number | null;
  onSel(id: number): void;
  result: PlanResult | null;
  hasMoves: boolean;
  running: boolean;
  name(id: number): string;
}) {
  const L = c.distanceKm * 1000;
  const lo = Math.min(...c.alt), hi = Math.max(...c.alt), span = Math.max(hi - lo, 40);
  const x = (m: number) => (m / L) * W;
  const y = (a: number) => 14 + (1 - (a - lo) / span) * (PH - 24);
  const pc = (m: number) => `${((m / L) * 100).toFixed(2)}%`;
  const line = flat ? `M0,${PH - 20}L${W},${PH - 20}` : c.km.map((k, i) => `${i ? 'L' : 'M'}${x(k * 1000).toFixed(1)},${y(c.alt[i]).toFixed(1)}`).join('');
  const step = c.distanceKm > 40 ? 10 : c.distanceKm > 15 ? 5 : 2;
  const ticks = Array.from({ length: Math.floor(c.distanceKm / step) }, (_, k) => (k + 1) * step).filter((k) => k < c.distanceKm - 0.6);
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const mAt = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(L, ((e.clientX - r.left) / r.width) * L));
  };
  const down = (e: PointerEvent) => {
    const m = mAt(e);
    if (mode === 'range') {
      drag.current = m;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      onPick({ fromM: m, toM: m, climb: null });
    } else if (mode === 'finish') onPick(finishPick(c));
    else if (c.climbs.length) {
      let bi = 0, bd = Infinity;
      c.climbs.forEach((cl, i) => { const d = m / 1000 < cl.fromKm ? cl.fromKm - m / 1000 : m / 1000 > cl.toKm ? m / 1000 - cl.toKm : 0; if (d < bd) { bd = d; bi = i; } });
      onPick(climbPick(c, bi));
    }
  };
  const move = (e: PointerEvent) => {
    const m = mAt(e);
    setHover(m);
    if (drag.current !== null) onPick({ fromM: Math.min(drag.current, m), toM: Math.max(drag.current, m), climb: null });
  };
  const up = () => {
    if (drag.current === null) return;
    drag.current = null;
    // A click without a drag: half a km from there.
    if (pick.toM - pick.fromM < 100) onPick({ fromM: pick.fromM, toM: Math.min(L, pick.fromM + 500), climb: null });
  };

  // The race as the runs rode it: the plan's (the baseline's with no moves), and the baseline's under it.
  const tl = result ? points(result.timeline) : null, base = result ? points(result.baseTimeline) : null;
  const gy = (v: number) => (2 + v * 60).toFixed(1);
  const bands = tl ? [0, 1, 2, 3].map((b) => {
    const top = tl.map((p) => `${x(p.m).toFixed(1)},${gy(p.g.slice(0, b).reduce((s, v) => s + v, 0))}`);
    const bot = tl.map((p) => `${x(p.m).toFixed(1)},${gy(p.g.slice(0, b + 1).reduce((s, v) => s + v, 0))}`).reverse();
    return `M${top.join('L')}L${bot.join('L')}Z`;
  }) : [];
  const baseOne = base && hasMoves ? `M${base.map((p) => `${x(p.m).toFixed(1)},${gy(p.g[0])}`).join('L')}` : '';
  const gapMax = tl && base ? Math.max(10, ...tl.map((p) => p.hi), ...base.map((p) => p.med)) : 10;
  const gapY = (s: number) => (LH - 2 - (s / gapMax) * (LH - 8)).toFixed(1);
  const gapBand = tl ? `M${tl.map((p) => `${x(p.m).toFixed(1)},${gapY(p.hi)}`).join('L')}L${[...tl].reverse().map((p) => `${x(p.m).toFixed(1)},${gapY(p.lo)}`).join('L')}Z` : '';
  const gapMed = tl ? `M${tl.map((p) => `${x(p.m).toFixed(1)},${gapY(p.med)}`).join('L')}` : '';
  const gapBase = base && hasMoves ? `M${base.map((p) => `${x(p.m).toFixed(1)},${gapY(p.med)}`).join('L')}` : '';
  const peak = tl ? tl.reduce((a, b) => (b.med > a.med ? b : a)) : null;

  const pins = moves.filter((m) => m.type !== 'orders');
  // Climb buttons under their climbs, unless two would overlap: then a row.
  const mids = c.climbs.map((cl) => (cl.fromKm + cl.toKm) / 2 / c.distanceKm);
  const crowded = mids.some((v, i) => i && v - mids[i - 1] < 0.05) || (mids.length > 0 && mids[mids.length - 1] > 0.93);

  // The hover readout.
  let tip = null;
  if (hover !== null) {
    const k = hover / 1000, t = result?.timeline, bt = result?.baseTimeline;
    const i = t ? nearest(t, hover) : -1;
    const g = t ? t.groups[i].map((v, n) => ({ v, n })).sort((a, b) => b.v - a.v) : [];
    const nm = (n: number) => (n === 3 ? '4+' : String(n + 1));
    tip = (
      <div class="pl-tip" style={{ left: `${Math.min(70, Math.max(0, (hover / L) * 100 + 1.5))}%` }}>
        <span class="lbl">km {k.toFixed(1)} · {where(c, hover)}</span>
        {!flat && <div class="pl-tr">Altitude · gradient<b>{Math.round(altAt(c, k))} m · {gradeAtKm(c, k) >= 0 ? '+' : '−'}{Math.abs(gradeAtKm(c, k)).toFixed(1)}%</b></div>}
        {t && <div class="pl-tr">Groups, most often<b>{nm(g[0].n)} ({pct(g[0].v)}){g[1].v >= 0.05 ? ` · ${nm(g[1].n)} (${pct(g[1].v)})` : ''}</b></div>}
        {t && <div class="pl-tr">Front → next, median<b>{clock(t.gap[i].med || 0)}</b></div>}
        {bt && hasMoves && <div class="pl-tr">Baseline here<b>1 group {pct(bt.groups[i][0])}</b></div>}
      </div>
    );
  }

  return (
    <section class="pl-card pl-course" aria-label="Course and plan on the route">
      <div class="pl-chead">
        <h2 class="pl-h2">Course</h2>
        {!flat && (
          <div class="pl-seg" role="group" aria-label="What a click on the profile selects">
            {([['climb', 'Climb'], ['range', 'Km range'], ['finish', 'Finish']] as [Mode, string][]).map(([k, l]) => (
              <button key={k} aria-pressed={mode === k} onClick={() => { onMode(k); if (k === 'finish') onPick(finishPick(c)); }}>{l}</button>
            ))}
          </div>
        )}
        <span class="pl-note pl-hide-sm">{flat ? 'No altitude profile: the course is taken as flat.' : mode === 'climb' ? 'Click the profile: it snaps to the nearest climb.' : mode === 'range' ? 'Drag across the profile to mark a km range.' : 'The last kilometre.'}</span>
        <span class="pl-selread mono">{pickText(c, pick, flat)}</span>
      </div>

      <div class="pl-lane">
        <div class="pl-lanel"><span class="lbl">Altitude</span><small>{flat ? 'no profile' : `${Math.round(hi)} m top · ${c.climbM} m up`}</small></div>
        <div class={`pl-prof${mode === 'range' ? ' range' : ''}`} ref={box}
          onPointerDown={flat && mode !== 'range' ? undefined : down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => { setHover(null); }}>
          <svg viewBox={`0 0 ${W} ${PH}`} preserveAspectRatio="none" aria-hidden="true">
            {ticks.map((k) => <line key={k} x1={x(k * 1000)} x2={x(k * 1000)} y1={0} y2={PH} class="pl-grid" vector-effect="non-scaling-stroke" />)}
            {c.climbs.map((cl) => <rect key={cl.fromKm} x={x(cl.fromKm * 1000)} y={0} width={Math.max(2, x(cl.toKm * 1000) - x(cl.fromKm * 1000))} height={PH} class="pl-kom" />)}
            <path d={`${line}L${W},${PH}L0,${PH}Z`} class="pl-area" />
            <path d={line} class="pl-line" vector-effect="non-scaling-stroke" />
            {c.lapKm > 0 && c.laps > 1 && Array.from({ length: c.laps - 1 }, (_, n) => c.leadInKm + c.lapKm * (n + 1)).filter((k) => k < c.distanceKm - 0.3).map((k) => (
              <line key={k} x1={x(k * 1000)} x2={x(k * 1000)} y1={0} y2={PH} class="pl-lap" vector-effect="non-scaling-stroke" />
            ))}
            <rect x={x(pick.fromM)} y={1} width={Math.max(2, x(pick.toM) - x(pick.fromM))} height={PH - 2} class="pl-sel" vector-effect="non-scaling-stroke" />
          </svg>
          {pins.map((m) => {
            const at = startM(m, L), n = moves.indexOf(m) + 1;
            return (
              <button key={m.id} class={`pl-pin${m.id === sel ? ' sel' : ''}${m.type === 'test' ? ' test' : ''}`} style={{ left: pc(at), top: `${((flat ? PH - 20 : y(altAt(c, at / 1000))) / PH) * 100}%` }}
                onPointerDown={(e) => e.stopPropagation()} onClick={() => onSel(m.id)} aria-label={`Move ${n}: ${MOVE_TAG[m.type]} at km ${km(at)}`}>
                <span>{MOVE_TAG[m.type]}</span><b>{n}</b><i />
              </button>
            );
          })}
          {hover !== null && <div class="pl-cursor" style={{ left: pc(hover) }} />}
          {tip}
        </div>
      </div>

      {!flat && c.climbs.length > 0 && (
        <div class="pl-lane">
          <div class="pl-lanel"><span class="lbl">Climbs</span></div>
          <div class={`pl-climbs${crowded ? ' row' : ''}`}>
            {c.climbs.map((cl, i) => (
              <button key={cl.fromKm} class="pl-cbtn" style={crowded ? undefined : { left: `${mids[i] * 100}%` }} aria-pressed={pick.climb === i}
                onClick={() => { onMode('climb'); onPick(climbPick(c, i)); }}
                aria-label={`Climb ${i + 1} at km ${cl.fromKm.toFixed(1)}: ${(cl.toKm - cl.fromKm).toFixed(1)} km at ${cl.grade.toFixed(1)}%`}
                title={`${(cl.toKm - cl.fromKm).toFixed(1)} km at ${cl.grade.toFixed(1)}%, +${cl.gain} m`}>
                <i />C{i + 1}<span class="mono">{cl.fromKm.toFixed(1)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div class="pl-lane">
        <div />
        <div class="pl-axis mono" aria-hidden="true">
          <span style={{ left: '0%' }}>0</span>
          {ticks.map((k) => <span key={k} style={{ left: pc(k * 1000) }}>{k}</span>)}
          <span style={{ left: '100%' }}>{c.distanceKm.toFixed(1)} km</span>
        </div>
      </div>

      <div class="pl-lane">
        <div class="pl-lanel"><span class="lbl">Moves</span><small>the plan</small></div>
        <div class="pl-mlane">
          {moves.map((m, j) => {
            const a = startM(m, L), b = endM(m, L), n = j + 1;
            const cls = m.type === 'attack' ? 'att' : m.type === 'orders' ? 'ord' : m.type === 'sprint' ? 'spr' : 'test';
            const label = m.type === 'attack' ? `${n} ${m.riders.map((id) => short(name(id))).join('+')}`
              : m.type === 'orders' ? `${n} Orders` : m.type === 'sprint' ? '' : `${n} Test`;
            return (
              <button key={m.id} class={`pl-mspan ${cls}${m.id === sel ? ' sel' : ''}`} style={{ left: pc(a), width: pc(Math.max(0, b - a)), top: m.type === 'orders' ? '25px' : '3px' }} onClick={() => onSel(m.id)}
                aria-label={`Move ${n}: ${MOVE_TAG[m.type]}, km ${km(a)} to ${km(b)}`}>
                {m.type === 'sprint' ? <em>{n} Sprint {short(name(m.sprinter))} · {m.launchM} m</em> : (b - a) / L < 0.1 ? <><span>{n}</span><em class={a / L > 0.5 ? '' : 'r'}>{label.slice(String(n).length + 1)}</em></> : label}
              </button>
            );
          })}
          {!moves.length && <span class="pl-note pl-empty-lane">No moves yet</span>}
        </div>
      </div>

      <div class={`pl-lane${running ? ' pl-dim' : ''}`}>
        <div class="pl-lanel"><span class="lbl">Groups</span><small>share of runs with 1 · 2 · 3 · 4+ groups</small></div>
        <div class="pl-glane">
          {tl && (
            <svg viewBox={`0 0 ${W} ${LH}`} preserveAspectRatio="none" aria-hidden="true">
              {bands.map((d, b) => <path key={b} d={d} class={`pl-g${b + 1}`} />)}
              {baseOne && <path d={baseOne} class="pl-gbase" vector-effect="non-scaling-stroke" />}
            </svg>
          )}
        </div>
      </div>
      <div class={`pl-lane${running ? ' pl-dim' : ''}`}>
        <div class="pl-lanel"><span class="lbl">Gap</span><small>front → next group, s · median, middle half</small></div>
        <div class="pl-glane">
          {tl && (
            <svg viewBox={`0 0 ${W} ${LH}`} preserveAspectRatio="none" aria-hidden="true">
              <line x1={0} x2={W} y1={LH - 2} y2={LH - 2} class="pl-grid" vector-effect="non-scaling-stroke" />
              <path d={gapBand} class="pl-gapband" />
              {gapBase && <path d={gapBase} class="pl-gbase" vector-effect="non-scaling-stroke" />}
              <path d={gapMed} class="pl-gapmed" vector-effect="non-scaling-stroke" />
            </svg>
          )}
          {peak && peak.med >= 1 && <span class="pl-evt mono" style={{ left: `${Math.min(88, Math.max(6, (peak.m / L) * 100))}%` }}>median {clock(peak.med)} · km {km(peak.m)}</span>}
        </div>
      </div>
      <div class="pl-legend">
        <span><i class="pl-sw pl-g1" />1 group</span>
        <span><i class="pl-sw pl-g2" />2</span>
        <span><i class="pl-sw pl-g3" />3</span>
        <span><i class="pl-sw pl-g4" />4+</span>
        {hasMoves && <span><i class="pl-dash" />baseline (no plan)</span>}
        <span><i class="pl-sw pl-acc" />gap, median · shaded: middle half of runs</span>
        <span class="pl-hide-sm" style={{ marginLeft: 'auto' }}>Hover the profile for any km</span>
      </div>
    </section>
  );
}

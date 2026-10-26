import { useEffect, useRef, useState } from 'preact/hooks';
import type { Side } from '../../kernel/model/types';
import type { PlanResult, Timeline } from '../../kernel/plan/plan';
import type { SimRider } from '../../kernel/plan/rider';
import type { RaceCourse } from '../../kernel/scout/course';
import { altAt, climbAt, clock, gradeAtKm, km, MOVE_TAG, short, startM, where, type Pick, type UiMove } from './planText';

// The course panel: the profile as the planner's control (click a climb, drag a km range, or pick the
// finish; right-click, or a long press, for a menu that adds a move right there), the plan's moves
// on it, and under it the race as the runs rode it: who is in the front group, and the gap from
// it to the next, plan against baseline.

/** A long press on a touch screen opens the menu, ms. */
const PRESS_MS = 500;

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

export function CoursePanel({ course: c, flat, pick, onPick, mode, onMode, moves, sel, onSel, result, hasMoves, running, name, ours, side, teams, onAdd }: {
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
  /** The plan's riders, for the menu's attack. */
  ours: SimRider[];
  side: Side;
  teams: Record<Side, string>;
  /** Adds a move at a point of the course, m (an attack by `rider`, solo or with the team following). */
  onAdd(type: UiMove['type'], m: number, rider?: number, team?: boolean): void;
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
  const [menu, setMenu] = useState<number | null>(null);
  const press = useRef<{ t: number; x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (menu === null) return;
    const away = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(null); } };
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    menuRef.current?.querySelector('button')?.focus();
    return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
  }, [menu]);
  const openMenu = (m: number) => { if (!Number.isFinite(m)) return; setMenu(Math.round(m / 50) * 50); setHover(null); drag.current = null; };
  const unpress = () => { if (press.current) { window.clearTimeout(press.current.t); press.current = null; } };

  const mAt = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(L, ((e.clientX - r.left) / r.width) * L));
  };
  const down = (e: PointerEvent) => {
    const m = mAt(e);
    if (e.pointerType === 'touch') press.current = { t: window.setTimeout(() => { press.current = null; openMenu(m); }, PRESS_MS), x: e.clientX, y: e.clientY };
    if (e.button === 2) return;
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
    if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) unpress();
    if (menu !== null) return;
    setHover(m);
    if (drag.current !== null) onPick({ fromM: Math.min(drag.current, m), toM: Math.max(drag.current, m), climb: null });
  };
  const up = () => {
    unpress();
    if (drag.current === null) return;
    drag.current = null;
    // A click without a drag: half a km from there.
    if (pick.toM - pick.fromM < 100) onPick({ fromM: pick.fromM, toM: Math.min(L, pick.fromM + 500), climb: null });
  };

  // The race as the runs rode it: the plan's (the baseline's with no moves), and the baseline's under it.
  const tl = result ? points(result.timeline) : null, base = result ? points(result.baseTimeline) : null;
  // In the front group: the plan's riders above the line, the rivals' below, on average; the baseline dashed.
  const nUs = ours.length, nThem = Math.max(1, (result?.riders.length ?? nUs) - nUs), nMax = Math.max(nUs, nThem, 1);
  const mid = LH / 2, fy = (v: number, up: boolean) => (mid + (up ? -1 : 1) * (v / nMax) * (mid - 3)).toFixed(1);
  const frontOf = (t: Timeline) => [{ m: 0, f: [nUs, nThem] }, ...t.atM.map((m, i) => ({ m, f: t.front[i] }))];
  const fr = result ? frontOf(result.timeline) : null, fb = result ? frontOf(result.baseTimeline) : null;
  const area = (pts: { m: number; f: number[] }[], k: 0 | 1) => `M0,${mid}L${pts.map((p) => `${x(p.m).toFixed(1)},${fy(p.f[k], k === 0)}`).join('L')}L${W},${mid}Z`;
  const edge = (pts: { m: number; f: number[] }[], k: 0 | 1) => `M${pts.map((p) => `${x(p.m).toFixed(1)},${fy(p.f[k], k === 0)}`).join('L')}`;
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
    tip = (
      <div class="pl-tip" style={{ left: `${Math.min(70, Math.max(0, (hover / L) * 100 + 1.5))}%` }}>
        <span class="lbl">km {k.toFixed(1)} · {where(c, hover)}</span>
        {!flat && <div class="pl-tr">Altitude · gradient<b>{Math.round(altAt(c, k))} m · {gradeAtKm(c, k) >= 0 ? '+' : '−'}{Math.abs(gradeAtKm(c, k)).toFixed(1)}%</b></div>}
        {t && <div class="pl-tr">In the front group, on average<b>{t.front[i][0].toFixed(1)} of {nUs} yours · {t.front[i][1].toFixed(1)} of {nThem} theirs</b></div>}
        {bt && hasMoves && <div class="pl-tr">With no plan<b>{bt.front[i][0].toFixed(1)} yours · {bt.front[i][1].toFixed(1)} theirs</b></div>}
        {t && <div class="pl-tr">Gap behind it, median<b>{clock(t.gap[i].med || 0)}</b></div>}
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
          onPointerDown={flat && mode !== 'range' ? (e) => { if (e.pointerType === 'touch') press.current = { t: window.setTimeout(() => { press.current = null; openMenu(mAt(e)); }, PRESS_MS), x: e.clientX, y: e.clientY }; } : down}
          onPointerMove={move} onPointerUp={up} onPointerCancel={unpress} onPointerLeave={() => { setHover(null); unpress(); }}
          onContextMenu={(e) => { e.preventDefault(); unpress(); openMenu(mAt(e as unknown as PointerEvent)); }}>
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
          {hover !== null && menu === null && <div class="pl-cursor" style={{ left: pc(hover) }} />}
          {menu === null && tip}
          {menu !== null && (() => {
            const ci = climbAt(c, menu), toGo = L - menu;
            return (
              <div ref={menuRef} class={`pl-menu${menu / L > 0.6 ? ' left' : ''}`} style={{ left: pc(menu) }} role="menu" aria-label={`Add a move at km ${km(menu)}`}
                onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
                <div class="pl-menu-h mono">km {km(menu)} · {where(c, menu)}</div>
                <div class="lbl">Attack here{ci >= 0 ? `, to the top of climb ${ci + 1}` : ', for a minute'}</div>
                {ours.map((r) => (
                  <div key={r.id} class="pl-menu-r">
                    <span class={`pl-c-${side}`}>{name(r.id)}<small class="mono">{(r.cp / r.weightKg).toFixed(1)} W/kg CP</small></span>
                    <button role="menuitem" class="pl-menu-b" aria-label={`${name(r.id)}: solo attack`} onClick={() => { setMenu(null); onAdd('attack', menu, r.id, false); }}>Solo</button>
                    <button role="menuitem" class="pl-menu-b" aria-label={`${name(r.id)}: attack, the team follows`} onClick={() => { setMenu(null); onAdd('attack', menu, r.id, true); }}>Team follows</button>
                  </div>
                ))}
                <div class="pl-menu-sep" />
                {toGo <= 1000 && toGo >= 100 && <button role="menuitem" class="pl-menu-i" onClick={() => { setMenu(null); onAdd('sprint', menu); }}>Sprint from here<span class="mono">{Math.round(toGo / 25) * 25} m to go</span></button>}
                <button role="menuitem" class="pl-menu-i" onClick={() => { setMenu(null); onAdd('orders', menu); }}>Team orders from here</button>
                {!flat && <button role="menuitem" class="pl-menu-i" onClick={() => { setMenu(null); onAdd('test', menu); }}>Hard test{ci >= 0 ? ` of climb ${ci + 1}` : ' from here'}</button>}
                <span class="pl-note">{teams[side]}</span>
              </div>
            );
          })()}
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
        <div class="pl-lanel"><span class="lbl">Front group</span><small>riders in it, on average: yours above, theirs below</small></div>
        <div class="pl-glane">
          {fr && fb && (
            <svg viewBox={`0 0 ${W} ${LH}`} preserveAspectRatio="none" aria-hidden="true">
              <path d={area(fr, 0)} class={`pl-fa ${side}`} />
              <path d={area(fr, 1)} class={`pl-fa ${side === 'home' ? 'away' : 'home'}`} />
              <line x1={0} x2={W} y1={mid} y2={mid} class="pl-grid" vector-effect="non-scaling-stroke" />
              {hasMoves && <path d={edge(fb, 0)} class="pl-gbase" vector-effect="non-scaling-stroke" />}
              {hasMoves && <path d={edge(fb, 1)} class="pl-gbase" vector-effect="non-scaling-stroke" />}
            </svg>
          )}
          {fr && <span class="pl-fn mono up">{nUs}</span>}
          {fr && <span class="pl-fn mono dn">{nThem}</span>}
        </div>
      </div>
      <div class={`pl-lane${running ? ' pl-dim' : ''}`}>
        <div class="pl-lanel"><span class="lbl">Gap</span><small>front group to the next, s: median, shaded the middle half of runs</small></div>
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
        <span><i class={`pl-sw pl-fa ${side}`} />{teams[side]} in the front group</span>
        <span><i class={`pl-sw pl-fa ${side === 'home' ? 'away' : 'home'}`} />{teams[side === 'home' ? 'away' : 'home']}</span>
        {hasMoves && <span><i class="pl-dash" />with no plan</span>}
        <span><i class="pl-sw pl-acc" />gap behind the front group</span>
        <span class="pl-hide-sm" style={{ marginLeft: 'auto' }}>Hover the profile for any km · right-click it to add a move there</span>
      </div>
    </section>
  );
}

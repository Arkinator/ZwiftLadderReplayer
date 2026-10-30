import { useMemo } from 'preact/hooks';
import type { FinalSprint, SprintGroup, SprintRow } from '../../kernel/analysis';
import { interp } from '../../kernel/model/course';
import { timeAtDistance } from '../../kernel/model/frame';
import type { RaceData, Rider } from '../../kernel/model/types';
import { zoneThreshold } from '../../kernel/model/wbal';
import type { ColorOf } from '../../ui/kit/theme';
import * as fmt from '../../ui/kit/format';
import { Info, INFO } from '../../ui/kit/Info';
import { ZONES, zoneOf } from '../../ui/kit/zones';

/** The trail's dashes: one per this many metres, coloured by the power over them. */
const DASH_M = 5;
/** Power with no threshold to rate it by. */
const NO_ZONE = '#5B6B82';

interface Props {
  race: RaceData;
  sprint: FinalSprint | null;
  t: number;
  tracked: number;
  colorOf: ColorOf;
  left: number;
  right: number;
  onPick(rider: number): void;
  onReplay(g: SprintGroup): void;
  /** Scrub to race time t (and pause). */
  onShift(t: number): void;
  onClose(): void;
}

/** The sprint window's scale: % across for metres to the line, and round ticks (the far end always labelled). */
function scale(W: number) {
  const toL = (toLine: number) => ((W - Math.min(W, Math.max(0, toLine))) / W) * 100;
  const step = W <= 600 ? 100 : W <= 1200 ? 200 : 500;
  const ticks = [W, ...Array.from({ length: Math.floor((W - 1) / step) + 1 }, (_, k) => Math.floor((W - 1) / step) * step - k * step)].filter((m, k, a) => k === 0 || (m >= 0 && a[0] - m >= step * 0.6));
  return { toL, ticks };
}

/** The last metres to the line for every group that arrived together. */
export function SprintPanel(p: Props) {
  const { race, sprint } = p;
  const W = sprint?.windowM ?? 500;
  const { toL, ticks } = scale(W);
  const n = sprint?.groups.length ?? 0;
  return (
    <section class="panel sprintpanel" style={{ left: `${p.left}px`, right: `${p.right}px` }} aria-label="Sprint analysis">
      <div class="shead">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#B8F23A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
        <span class="stitle">FINAL SPRINT</span>
        <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}>last {W} m of each group · draft = a wheel within {sprint?.draftM ?? 6} m · ← → 5 s</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '10px', alignItems: 'center' }}>
          <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}>{n} {n === 1 ? 'group sprint' : 'group sprints'}</span>
          <button class="minbtn" onClick={p.onClose} aria-label="Close sprint view" title="Close (Esc)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      </div>

      {!sprint || !n ? (
        <p class="an-empty">No group reached the line together, so there's no sprint to show.</p>
      ) : (
        <>
          <div class="sgrid scols">
            <span class="lbl" style={{ textAlign: 'left' }}>Finish</span>
            <div class="sxaxis">{ticks.map((m) => <span key={m} style={{ left: `${toL(m).toFixed(1)}%` }}>{m ? `${m} m` : 'LINE'}</span>)}</div>
            <span class="lbl">Jumped<Info title="Jumped" text={INFO.jumped} /></span>
            <span class="lbl">Into wind<Info title="Into the wind" text={INFO.intoWind} /></span>
            <span class="lbl" title="Time without a wheel up to the line">In wind</span>
            <span class="lbl" title="Best 1 s power from the jump to the line, W/kg">Peak</span>
            <span class="lbl" title="Behind the first rider of the group">Gap in grp</span>
          </div>
          <div class="srows">
            {sprint.groups.map((g) => {
              const forWin = g.forWin;
              return (
                <div key={g.idx}>
                  <div class="sgh">
                    <span class="gt" style={{ color: forWin ? '#B8F23A' : '#D5DFEC' }}>GROUP {g.idx + 1} · {forWin ? 'FOR THE WIN' : g.forPos ? `FOR P${g.forPos}` : 'DQ'}</span>
                    <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}>{g.riders.length} riders · {forWin ? `won in ${fmt.clock(g.headT)}` : `${fmt.gap(g.gapToWinnerS)} on the winner`}</span>
                    <button class="btn" style={{ marginLeft: 'auto', height: '28px' }} onClick={() => p.onReplay(g)} aria-label={`Replay the sprint of group ${g.idx + 1} at normal speed`}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>
                      Replay at 1×
                    </button>
                  </div>
                  <Shifter group={g} race={race} t={p.t} windowM={W} onShift={p.onShift} />
                  {g.riders.map((x) => {
                    const r = race.riders.find((q) => q.id === x.rider)!;
                    const s = r.stream!;
                    const now = race.course.total - interp(s.t, s.d, p.t);
                    const live = now > 0 && now <= W + 20 && p.t <= x.lineT;
                    return (
                      <div key={x.rider} class={'srow sgrid' + (x.rider === p.tracked ? ' on' : '')}>
                        <button class="sname" onClick={() => p.onPick(x.rider)} aria-label={`Track ${r.name}`}>
                          <span class="sp">{x.pos ? `P${x.pos}` : 'DQ'}</span>
                          <span class="sw" style={{ background: p.colorOf(r) }} />
                          <span class="nm" style={{ fontSize: '13px' }}>{r.isViewer ? `${r.name} (you)` : r.name}</span>
                        </button>
                        <div class="strack">
                          <PowerTrail rider={r} row={x} windowM={W} total={race.course.total} toLineNow={p.t >= x.lineT ? 0 : now} />
                          {x.jump && x.jump.toLineM <= W && <div class="sjump" style={{ left: `${toL(x.jump.toLineM).toFixed(2)}%` }} />}
                          {live && <div class="sdot" style={{ left: `${toL(now).toFixed(2)}%`, background: p.colorOf(r) }} />}
                        </div>
                        <span class="snum" style={{ color: '#B8F23A', fontWeight: 700 }}>{x.jump ? `${x.jump.toLineM} m` : '—'}</span>
                        <span class="snum hi">{x.wind ? `${x.wind.toLineM} m` : 'on a wheel'}</span>
                        <span class="snum">{x.wind ? `${x.wind.seconds.toFixed(1)} s` : '0.0 s'}</span>
                        <span class="snum" title={`${x.peak.w} W`}>{x.peak.wkg !== null ? x.peak.wkg.toFixed(1) : `${x.peak.w} W`}</span>
                        <span class="snum">{x.gapS === 0 ? '—' : `+${x.gapS.toFixed(2)}`}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <div class="slegend">
            <span><i class="lg-jump" />Jump</span>
            <span><i class="lg-shel" />Sheltered</span>
            <span><i class="lg-wind" />In the wind</span>
            <span class="lg-zones" title="Power against the rider's FTP (else the W′ model's CP)">{ZONES.map(([, name, color]) => <i key={name} style={{ background: color }}>{name}</i>)}</span>
            <span>A group = finishers less than {sprint.arriveGapS} s apart · distances to the finish line</span>
          </div>
        </>
      )}
    </section>
  );
}

/** The sprint view on a phone: per rider a row with the trail under the name and the numbers below. */
export function SprintSheet(p: Omit<Props, 'left' | 'right' | 'onClose'>) {
  const { race, sprint } = p;
  const W = sprint?.windowM ?? 500;
  const { toL, ticks } = scale(W);
  if (!sprint || !sprint.groups.length) return <p class="an-empty">No group reached the line together, so there's no sprint to show.</p>;
  return (
    <>
      <div class="mono" style={{ fontSize: '10px', color: '#8EA0BA' }}>Last {W} m of each group · draft = a wheel within {sprint.draftM} m</div>
      {sprint.groups.map((g) => {
        const forWin = g.forWin;
        return (
          <div key={g.idx}>
            <div class="sgh">
              <span class="gt" style={{ color: forWin ? '#B8F23A' : '#D5DFEC' }}>GROUP {g.idx + 1} · {forWin ? 'FOR THE WIN' : g.forPos ? `FOR P${g.forPos}` : 'DQ'}</span>
              <button class="btn" style={{ marginLeft: 'auto' }} onClick={() => p.onReplay(g)} aria-label={`Replay the sprint of group ${g.idx + 1} at normal speed`}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>
                1×
              </button>
              <span class="mono gsub">{g.riders.length} riders · {forWin ? `won in ${fmt.clock(g.headT)}` : `${fmt.gap(g.gapToWinnerS)} on the winner`}</span>
            </div>
            <Shifter group={g} race={race} t={p.t} windowM={W} onShift={p.onShift} />
            <div class="msp-axis" aria-hidden="true">{ticks.map((m) => <span key={m} style={{ left: `${toL(m).toFixed(1)}%` }}>{m ? `${m} m` : 'LINE'}</span>)}</div>
            {g.riders.map((x) => {
              const r = race.riders.find((q) => q.id === x.rider)!;
              const s = r.stream!;
              const now = race.course.total - interp(s.t, s.d, p.t);
              const live = now > 0 && now <= W + 20 && p.t <= x.lineT;
              return (
                <div key={x.rider} class={'mspr' + (x.rider === p.tracked ? ' on' : '')}>
                  <div class="srtop">
                    <button class="sname" onClick={() => p.onPick(x.rider)} aria-label={`Track ${r.name}`}>
                      <span class="sp">{x.pos ? `P${x.pos}` : 'DQ'}</span>
                      <span class="sw" style={{ background: p.colorOf(r) }} />
                      <span class="nm" style={{ fontSize: '13px' }}>{r.isViewer ? `${r.name} (you)` : r.name}</span>
                    </button>
                    <span class="snum">{x.gapS === 0 ? '—' : `+${x.gapS.toFixed(2)}`}</span>
                  </div>
                  <div class="mstrack">
                    <PowerTrail rider={r} row={x} windowM={W} total={race.course.total} toLineNow={p.t >= x.lineT ? 0 : now} />
                    {x.jump && x.jump.toLineM <= W && <div class="sjump" style={{ left: `${toL(x.jump.toLineM).toFixed(2)}%`, top: '1px' }} />}
                    {live && <div class="sdot" style={{ left: `${toL(now).toFixed(2)}%`, background: p.colorOf(r) }} />}
                  </div>
                  <div class="sstats">
                    <div><b style={{ color: '#B8F23A' }}>{x.jump ? `${x.jump.toLineM} m` : '—'}</b><span>Jumped</span></div>
                    <div><b>{x.wind ? `${x.wind.toLineM} m` : 'wheel'}</b><span>Into wind</span></div>
                    <div><b>{x.wind ? `${x.wind.seconds.toFixed(1)} s` : '0.0 s'}</b><span>In wind</span></div>
                    <div><b>{x.peak.wkg !== null ? x.peak.wkg.toFixed(1) : `${x.peak.w} W`}</b><span>Peak{x.peak.wkg !== null ? ' W/kg' : ''}</span></div>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
      <div class="slegend">
        <span><i class="lg-jump" />Jump</span>
        <span><i class="lg-shel" />Sheltered</span>
        <span><i class="lg-wind" />In the wind</span>
        <span class="lg-zones" title="Power against the rider's FTP (else the W′ model's CP)">{ZONES.map(([, name, color]) => <i key={name} style={{ background: color }}>{name}</i>)}</span>
      </div>
    </>
  );
}

/**
 * A rider's last metres as a line of dashes, each coloured by the power zone over its metres:
 * thin and broken while on a wheel, thick and solid from where they came into the wind for good.
 * The metres still ahead of the rider where the replay is are dimmed.
 */
function PowerTrail({ rider, row, windowM, total, toLineNow }: { rider: Rider; row: SprintRow; windowM: number; total: number; toLineNow: number }) {
  const dashes = useMemo(() => {
    const s = rider.stream!;
    const ftp = zoneThreshold(rider)?.w ?? null;
    const out: { x: number; w: number; color: string; wind: boolean; watts: number }[] = [];
    for (let toLine = windowM; toLine > 0; toLine -= DASH_M) {
      const t0 = timeAtDistance(s, total - toLine), t1 = timeAtDistance(s, total - Math.max(0, toLine - DASH_M));
      if (Number.isNaN(t0) || Number.isNaN(t1)) continue;
      const watts = meanPower(s.t, s.power, t0, Math.max(t1, t0 + 1));
      out.push({ x: windowM - toLine, w: Math.min(DASH_M, toLine), color: ftp ? zoneOf(watts / ftp)[2] : NO_ZONE, wind: !!row.wind && toLine <= row.wind.toLineM + 0.01, watts });
    }
    return out;
  }, [rider.id, windowM]);
  return (
    <svg class="strail" viewBox={`0 0 ${windowM} 30`} preserveAspectRatio="none" aria-hidden="true">
      {dashes.map((d) => (
        <rect key={d.x} x={d.x} width={d.wind ? d.w : d.w * 0.62} y={d.wind ? 10 : 13} height={d.wind ? 10 : 4} fill={d.color} fill-opacity={windowM - d.x > toLineNow + 0.01 ? 1 : 0.28}>
          <title>{`${Math.round(windowM - d.x)} m to go · ${Math.round(d.watts)} W${d.wind ? ' · in the wind' : ''}`}</title>
        </rect>
      ))}
    </svg>
  );
}

/** Average power from t0 to t1, s, from a 1 Hz-ish stream. */
function meanPower(ts: Float64Array, ps: Float64Array, t0: number, t1: number): number {
  let sum = 0, n = 0;
  for (let i = 0; i < ts.length && ts[i] <= t1; i++) if (ts[i] >= t0) { sum += ps[i]; n++; }
  return n ? sum / n : interp(ts, ps, (t0 + t1) / 2);
}

const SHIFT_STEPS = 1000;

/**
 * Scrubs one group's sprint by distance: the slider sits over the 500 m track, and its position is
 * the group's first rider's distance to the line, so it lines up with the jump and wind markers.
 */
function Shifter({ group, race, t, windowM, onShift }: { group: SprintGroup; race: RaceData; t: number; windowM: number; onShift(t: number): void }) {
  const head = race.riders.find((r) => r.id === group.riders[0].rider)!;
  const s = head.stream!;
  const total = race.course.total;
  const lastLine = Math.max(...group.riders.map((x) => x.lineT));
  const toLine = total - interp(s.t, s.d, t);
  const value = Math.round(((windowM - Math.min(windowM, Math.max(0, toLine))) / windowM) * SHIFT_STEPS);
  // Past the line the slider keeps going until the last rider of the group is in.
  const shift = (v: number) => {
    if (v >= SHIFT_STEPS) { onShift(Math.max(timeAtDistance(s, total - 0.5), lastLine)); return; }
    const at = total - windowM + (v / SHIFT_STEPS) * windowM;
    const tt = timeAtDistance(s, at);
    if (!Number.isNaN(tt)) onShift(tt);
  };
  return (
    <div class="sgrid sshift">
      <span class="lbl" style={{ textAlign: 'left', fontSize: '9px' }} title={`Scrubs by ${head.name}'s distance to the line`}>Shift</span>
      <input
        type="range"
        min="0"
        max={SHIFT_STEPS}
        step="1"
        value={value}
        onInput={(e) => shift(Number((e.currentTarget as HTMLInputElement).value))}
        aria-label={`Scrub the sprint of group ${group.idx + 1} by ${head.name}'s distance to the line`}
        aria-valuetext={toLine > 0 ? `${Math.round(toLine)} m to the line` : 'at the line'}
      />
      <span class="snum" style={{ gridColumn: 'span 5', textAlign: 'left', color: '#8EA0BA', fontSize: '11px' }}>{toLine > windowM ? `${Math.round(toLine)} m to go` : toLine > 0 ? `${Math.round(toLine)} m to go · ${fmt.clock(t)}` : `at the line · ${fmt.clock(t)}`}</span>
    </div>
  );
}

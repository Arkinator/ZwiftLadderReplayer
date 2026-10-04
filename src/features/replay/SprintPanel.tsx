import type { FinalSprint, SprintGroup } from '../../kernel/analysis';
import { interp } from '../../kernel/model/course';
import { timeAtDistance } from '../../kernel/model/frame';
import type { RaceData, Side } from '../../kernel/model/types';
import * as fmt from '../../ui/kit/format';
import { Info, INFO } from '../../ui/kit/Info';

interface Props {
  race: RaceData;
  sprint: FinalSprint | null;
  t: number;
  tracked: number;
  teamColor: Record<Side, string>;
  left: number;
  right: number;
  onPick(rider: number): void;
  onReplay(g: SprintGroup): void;
  /** Scrub to race time t (and pause). */
  onShift(t: number): void;
  onClose(): void;
}

/** The last metres to the line for every group that arrived together. */
export function SprintPanel(p: Props) {
  const { race, sprint } = p;
  const W = sprint?.windowM ?? 500;
  const toL = (toLine: number) => ((W - Math.min(W, Math.max(0, toLine))) / W) * 100;
  // Round ticks for whatever length the window has; the far end is always labelled.
  const step = W <= 600 ? 100 : W <= 1200 ? 200 : 500;
  const ticks = [W, ...Array.from({ length: Math.floor((W - 1) / step) + 1 }, (_, k) => Math.floor((W - 1) / step) * step - k * step)].filter((m, k, a) => k === 0 || (m >= 0 && a[0] - m >= step * 0.6));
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
              const forWin = g.idx === 0;
              return (
                <div key={g.idx}>
                  <div class="sgh">
                    <span class="gt" style={{ color: forWin ? '#B8F23A' : '#D5DFEC' }}>GROUP {g.idx + 1} · {forWin ? 'FOR THE WIN' : `FOR P${g.riders[0].pos}`}</span>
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
                          <span class="sp">P{x.pos}</span>
                          <span class="sw" style={{ background: p.teamColor[r.side] }} />
                          <span class="nm" style={{ fontSize: '13px' }}>{r.isViewer ? `${r.name} (you)` : r.name}</span>
                        </button>
                        <div class="strack">
                          <div class="sshel" />
                          {x.wind && <div class="swind" style={{ left: `${toL(x.wind.toLineM).toFixed(2)}%`, width: `${(100 - toL(x.wind.toLineM)).toFixed(2)}%` }} />}
                          {x.jump && x.jump.toLineM <= W && <div class="sjump" style={{ left: `${toL(x.jump.toLineM).toFixed(2)}%` }} />}
                          {live && <div class="sdot" style={{ left: `${toL(now).toFixed(2)}%`, background: p.teamColor[r.side] }} />}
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
            <span><i class="lg-wind" />In the wind</span>
            <span><i class="lg-shel" />Sheltered</span>
            <span>A group = finishers less than {sprint.arriveGapS} s apart · distances to the finish line</span>
          </div>
        </>
      )}
    </section>
  );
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

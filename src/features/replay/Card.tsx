import { gradeAt, interp } from '../../kernel/model/course';
import { POWER_AVG_S, type Frame, type RiderFrame } from '../../kernel/model/frame';
import { averagePower, normalizedPower, smoothness, smoothPct } from '../../kernel/model/power';
import { Info, INFO } from '../../ui/kit/Info';
import type { Course, RaceData, Rider } from '../../kernel/model/types';
import { shownBattery, zoneThreshold } from '../../kernel/model/wbal';
import { batteryOptions } from '../../kernel/model/battery';
import { valueAt } from '../../kernel/ladder/profile';
import { ACTION_STYLE, type Action } from './actions';
import * as fmt from '../../ui/kit/format';
import { gradeTextColor, ZOOM_WINDOW_M, ZoomProfile } from './Profile';
import { swipe } from '../../ui/kit/swipe';
import { ZONES, zoneOf } from '../../ui/kit/zones';
import { colorOf, type ColorOf } from '../../ui/kit/theme';
import { RiderPageLink } from '../scout/RiderCard';

const POWER_WINDOW_S = 150;
/** Power chart top in W/kg (or W without a weight). */
const WKG_TOP = 9;
const BATTERY_CELLS = 10;
/** The battery's trend is measured over this many seconds. */
const WBAL_RATE_S = 8;
/** W' trend below this reads as steady, J/s. */
const WBAL_STEADY = 30;
/** Effort battery trend below this reads as steady, share of the tank per second. */
const EFFORT_STEADY = 0.005;

interface Props {
  race: RaceData;
  fr: Frame;
  tracked: RiderFrame;
  t: number;
  modeLabel: string;
  stateLabel: string | null;
  /** Leading a group: now (with how many behind), and the share of racing so far / whole race. Null without the analysis. */
  leading: { now: boolean; behind: number; solo: boolean; sharePct: number; racePct: number } | null;
  shown: Action | null;
  selected: boolean;
  next: Action | null;
  open: boolean;
  teamColor: string;
  teamTag: string;
  onPrev(): void;
  onNext(): void;
  onToggle(): void;
  onClearSel(): void;
  /** Opens the power correction for this rider. */
  onCorrect(): void;
  /** Opens the equipment check for this rider. */
  onGear(): void;
  /** A saved correction of this rider: "Ghost from 14:30: −12.3 s · P5 → P3". */
  ghost: string | null;
  /** In the phone's bottom sheet: always open, no panel of its own. */
  sheet?: boolean;
}

export function RiderCard(p: Props) {
  const { race, fr, tracked: tr, t } = p;
  const r = tr.rider;
  const s = r.stream!;
  const g = fr.groups[tr.group];
  const racing = tr.state === 'racing';
  const tEnd = Math.min(t, r.lineTime ?? Infinity, s.t[s.t.length - 1]);
  const thr = zoneThreshold(r);
  const ftp = thr?.w ?? null;
  const zone = racing && ftp ? zoneOf(tr.power / ftp) : null;
  const smooth = racing ? smoothness(s, tEnd - 30, tEnd) : null;

  return (
    // On touch screens, swiping the card sideways steps through the riders: left to the rider behind.
    <section class={p.sheet ? 'card insheet' : 'panel card' + (p.open ? '' : ' min')} aria-label="Tracked rider (swipe for the next rider)" {...swipe({ left: p.onNext, right: p.onPrev })}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span class="lbl" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Tracking · {p.modeLabel}</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '4px' }}>
          <button class="btn" style={{ height: '28px', padding: '0 8px' }} onClick={p.onCorrect} aria-label={`Open power correction for ${r.name}`} title="What if they had ridden harder or easier somewhere?">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 18c3-8 5-11 8-6s5 2 8-6" /><circle cx="12" cy="12" r="2" /></svg>
            Correct
          </button>
          <button class="btn" style={{ height: '28px', padding: '0 8px' }} onClick={p.onGear} aria-label={`Open equipment check for ${r.name}`} title="What did the bike do in this race? Every other frame and wheelset on the same ride">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="16" r="4" /><circle cx="18" cy="16" r="4" /><path d="M6 16l4-8h6l2 8M10 8l2 8h-6M14 5h3" /></svg>
            Bike
          </button>
          <button class="btn sq" onClick={p.onPrev} aria-label="Track rider ahead"><Chevron d="M18 15l-6-6-6 6" /></button>
          <button class="btn sq" onClick={p.onNext} aria-label="Track rider behind"><Chevron d="M6 9l6 6 6-6" /></button>
          {!p.sheet && <MinButton open={p.open} onClick={p.onToggle} what="tracking panel" />}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '6px', minWidth: 0 }}>
        <span class="cname" title={r.fullName}>{r.isViewer ? `${r.name} (you)` : r.name}</span>
        <span class="mono" style={{ fontSize: '10px', color: p.teamColor, flex: '0 0 auto' }}>{p.teamTag}</span>
        {/* Ladder riders have a ladder profile; riders of an open zwift.com race don't. */}
        {!race.categories && <span style={{ alignSelf: 'center', display: 'inline-flex' }}><RiderPageLink id={r.id} name={r.name} /></span>}
        <span class="mono" style={{ marginLeft: 'auto', fontSize: '14px', color: '#fff', fontWeight: 700 }}>P{tr.pos}</span>
      </div>
      {p.open && (
        <>
          <div class="mono" style={{ fontSize: '11px', color: '#8EA0BA', marginTop: '2px' }}>
            {g ? `${groupLabel(g.kind)} · ${g.members.indexOf(tr) + 1} of ${g.members.length}${p.stateLabel ? ` · ${p.stateLabel}` : ''} · ${race.categories ? `${fr.rows.filter((x) => x.rider.category === tr.rider.category).indexOf(tr) + 1}. in ${tr.rider.category}` : `worth ${tr.points} pts`}` : ''}
          </div>
          {r.profile && <div class="mono" style={{ fontSize: '10px', color: '#6F819B', marginTop: '2px' }}>{profileLine(r, race.date).join(' · ')}</div>}

          {p.ghost && (
            <button class="btn ghostnote" onClick={p.onCorrect}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="3 3" aria-hidden="true"><circle cx="12" cy="12" r="8" /></svg>
              <span>{p.ghost}</span>
            </button>
          )}

          {p.leading && <Leading s={p.leading} />}

          <ActionBox action={p.shown} selected={p.selected} next={p.next} t={t} rider={r} onClear={p.onClearSel} />

          <Energy frame={tr} t={tEnd} open={!!race.categories} />

          <div class="sec" style={{ display: 'flex', alignItems: 'flex-end', gap: '16px' }}>
            <div>
              <div class="mono" style={{ fontSize: '40px', fontWeight: 700, lineHeight: 1, color: '#fff' }}>{racing && tr.wkg !== null ? tr.wkg.toFixed(1) : '—'}</div>
              <div class="slbl">W/kg{zone && <><span class="zchip" style={{ background: zone[2] }} title={thr?.from === 'race' ? 'Estimated: no FTP or recent rides for this rider, so the zones use CP fitted from this race alone' : undefined}>{zone[1]}{thr?.from === 'race' ? '?' : ''}</span><Info title="Power zone" text={INFO.zone} /></>}</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '6px 12px', flex: 1 }}>
              <div><div class="sval">{racing ? Math.round(tr.power) : '—'}</div><div class="slbl">Watts</div></div>
              <div><div class="sval">{racing ? (tr.speed * 3.6).toFixed(1) : '—'}</div><div class="slbl">km/h</div></div>
              <div><div class="sval" style={{ color: '#FF8DA1' }}>{tr.hr ? Math.round(tr.hr) : '—'}</div><div class="slbl">bpm</div></div>
              <div><div class="sval">{smooth ? Math.round(smooth.pct) : '—'}<span class="sunit">%</span></div><div class="slbl">Smooth 30 s<Info title="Smoothness, last 30 s" text={INFO.smoothness30} /></div></div>
            </div>
          </div>

          <RideStats race={race} tr={tr} tEnd={tEnd} />
          <PowerChart rider={r} t={t} tEnd={tEnd} ftp={ftp} ftpLabel={thr?.from === 'ftp' ? 'FTP' : thr?.from === 'cp' ? 'CP' : 'CP?'} />
          <NextKm course={race.course} fr={fr} tracked={tr} color={colorOf(race)} />
        </>
      )}
    </section>
  );
}

/** Pulling: leading a group right now, and how much of the race so far was spent on the front. */
function Leading({ s }: { s: NonNullable<Props['leading']> }) {
  return (
    <div class="shelter">
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span class={'wheelchip' + (s.now ? ' on' : '')} title="Leading = first in a group of two or more">{s.now ? 'LEADING' : s.solo ? 'SOLO' : 'IN THE GROUP'}</span>
        <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}>{s.now ? `${s.behind} ${s.behind === 1 ? 'rider' : 'riders'} behind` : ''}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '8px' }}>
        <div class="shelbar" role="meter" aria-label="Share of the race so far spent leading a group" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.sharePct)}>
          <i style={{ width: `${s.sharePct.toFixed(1)}%` }} />
        </div>
        <span class="mono" style={{ fontSize: '15px', fontWeight: 700, color: '#7DD3FC', minWidth: '42px', textAlign: 'right' }}>{Math.round(s.sharePct)}%</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '3px' }}>
        <span class="mono" style={{ fontSize: '10px', color: '#8EA0BA' }}>leading so far<Info title="Leading" text={INFO.leading} /></span>
        <span class="mono" style={{ fontSize: '10px', color: '#8EA0BA' }}>whole race {Math.round(s.racePct)}%</span>
      </div>
    </div>
  );
}

function ActionBox({ action: a, selected, next, t, rider, onClear }: { action: Action | null; selected: boolean; next: Action | null; t: number; rider: Rider; onClear(): void }) {
  if (!a) {
    return (
      <div class="actbox" style={{ borderColor: 'rgba(110,160,210,.18)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '28px' }}><span class="acttype" style={{ color: '#8EA0BA' }}>RIDING</span></div>
        <div style={{ fontSize: '13px', color: '#D5DFEC', marginTop: '2px' }}>{next ? `Next: ${ACTION_STYLE[next.type].label.toLowerCase()} in ${fmt.clock(next.t0 - t)}` : 'No more actions in this race'}</div>
      </div>
    );
  }
  const st = ACTION_STYLE[a.type];
  const prog = Math.max(0, Math.min(1, (t - a.t0) / Math.max(1, a.t1 - a.t0)));
  const kg = rider.weightKg;
  return (
    <div class="actbox" style={{ borderColor: st.color }} title={a.note}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '28px' }}>
        <span class="acttype" style={{ color: st.color }}>{st.label.toUpperCase()}</span>
        <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}>{fmt.clock(a.t0)}–{fmt.clock(a.t1)} · {fmt.clock(a.t1 - a.t0)}</span>
        {selected && (
          <button class="xbtn" onClick={onClear} aria-label="Back to live action">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        )}
      </div>
      {a.reaction && (
        <div class="actreact" title={`Started ${a.reaction.s} s after ${a.reaction.to}'s attack began${a.reaction.via ? `, answering ${a.reaction.via}` : ''}`}>
          <span class="slbl">Reaction</span>
          <b class="sval">+{a.reaction.s}<span class="sunit">s</span></b>
          <span class="mono dim">to {a.reaction.to}{a.reaction.via ? ` · after ${a.reaction.via}` : ''}</span>
        </div>
      )}
      <div style={{ fontSize: '13px', color: '#D5DFEC', marginTop: '2px' }}>
        Smoothness<Info title="Smoothness" text={INFO.smoothness} /> <b class="mono" style={{ color: '#fff' }}>{a.npW > 0 ? Math.round(smoothPct(a.avgW, a.npW)) : '—'}%</b>
        <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}> · {Math.round(a.avgW)} / NP {Math.round(a.npW)} W</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px', marginTop: '10px' }}>
        <div><div class="sval">{kg ? (a.avgW / kg).toFixed(1) : Math.round(a.avgW)}</div><div class="slbl">Avg {kg ? 'W/kg' : 'W'}</div></div>
        <div><div class="sval">{kg ? (a.peak5W / kg).toFixed(1) : Math.round(a.peak5W)}</div><div class="slbl">Peak 5 s</div></div>
        <div><div class="sval">{a.usedKj === null ? '—' : a.usedKj.toFixed(1)}<span class="sunit">kJ</span></div><div class="slbl">W′ used</div></div>
      </div>
      <div style={{ marginTop: '8px', height: '3px', background: '#1A2A40', borderRadius: '2px', overflow: 'hidden' }}>
        <div style={{ height: '3px', width: `${(prog * 100).toFixed(1)}%`, background: st.color }} />
      </div>
      <div class="mono" style={{ fontSize: '11px', color: '#B9C6D8', marginTop: '6px' }}>
        {t < a.t0 ? `Starts in ${fmt.clock(a.t0 - t)}` : t <= a.t1 ? `In progress · ${Math.round(prog * 100)}%` : a.outcome}
      </div>
    </div>
  );
}

function Energy({ frame, t, open }: { frame: RiderFrame; t: number; open: boolean }) {
  const e = frame.rider.energy, s = frame.rider.stream!;
  const effort = batteryOptions().display === 'effort';
  const name = effort ? 'Effort' : 'W′';
  if (!e) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '14px' }}>
        <span class="lbl" style={{ color: '#E6EEF8' }}>{name}</span>
        <span class="mono" style={{ fontSize: '11px', color: '#6F819B' }}>no estimate · {open && frame.rider.profile ? 'no ZwiftPower efforts before this race' : 'needs their recent races: ZwiftPower in the top bar'}</span>
      </div>
    );
  }
  const shown = shownBattery(e);
  const frac = (tt: number) => interp(s.t, shown, Math.max(0, tt));
  const now = frac(t);
  const pct = Math.round(now * 100);
  const color = pct > 50 ? '#4ADE80' : pct > 25 ? '#F2B630' : '#FF3B5C';
  // Share of the battery per second; W' keeps its old steady band of 30 J/s.
  const rate = (now - frac(t - WBAL_RATE_S)) / WBAL_RATE_S;
  const steady = effort ? EFFORT_STEADY : WBAL_STEADY / e.wPrime;
  const [trend, trendColor] = rate < -steady ? ['▼ draining', '#FF7A2F'] : rate > steady ? ['▲ recharging', '#4ADE80'] : pct >= 99 ? ['■ full', '#8EA0BA'] : ['■ steady', '#8EA0BA'];
  const b = e.battery;
  const earlier = `${e.history.length} earlier races${e.zpRaces ? ` (${e.zpRaces} of them on ZwiftPower)` : ''}`;
  const title = effort
    ? `Effort battery: a ${(b.capacityJ / 1000).toFixed(1)} kJ tank that drains with the work above ${Math.round(b.thresholdW)} W (CP ${Math.round(b.cp0)} W scouted from ${b.scoutedFrom === 'history' ? earlier : `this race and ${earlier}`}, scaled) and refills fast below it, half back in about 26 s. It reads high, and is not a drop or blow-up prediction.`
    : `Estimated from this race and ${earlier}; CP ${Math.round(e.cp)} W is set so the hardest moment of the race empties W'.`;
  const left = effort ? Math.max(0, interp(s.t, b.fuel, t)) : Math.max(0, interp(s.t, e.balance, t));
  return (
    <div title={title}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '14px' }}>
        <span class="lbl" style={{ color: '#E6EEF8', whiteSpace: 'nowrap' }}>{name}<Info title={effort ? 'Effort battery' : 'W′ balance'} text={effort ? INFO.effort : INFO.wprime} /></span>
        <div class="cbatt" role="meter" aria-label={effort ? 'Effort battery' : 'W prime balance'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          {Array.from({ length: BATTERY_CELLS }, (_, k) => {
            const fill = Math.max(0, Math.min(1, pct / 10 - k));
            return <span key={k} class="cell" style={{ background: fill > 0 ? color : '#16253A', opacity: fill > 0 ? (0.35 + 0.65 * fill).toFixed(2) : 1 }} />;
          })}
        </div>
        <span class="mono" style={{ marginLeft: '4px', minWidth: '42px', textAlign: 'right', fontSize: '15px', fontWeight: 700, color }}>{pct}%</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '3px' }}>
        <span class="mono" style={{ fontSize: '10px', color: trendColor }}>{trend}</span>
        <span class="mono" style={{ fontSize: '10px', color: '#8EA0BA' }}>
          {effort
            ? `${(left / 1000).toFixed(1)} / ${(b.capacityJ / 1000).toFixed(1)} kJ · above ${Math.round(b.thresholdW)} W`
            : `${(left / 1000).toFixed(1)} / ${(e.wPrime / 1000).toFixed(1)} kJ · CP ${Math.round(e.cp)} W`}
        </span>
      </div>
    </div>
  );
}

function RideStats({ race, tr, tEnd }: { race: RaceData; tr: RiderFrame; tEnd: number }) {
  const dist = Math.max(0, tr.d);
  const gr = tr.state === 'racing' ? gradeAt(race.course, tr.d) : 0;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px 12px', marginTop: '12px' }}>
      <div><div class="sval">{(dist / 1000).toFixed(1)}<span class="sunit">km</span></div><div class="slbl">Distance</div></div>
      <div><div class="sval">{tEnd > 5 ? ((dist / tEnd) * 3.6).toFixed(1) : '0.0'}<span class="sunit">km/h</span></div><div class="slbl">Avg speed</div></div>
      <div><div class="sval" style={{ color: gradeTextColor(gr) }}>{fmtGrade(gr)}<span class="sunit">%</span></div><div class="slbl">Gradient</div></div>
      <div><div class="sval">{tr.pos === 1 ? 'LEAD' : fmt.gap(tr.gapLeader)}</div><div class="slbl">To leader</div></div>
    </div>
  );
}

/** Last 2:30 of power, coloured by zone, on a fixed axis so quiet stretches look quiet. */
function PowerChart({ rider, t, tEnd, ftp, ftpLabel }: { rider: Rider; t: number; tEnd: number; ftp: number | null; ftpLabel: string }) {
  const s = rider.stream!;
  const per = rider.weightKg ?? 1;
  const top = rider.weightKg ? WKG_TOP : Math.max(600, Math.ceil(((ftp ?? 300) * 2.2) / 100) * 100);
  const t0 = t - POWER_WINDOW_S;
  // Whole-second samples that slide with t, so values don't wobble as the window edge moves.
  const smp: { x: number; y: number; ratio: number }[] = [];
  for (let tt = Math.floor(t0); tt <= Math.floor(t); tt++) {
    let w = 0;
    if (tt >= 0 && tt <= tEnd) {
      let sum = 0;
      for (let q = 0; q < POWER_AVG_S; q++) sum += interp(s.t, s.power, tt - q);
      w = sum / POWER_AVG_S;
    }
    smp.push({ x: ((tt - t0) / POWER_WINDOW_S) * 300, y: 59.5 - (Math.min(top, w / per) / top) * 58, ratio: ftp ? w / ftp : 0 });
  }
  smp.push({ ...smp[smp.length - 1], x: 300 });
  const bands: { d: string; color: string }[] = [];
  let cur: { color: string; pts: [number, number][] } | null = null;
  for (let k = 0; k + 1 < smp.length; k++) {
    const a = smp[k], b = smp[k + 1];
    const color = ftp ? zoneOf(b.ratio)[2] : '#5B6B82';
    if (!cur || cur.color !== color) {
      if (cur) bands.push(close(cur));
      cur = { color, pts: [[a.x, a.y]] };
    }
    cur.pts.push([b.x, b.y]);
  }
  if (cur) bands.push(close(cur));
  const line = smp.map((q, k) => (k ? 'L' : 'M') + q.x.toFixed(1) + ' ' + q.y.toFixed(1)).join(' ');
  const ftpY = ftp ? 59.5 - (Math.min(top, ftp / per) / top) * 58 : null;
  const from = Math.max(0, tEnd - POWER_WINDOW_S);
  const avgW = averagePower(s, from, tEnd), npW = normalizedPower(s, from, tEnd);
  const ticks = rider.weightKg ? [9, 6, 3, 0] : [top, (top * 2) / 3, top / 3, 0].map(Math.round);
  return (
    <div class="sec">
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span class="lbl" style={{ fontSize: '10px', whiteSpace: 'nowrap' }} title={`Power over the last 2:30, ${rider.weightKg ? 'W/kg' : 'W'}; average, NP and smoothness over the same`}>Power · {rider.weightKg ? 'W/kg' : 'W'}</span>
        <span class="mono" style={{ marginLeft: 'auto', fontSize: '10px', color: '#8EA0BA', whiteSpace: 'nowrap' }}>
          AVG <b style={{ color: '#fff' }}>{Math.round(avgW)}</b> · NP <b style={{ color: '#fff' }}>{Math.round(npW)}</b> W
          {npW > 0 && <> · <span title="Smoothness over the last 2:30: average ÷ NP"><b style={{ color: '#fff' }}>{Math.round(smoothPct(avgW, npW))}</b>%</span></>}
        </span>
      </div>
      <div class="pbox" aria-label="Power over the last two and a half minutes, coloured by power zone">
        {ticks.map((v, k) => <span key={k} class="pax" style={{ top: ['3%', '35%', '67%', '97%'][k] }}>{v}</span>)}
        <svg viewBox="0 0 300 60" preserveAspectRatio="none" style={{ display: 'block', width: '100%', height: '100%' }} aria-hidden="true">
          <line x1="0" y1="20" x2="300" y2="20" stroke="#FFFFFF" stroke-opacity="0.07" vector-effect="non-scaling-stroke" />
          <line x1="0" y1="40" x2="300" y2="40" stroke="#FFFFFF" stroke-opacity="0.07" vector-effect="non-scaling-stroke" />
          <line x1="0" y1="59.5" x2="300" y2="59.5" stroke="#FFFFFF" stroke-opacity="0.15" vector-effect="non-scaling-stroke" />
          {bands.map((b, i) => <path key={i} d={b.d} fill={b.color} fill-opacity="0.85" />)}
          <path d={line} fill="none" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="1.2" vector-effect="non-scaling-stroke" />
          {ftpY !== null && <line x1="0" y1={ftpY} x2="300" y2={ftpY} stroke="#3FD7FF" stroke-opacity="0.8" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />}
        </svg>
        {ftpY !== null && <span class="mono ftpl" style={{ top: `${((ftpY / 60) * 100).toFixed(1)}%` }}>{ftpLabel}</span>}
      </div>
      {ftp && <div class="zleg" aria-hidden="true">{ZONES.map((z) => <span key={z[1]} style={{ background: z[2] }} />)}</div>}
    </div>
  );
}

function close(b: { color: string; pts: [number, number][] }): { d: string; color: string } {
  const f = b.pts[0], l = b.pts[b.pts.length - 1];
  return { color: b.color, d: 'M' + b.pts.map((q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' L') + ` L${l[0].toFixed(1)} 60 L${f[0].toFixed(1)} 60 Z` };
}

function NextKm({ course, fr, tracked, color }: { course: Course; fr: Frame; tracked: RiderFrame; color: ColorOf }) {
  const nx = nextFeature(course, tracked.d);
  const text = nx && nx.at - tracked.d <= ZOOM_WINDOW_M - 600 ? `${nx.name} in ${fmt.km(nx.at - tracked.d)}` : '';
  return (
    <div class="sec">
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span class="lbl" style={{ fontSize: '10px' }}>Next 3 km</span>
        <span class="mono" style={{ marginLeft: 'auto', fontSize: '10px', color: '#8EA0BA' }}>{text}</span>
      </div>
      <ZoomProfile course={course} rows={fr.rows} tracked={tracked} colorOf={color} />
    </div>
  );
}

export function MinButton({ open, onClick, what, up = true }: { open: boolean; onClick(): void; what: string; up?: boolean }) {
  // Panels at the top fold up; the timeline at the bottom folds down.
  const UP = 'M6 15l6-6 6 6', DOWN = 'M6 9l6 6 6-6';
  return (
    <button class="minbtn" onClick={onClick} aria-label={`${open ? 'Minimise' : 'Restore'} ${what}`} aria-expanded={open}>
      <Chevron d={open === up ? UP : DOWN} />
    </button>
  );
}

function Chevron({ d }: { d: string }) {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

export function groupLabel(kind: string): string {
  return ({ lead: 'LEADER', solo: 'SOLO', break: 'BREAKAWAY', peloton: 'PELOTON', chase: 'CHASE', dropped: 'DROPPED', finished: 'FINISHED', out: 'DNF' } as Record<string, string>)[kind] ?? kind.toUpperCase();
}

interface Feature { at: number; name: string }

/** The next climb, banner, lap line or finish after course distance d. */
export function nextFeature(c: Course, d: number): Feature | undefined {
  return [
    ...c.climbs.map((cl) => ({ at: cl.from, name: `Climb ${cl.grade.toFixed(1)}%` })),
    ...c.marks.filter((m) => m.kind !== 'start').map((m) => ({ at: m.d, name: titleCase(m.label) })),
  ].filter((x) => x.at > d).sort((a, b) => a.at - b.at)[0];
}

/** ["Cat C", "FTP 244 W (3.2)", "zFTP 215", "vELO 1108"], values as of the race date. */
function profileLine(r: Rider, raceDate: string): string[] {
  const p = r.profile!;
  const zftp = valueAt(p.zftp, raceDate), velo = valueAt(p.velo1, raceDate);
  return [
    p.category && `Cat ${p.category}`,
    r.ftp && `FTP ${Math.round(r.ftp)} W` + (r.weightKg ? ` (${(r.ftp / r.weightKg).toFixed(1)})` : ''),
    zftp && `zFTP ${Math.round(zftp)}`,
    velo && `vELO ${Math.round(velo)}`,
  ].filter((x): x is string => !!x);
}

function fmtGrade(g: number): string {
  const v = Math.abs(g) < 0.05 ? 0 : g;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}

export function titleCase(s: string): string {
  return s.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase());
}

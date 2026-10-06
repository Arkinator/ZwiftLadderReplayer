import { RIDING_COLOR, type ColorOf } from '../../ui/kit/theme';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Analysis, RaceEvent } from '../../kernel/analysis';
import type { RaceData, Side } from '../../kernel/model/types';
import * as fmt from '../../ui/kit/format';
import { Info } from '../../ui/kit/Info';

export const EVENT_STYLE: Record<RaceEvent['type'], { label: string; color: string }> = {
  surge: { label: 'Surge', color: '#F2B630' },
  sprint: { label: 'Sprint', color: '#FF4D6D' },
  gap_open: { label: 'Gap opened', color: '#B79CFF' },
  gap_close: { label: 'Gap closed', color: '#4ADE80' },
};

export const STATE_STYLE = {
  following: { label: 'Following', color: RIDING_COLOR.sheltered },
  front: { label: 'Front', color: '#F2B630' },
  solo: { label: 'Solo', color: RIDING_COLOR.solo },
} as const;

type Tab = 'events' | 'riders' | 'draft';
const ALL_TYPES = Object.keys(EVENT_STYLE) as RaceEvent['type'][];

/**
 * What the panel showed last, so it reopens the same way: picking a row closes it to show that
 * moment, and coming back should land on the same tab, filters, scroll position and row. Tab and
 * filters are remembered in this browser; scroll and the picked row for the race on screen.
 */
interface View { tab: Tab; onlyTracked: boolean; types: RaceEvent['type'][]; race: number; scroll: Partial<Record<Tab, number>>; picked: string | null }
const VIEW_KEY = 'zra-analysis-view';
let view: View = (() => {
  const v: View = { tab: 'events', onlyTracked: false, types: ALL_TYPES, race: 0, scroll: {}, picked: null };
  try {
    const s = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}');
    if (['events', 'riders', 'draft'].includes(s.tab)) v.tab = s.tab;
    if (typeof s.onlyTracked === 'boolean') v.onlyTracked = s.onlyTracked;
    if (Array.isArray(s.types)) v.types = ALL_TYPES.filter((k) => s.types.includes(k));
  } catch { /* per-viewer convenience only */ }
  return v;
})();
function remember(change: Partial<View>) {
  view = { ...view, ...change };
  try { localStorage.setItem(VIEW_KEY, JSON.stringify({ tab: view.tab, onlyTracked: view.onlyTracked, types: view.types })); } catch { /* ignore */ }
}

interface Props {
  analysis: Analysis;
  race: RaceData;
  colorOf: ColorOf;
  tracked: number;
  /** Space left free for the side panels, px. */
  left: number;
  right: number;
  onPick(t: number, rider: number): void;
  onClose(): void;
}

export function AnalysisPanel({ analysis: a, race, colorOf, tracked, left, right, onPick, onClose }: Props) {
  if (view.race !== a.race.eventId) remember({ race: a.race.eventId, scroll: {}, picked: null });
  const [tab, setTabState] = useState<Tab>(view.tab);
  const [onlyTracked, setOnlyTrackedState] = useState(view.onlyTracked);
  const [types, setTypesState] = useState<Set<RaceEvent['type']>>(() => new Set(view.types));
  const setTab = (t: Tab) => { setTabState(t); remember({ tab: t }); };
  const setOnlyTracked = (on: boolean) => { setOnlyTrackedState(on); remember({ onlyTracked: on }); };
  const setTypes = (s: Set<RaceEvent['type']>) => { setTypesState(s); remember({ types: ALL_TYPES.filter((k) => s.has(k)) }); };
  const scroller = useRef<HTMLDivElement>(null);
  // Back to where the tab was scrolled to.
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollTop = view.scroll[tab] ?? 0; }, [tab]);
  const onScroll = () => { if (scroller.current) remember({ scroll: { ...view.scroll, [tab]: scroller.current.scrollTop } }); };
  const pick = (key: string, t: number, rider: number) => { remember({ picked: key }); onPick(t, rider); };
  const picked = (key: string) => (view.picked === key ? ' picked' : '');
  const riders = new Map(race.riders.map((r) => [r.id, r]));
  const name = (id: number) => riders.get(id)?.name ?? String(id);
  // An open race has no teams to split groups by.
  const tags = race.categories ? null : { home: race.teams.home.tag, away: race.teams.away.tag };
  const who = (id: number) => { const r = riders.get(id); return <span class="an-who"><i style={{ background: r ? colorOf(r) : '#8EA0BA' }} />{name(id)}</span>; };
  const readings = new Map<string, string[]>();
  for (const i of a.interpretations) for (const id of i.events) readings.set(id, [...(readings.get(id) ?? []), i.type]);

  const involved = (e: RaceEvent) =>
    e.rider === tracked || e.open?.behind === tracked || !!e.close?.target.riders.includes(tracked) || !!e.close?.towed.some((x) => x.rider === tracked);
  const events = a.events.filter((e) => types.has(e.type) && (!onlyTracked || involved(e)));

  const download = () => {
    const blob = new Blob([JSON.stringify(a, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `race-${a.race.eventId}-analysis-${a.version}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section class="panel analysis" style={{ left: `${left}px`, right: `${right}px` }} aria-label="Race analysis">
      <div class="an-head">
        <span class="lbl" style={{ color: '#fff' }}>Analysis</span>
        <div class="seg" role="tablist" aria-label="Analysis view">
          {(['events', 'riders', 'draft'] as Tab[]).map((k) => (
            <button key={k} role="tab" class={tab === k ? 'on' : ''} aria-selected={tab === k} onClick={() => setTab(k)}>{k === 'events' ? 'Events' : k === 'riders' ? 'Riders' : 'Draft'}</button>
          ))}
        </div>
        <button class="btn" onClick={download} style={{ marginLeft: 'auto' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
          JSON
        </button>
        <button class="btn" onClick={onClose} aria-label="Close analysis">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>

      {tab === 'events' && (
        <>
          <div class="an-filters">
            {ALL_TYPES.map((k) => {
              const on = types.has(k);
              return (
                <button key={k} class={'an-chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => { const s = new Set(types); if (on) s.delete(k); else s.add(k); setTypes(s); }}>
                  <i style={{ background: EVENT_STYLE[k].color }} />{EVENT_STYLE[k].label} <span class="mono">{a.events.filter((e) => e.type === k).length}</span>
                </button>
              );
            })}
            <label class="an-check">
              <input type="checkbox" checked={onlyTracked} onChange={(e) => setOnlyTracked((e.currentTarget as HTMLInputElement).checked)} />
              Only {name(tracked)}
            </label>
          </div>
          <div class="an-scroll" ref={scroller} onScroll={onScroll}>
            <table class="an-table">
              <thead>
                <tr>
                  <th>Window</th><th>Event</th><th>Rider</th><th class="num">km</th><th class="num">Grade</th>
                  <th class="num">P avg / 5 s<Info title="P avg / 5 s" text="Average / best 5 s power" /></th><th class="num">% PB<Info title="% PB" text="Average power as % of the rider's best for this duration in recent races" /></th>
                  <th class="num">Grp<Info title="Grp" text="Group rank / size the second before" /></th><th class="num">Gap +10/30/60<Info title="Gap +10/30/60" text="Gap 10 / 30 / 60 s later; see the column's measure in the row tooltip" /></th>
                  <th class="num">HR</th><th>Context</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} tabIndex={0} onClick={() => pick(e.id, e.t0, e.rider)} onKeyDown={(k) => { if (k.key === 'Enter') pick(e.id, e.t0, e.rider); }} title={`${gapMeaning(e)} · window ${e.t0}–${e.t1} s · ref ${e.power.ref} W (${e.power.refSource})`} class={(e.rider === tracked ? 'me' : '') + picked(e.id)}>
                    <td class="mono">{fmt.clock(e.t0)}–{fmt.clock(e.t1)}</td>
                    <td><span class="an-type" style={{ color: EVENT_STYLE[e.type].color }}>{EVENT_STYLE[e.type].label}</span>{(readings.get(e.id) ?? []).map((r) => <span key={r} class="an-reading" title="Interpretation: a documented combination of events">{r}</span>)}</td>
                    <td>{who(e.rider)}</td>
                    <td class="num mono">{e.routeKm.toFixed(1)}</td>
                    <td class="num mono">{e.gradePct.toFixed(1)}%</td>
                    <td class="num mono">{e.power.avg} / {e.power.peak5}</td>
                    <td class="num mono">{e.power.avgPctPb === null ? '—' : Math.round(e.power.avgPctPb)}</td>
                    <td class="num mono">{e.groupBefore ? `${e.groupBefore.rank}/${e.groupBefore.size}` : '—'}</td>
                    <td class="num mono">{e.gaps.map((g) => (g.gapS === null ? '—' : signed(g.gapS))).join(' ')}</td>
                    <td class="num mono">{e.hr ? `${e.hr.avg}/${e.hr.max}` : '—'}</td>
                    <td class="an-ctx">{context(e, name, tags)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!events.length && <p class="an-empty">No events match.</p>}
          </div>
        </>
      )}

      {tab === 'riders' && (
        <div class="an-scroll" ref={scroller} onScroll={onScroll}>
          <table class="an-table">
            <thead>
              <tr>
                <th>Rider</th><th>Time in state</th><th class="num">VI F/Fr/S<Info title="VI F/Fr/S" text="Variability index (NP / avg power) per state: following / front / solo" /></th>
                <th class="num">Surges</th><th class="num">Sprints</th><th class="num">kJ &gt; CP<Info title="kJ > CP" text="Work above the W' model's CP" /></th>
                <th class="num">Peak % PB<Info title="Peak % PB" text="Highest race best as % of the profile best" /></th><th class="num">W' min<Info title="W' min" text="W' balance low point (model)" /></th>
                <th class="num">HR drift<Info title="HR drift" text="Power:HR decoupling, first vs second half; positive = HR drifted up" /></th>
              </tr>
            </thead>
            <tbody>
              {a.summary.map((s) => {
                const total = s.states.following.seconds + s.states.front.seconds + s.states.solo.seconds || 1;
                return (
                  <tr key={s.rider} tabIndex={0} class={(s.rider === tracked ? 'me' : '') + picked(`riders:${s.rider}`)} onClick={() => pick(`riders:${s.rider}`, s.window[0], s.rider)} onKeyDown={(k) => { if (k.key === 'Enter') pick(`riders:${s.rider}`, s.window[0], s.rider); }}>
                    <td>{who(s.rider)}</td>
                    <td>
                      <div class="an-states" title={(['following', 'front', 'solo'] as const).map((k) => `${STATE_STYLE[k].label} ${fmt.clock(s.states[k].seconds)}`).join(' · ')}>
                        {(['following', 'front', 'solo'] as const).map((k) => <i key={k} style={{ width: `${(s.states[k].seconds / total) * 100}%`, background: STATE_STYLE[k].color }} />)}
                      </div>
                      <div class="mono an-sub">{(['following', 'front', 'solo'] as const).map((k) => Math.round((s.states[k].seconds / total) * 100) + '%').join(' / ')}</div>
                    </td>
                    <td class="num mono">{(['following', 'front', 'solo'] as const).map((k) => s.states[k].vi?.toFixed(2) ?? '—').join(' ')}</td>
                    <td class="num mono">{s.surges}</td>
                    <td class="num mono">{s.sprints}</td>
                    <td class="num mono">{s.kjAboveCp ? s.kjAboveCp.kj.toFixed(1) : '—'}</td>
                    <td class="num mono" title={s.peakPctPb ? `${s.peakPctPb.watts} W vs best ${s.peakPctPb.pb} W over ${s.peakPctPb.durationS} s` : ''}>{s.peakPctPb ? `${Math.round(s.peakPctPb.pct)}% · ${dur(s.peakPctPb.durationS)}` : '—'}</td>
                    <td class="num mono" title="CP is set so the hardest moment of the race just empties W', so the low point is usually 0; when it happened is the telling part">{s.wbalMin ? `${s.wbalMin.kj.toFixed(1)} kJ @ ${fmt.clock(s.wbalMin.t)}` : '—'}</td>
                    <td class="num mono">{s.drift ? signed(s.drift.pct) + '%' : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div class="an-legend">{(['following', 'front', 'solo'] as const).map((k) => <span key={k}><i style={{ background: STATE_STYLE[k].color }} />{STATE_STYLE[k].label}</span>)}</div>
        </div>
      )}

      {tab === 'draft' && (
        <div class="an-scroll" ref={scroller} onScroll={onScroll}>
          <table class="an-table">
            <thead>
              <tr>
                <th>Rider</th>
                <th>Gap to wheel (measured)<Info title="Gap to wheel (measured)" text="Gap to the wheel ahead while in a group, share of seconds per bin" /></th>
                <th class="num">Median<Info title="Median" text="Median gap to the wheel ahead while in a group" /></th>
                <th class="num">CdA (est.)<Info title="CdA (est.)" text="Drag area fitted on the rider's own seconds without a wheel" /></th>
                <th class="num">Saved (est.)<Info title="Saved (est.)" text="Modelled power without a wheel minus measured power, while following" /></th>
                <th class="num">Fit error<Info title="Fit error" text="RMS error of the model on the seconds it was fitted on" /></th>
              </tr>
            </thead>
            <tbody>
              {a.draft.map((d) => {
                const e = d.estimate;
                const max = Math.max(...d.measured.bins.map((b) => b.share), 0.01);
                return (
                  <tr key={d.rider} tabIndex={0} class={(d.rider === tracked ? 'me' : '') + picked(`draft:${d.rider}`)} onClick={() => pick(`draft:${d.rider}`, 0, d.rider)} onKeyDown={(k) => { if (k.key === 'Enter') pick(`draft:${d.rider}`, 0, d.rider); }}>
                    <td>{who(d.rider)}</td>
                    <td>
                      <div class="an-hist" aria-label={d.measured.bins.map((b, i) => `${binLabel(a.config.draft.binsM, i)} m ${Math.round(b.share * 100)}%`).join(', ')}>
                        {d.measured.bins.map((b, i) => (
                          <span key={i}><i style={{ height: `${(b.share / max) * 100}%` }} /><em>{binLabel(a.config.draft.binsM, i)}</em></span>
                        ))}
                      </div>
                    </td>
                    <td class="num mono">{d.measured.medianM === null ? '—' : `${d.measured.medianM.toFixed(1)} m`}</td>
                    <td class="num mono">{e ? <span style={{ color: e.plausible ? undefined : '#FF7A2F' }} title={`fitted on ${e.fitOn.join(' + ')}, ${e.fitWindows} × ${a.config.draft.windowS} s windows, ${e.massKg} kg${e.plausible ? '' : '; outside the plausible range'}`}>{e.cda.toFixed(3)}</span> : '—'}</td>
                    <td class="num mono">{e && e.followingWindows ? `${e.savedW} W · ${Math.round(e.savedPct)}%` : '—'}</td>
                    <td class="num mono">{e ? `±${e.fitRmseW} W · ${Math.round(e.fitRmsePct)}%` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p class="an-note">
            Saved power is an <strong>estimate</strong>: a road-physics model (Crr {a.config.draft.crr}, bike {a.config.draft.bikeKg} kg) with the rider's drag area fitted on their own solo
            seconds, or solo and front when there are under {a.config.draft.minSoloFitS} s solo. When the fit error is about the size of the saving, the saving means little. Riders without a weight get no estimate.
          </p>
        </div>
      )}

      <div class="an-foot mono">Analysis v{a.version} · thresholds in src/kernel/analysis/config.ts · definitions in analysis.md</div>
    </section>
  );
}

function context(e: RaceEvent, name: (id: number) => string, tags: Record<Side, string> | null): string {
  const side = (s: { home: number[]; away: number[] }) => (tags ? `${s.home.length} ${tags.home} / ${s.away.length} ${tags.away}` : `${s.home.length + s.away.length}`);
  const parts: string[] = [];
  if (e.close) {
    const t = e.close.target;
    parts.push(`onto ${t.kind === 'rider' ? name(t.riders[0]) : `group of ${t.size}${tags ? ` (${side(t.teams)})` : ''}`}`);
    parts.push(`from ${e.close.gapStartS.toFixed(1)} s`);
    if (t.loneTeammate && tags) parts.push('lone teammate');
    if (e.close.towed.length) parts.push(`towed ${e.close.towed.map((x) => name(x.rider)).join(', ')}`);
  }
  if (e.open) {
    parts.push(tags ? `front ${side(e.open.front)} · back ${side(e.open.back)}` : `front ${side(e.open.front)} · back ${side(e.open.back)} riders`);
  }
  if (e.responders.length) parts.push(`resp ${e.responders.map((r) => `${name(r.rider)} +${r.latencyS}s`).join(', ')}`);
  return parts.join(' · ');
}

function gapMeaning(e: RaceEvent): string {
  if (e.gapMeasure === 'target') return 'Gap: seconds behind the target, from the join';
  if (e.gapMeasure === 'split') return 'Gap: across the split, from when it passed the group threshold';
  return 'Gap: + ahead of / − behind the former group, from the start';
}

function signed(v: number): string {
  return (v > 0 ? '+' : '') + v.toFixed(1);
}

function dur(s: number): string {
  return s < 60 ? `${s}s` : `${s / 60}m`;
}

function binLabel(edges: number[], i: number): string {
  return i < edges.length ? `≤${edges[i]}` : `>${edges[edges.length - 1]}`;
}

import { useState } from 'preact/hooks';
import type { Side } from '../../kernel/model/types';
import type { Behaviour } from '../../kernel/plan/behaviour';
import { GUESS_RACES } from '../../kernel/plan/behaviour';
import type { Forecast } from '../../kernel/scout/forecast';
import type { PlanResult } from '../../kernel/plan/plan';
import type { Typical } from '../../kernel/plan/baseline';
import type { RaceCourse } from '../../kernel/scout/course';
import { chasersOf, failText, flows, km, other, outcomeText, pct, reactionText, short, signed, trend, where } from './planText';

// The plan's results against the baseline: the headline (verdict, win chance, points), the groups
// an attack makes (the first, or the one picked) and how they end, why it fails, and how the rivals react.

const arrow = (v: number, eps: number) => (v > eps ? '▲ ' : v < -eps ? '▼ ' : '');
const VERDICT: Record<PlanResult['verdict'], [string, string]> = { worth: ['Worth it', 'v-do'], marginal: ['Marginal', 'v-mid'], dont: ['Don\'t', 'v-no'] };

function Wdl({ label, win, draw, loss, side }: { label: string; win: number; draw: number; loss: number; side: Side }) {
  return (
    <>
      <span>{label}</span>
      <div class="pl-stack" role="img" aria-label={`${label}: win ${pct(win)}, draw ${pct(draw)}, loss ${pct(loss)}`}>
        <i class={`pl-w ${side}`} style={{ width: pct(win) }}>{win >= 0.12 ? pct(win) : ''}</i>
        <i class="pl-d" style={{ width: pct(draw) }} />
        <i class={`pl-w ${other(side)}`} style={{ width: pct(loss) }}>{loss >= 0.12 ? pct(loss) : ''}</i>
      </div>
    </>
  );
}

/** A typical run's result: "SRT Gold Diggers win", "Draw". */
export function typicalText(t: Typical, side: Side, teams: Record<Side, string>): string {
  const d = t.points[side] - t.points[other(side)];
  return d === 0 ? 'Draw' : `${teams[d > 0 ? side : other(side)]} win`;
}

/** Buttons to watch a typical run of each result in the replay viewer: the plan's and no plan's. */
function Watch({ r, hasMoves, teams, onWatch, off }: { r: PlanResult; hasMoves: boolean; teams: Record<Side, string>; onWatch(mine: boolean, t: Typical): void; off: boolean }) {
  const row = (label: string, ts: Typical[], mine: boolean) => (
    <>
      <span>{label}</span>
      <div class="pl-watch-bs">
        {ts.filter((t) => t.share >= 0.01).map((t) => (
          <button key={t.k} type="button" class="pl-chip pl-watch-b" disabled={off} onClick={() => onWatch(mine, t)}
            title={`Run ${t.k + 1} (${typicalText(t, r.side, teams)}): of the runs with this result, the one most like the others (riders' places, team points). Opens in the replay viewer, in a new tab.`}>
            ▶ {typicalText(t, r.side, teams)} <small>{pct(t.share)}</small>
          </button>
        ))}
      </div>
    </>
  );
  return (
    <div class="pl-wdl pl-watch">
      <span class="pl-wdl-h">Watch a typical race in the replay viewer{off ? ' (once the runs are done)' : ''}</span>
      {hasMoves ? <>{row('Plan', r.typical, true)}{row('No plan', r.base.typical, false)}</> : row('Race', r.base.typical, false)}
    </div>
  );
}

export function Headline({ r, hasMoves, against, onlyTests, name, planName, teams, elo, mainFail, onWatch, running = false }: {
  r: PlanResult;
  hasMoves: boolean;
  /** The other team's tactics the plan expects, in words: the baseline rides them too. */
  against?: string | null;
  /** The plan has hard tests and nothing else: they aren't ridden in the runs. */
  onlyTests?: boolean;
  name(id: number): string;
  planName: string;
  teams: Record<Side, string>;
  elo: Forecast | null;
  mainFail: string | null;
  /** Watch a typical run (the plan's, or no plan's) in the replay viewer. */
  onWatch?(mine: boolean, t: Typical): void;
  /** The runs shown are for the plan as it was: nothing to watch until the new ones are in. */
  running?: boolean;
}) {
  const side = r.side, them = other(side);
  const b = r.base;
  if (!hasMoves) {
    const ours = b.riders.filter((x) => x.side === side).sort((x, y) => y.points - x.points)[0];
    const fav = Math.abs(b.points.home - b.points.away) < 0.5 ? null : b.points.home > b.points.away ? 'home' : 'away';
    return (
      <section class="pl-card pl-head" aria-label="The plan against the baseline" data-tab="result">
        <div class="pl-chd"><span class="lbl pl-tx">{planName || 'Plan'} vs baseline</span><span class="pl-verdict v-base">No moves yet</span></div>
        {against && <p class="pl-against">Against {against}, as you expect them: the baseline rides that too, not how they usually race.</p>}
        <p class="pl-vline">
          {planName || 'The plan'} has no moves yet{onlyTests ? ' (a hard test isn\'t ridden in the runs: it has everyone fresh at the foot; "flat out here, in the plan" under it races it)' : ''}, so it races as the baseline:
          {' '}{teams[side]} win {pct(r.baseWin)} of runs{r.baseDraw >= 0.01 ? `, draw ${pct(r.baseDraw)}` : ''}. Add an attack, team orders or a sprint plan to see what it changes.
        </p>
        <div class="pl-kpi"><span class="kl">Win chance · {teams[side]}</span><span class="kv">{pct(r.baseWin)} → <b>{pct(r.baseWin)}</b></span><span class="kd flat">±0</span></div>
        <div class="pl-kpi"><span class="kl">Team points</span><span class="kv"><b>{r.basePoints.toFixed(1)}</b></span><span class="kd flat">vs {b.points[them].toFixed(1)}</span></div>
        {ours && <div class="pl-kpi"><span class="kl">Best placed: {short(ours.name)}</span><span class="kv"><b>{ours.points.toFixed(1)}</b> pts</span><span class="kd flat">P{ours.place.toFixed(1)}</span></div>}
        <div class="pl-wdl">
          <span class="pl-wdl-h">Share of runs {teams[side]} win · draw · {teams[them]} win</span>
          <Wdl label="Plan" win={r.baseWin} draw={r.baseDraw} loss={r.baseLoss} side={side} />
          <Wdl label="No plan" win={r.baseWin} draw={r.baseDraw} loss={r.baseLoss} side={side} />
        </div>
        {onWatch && r.base.typical && <Watch r={r} hasMoves={false} teams={teams} onWatch={onWatch} off={running} />}
        <p class="pl-hfoot">
          {elo && <>vELO, from ratings alone: <b class="pl-c-home">{elo.a.toFixed(1)}</b> {teams.home} · <b class="pl-c-away">{elo.b.toFixed(1)}</b> {teams.away}{fav ? '' : ' (the sim: too close to call)'}. </>}
          The winner in <b>{Math.floor(b.timeS / 60)}:{String(Math.round(b.timeS % 60)).padStart(2, '0')}</b>; {b.frontSize > 1 ? <>the sprint for the win between <b>{b.frontSize}</b> riders</> : 'they mostly arrive alone'} (median). Drag across the profile to ride a stretch, or right-click it (long-press on a phone) to add a move there.
        </p>
      </section>
    );
  }
  const dWin = r.win - r.baseWin, dPts = r.points - r.basePoints;
  const [vt, vc] = VERDICT[r.verdict];
  const paid = r.riders.filter((x) => x.paid && x.side === side).map((x) => short(name(x.id)));
  return (
    <section class="pl-card pl-head" aria-label="The plan against the baseline" data-tab="result">
      <div class="pl-chd"><span class="lbl pl-tx">{planName || 'Plan'} vs baseline</span><span class={`pl-verdict ${vc}`}>{vt}</span></div>
      {against && <p class="pl-against">Against {against}, as you expect them: the baseline rides that too, not how they usually race.</p>}
      <p class="pl-vline">
        Better than the baseline in {pct(r.better)} of paired runs, worse in {pct(r.worse)}.{' '}
        {Math.abs(dWin) < 0.005 ? 'Win chance unchanged.' : `Win chance ${dWin > 0 ? 'up' : 'down'} ${Math.round(Math.abs(dWin) * 100)} point${Math.round(Math.abs(dWin) * 100) === 1 ? '' : 's'}.`}
      </p>
      <div class="pl-kpi"><span class="kl">Win chance · {teams[side]}</span><span class="kv">{pct(r.baseWin)} → <b>{pct(r.win)}</b></span><span class={`kd ${trend(dWin, 0.005)}`}>{arrow(dWin, 0.005)}{signed(dWin * 100, 0)}</span></div>
      <div class="pl-kpi"><span class="kl">Team points</span><span class="kv">{r.basePoints.toFixed(1)} → <b>{r.points.toFixed(1)}</b></span><span class={`kd ${trend(dPts)}`} title={`Paired: ${signed(r.dPoints, 2)} ± ${r.dPointsSe.toFixed(2)} a run`}>{arrow(dPts, 0.05)}{signed(dPts)}</span></div>
      {r.focus && <div class="pl-kpi"><span class="kl">Focus: {short(name(r.focus.id))}</span><span class="kv">{r.focus.basePoints.toFixed(1)} → <b>{r.focus.points.toFixed(1)}</b></span><span class={`kd ${trend(r.focus.points - r.focus.basePoints)}`}>{arrow(r.focus.points - r.focus.basePoints, 0.05)}{signed(r.focus.points - r.focus.basePoints)}</span></div>}
      <div class="pl-wdl">
        <span class="pl-wdl-h">Share of runs {teams[side]} win · draw · {teams[them]} win</span>
        <Wdl label="Plan" win={r.win} draw={r.draw} loss={r.loss} side={side} />
        <Wdl label="No plan" win={r.baseWin} draw={r.baseDraw} loss={r.baseLoss} side={side} />
      </div>
      {onWatch && r.typical && <Watch r={r} hasMoves teams={teams} onWatch={onWatch} off={running} />}
      <p class="pl-hfoot">
        {r.keyM !== null && <>The move sticks in <b>{pct(r.sticks)}</b> of runs.{mainFail ? <> Main risk: {mainFail}.</> : null} </>}
        {paid.length ? <>{paid.join(', ')} pay{paid.length === 1 ? 's' : ''} for it. </> : null}
        Paired, {signed(r.dPoints, 2)} points a run (± {r.dPointsSe.toFixed(2)}).
      </p>
    </section>
  );
}

/** A grouping's name in the Sankey: short enough for its column. */
const skLabel = (t: string) => { const x = t.replace(' clear', '').replace(/:.*$/, ''); return x.length > 26 ? `${x.slice(0, 25)}…` : x; };

/** The plan's attacks the groups can be read after, in course order: one picked. */
export interface GroupsAfter { moves: { id: number; label: string; title: string }[]; on: number | null; onPick(id: number): void }

function AfterPick({ a }: { a: GroupsAfter }) {
  if (a.moves.length < 2) return null;
  return (
    <div class="pl-frow pl-after" role="group" aria-label="Groups after which attack">
      <span class="lbl">After</span>
      {a.moves.map((m) => <button key={m.id} class="pl-chip" aria-pressed={m.id === a.on} onClick={() => a.onPick(m.id)} title={m.title}>{m.label}</button>)}
    </div>
  );
}

export function Groups({ r, c, name, after }: { r: PlanResult; c: RaceCourse; name(id: number): string; after?: GroupsAfter }) {
  const [hov, setHov] = useState<number | null>(null);
  if (r.keyM === null) {
    return (
      <section class="pl-card" aria-label="Groups after the move" data-tab="groups">
        <div class="pl-chd"><h2 class="pl-h2">Groups after the move</h2></div>
        <p class="pl-note">No attack in the plan: the groups are on the course panel above, the race from start to line. Add an attack to see the groups it makes and how they end.</p>
      </section>
    );
  }
  const lead = r.focus?.id ?? null;
  const side = r.side;
  const { flows: fl, ends } = flows(r.outcomes);
  const COLORS = ['var(--pl-A)', 'var(--pl-g4)', 'var(--pl-g3)', 'var(--pl-g2)', 'var(--pl-g1)'];
  const ink = ['var(--pl-Aink)', 'var(--pl-bg)', 'var(--pl-hi)', 'var(--pl-hi)', 'var(--pl-hi)'];
  // The Sankey: groupings on the left, how it ends on the right.
  const H = 150, GAP = 5, n = r.outcomes.length, LX = 196, RX = 340;
  const left: { y: number; h: number; off: number }[] = [];
  let y = 8;
  r.outcomes.forEach((o) => { const h = Math.max(2, o.share * (H - GAP * (n - 1))); left.push({ y, h, off: 0 }); y += h + GAP; });
  const ENDS: { key: 'away' | 'caught' | 'none'; label: string; c: string }[] = [
    { key: 'away', label: 'Stays away', c: 'var(--pl-A)' }, { key: 'caught', label: 'Caught before the line', c: 'var(--pl-g3)' }, { key: 'none', label: 'No split', c: 'var(--pl-g2)' },
  ];
  const right: Record<string, { y: number; h: number; off: number }> = {};
  y = 8;
  for (const e of ENDS) { const h = Math.max(2, ends[e.key] * (H - GAP * 4)); right[e.key] = { y, h, off: 0 }; y += h + GAP * 2; }
  const paths = fl.map((f) => {
    const a = left[f.from], b = right[f.to], w = f.share * (H - GAP * 4);
    const y1 = a.y + a.off + w / 2, y2 = b.y + b.off + w / 2;
    a.off += w; b.off += w;
    return { d: `M${LX + 8} ${y1.toFixed(1)} C${(LX + RX) / 2 + 4} ${y1.toFixed(1)} ${(LX + RX) / 2 + 4} ${y2.toFixed(1)} ${RX} ${y2.toFixed(1)}`, w: Math.max(1, w), c: ENDS.find((e) => e.key === f.to)!.c, from: f.from };
  });
  const ho = hov === null ? null : r.outcomes[hov];
  return (
    <section class="pl-card" aria-label="Groups after the move" data-tab="groups">
      <div class="pl-chd"><h2 class="pl-h2">Groups after the move</h2><span class="pl-note" style={{ marginLeft: 'auto' }}>km {km(r.keyM)} · {where(c, r.keyM - 50)}</span></div>
      {after && <AfterPick a={after} />}
      <div class="pl-obar" role="img" aria-label="Share of runs per grouping">
        {r.outcomes.map((o, i) => <i key={i} style={{ width: pct(o.share), background: COLORS[i], color: ink[i] }}>{o.share >= 0.08 ? (o.kind === 'split' ? (o.front.length || '') : o.kind === 'together' ? 'all' : '') : ''}</i>)}
      </div>
      {r.outcomes.map((o, i) => (
        <div key={i} class={`pl-orow${hov === i ? ' on' : ''}`} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)}>
          <span class="pl-opct mono">{pct(o.share)}</span>
          <span class="pl-olab">{outcomeText(o, lead, name)}<small>{o.kind === 'split' ? `+${Math.round(o.gapS)} s to the next group · stays away ${pct(o.away)}` : o.kind === 'together' ? 'the attack is followed to the end' : 'out of W′ or never clear'}</small></span>
          <span class="pl-dots" aria-label={`${o.front.length} riders in front`}>
            {o.front.slice(0, 8).map((id) => <i key={id} class={`pl-dot ${r.riders.find((x) => x.id === id)?.side ?? side}${id === lead ? ' f' : ''}`} title={name(id)} />)}
          </span>
        </div>
      ))}
      <div class="pl-chd" style={{ margin: '12px 0 0' }}><span class="lbl">Then, to the line</span><span class="pl-note" style={{ marginLeft: 'auto' }}>{ho ? `${outcomeText(ho, lead, name)}: ${ho.kind === 'split' ? `stays away ${pct(ho.away)} of the time` : 'no split to keep'}` : 'hover a grouping to trace it'}</span></div>
      <svg class="pl-sk" viewBox="0 0 520 170" role="img" aria-label={`From km ${km(r.keyM)} to the line: the move stays away in ${pct(ends.away)} of runs.`}>
        {paths.map((p, i) => <path key={i} d={p.d} fill="none" stroke={p.c} stroke-opacity={hov === null ? 0.42 : hov === p.from ? 0.8 : 0.1} stroke-width={p.w} />)}
        {r.outcomes.map((o, i) => (
          <g key={i}><rect x={LX} y={left[i].y} width={8} height={left[i].h} fill={COLORS[i]} />{o.share >= 0.06 && <text x={LX - 8} y={left[i].y + left[i].h / 2 + 3.5} text-anchor="end" class="pl-skn">{skLabel(outcomeText(o, lead, name))} · {pct(o.share)}</text>}</g>
        ))}
        {ENDS.filter((e) => ends[e.key] > 0.002).map((e) => (
          <g key={e.key}><rect x={RX} y={right[e.key].y} width={8} height={right[e.key].h} fill={e.c} /><text x={RX + 16} y={right[e.key].y + right[e.key].h / 2 - 1} class="pl-skn">{e.label}</text><text x={RX + 16} y={right[e.key].y + right[e.key].h / 2 + 11} class="pl-skv">{pct(ends[e.key])}</text></g>
        ))}
      </svg>
    </section>
  );
}

export function Fails({ r, c, name }: { r: PlanResult; c: RaceCourse; name(id: number): string }) {
  if (r.keyM === null || !r.fails.length) return null;
  const L = c.distanceKm * 1000, lead = r.focus?.id ?? null, chasers = chasersOf(r.reactions);
  const pc = (m: number) => `${((m / L) * 100).toFixed(2)}%`;
  return (
    <section class="pl-card" aria-label="Why it fails" data-tab="result">
      <div class="pl-chd"><h2 class="pl-h2">Why it fails</h2><span class="pl-note" style={{ marginLeft: 'auto' }}>in the {pct(1 - r.sticks)} of runs where it does not stick</span></div>
      {r.fails.map((f) => {
        const t = failText(f, lead, name, c, chasers);
        return (
          <div key={f.reason} class="pl-frow2">
            <span class="pl-ftx">{t.text}<small>{t.where}</small><div class="pl-hbar"><i style={{ width: pct(f.share) }} /></div></span>
            <div class="pl-mini" aria-hidden="true"><i style={{ left: pc(f.fromM), width: pc(Math.max(L / 200, f.toM - f.fromM)) }} /><b style={{ left: pc(f.atM) }} /></div>
            <span class="mono pl-fpct">{pct(f.share)}</span>
          </div>
        );
      })}
    </section>
  );
}

export function Rivals({ r, teams, name, bs }: { r: PlanResult; teams: Record<Side, string>; name(id: number): string; bs: Behaviour[] }) {
  const them = other(r.side);
  const rows = r.reactions.map((x) => ({ x, t: reactionText(x), b: bs.find((b) => b.id === x.id) })).sort((a, b) => b.t.share - a.t.share);
  return (
    <section class="pl-card" aria-label="Rivals' reactions" data-tab="groups">
      <div class="pl-chd"><h2 class="pl-h2">Rivals' reactions</h2><span class="pl-note" style={{ marginLeft: 'auto' }}>share of runs · <span class={`pl-c-${them}`}>{teams[them]}</span></span></div>
      {rows.map(({ x, t, b }) => (
        <div key={x.id} class="pl-frow2 pl-rivals">
          <span class="pl-rname">{name(x.id)}{b?.guessed && <> <span class="pl-flag" title={`Fewer than ${GUESS_RACES} scouted races: how they race is mostly the field's typical racing`}>Guessed</span></>}</span>
          <span class="pl-ftx">{t.what}<small>{t.note}</small><div class={`pl-hbar ${them}`}><i style={{ width: pct(t.share) }} /></div></span>
          <span class="mono pl-fpct">{pct(t.share)}</span>
        </div>
      ))}
    </section>
  );
}

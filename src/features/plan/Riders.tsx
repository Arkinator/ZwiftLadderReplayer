import { useState } from 'preact/hooks';
import type { Side } from '../../kernel/model/types';
import { GUESS_RACES, type Behaviour } from '../../kernel/plan/behaviour';
import type { PlanResult, PlanRider } from '../../kernel/plan/plan';
import type { SimRider } from '../../kernel/plan/rider';
import type { Forecast } from '../../kernel/scout/forecast';
import { km, pct, reactionText, signed, trend } from './planText';

// Every rider: where they finish with the plan (bars) and without it (ticks), their points and the
// change, the W′ they have left at the key point and at the sprint, and whether they paid for it.

type Sort = 'team' | 'change' | 'points';

function Hist({ x, side }: { x: PlanRider; side: Side }) {
  const mx = Math.max(...x.places, ...x.basePlaces, 0.01);
  const top3 = x.places.slice(0, 3).reduce((s, v) => s + v, 0), top3b = x.basePlaces.slice(0, 3).reduce((s, v) => s + v, 0);
  return (
    <svg class="pl-hist" viewBox="0 0 92 26" role="img" aria-label={`Top 3 in ${pct(top3)} of runs, baseline ${pct(top3b)}`}>
      {x.places.map((p, j) => {
        const h = (p / mx) * 22, bh = (x.basePlaces[j] / mx) * 22;
        return (
          <g key={j}>
            <rect x={j * 8 + 2} y={24 - h} width={6} height={h} class={j === 10 ? 'pl-hO' : `pl-h ${side}`} />
            <rect x={j * 8 + 2} y={23.2 - bh} width={6} height={1.6} class="pl-hT" />
          </g>
        );
      })}
    </svg>
  );
}

function Wbar({ v, base, side, label }: { v: number | null; base: number | null; side: Side; label: string }) {
  if (v === null || base === null || Number.isNaN(v)) return <div class="pl-wb"><span class="pl-note">–</span></div>;
  return (
    <div class="pl-wb" aria-label={`${label}: ${pct(v)}, baseline ${pct(base)}`}>
      <div class="pl-wt"><i class={side} style={{ width: pct(Math.max(0, v)) }} /><b style={{ left: pct(Math.max(0, Math.min(1, base))) }} /></div>
      <span class="mono">{pct(Math.max(0, v))}</span>
    </div>
  );
}

export function Riders({ r, hasMoves, teams, sim, bs, orders, elo, name }: {
  r: PlanResult;
  hasMoves: boolean;
  teams: Record<Side, string>;
  sim: SimRider[];
  bs: Behaviour[];
  /** What the plan tells its riders: [what, detail]. */
  orders: Map<number, [string, string]>;
  elo: Forecast | null;
  name(id: number): string;
}) {
  const [sort, setSort] = useState<Sort>('team');
  const [open, setOpen] = useState<number | null>(null);
  const simOf = new Map(sim.map((x) => [x.id, x])), bOf = new Map(bs.map((x) => [x.id, x]));
  const reactOf = new Map(r.reactions.map((x) => [x.id, reactionText(x)]));
  const eloOf = new Map(elo?.riders.map((x) => [x.id, x]) ?? []);
  const keyName = r.keyM === null ? null : `km ${km(r.keyM)}`;
  const noData = sim.filter((x) => x.from === 'typical');

  const row = (x: PlanRider) => {
    const s = simOf.get(x.id)!, b = bOf.get(x.id), d = x.points - x.basePoints;
    const ours = x.side === r.side;
    const ord = ours ? orders.get(x.id) ?? (hasMoves ? ['Free', 'races as they do'] : ['As they race', '']) : (() => {
      const t = reactOf.get(x.id);
      return hasMoves && t && t.share >= 0.05 ? [t.what, pct(t.share)] : ['As they race', ''];
    })();
    const flag = s.from === 'typical' ? 'No data' : b?.guessed ? 'Guessed' : s.from === 'zwift' ? 'Zwift est.' : '';
    const top3 = x.places.slice(0, 3).reduce((a, v) => a + v, 0), top3b = x.basePlaces.slice(0, 3).reduce((a, v) => a + v, 0);
    const e = eloOf.get(x.id);
    const isOpen = open === x.id;
    return (
      <div key={x.id} class={`pl-rr${isOpen ? ' open' : ''}${s.from === 'typical' ? ' nodata' : ''}`}>
        <div class="c1">
          <button class="pl-rname" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : x.id)}>
            <span class={`pl-c-${x.side}`}>{name(x.id)}</span>
            <span class="pl-rtype">{(s.cp / s.weightKg).toFixed(1)} W/kg CP{flag && <span class={`pl-flag${flag === 'No data' ? ' no' : flag === 'Zwift est.' ? ' est' : ''}`}>{flag}</span>}</span>
          </button>
        </div>
        <div class="c2 pl-ord"><b>{ord[0]}</b> {ord[1]}</div>
        <div class="c3">{s.from === 'typical' ? <span class="pl-note">no power data</span> : <Hist x={x} side={x.side} />}</div>
        <span class="c4 pl-exp mono">{s.from === 'typical' ? '~' : ''}{x.points.toFixed(1)}</span>
        <span class={`c5 pl-dlt mono ${hasMoves ? trend(d) : 'flat'}`}>{hasMoves ? `${d > 0.05 ? '▲ ' : d < -0.05 ? '▼ ' : ''}${signed(d)}` : ''}</span>
        {r.keyM !== null && <div class="c6"><Wbar v={x.wKey} base={x.baseWKey} side={x.side} label={`W′ left at ${keyName}`} /></div>}
        <div class="c7"><Wbar v={x.wSprint} base={x.baseWSprint} side={x.side} label="W′ left at the sprint" /></div>
        <span class="c8 pl-paid">{x.paid ? 'Paid' : ''}</span>
        {isOpen && (
          <div class="pl-pop" role="note">
            <b>{name(x.id)}</b> · CP {(s.cp / s.weightKg).toFixed(1)} W/kg · W′ {(s.wPrime / 1000).toFixed(0)} kJ · {Math.round(s.weightKg)} kg
            <ul>
              <li>Top 3 in {pct(top3)} of runs{hasMoves ? ` (baseline ${pct(top3b)})` : ''}; wins {pct(x.places[0])}. Outside the top 10 or not finishing: {pct(x.places[10])}.</li>
              <li>W′ left{r.keyM !== null && x.wKey !== null ? ` at ${keyName}: ${pct(x.wKey)}${hasMoves ? ` (baseline ${pct(x.baseWKey ?? 0)})` : ''};` : ''} at the sprint: {pct(x.wSprint)}{hasMoves ? ` (baseline ${pct(x.baseWSprint)})` : ''}.</li>
              {e && <li>vELO has them at {e.place.toFixed(1)}{e.guessed ? ' (no rating: their team\'s average)' : ''}.</li>}
              {b && <li>{b.races ? `How they race, from ${b.races} scouted race${b.races > 1 ? 's' : ''}${b.guessed ? `, under ${GUESS_RACES}: mostly the field's typical racing` : ''}` : 'Not scouted: the field\'s typical racing'}: {(b.attackPerKm * 20).toFixed(1)} attacks per 20 km, {pct(b.attackClimb)} on climbs; goes with {pct(b.follow)} of opponents' attacks; sprints from about {Math.round(b.sprintM)} m.</li>}
              {s.from === 'zwift' && <li>No power bests: Zwift's estimates (zFTP, zMAP) stand in.</li>}
              {s.from === 'typical' && <li>No power data: typical numbers for their category, so their places are wide guesses.</li>}
              {x.paid && <li>Pays for the plan: less W′ {x.wKey !== null && x.baseWKey !== null && x.baseWKey - x.wKey >= 0.25 ? `at ${keyName}` : 'at the sprint'} than with no plan.</li>}
            </ul>
          </div>
        )}
      </div>
    );
  };

  const total = (side: Side) => r.riders.filter((x) => x.side === side).reduce((s, x) => [s[0] + x.points, s[1] + x.basePoints], [0, 0]);
  const groups: { title: string; side: Side | null; rows: PlanRider[] }[] = sort === 'team'
    ? ([r.side, r.side === 'home' ? 'away' : 'home'] as Side[]).map((s) => ({ title: teams[s], side: s, rows: r.riders.filter((x) => x.side === s).sort((a, b) => b.points - a.points) }))
    : [{ title: sort === 'change' ? 'All riders · by change' : 'All riders · by expected points', side: null, rows: [...r.riders].sort((a, b) => (sort === 'change' ? Math.abs(b.points - b.basePoints) - Math.abs(a.points - a.basePoints) : b.points - a.points)) }];

  return (
    <section class={`pl-card pl-riders${r.keyM === null ? ' nokey' : ''}`} aria-label="Riders: places and reserve" data-tab="riders">
      <div class="pl-chd">
        <h2 class="pl-h2">Riders</h2>
        <span class="pl-note pl-hide-sm">Places 1–10 and × (outside or not finishing) · bars: {hasMoves ? 'plan' : 'the race'}{hasMoves ? ', ticks: baseline' : ''} · W′: the reserve above threshold left</span>
        <div class="pl-seg" role="group" aria-label="Sort riders" style={{ marginLeft: 'auto' }}>
          {([['team', 'By team'], ['change', 'By change'], ['points', 'By points']] as [Sort, string][]).filter(([k]) => hasMoves || k !== 'change').map(([k, l]) => <button key={k} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}
        </div>
      </div>
      {noData.length > 0 && (
        <div class="pl-banner" role="note">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--pl-down)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style={{ flex: '0 0 18px', marginTop: '1px' }}><path d="M12 3l10 18H2zM12 10v5M12 18v.5" /></svg>
          <span><b>No power data for {noData.map((x) => x.name).join(', ')}.</b> The model rides {noData.length > 1 ? 'them' : 'them'} on typical numbers for their category, so their places are wide guesses; everyone else's hold.</span>
        </div>
      )}
      <div class="pl-rh">
        <span>Rider</span><span>Order / reaction</span><span>Places</span><span class="r">Exp pts</span><span class="r">{hasMoves ? 'vs base' : ''}</span>
        {r.keyM !== null && <span>W′ · {keyName}</span>}<span>W′ · sprint</span><span class="r">Cost</span>
      </div>
      {groups.map((g) => {
        const [t, tb] = g.side ? total(g.side) : [0, 0];
        return (
          <div key={g.title}>
            <div class="pl-tgh">
              <span class={g.side ? `pl-c-${g.side}` : ''}>{g.title}{g.side === r.side && hasMoves ? ' · the plan' : ''}</span>
              {g.side && <span class="mono pl-hi">{t.toFixed(1)} pts</span>}
              {g.side && hasMoves && <span class={`mono ${trend(t - tb)}`}>{signed(t - tb)}</span>}
            </div>
            {g.rows.map(row)}
          </div>
        );
      })}
    </section>
  );
}

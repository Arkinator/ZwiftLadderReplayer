import { useState } from 'preact/hooks';
import type { Side } from '../../kernel/model/types';
import type { Behaviour, Reaction } from '../../kernel/plan/behaviour';
import type { Move, Order } from '../../kernel/plan/plan';
import { JUMP_S, PACE } from '../../kernel/plan/racing';
import type { SimRider } from '../../kernel/plan/rider';
import type { RaceCourse } from '../../kernel/scout/course';
import { pickName } from './Course';
import { bunchPace, climbAt, inOrder, km, MOVE_TAG, moveText, newMove, short, teamFlatOut, type Pick, type UiMove, type UiPlan } from './planText';

// The plan builder: the plan's name and team, its moves in race order, the selected move's editor,
// moves to add at the place picked on the course, and what is assumed of the rivals.

type Attack = Extract<UiMove, { type: 'attack' }>;
type Orders = Extract<UiMove, { type: 'orders' }>;
type Sprint = Extract<UiMove, { type: 'sprint' }>;

export const TYPES: UiMove['type'][] = ['attack', 'orders', 'sprint', 'test', 'rivals'];
const TYPE_LABEL: Record<UiMove['type'], string> = { attack: 'Attack', orders: 'Team orders', sprint: 'Sprint plan', test: 'Hard test', rivals: 'Their tactics' };
type Rivals = Extract<UiMove, { type: 'rivals' }>;

export function Builder({ plan, onPlan, sideFixed, teams, riders, bs, course: c, flat, pick, sel, onSel, nextId, reaction, onReaction, teamStyle, onTeamStyle, spread, onSpread, name }: {
  plan: UiPlan;
  onPlan(p: UiPlan): void;
  /** The user's team: the plan is theirs. Null: either team's, picked here. */
  sideFixed: Side | null;
  teams: Record<Side, string>;
  riders: SimRider[];
  bs: Behaviour[];
  course: RaceCourse;
  flat: boolean;
  pick: Pick;
  sel: number | null;
  onSel(id: number | null): void;
  nextId(): number;
  reaction: Reaction;
  onReaction(r: Reaction): void;
  /** How the plan's own team races besides its moves. */
  teamStyle: Reaction;
  onTeamStyle(r: Reaction): void;
  spread: number;
  onSpread(v: number): void;
  name(id: number): string;
}) {
  const L = c.distanceKm * 1000;
  const [oppOpen, setOppOpen] = useState(false);
  const moves = inOrder(plan.moves, L);
  const cur = moves.find((m) => m.id === sel) ?? null;
  const ours = riders.filter((r) => r.side === plan.side), theirs = riders.filter((r) => r.side !== plan.side);
  const rivals: Side = plan.side === 'home' ? 'away' : 'home';
  const testable = !flat && (pick.climb !== null || pick.toM - pick.fromM >= 200);

  const put = (m: UiMove) => onPlan({ ...plan, moves: plan.moves.map((x) => (x.id === m.id ? m : x)) });
  /** The whole team flat out over a hard test's stretch, as a move of the plan. */
  const addFlat = (t: { fromM: number; toM: number }) => {
    const ci = c.climbs.findIndex((x) => Math.abs(x.fromKm * 1000 - t.fromM) < 1 && Math.abs(x.toKm * 1000 - t.toM) < 1);
    const m = teamFlatOut(nextId(), { fromM: t.fromM, toM: t.toM, climb: ci >= 0 ? ci : null }, plan.side, riders, c);
    onPlan({ ...plan, moves: [...plan.moves, m] });
    onSel(m.id);
  };
  const add = (type: UiMove['type'], at = pick) => {
    const m = newMove(type, nextId(), at, plan.side, riders, bs, c);
    // One sprint plan: a second replaces the first.
    onPlan({ ...plan, moves: [...plan.moves.filter((x) => !(type === 'sprint' && x.type === 'sprint')), m] });
    onSel(m.id);
  };
  const remove = (id: number) => {
    const rest = plan.moves.filter((x) => x.id !== id);
    onPlan({ ...plan, moves: rest });
    onSel(rest.length ? inOrder(rest, L)[0].id : null);
  };
  const lastClimb = c.climbs.length ? c.climbs.length - 1 : null;

  return (
    <section class="pl-card pl-builder" aria-label="Plan builder" data-tab="plan">
      <div class="pl-field">
        <label class="lbl" for="pl-name">Plan name</label>
        <input id="pl-name" class="pl-pname" value={plan.name} maxLength={40} onInput={(e) => onPlan({ ...plan, name: (e.currentTarget as HTMLInputElement).value })} />
      </div>
      {!sideFixed && (
        <div class="pl-field">
          <span class="lbl">Plan for</span>
          <div class="pl-seg" role="group" aria-label="The plan's team">
            {(['home', 'away'] as Side[]).map((s) => (
              <button key={s} aria-pressed={plan.side === s} onClick={() => { if (s !== plan.side) { onPlan({ ...plan, side: s, moves: [] }); onSel(null); } }}>
                <i class={`pl-team ${s}`} />{teams[s]}
              </button>
            ))}
          </div>
        </div>
      )}

      <div class="pl-field">
        <span class="lbl">Moves · in race order</span>
        {!moves.length && (
          <>
            <p class="pl-note" style={{ margin: 0 }}>No moves yet: everyone races as they have raced and sprints at the end. Start with one of these, or pick a place on the course.</p>
            <div class="pl-sugg">
              {lastClimb !== null && !flat && <button class="btn" onClick={() => add('test', { fromM: c.climbs[lastClimb].fromKm * 1000, toM: c.climbs[lastClimb].toKm * 1000, climb: lastClimb })}>Hard test · climb {lastClimb + 1} flat out</button>}
              {lastClimb !== null && !flat && <button class="btn" onClick={() => add('attack', { fromM: c.climbs[lastClimb].fromKm * 1000, toM: c.climbs[lastClimb].toKm * 1000, climb: lastClimb })}>Attack on climb {lastClimb + 1}</button>}
              <button class="btn" onClick={() => add('sprint')}>Plan the sprint</button>
              {c.climbs.length > 0 && !flat && <button class="btn" onClick={() => add('rivals')} title={`How you expect ${teams[rivals]} to race: plan against that instead of how they usually race`}>{teams[rivals]} flat out on every climb</button>}
            </div>
          </>
        )}
        <ol class="pl-moves">
          {moves.map((m, j) => {
            const t = moveText(m, name, c);
            return (
              <li key={m.id}>
                <button class={`pl-mv ${m.type}`} aria-pressed={m.id === sel} onClick={() => onSel(m.id)}>
                  <span class="pl-mnum">{j + 1}</span>
                  <span class="pl-mtag">{MOVE_TAG[m.type]}</span>
                  <span class="pl-mtxt">{t.title}<small>{t.sub}</small></span>
                  <span class="mono pl-mat">{t.at}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {cur && (
        <div class="pl-editor" aria-label={`Edit move ${moves.indexOf(cur) + 1}`}>
          <div class="pl-frow" style={{ justifyContent: 'space-between' }}>
            <span class="lbl" style={{ color: 'var(--pl-tx)' }}>Move {moves.indexOf(cur) + 1}</span>
            <button class="btn sm" onClick={() => remove(cur.id)}>Remove</button>
          </div>
          <div class="pl-seg" role="group" aria-label="Move type">
            {TYPES.map((t) => (
              <button key={t} aria-pressed={cur.type === t} disabled={(t === 'test' && !testable && cur.type !== 'test') || (t === 'rivals' && (flat || !c.climbs.length) && cur.type !== 'rivals')}
                onClick={() => { if (t !== cur.type) put(newMove(t, cur.id, pick, plan.side, riders, bs, c)); }}>{TYPE_LABEL[t]}</button>
            ))}
          </div>
          {cur.type === 'attack' && <AttackEditor m={cur} put={put} ours={ours} c={c} pick={pick} name={name} />}
          {cur.type === 'orders' && <OrdersEditor m={cur} put={put} ours={ours} theirs={theirs} c={c} name={name} />}
          {cur.type === 'rivals' && <RivalsEditor m={cur} put={put} theirs={theirs} team={teams[rivals]} c={c} name={name} />}
          {cur.type === 'sprint' && <SprintEditor m={cur} put={put} ours={ours} bs={bs} name={name} />}
          {cur.type === 'test' && (
            <>
              <p class="pl-note" style={{ margin: 0 }}>Everyone starts {km(cur.fromM)}–{km(cur.toM)} km fresh and rides it flat out: who is in front at the top, and still there after. It is a test of the riders, not part of the plan's runs.</p>
              <button class="btn sm" onClick={() => addFlat(cur)} title="An attack in the plan: your whole team goes flat out here in the race, and the runs show what it does to the win chance">Your team flat out here, in the plan</button>
              {testable && (pick.fromM !== cur.fromM || pick.toM !== cur.toM) && <button class="btn sm" onClick={() => put(newMove('test', cur.id, pick, plan.side, riders, bs, c))}>Test {pickName(pick)} instead</button>}
            </>
          )}
        </div>
      )}

      <div class="pl-field">
        <span class="lbl">Add a move at {pickName(pick)}</span>
        <div class="pl-frow">
          {TYPES.map((t) => <button key={t} class="btn sm" disabled={(t === 'test' && !testable) || (t === 'rivals' && (flat || !c.climbs.length))} onClick={() => add(t)}>+ {TYPE_LABEL[t]}</button>)}
        </div>
      </div>

      <div>
        <button class="pl-disc" aria-expanded={oppOpen} onClick={() => setOppOpen(!oppOpen)}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style={{ transform: oppOpen ? 'rotate(90deg)' : 'none' }}><path d="M9 6l6 6-6 6" /></svg>
          Race assumptions <span class="mono pl-disc-sum">{teamStyle === 'realistic' ? '' : `own ${teamStyle} · `}{reaction} · ± {Math.round(spread * 100)}%</span>
        </button>
        {oppOpen && (
          <div class="pl-field" style={{ paddingTop: '6px' }}>
            <span class="lbl">How {teams[plan.side]} race, besides the plan</span>
            <div class="pl-seg" role="group" aria-label="Your team's racing">
              {(['passive', 'realistic', 'aggressive'] as Reaction[]).map((k) => (
                <button key={k} aria-pressed={k === teamStyle} onClick={() => onTeamStyle(k)}
                  title={k === 'passive' ? 'Defensive: a quarter of their usual attacks, half as ready to follow attacks and chase' : k === 'aggressive' ? 'Half as many attacks again, half as ready again to follow and chase' : 'As they have raced'}>{k === 'realistic' ? 'As usual' : k[0].toUpperCase() + k.slice(1)}</button>
              ))}
            </div>
            <span class="pl-note" style={{ marginBottom: '8px' }}>The moves of the plan are ridden as set; the rest of the race, and the baseline, the way picked here.</span>
            <span class="lbl">How readily {teams[rivals]} react</span>
            <div class="pl-seg" role="group" aria-label="Rivals' reaction">
              {(['passive', 'realistic', 'aggressive'] as Reaction[]).map((k) => (
                <button key={k} aria-pressed={k === reaction} onClick={() => onReaction(k)}
                  title={k === 'passive' ? 'Half as ready to follow attacks and chase as they have been' : k === 'aggressive' ? 'Half as ready again to follow attacks and chase' : 'As they have raced'}>{k[0].toUpperCase() + k.slice(1)}</button>
              ))}
            </div>
            <div class="pl-frow" style={{ justifyContent: 'space-between', marginTop: '8px' }}><label class="lbl" for="pl-spread">Form on the day</label><span class="mono pl-hi">± {Math.round(spread * 100)}%</span></div>
            <input id="pl-spread" type="range" min={0} max={12} step={1} value={Math.round(spread * 100)} onInput={(e) => onSpread(Number((e.currentTarget as HTMLInputElement).value) / 100)} />
            <span class="pl-note">Each run, every rider's power a little up or down, this much either way (one standard deviation).</span>
          </div>
        )}
      </div>
    </section>
  );
}

function Chips({ ids, on, toggle, name }: { ids: number[]; on: number[]; toggle(id: number): void; name(id: number): string }) {
  return (
    <div class="pl-frow">
      {ids.map((id) => <button key={id} class="pl-chip" aria-pressed={on.includes(id)} onClick={() => toggle(id)}>{name(id)}</button>)}
    </div>
  );
}

/** The other team's tactics: who of theirs goes flat out, and up which climbs. */
function RivalsEditor({ m, put, theirs, team, c, name }: { m: Rivals; put(m: UiMove): void; theirs: SimRider[]; team: string; c: RaceCourse; name(id: number): string }) {
  const set = (patch: Partial<Rivals>) => {
    const next = { ...m, ...patch };
    next.at = [...next.at].sort((a, b) => a[0] - b[0]);
    put({ ...next, fromM: next.at[0]?.[0] ?? 0 });
  };
  const all = c.climbs.map((x): [number, number] => [x.fromKm * 1000, x.toKm * 1000]);
  const has = (i: number) => m.at.some(([a]) => Math.abs(a - all[i][0]) < 1);
  const toggle = (i: number) => set({ at: has(i) ? m.at.filter(([a]) => Math.abs(a - all[i][0]) >= 1) : [...m.at, all[i]] });
  return (
    <>
      <p class="pl-note" style={{ margin: 0 }}>
        How you expect {team} to race, instead of how they have raced: these riders go flat out up the ticked climbs, each as hard as their W′ lasts to the top, and race as they usually do in between.
        The baseline rides this too, so your own moves are judged against the race as you expect it, not as they usually race it.
      </p>
      <div class="pl-field">
        <div class="pl-frow" style={{ justifyContent: 'space-between' }}>
          <span class="lbl">Up these climbs</span>
          <div class="pl-seg" role="group" aria-label="Which climbs">
            <button aria-pressed={m.at.length === all.length} onClick={() => set({ at: all })}>Every climb</button>
            <button aria-pressed={m.at.length === 1 && has(all.length - 1)} onClick={() => set({ at: all.slice(-1) })}>The last</button>
          </div>
        </div>
        <div class="pl-frow">
          {c.climbs.map((x, i) => <button key={i} class="pl-chip" aria-pressed={has(i)} onClick={() => toggle(i)} title={`km ${x.fromKm.toFixed(1)}, ${x.grade.toFixed(1)} %, +${x.gain} m`}>C{i + 1}</button>)}
        </div>
        {!m.at.length && <span class="pl-note pl-warn">Tick at least one climb: until then the plan leaves this out.</span>}
      </div>
      <div class="pl-field">
        <span class="lbl">Their riders going</span>
        <Chips ids={theirs.map((r) => r.id)} on={m.riders} name={name} toggle={(id) => set({ riders: m.riders.includes(id) ? m.riders.filter((x) => x !== id) : [...m.riders, id] })} />
        {!m.riders.length && <span class="pl-note pl-warn">Pick at least one rider: until then the plan leaves this out.</span>}
      </div>
    </>
  );
}

function AttackEditor({ m, put, ours, c, pick, name }: { m: Attack; put(m: UiMove): void; ours: SimRider[]; c: RaceCourse; pick: Pick; name(id: number): string }) {
  const L = c.distanceKm * 1000;
  const first = ours.find((r) => r.id === m.riders[0]) ?? null;
  const wkg = 'wkg' in m.intensity, flatOut = 'flat' in m.intensity;
  const v = 'wkg' in m.intensity ? m.intensity.wkg : 'cp' in m.intensity ? m.intensity.cp : 1.5;
  const cpKg = first ? first.cp / first.weightKg : 4;
  const asWkg = wkg ? v : v * cpKg, asCp = wkg ? v / cpKg : v;
  // The climb the attack is on, for the bunch's pace there.
  const ci = climbAt(c, m.fromM + 50) >= 0 ? climbAt(c, m.fromM + 50) : 'm' in m.until ? climbAt(c, m.until.m - 50) : -1;
  const pace = ci >= 0 ? bunchPace(c.climbs[ci].grade) : PACE;
  const top = ci >= 0 ? c.climbs[ci].toKm * 1000 : null;
  const set = (patch: Partial<Attack>) => put({ ...m, ...patch } as UiMove);
  const atPick = () => set({ fromM: pick.fromM, until: pick.climb !== null ? { m: pick.toM } : m.until });
  const shapePath = m.shape === 'steady' ? 'M0 28 L6 8 L90 8 L96 28' : 'M0 28 L6 18 L60 11 L90 3 L96 28';

  return (
    <>
      <div class="pl-field">
        <div class="pl-frow" style={{ justifyContent: 'space-between' }}>
          <span class="lbl">Attacking</span>
          <div class="pl-seg" role="group" aria-label="Kind of attack">
            <button aria-pressed={!m.followers?.length} title="Teammates let it go and sit in" onClick={() => set({ followers: [] })}>Solo</button>
            <button aria-pressed={!!m.followers?.length} title="The team is told and goes with it on the wheel" onClick={() => { if (!m.followers?.length) set({ followers: ours.filter((r) => !m.riders.includes(r.id)).map((r) => r.id) }); }}>Team follows</button>
          </div>
        </div>
        <Chips ids={ours.map((r) => r.id)} on={m.riders} name={name}
          toggle={(id) => set(m.riders.includes(id)
            ? { riders: m.riders.filter((x) => x !== id), followers: [...(m.followers ?? []), id] }
            : { riders: [...m.riders, id], followers: (m.followers ?? []).filter((x) => x !== id) })} />
        {!m.riders.length && <span class="pl-note pl-warn">Pick at least one rider: until then the plan leaves this attack out.</span>}
      </div>
      <div class="pl-field">
        <label class="lbl" for="pl-from">Starts at km</label>
        <div class="pl-frow">
          <input id="pl-from" class="pl-num" type="number" step={0.1} min={0} max={c.distanceKm} value={km(m.fromM)}
            onChange={(e) => set({ fromM: Math.max(0, Math.min(L - 100, Number((e.currentTarget as HTMLInputElement).value) * 1000)) })} />
          {pick.fromM !== m.fromM && <button class="btn sm" onClick={atPick}>At {pickName(pick)}</button>}
          <span class="pl-note">{ci >= 0 ? `climb ${ci + 1}${Math.abs(m.fromM - c.climbs[ci].fromKm * 1000) < 60 ? ', at the foot' : ''}` : ''}</span>
        </div>
      </div>
      <div class="pl-field">
        <div class="pl-frow" style={{ justifyContent: 'space-between' }}>
          <label class="lbl" for="pl-int">Intensity</label>
          <div class="pl-seg" role="group" aria-label="Intensity unit">
            <button aria-pressed={wkg} onClick={() => { if (!wkg) set({ intensity: { wkg: Math.round(asWkg * 10) / 10 } }); }}>W/kg</button>
            <button aria-pressed={!wkg && !flatOut} onClick={() => { if (wkg || flatOut) set({ intensity: { cp: Math.round(asCp * 20) / 20 } }); }}>% of CP</button>
            <button aria-pressed={flatOut} title="Each attacker as hard as their W′ lasts to the end" onClick={() => { if (!flatOut) set({ intensity: { flat: true } }); }}>Flat out</button>
          </div>
        </div>
        {flatOut ? (
          <p class="pl-note" style={{ margin: 0 }}>Each attacker rides {top !== null || 'm' in m.until ? 'to the end' : `the ${'s' in m.until ? m.until.s : 60} s`} as hard as their W′ lasts: empty there, then racing on at what their legs have left.</p>
        ) : <>
        <div class="pl-frow" style={{ alignItems: 'baseline' }}>
          <span class="pl-big">{wkg ? `${v.toFixed(1)} W/kg` : `${Math.round(v * 100)}%`}</span>
          <span class="pl-note">{first ? (wkg ? `${Math.round(asCp * 100)}% of ${short(first.name)}'s CP · ${Math.round(asWkg * first.weightKg)} W` : `of CP · ${short(first.name)} ${asWkg.toFixed(1)} W/kg · ${Math.round(asWkg * first.weightKg)} W`) : ''}</span>
        </div>
        <input id="pl-int" type="range" min={wkg ? 3 : 1} max={wkg ? 10 : 2.6} step={wkg ? 0.1 : 0.05} value={v}
          onInput={(e) => { const x = Number((e.currentTarget as HTMLInputElement).value); set({ intensity: wkg ? { wkg: x } : { cp: x } }); }} />
        <div class={`pl-pace${asCp <= pace + 0.05 ? ' low' : ''}`}>
          <span>The bunch {ci >= 0 ? `up climb ${ci + 1}` : 'on the flat'}</span>
          <b class="mono">{Math.round(pace * 100)}% of CP{first ? ` · ${(pace * cpKg).toFixed(1)} W/kg` : ''}</b>
          <small>{asCp <= pace + 0.05 ? 'Barely above the bunch\'s own pace: it will not get clear.' : ci >= 0 ? 'Fresh, as they ride climbs while their W′ lasts: the attack has to be well above it.' : 'Their racing pace on the flat.'}</small>
        </div>
        </>}
      </div>
      {!flatOut && <div class="pl-field">
        <span class="lbl">Shape</span>
        <div class="pl-frow">
          <div class="pl-seg" role="group" aria-label="Effort shape">
            <button aria-pressed={m.shape === 'steady'} onClick={() => set({ shape: 'steady' })}>Steady</button>
            <button aria-pressed={m.shape === 'ramp'} onClick={() => set({ shape: 'ramp' })}>Ramp up</button>
          </div>
          <svg width="96" height="32" viewBox="0 0 96 32" role="img" aria-label={m.shape === 'steady' ? 'Steady effort' : 'Effort ramping up to the end'}>
            <line x1="0" y1="20" x2="96" y2="20" class="pl-shape-base" stroke-dasharray="3 3" />
            <path d={shapePath} fill="none" class="pl-shape" stroke-width="2.2" stroke-linejoin="round" />
          </svg>
        </div>
      </div>}
      <div class="pl-field">
        <span class="lbl">For how long</span>
        <div class="pl-frow">
          <div class="pl-seg" role="group" aria-label="Duration">
            <button aria-pressed={'m' in m.until} onClick={() => { if (!('m' in m.until)) set({ until: { m: top && top > m.fromM ? top : Math.min(L, m.fromM + 1000) } }); }}>{top && top > m.fromM ? 'To the top' : 'To a km'}</button>
            <button aria-pressed={'s' in m.until} onClick={() => { if (!('s' in m.until)) set({ until: { s: 60 } }); }}>Seconds</button>
          </div>
          {'m' in m.until
            ? <><label class="pl-sr" for="pl-to">To km</label><input id="pl-to" class="pl-num" type="number" step={0.1} min={km(m.fromM)} max={c.distanceKm} value={km(m.until.m)} onChange={(e) => set({ until: { m: Math.max(m.fromM + 100, Math.min(L, Number((e.currentTarget as HTMLInputElement).value) * 1000)) } })} /></>
            : <><label class="pl-sr" for="pl-secs">Seconds</label><input id="pl-secs" class="pl-num" type="number" step={5} min={10} max={900} value={m.until.s} onChange={(e) => set({ until: { s: Math.max(10, Math.min(900, Number((e.currentTarget as HTMLInputElement).value))) } })} /></>}
        </div>
        <span class="pl-note">{'m' in m.until ? `${((m.until.m - m.fromM) / 1000).toFixed(1)} km${climbAt(c, m.until.m - 50) >= 0 && Math.abs(m.until.m - c.climbs[climbAt(c, m.until.m - 50)].toKm * 1000) < 60 ? ', to the top' : ''}; then they race on.` : 'Then they sit up and race on.'}</span>
      </div>
      {ours.length > m.riders.length && !!m.followers?.length && (() => {
        const rest = ours.filter((r) => !m.riders.includes(r.id)), told = rest.filter((r) => (m.followers ?? []).includes(r.id));
        return (
          <details class="pl-team-x">
            <summary class="pl-note">Following: {told.length === rest.length ? 'the whole team' : `${told.length} of ${rest.length}`}</summary>
            <Chips ids={rest.map((r) => r.id)} on={m.followers ?? []} name={name}
              toggle={(id) => { const f = m.followers ?? []; set({ followers: f.includes(id) ? f.filter((x) => x !== id) : [...f, id] }); }} />
            <span class="pl-note">Told before it goes, they're on the wheel when it does; untick to leave someone in the bunch. Riders with orders or a sprint job do that instead. Anyone caught out has to jump across first: about {JUMP_S} s at the attacker's W/kg, out of their W′.</span>
          </details>
        );
      })()}
    </>
  );
}

const orderValue = (o: Order) => (o.kind === 'protect' || o.kind === 'chase' ? `${o.kind}:${o.rider}` : o.kind);
const orderFrom = (v: string): Order => {
  const [k, id] = v.split(':');
  return k === 'protect' || k === 'chase' ? { kind: k, rider: Number(id) } : { kind: k as 'cover' | 'sitIn' | 'free' };
};

function OrdersEditor({ m, put, ours, theirs, c, name }: { m: Orders; put(m: UiMove): void; ours: SimRider[]; theirs: SimRider[]; c: RaceCourse; name(id: number): string }) {
  const L = c.distanceKm * 1000;
  const orderOf = (id: number) => m.orders.find((o) => o.rider === id)?.order ?? { kind: 'free' as const };
  const setOrder = (id: number, o: Order) => put({ ...m, orders: [...m.orders.filter((x) => x.rider !== id), { rider: id, order: o }] });
  return (
    <>
      <div class="pl-field">
        <label class="lbl" for="pl-ofrom">From km</label>
        <div class="pl-frow">
          <input id="pl-ofrom" class="pl-num" type="number" step={0.1} min={0} max={c.distanceKm} value={km(m.fromM)}
            onChange={(e) => put({ ...m, fromM: Math.max(0, Math.min(L - 100, Number((e.currentTarget as HTMLInputElement).value) * 1000)) })} />
          <span class="pl-note">{m.fromM > 0 ? 'before it, everyone races as they do' : 'the whole race'}</span>
        </div>
      </div>
      <div>
        {ours.map((r) => (
          <div key={r.id} class="pl-ordrow">
            <label for={`pl-ord-${r.id}`}>{name(r.id)}</label>
            <select id={`pl-ord-${r.id}`} class="pl-select" value={orderValue(orderOf(r.id))} onChange={(e) => setOrder(r.id, orderFrom((e.currentTarget as HTMLSelectElement).value))}>
              <option value="free">Free role</option>
              {ours.filter((x) => x.id !== r.id).map((x) => <option key={x.id} value={`protect:${x.id}`}>Protect {short(name(x.id))}</option>)}
              <option value="cover">Cover moves</option>
              {theirs.map((x) => <option key={x.id} value={`chase:${x.id}`}>Chase {short(name(x.id))}</option>)}
              <option value="sitIn">Sit in for the sprint</option>
            </select>
          </div>
        ))}
      </div>
      <span class="pl-note">Protect: stay with them, wait if they are dropped, shelter them. Cover: go with every rival attack. Chase: go with that rival's attacks and ride them down when they are up the road. Sit in: save it for the sprint.</span>
    </>
  );
}

function SprintEditor({ m, put, ours, bs, name }: { m: Sprint; put(m: UiMove): void; ours: SimRider[]; bs: Behaviour[]; name(id: number): string }) {
  const usual = (id: number) => bs.find((b) => b.id === id)?.sprintM;
  const set = (patch: Partial<Move & { type: 'sprint' }>) => put({ ...m, ...patch } as UiMove);
  const u = usual(m.sprinter);
  return (
    <>
      <div class="pl-ordrow" style={{ borderTop: 0 }}>
        <label for="pl-sprinter">Sprints</label>
        <select id="pl-sprinter" class="pl-select" value={String(m.sprinter)} onChange={(e) => { const id = Number((e.currentTarget as HTMLSelectElement).value); set({ sprinter: id, leadOut: m.leadOut.filter((x) => x !== id) }); }}>
          {ours.map((r) => <option key={r.id} value={String(r.id)}>{name(r.id)} · {(r.p15 / r.weightKg).toFixed(1)} W/kg 15 s</option>)}
        </select>
      </div>
      <div class="pl-field">
        <span class="lbl">Lead-out</span>
        <Chips ids={ours.filter((r) => r.id !== m.sprinter).map((r) => r.id)} on={m.leadOut} name={name}
          toggle={(id) => set({ leadOut: m.leadOut.includes(id) ? m.leadOut.filter((x) => x !== id) : [...m.leadOut, id] })} />
        <span class="pl-note">{m.leadOut.length ? 'Flat out for the last 400 m before the launch, the sprinter on their wheel.' : 'No lead-out: the sprinter finds a wheel.'}</span>
      </div>
      <div class="pl-field">
        <div class="pl-frow" style={{ justifyContent: 'space-between' }}><label class="lbl" for="pl-launch">Launch</label><span class="mono pl-hi">{m.launchM} m to go</span></div>
        <input id="pl-launch" type="range" min={150} max={600} step={25} value={m.launchM} onInput={(e) => set({ launchM: Number((e.currentTarget as HTMLInputElement).value) })} />
        {u !== undefined && <span class="pl-note">{short(name(m.sprinter))} usually goes from about {Math.round(u / 25) * 25} m.</span>}
      </div>
      <p class="pl-note" style={{ margin: 0 }}>In 12,000 real ladder sprints, launching earlier or later than usual, or being led out by a teammate, made no difference to places in the group, and the sim's sprint order doesn't use either. What a sprint plan does change: the sprinter and lead-out make no attacks of their own.</p>
    </>
  );
}

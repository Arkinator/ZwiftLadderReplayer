import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LineupRider } from '../../kernel/model/lineup';
import type { RiderProfile, Side } from '../../kernel/model/types';
import { valueAt } from '../../kernel/ladder/profile';
import { BASELINE_RUNS, type Baseline } from '../../kernel/plan/baseline';
import { behaviours, GUESS_RACES, type Behaviour, type Reaction } from '../../kernel/plan/behaviour';
import type { RaceDigest } from '../../kernel/scout/digest';
import { simCourse } from '../../kernel/plan/course';
import { forecast, type Forecast } from '../../kernel/scout/forecast';
import { AFTER_M, FORM_SPREAD, GROUP_GAP_S, hardTest, type HardTest, type Sizes } from '../../kernel/plan/hardtest';
import { simRider, type SimRider } from '../../kernel/plan/rider';
import type { RaceCourse } from '../../kernel/scout/course';
import { Logo } from '../../ui/kit/Chrome';
import { tipHandlers } from '../../ui/kit/Info';
import { TEAM_COLOR } from '../../ui/kit/theme';
import { SimClient } from './simClient';

// The race planner, opened from a fixture's scouting. The baseline race: everyone races the whole
// course as they have raced before (their scouted races: attacks, following, chasing, the sprint),
// a few hundred times with their form on the day a little up or down; places and points, next to
// the vELO forecast; the rivals' reaction to moves can be set. And the hard test: pick a climb
// on the profile; everyone starts it fresh and rides it flat out: who is in the front group at the
// top, and still there after?

const W = 1000, H = 150, PAD_T = 14, PAD_B = 22;

const pct = (v: number) => `${Math.round(v * 100)}%`;
const km = (m: number) => (m / 1000).toFixed(1);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const watts = (w: number, kg: number) => `${Math.round(w)} W · ${(w / kg).toFixed(1)}/kg`;

export function Planner({ course, riders, profiles, digests, mine, before, teams, onBack }: {
  course: RaceCourse;
  /** The racing riders, with their power bests; their profiles, for those without. */
  riders: LineupRider[];
  profiles: Map<number, RiderProfile>;
  /** The scouted races: how the riders race. */
  digests: RaceDigest[];
  /** The user's team, whose rivals' reaction is set; null: both teams'. */
  mine: Side | null;
  /** A race already ridden: the riders as they were before it (ISO date). */
  before?: string;
  teams: Record<Side, string>;
  onBack(): void;
}) {
  const sim = useMemo(() => ({ course: simCourse(course), riders: riders.map((r) => simRider(r, profiles.get(r.id), before)) }), [course, riders, profiles, before]);
  const climbs = course.climbs;
  const [pick, setPick] = useState<number | null>(() => (climbs.length ? climbs.reduce((b, c, i) => (c.gain > climbs[b].gain ? i : b), 0) : null));
  const [result, setResult] = useState<HardTest | null>(null);
  const [running, setRunning] = useState(false);
  const [base, setBase] = useState<Baseline | null>(null);
  const [reaction, setReaction] = useState<Reaction>('realistic');
  const rivals: Side | null = mine ? (mine === 'home' ? 'away' : 'home') : null;
  const bs = useMemo(() => behaviours(sim.riders, digests, reaction, rivals), [sim, digests, reaction, rivals]);
  const elo = useMemo(() => {
    const at = before ? `${before}T00:00:00Z` : new Date().toISOString();
    return forecast(riders.map((r) => {
      const p = profiles.get(r.id), v = p ? valueAt(p.velo1, at) : null;
      return { id: r.id, side: r.side === 'home' ? 0 : 1, rating: v || null };
    }));
  }, [riders, profiles, before]);

  // The sim runs in a worker; one for the planner's life, told the race again when riders or reactions change.
  const [client] = useState(() => new SimClient());
  useEffect(() => () => client.dispose(), [client]);
  // Dev only: the sim and the race, to time plans from the console.
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).planSim = { client, sim, bs };
  const [baseDone, setBaseDone] = useState(0);
  useEffect(() => {
    setBase(null);
    setBaseDone(0);
    client.race(sim.course, sim.riders, bs);
    client.baseline(BASELINE_RUNS, FORM_SPREAD, 1, (done) => setBaseDone(done))
      .then((d) => { if (d) setBase(d.result); })
      .catch((e) => console.error('baseline', e));
    return () => client.cancel();
  }, [client, sim, bs]);

  useEffect(() => {
    if (pick === null) return;
    const c = climbs[pick];
    setRunning(true);
    // A moment for "running" to show; the runs themselves take a fraction of a second.
    const t = window.setTimeout(() => {
      setResult(hardTest(sim.course, sim.riders, c.fromKm * 1000, c.toKm * 1000));
      setRunning(false);
    }, 30);
    return () => window.clearTimeout(t);
  }, [pick, sim]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  const noData = sim.riders.filter((r) => r.from === 'typical'), zwift = sim.riders.filter((r) => r.from === 'zwift');
  const c = pick === null ? null : climbs[pick];

  return (
    <div class="scout plan">
      <div class="backdrop" />
      <header class="scout-top" aria-label="Race planner">
        <Logo />
        <div style={{ minWidth: 0, flex: '1 1 auto' }}>
          <div class="lbl" style={{ color: '#3FD7FF' }}>Race planner</div>
          <h1 class="ttl"><span style={{ color: TEAM_COLOR.home }}>{teams.home}</span> <span class="mono vs">vs</span> <span style={{ color: TEAM_COLOR.away }}>{teams.away}</span></h1>
        </div>
        <button class="btn" onClick={onBack} title="Back to the scouting (Esc)">Scouting</button>
      </header>
      <main class="scout-main">
        <section class={`panel plan-panel${base ? '' : ' plan-running'}`} aria-label="Baseline race" aria-busy={!base}>
          <div class="plan-tag"><i />Baseline · the race with no plan{!base && <span class="plan-run">Running… {baseDone} / {BASELINE_RUNS}</span>}</div>
          <p class="plan-q">
            Everyone races as they have raced: at their own pace, a bit harder up the climbs and easier down, in a group that rides together; each attacks as often and where they do, and goes with an opponent's attack as often as they do.
            With only teammates up the road a rider sits in; with only opponents, they chase. Each launches their sprint where they usually do. Run {base?.runs ?? BASELINE_RUNS} times with each rider's form a little up or down.
            <span class="plan-hint"> Hover or tap a rider for their places and how they race.</span>
          </p>
          <div class="plan-climbs" role="group" aria-label={rivals ? `How ${teams[rivals]} react to moves` : 'How the riders react to moves'}>
            <span class="plan-lbl">{rivals ? `${teams[rivals]} react` : 'Both teams react'}</span>
            {(['passive', 'realistic', 'aggressive'] as Reaction[]).map((k) => (
              <button key={k} class={`btn sm${k === reaction ? ' on' : ''}`} aria-pressed={k === reaction} onClick={() => setReaction(k)}
                title={k === 'passive' ? 'Half as ready to follow attacks and chase as they have been' : k === 'aggressive' ? 'Half as ready again to follow attacks and chase' : 'As they have raced'}>{k}</button>
            ))}
          </div>
          {base && <BaselineResult b={base} elo={elo} teams={teams} bs={bs} />}
        </section>

        <section class="panel plan-panel" aria-label="The course: pick a climb">
          <div class="plan-tag"><i />Hard test · pick a climb</div>
          <PlanProfile course={course} pick={pick} onPick={setPick} />
          {climbs.length
            ? (
              <div class="plan-climbs" role="group" aria-label="Climbs">
                {climbs.map((cl, i) => (
                  <button key={cl.fromKm} class={`btn sm${i === pick ? ' on' : ''}`} aria-pressed={i === pick} onClick={() => setPick(i)}>
                    Climb {i + 1} · km {cl.fromKm.toFixed(1)} · {(cl.toKm - cl.fromKm).toFixed(1)} km at {cl.grade.toFixed(1)}%
                  </button>
                ))}
              </div>
            )
            : <p class="hint">No climbs on this route: a hard test needs one.</p>}
        </section>

        {c && (
          <section class={`panel plan-panel${running ? ' plan-running' : ''}`} aria-label="Hard test result" aria-busy={running}>
            <div class="plan-tag"><i />Hard test · climb {pick! + 1} flat out{running && <span class="plan-run">Running…</span>}</div>
            <p class="plan-q">
              Everyone reaches the foot together and fresh, then rides as hard as they can to the top (km {c.toKm.toFixed(1)}), on a wheel where they can hold it.
              Run {result?.runs ?? 500} times with each rider's form a little up or down. The front group is whoever crosses the top less than {GROUP_GAP_S} s apart from the first rider.
              <span class="plan-hint"> Hover or tap a rider for the steady watts it takes them to hold the front group, and their best pacing alone (emptying W′ at the top).</span>
            </p>
            {result && <HardTestResult r={result} teams={teams} riders={sim.riders} />}
          </section>
        )}

        <p class="hint plan-foot">
          {result ? `${result.runs} runs, form on the day ±${Math.round(FORM_SPREAD * 100)}%. ` : ''}
          {base ? `Baseline: ${base.runs} runs. ` : ''}{guessedNote(sim.riders, bs)}In the hard test everyone starts the climb fresh and holds the wheel as long as their reserve (W′) lasts; then they race on at their threshold.
          CP and W′ come from each rider's 90-day power bests{before ? ' before the race' : ''}, held to their 1-minute best.
          {zwift.length > 0 && <> No bests for {zwift.map((r) => r.name).join(', ')}: Zwift's estimates on their profile (zFTP, zMAP) stand in.</>}
          {noData.length > 0 && <> No power data for {noData.map((r) => r.name).join(', ')}: typical numbers for their category stand in.</>}
          {' '}A model, not a prediction.
        </p>
      </main>
    </div>
  );
}

function HardTestResult({ r, teams, riders }: { r: HardTest; teams: Record<Side, string>; riders: SimRider[] }) {
  const rows = [...r.riders].sort((a, b) => b.top - a.top || b.after - a.after || a.climbS - b.climbS);
  const byId = new Map(riders.map((x) => [x.id, x]));
  const on = `${km(AFTER_M)} km on`;
  const team = (v: Record<Side, number>, d = 1) => <><b class="mono" style={{ color: TEAM_COLOR.home }}>{v.home.toFixed(d)}</b> {teams.home} · <b class="mono" style={{ color: TEAM_COLOR.away }}>{v.away.toFixed(d)}</b> {teams.away}</>;
  return (
    <>
      <div class="plan-rows" role="table" aria-label="Riders in the front group">
        <div class="plan-row plan-head" role="row">
          <span role="columnheader">Rider</span>
          <span role="columnheader" class="r" title="Share of runs in the front group at the top">Front, top</span>
          <span role="columnheader" class="r" title={`Share of runs still in the front group ${on}`}>Front, +{km(AFTER_M)} km</span>
          <span role="columnheader" class="r" title="Median time from the foot to the top">Climb</span>
          <span role="columnheader" class="r" title="Median time behind the front group at the top">Behind</span>
          <span role="columnheader" class="r" title={`Expected points if the race finished ${on} (11 − place)`}>Pts</span>
        </div>
        {rows.map((x) => {
          const sr = byId.get(x.id)!, kg = sr.weightKg;
          const tip = tipHandlers({
            title: x.name,
            color: TEAM_COLOR[x.side],
            text: `In the front group at the top in ${pct(x.top)} of runs, ${on} in ${pct(x.after)}.`
              + (x.wbalTop > 0.1 ? ` ${pct(x.wbalTop)} of W′ (their reserve above threshold) left at the top: ${x.top > 0.5 ? 'sitting in the draft costs less than leading' : 'a climb this short ends before they can spend it all'}.` : '')
              + (x.from === 'zwift' ? ' No power bests: Zwift\'s estimates (zFTP, zMAP) stand in.' : x.from === 'typical' ? ' No power data: typical numbers for their category.' : ''),
            rows: [
              [`Hold the front · ${clock(r.frontS)}`, watts(x.needW, kg)],
              ...(x.frontW !== null ? [['Paid in it', watts(x.frontW, kg)] as [string, string]] : []),
              [`Best alone · ${clock(x.soloS)}`, watts(x.soloW, kg)],
              ['CP · W′', `${Math.round(sr.cp)} W · ${(sr.wPrime / 1000).toFixed(0)} kJ`],
              ['W′ left at top', pct(x.wbalTop)],
              [`Pts, line +${km(AFTER_M)} km`, x.points.toFixed(1)],
            ],
          });
          return (
            <div key={x.id} class={`plan-row${x.noData ? ' nodata' : ''}`} role="row" tabIndex={0} {...tip}>
              <span role="cell" class="plan-name" style={{ color: TEAM_COLOR[x.side] }}>{x.name}{x.from === 'typical' ? <span class="plan-flag">No data</span> : x.from === 'zwift' && <span class="plan-flag est" title="No power bests: Zwift's estimates (zFTP, zMAP)">Zwift est.</span>}</span>
              <span role="cell" class="mono r hi">{pct(x.top)}</span>
              <span role="cell" class="mono r">{pct(x.after)}</span>
              <span role="cell" class="mono r">{clock(x.climbS)}</span>
              <span role="cell" class="mono r">{x.gapS > 0 ? `+${Math.round(x.gapS)} s` : '–'}</span>
              <span role="cell" class="mono r">{x.points.toFixed(1)}</span>
            </div>
          );
        })}
      </div>
      <div class="plan-sum">
        <div>Front group at the top: {sizesText(r.sizes.top)}; up in <b class="mono">{clock(r.frontS)}</b>.{r.together > 0.05 && <> Everyone together in {pct(r.together)}.</>}{r.gapTop !== null && <> Gap behind it, median <b class="mono">{Math.round(r.gapTop)} s</b>.</>}</div>
        <div>Riders per team in the front group, on average: {team(r.perTeam.top)} at the top; {team(r.perTeam.after)} {on}.</div>
        <div>Points if the race finished {on}: {team(r.points)}. The whole race: the baseline above.</div>
      </div>
    </>
  );
}

/** The footnote on riders whose behaviour is mostly the field's. */
function guessedNote(riders: SimRider[], bs: Behaviour[]): string {
  const g = riders.filter((_, i) => bs[i].guessed);
  if (!g.length) return '';
  return g.length === riders.length
    ? `How they race: fewer than ${GUESS_RACES} scouted races for anyone, so mostly the field's typical racing (guessed). `
    : `Fewer than ${GUESS_RACES} scouted races for ${g.map((r) => r.name).join(', ')}: how they race is mostly the field's typical racing (guessed). `;
}

/** How a rider races, for their tip. */
function raceRows(x: Behaviour): [string, string][] {
  return [
    ['Attacks', `${(x.attackPerKm * 20).toFixed(1)} per 20 km · ${pct(x.attackClimb)} on climbs`],
    ['Goes with attacks', `${pct(x.follow)} of opponents'`],
    ['Sprint from', `${Math.round(x.sprintM)} m`],
  ];
}

function BaselineResult({ b, elo, teams, bs }: { b: Baseline; elo: Forecast | null; teams: Record<Side, string>; bs: Behaviour[] }) {
  const rows = [...b.riders].sort((x, y) => x.place - y.place);
  const bOf = new Map(bs.map((x) => [x.id, x]));
  const eloOf = new Map(elo?.riders.map((r) => [r.id, r]) ?? []);
  const fav = Math.abs(b.points.home - b.points.away) < 0.5 ? null : b.points.home > b.points.away ? 'home' : 'away';
  const score = (h: number, a: number) => <><b class="mono" style={{ color: TEAM_COLOR.home }}>{h.toFixed(1)}</b> {teams.home} · <b class="mono" style={{ color: TEAM_COLOR.away }}>{a.toFixed(1)}</b> {teams.away}</>;
  return (
    <>
      <div class="plan-rows" role="table" aria-label="Baseline race: riders by expected place">
        <div class="plan-row plan-head" role="row">
          <span role="columnheader">Rider</span>
          <span role="columnheader" class="r" title="Average place">Place</span>
          <span role="columnheader" class="r" title="Share of runs they win">Wins</span>
          <span role="columnheader" class="r" title="Median time behind the winner">Behind</span>
          <span role="columnheader" class="r" title="Expected place from vELO, for comparison">vELO</span>
          <span role="columnheader" class="r" title="Expected points (11 − place)">Pts</span>
        </div>
        {rows.map((x) => {
          const e = eloOf.get(x.id), h = bOf.get(x.id);
          const likely = x.places.map((v, i) => ({ v, i })).filter((p) => p.v >= 0.05).sort((p, q) => q.v - p.v).slice(0, 4);
          const tip = tipHandlers({
            title: x.name,
            color: TEAM_COLOR[x.side],
            text: `Average place ${x.place.toFixed(1)}, ${x.points.toFixed(1)} points.`
              + (x.front > 0.05 ? ` With the winner at the line in ${pct(x.front)} of runs.` : '')
              + (e ? ` vELO has them at ${e.place.toFixed(1)}${e.guessed ? ' (no rating: their team\'s average)' : ''}.` : '')
              + (x.from === 'zwift' ? ' No power bests: Zwift\'s estimates (zFTP, zMAP) stand in.' : x.from === 'typical' ? ' No power data: typical numbers for their category.' : '')
              + (h ? (h.races ? ` How they race, from ${h.races} scouted race${h.races > 1 ? 's' : ''}${h.guessed ? ', leaning on the field\'s typical racing (guessed)' : ''}.` : ' Not scouted: how they race is the field\'s typical racing (guessed).') : ''),
            rows: [
              ...likely.map((p): [string, string] => [`P${p.i + 1}`, pct(p.v)]),
              ...(h ? raceRows(h) : []),
              ['Time · behind', `${clock(x.timeS)} · ${x.gapS >= 1 ? `+${Math.round(x.gapS)} s` : 'winner'}`],
              ['W′ left at the sprint', pct(x.wbalSprint)],
            ],
          });
          return (
            <div key={x.id} class={`plan-row${x.noData ? ' nodata' : ''}`} role="row" tabIndex={0} {...tip}>
              <span role="cell" class="plan-name" style={{ color: TEAM_COLOR[x.side] }}>{x.name}{x.from === 'typical' ? <span class="plan-flag">No data</span> : x.from === 'zwift' && <span class="plan-flag est" title="No power bests: Zwift's estimates (zFTP, zMAP)">Zwift est.</span>}{h?.guessed && <span class="plan-flag guess" title={`${h.races} scouted race${h.races === 1 ? '' : 's'} (under ${GUESS_RACES}): how they race is mostly the field's typical racing`}>Guessed</span>}</span>
              <span role="cell" class="mono r hi">{x.place.toFixed(1)}</span>
              <span role="cell" class="mono r">{pct(x.places[0])}</span>
              <span role="cell" class="mono r">{x.gapS >= 1 ? `+${Math.round(x.gapS)} s` : '–'}</span>
              <span role="cell" class="mono r">{e ? `${e.place.toFixed(1)}${e.guessed ? '~' : ''}` : '–'}</span>
              <span role="cell" class="mono r">{x.points.toFixed(1)}</span>
            </div>
          );
        })}
      </div>
      <div class="plan-sum">
        <div>Expected score: {score(b.points.home, b.points.away)}. {fav ? <>{teams[fav]} win{' '}<b class="mono">{pct(fav === 'home' ? b.win : b.loss)}</b> of runs</> : 'Too close to call'}{b.draw >= 0.01 && <>, a draw {pct(b.draw)}</>}.</div>
        {elo && <div>vELO forecast, from ratings alone: {score(elo.a, elo.b)}. Where the two differ, it is the riders' power against how they have raced.</div>}
        <div>Winner in <b class="mono">{clock(b.timeS)}</b>; {b.frontSize > 1 ? <>the sprint for the win between <b class="mono">{b.frontSize}</b> riders</> : 'they mostly arrive alone'} (median).</div>
      </div>
    </>
  );
}

const SIZE_NAMES = ['alone', '2–3', '4–6', '7+'];

function sizesText(s: Sizes): string {
  return s.map((v, i) => ({ v, i })).filter((x) => x.v >= 0.01).sort((a, b) => b.v - a.v)
    .map((x) => `${x.i ? `${SIZE_NAMES[x.i]} riders` : 'one rider alone'} in ${pct(x.v)}`).join(' · ');
}

/** The race's profile as the planner's control: climbs as bands to click. */
function PlanProfile({ course: c, pick, onPick }: { course: RaceCourse; pick: number | null; onPick(i: number): void }) {
  const [at, setAt] = useState<number | null>(null);
  const lo = Math.min(...c.alt), hi = Math.max(...c.alt), span = Math.max(hi - lo, 40);
  const x = (k: number) => (k / c.distanceKm) * W;
  const y = (a: number) => PAD_T + (1 - (a - lo) / span) * (H - PAD_T - PAD_B);
  const line = c.km.map((k, i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)},${y(c.alt[i]).toFixed(1)}`).join('');
  const step = c.distanceKm > 40 ? 10 : c.distanceKm > 15 ? 5 : 2;
  const ticks = Array.from({ length: Math.floor(c.distanceKm / step) }, (_, k) => (k + 1) * step).filter((k) => k < c.distanceKm - 0.5);
  const i = at === null ? -1 : Math.min(c.km.length - 1, Math.max(0, Math.round((at / W) * (c.km.length - 1))));
  const climbAt = i < 0 ? -1 : c.climbs.findIndex((cl) => c.km[i] >= cl.fromKm && c.km[i] <= cl.toKm);

  return (
    <div class="plan-prof">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" preserveAspectRatio="none" role="img" aria-label={`Profile: ${c.distanceKm.toFixed(1)} km, ${c.climbM} m of climbing, ${c.climbs.length} climbs`}
        onPointerMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); setAt(((e.clientX - r.left) / r.width) * W); }}
        onPointerLeave={() => setAt(null)}
        onClick={() => { if (climbAt >= 0) onPick(climbAt); }}
        style={{ cursor: climbAt >= 0 ? 'pointer' : 'default' }}>
        <defs>
          <linearGradient id="plan-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#3FD7FF" stop-opacity=".35" />
            <stop offset="1" stop-color="#3FD7FF" stop-opacity=".03" />
          </linearGradient>
        </defs>
        {c.climbs.map((cl, k) => (
          <rect key={cl.fromKm} x={x(cl.fromKm)} y={PAD_T - 10} width={Math.max(2, x(cl.toKm) - x(cl.fromKm))} height={H - PAD_T - PAD_B + 10}
            fill={k === pick ? 'rgba(252,103,25,.32)' : k === climbAt ? 'rgba(252,103,25,.2)' : 'rgba(252,103,25,.1)'} stroke={k === pick ? '#FC6719' : 'none'} vector-effect="non-scaling-stroke" />
        ))}
        <path d={`${line}L${W},${H - PAD_B}L0,${H - PAD_B}Z`} fill="url(#plan-fill)" />
        <path d={line} fill="none" stroke="#3FD7FF" stroke-width="1.6" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        {i >= 0 && <line x1={x(c.km[i])} x2={x(c.km[i])} y1={PAD_T} y2={H - PAD_B} stroke="#fff" stroke-opacity=".6" vector-effect="non-scaling-stroke" />}
      </svg>
      <div class="plan-cls mono" aria-hidden="true">
        {c.climbs.map((cl, k) => <span key={cl.fromKm} class={k === pick ? 'on' : ''} style={{ left: `${(((cl.fromKm + cl.toKm) / 2) / c.distanceKm) * 100}%` }}>C{k + 1}</span>)}
      </div>
      <div class="plan-axis mono" aria-hidden="true">
        {ticks.map((k) => <span key={k} style={{ left: `${(k / c.distanceKm) * 100}%` }}>{k}</span>)}
      </div>
      <div class="route-read mono">
        {i >= 0
          ? <>km <b>{c.km[i].toFixed(1)}</b> · <b>{Math.round(c.alt[i])}</b> m{climbAt >= 0 && <> · climb {climbAt + 1}: {(c.climbs[climbAt].toKm - c.climbs[climbAt].fromKm).toFixed(1)} km at {c.climbs[climbAt].grade.toFixed(1)}%, {c.climbs[climbAt].gain} m · click to test</>}</>
          : <>{c.distanceKm.toFixed(1)} km · {c.climbM} m up · click a climb to test it</>}
      </div>
    </div>
  );
}

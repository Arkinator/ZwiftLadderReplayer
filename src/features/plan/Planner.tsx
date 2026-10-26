import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LineupRider } from '../../kernel/model/lineup';
import type { RiderProfile, Side } from '../../kernel/model/types';
import { simCourse } from '../../kernel/plan/course';
import { AFTER_M, FORM_SPREAD, GROUP_GAP_S, hardTest, type HardTest, type Sizes } from '../../kernel/plan/hardtest';
import { simRider, type SimRider } from '../../kernel/plan/rider';
import type { RaceCourse } from '../../kernel/scout/course';
import { Logo } from '../../ui/kit/Chrome';
import { tipHandlers } from '../../ui/kit/Info';
import { TEAM_COLOR } from '../../ui/kit/theme';

// The race planner, opened from a fixture's scouting: for now the hard test. Pick a climb on the
// profile; everyone starts it fresh and rides it flat out, a few hundred times with their form on
// the day a little up or down: who is in the front group at the top, and still there after?

const W = 1000, H = 150, PAD_T = 14, PAD_B = 22;

const pct = (v: number) => `${Math.round(v * 100)}%`;
const km = (m: number) => (m / 1000).toFixed(1);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const watts = (w: number, kg: number) => `${Math.round(w)} W · ${(w / kg).toFixed(1)}/kg`;

export function Planner({ course, riders, profiles, before, teams, onBack }: {
  course: RaceCourse;
  /** The racing riders, with their power bests; their profiles, for those without. */
  riders: LineupRider[];
  profiles: Map<number, RiderProfile>;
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
          Everyone starts the climb fresh and holds the wheel as long as their reserve (W′) lasts; then they race on at their threshold.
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
        <div>Points if the race finished {on}: {team(r.points)}. The whole race comes with the baseline.</div>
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

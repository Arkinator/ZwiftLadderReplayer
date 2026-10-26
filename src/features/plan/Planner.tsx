import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LineupRider } from '../../kernel/model/lineup';
import type { Side } from '../../kernel/model/types';
import { simCourse } from '../../kernel/plan/course';
import { AFTER_M, FORM_SPREAD, hardTest, type HardTest, type Sizes } from '../../kernel/plan/hardtest';
import { simRider } from '../../kernel/plan/rider';
import type { RaceCourse } from '../../kernel/scout/course';
import { Logo } from '../../ui/kit/Chrome';
import { TEAM_COLOR } from '../../ui/kit/theme';

// The race planner, opened from a fixture's scouting: for now the hard test. Pick a climb on the
// profile; everyone starts it fresh and rides it flat out, a few hundred times with their form on
// the day a little up or down: who is in the front group at the top, and still there after?

const W = 1000, H = 150, PAD_T = 14, PAD_B = 22;

const pct = (v: number) => `${Math.round(v * 100)}%`;
const km = (m: number) => (m / 1000).toFixed(1);

export function Planner({ course, riders, teams, onBack }: {
  course: RaceCourse;
  /** The racing riders, with their power bests. */
  riders: LineupRider[];
  teams: Record<Side, string>;
  onBack(): void;
}) {
  const sim = useMemo(() => ({ course: simCourse(course), riders: riders.map(simRider) }), [course, riders]);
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

  const noData = sim.riders.filter((r) => r.noData);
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
            <p class="plan-q">Who is in the front group at the top, km {c.toKm.toFixed(1)}, and still there {km(AFTER_M)} km on?</p>
            {result && <HardTestResult r={result} teams={teams} />}
          </section>
        )}

        <p class="hint plan-foot">
          {result ? `${result.runs} runs, form on the day ±${Math.round(FORM_SPREAD * 100)}%. ` : ''}
          Everyone starts the climb fresh and holds the wheel as long as their reserve (W′) lasts; then they race on at their threshold.
          CP and W′ come from each rider's 90-day power bests.
          {noData.length > 0 && <> No power bests for {noData.map((r) => r.name).join(', ')}: typical numbers for their category stand in.</>}
          {' '}A model, not a prediction.
        </p>
      </main>
    </div>
  );
}

function HardTestResult({ r, teams }: { r: HardTest; teams: Record<Side, string> }) {
  const rows = [...r.riders].sort((a, b) => b.top - a.top || b.after - a.after || b.wbalTop - a.wbalTop);
  return (
    <>
      <div class="plan-rows" role="table" aria-label="Riders in the front group">
        <div class="plan-row plan-head" role="row">
          <span role="columnheader">Rider</span>
          <span role="columnheader">Front group at the top</span>
          <span role="columnheader" class="r">Top</span>
          <span role="columnheader" class="r">+{km(AFTER_M)} km</span>
          <span role="columnheader" class="r" title="Their reserve left at the top, median">W′ left</span>
        </div>
        {rows.map((x) => (
          <div key={x.id} class={`plan-row${x.noData ? ' nodata' : ''}`} role="row">
            <span role="cell" class="plan-name" style={{ color: TEAM_COLOR[x.side] }}>{x.name}{x.noData && <span class="plan-flag">No data</span>}</span>
            <span role="cell" class="plan-bar" aria-hidden="true"><i style={{ width: pct(x.top), background: TEAM_COLOR[x.side] }} /><b style={{ left: pct(x.after) }} title={`${pct(x.after)} still in front ${km(AFTER_M)} km on`} /></span>
            <span role="cell" class="mono r hi">{pct(x.top)}</span>
            <span role="cell" class="mono r">{pct(x.after)}</span>
            <span role="cell" class="mono r">{pct(x.wbalTop)}</span>
          </div>
        ))}
      </div>
      <div class="plan-sum">
        <div>Front group at the top: {sizesText(r.sizes.top)}.{r.together > 0.05 && <> Everyone together in {pct(r.together)}.</>}{r.gapTop !== null && <> Gap behind it, median <b class="mono">{Math.round(r.gapTop)} s</b>.</>}</div>
        <div>On average <b class="mono" style={{ color: TEAM_COLOR.home }}>{r.perTeam.top.home.toFixed(1)}</b> of {teams.home} vs <b class="mono" style={{ color: TEAM_COLOR.away }}>{r.perTeam.top.away.toFixed(1)}</b> of {teams.away} in it; {km(AFTER_M)} km on, <b class="mono" style={{ color: TEAM_COLOR.home }}>{r.perTeam.after.home.toFixed(1)}</b> vs <b class="mono" style={{ color: TEAM_COLOR.away }}>{r.perTeam.after.away.toFixed(1)}</b>.</div>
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

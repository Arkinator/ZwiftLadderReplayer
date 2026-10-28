import type { Side } from '../../kernel/model/types';
import type { PlanResult } from '../../kernel/plan/plan';
import type { RaceCourse } from '../../kernel/scout/course';
import type { PlanCardData } from '../plan/Planner';
import { other, pct, signed } from '../plan/planText';

// The race planner on the scouting page: the course with a TEST button on every climb (the planner
// opens with a hard test there) and the planned attacks pinned on it, and a card with the plan
// against the race with no plan: none yet, running, one plan, several compared, or limited data.

const W = 1000, H = 96;
const VERDICT: Record<PlanResult['verdict'], [string, string]> = { worth: ['Worth it', 'sp-v-do'], marginal: ['Marginal', 'sp-v-mid'], dont: ['Don\'t', 'sp-v-no'] };
const arrow = (v: number) => (v > 0.005 ? '▲ ' : v < -0.005 ? '▼ ' : '');
const trend = (v: number, eps = 0.05) => (v > eps ? 'up' : v < -eps ? 'down' : 'flat');
const kmText = (m: number) => (m / 1000).toFixed(1);

export function PlanRow({ course, distanceKm, data, teams, colors, onOpen, why }: {
  course: RaceCourse | null;
  distanceKm: number | null;
  /** The planner's state; null: not started (the scouting is still loading, or it can't plan). */
  data: PlanCardData | null;
  teams: Record<Side, string>;
  colors: Record<Side, string>;
  /** Opens the planner, with a hard test on a climb (its index), or as it was. */
  onOpen(climb: number | null): void;
  /** Why the planner can't open yet, if it can't. */
  why: string | null;
}) {
  return (
    <section class="sp-row" aria-label="Race plan">
      <CourseStrip course={course} distanceKm={distanceKm} pins={data?.pins ?? []} canTest={!why} onTest={onOpen} />
      <PlanCard data={data} course={course} teams={teams} colors={colors} onOpen={onOpen} why={why} />
    </section>
  );
}

function CourseStrip({ course: c, distanceKm, pins, canTest, onTest }: { course: RaceCourse | null; distanceKm: number | null; pins: number[]; canTest: boolean; onTest(climb: number): void }) {
  if (!c) {
    return (
      <div class="panel sp-course" aria-label="Course">
        <span class="lbl">Course{distanceKm ? ` · ${distanceKm.toFixed(1)} km` : ''}</span>
        <div class="sp-noprof">{distanceKm ? `flat line · ${distanceKm.toFixed(1)} km · ` : ''}profile missing: open the fixture from the ladder, with the bookmarklet</div>
      </div>
    );
  }
  const lo = Math.min(...c.alt), hi = Math.max(...c.alt), span = Math.max(hi - lo, 40);
  const x = (k: number) => (k / c.distanceKm) * W;
  const y = (a: number) => 6 + (1 - (a - lo) / span) * (H - 10);
  const line = c.km.map((k, i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)} ${y(c.alt[i]).toFixed(1)}`).join('');
  const altAt = (k: number) => {
    const i = c.km.findIndex((v) => v >= k);
    if (i <= 0) return c.alt[Math.max(0, i)];
    const t = (k - c.km[i - 1]) / Math.max(1e-9, c.km[i] - c.km[i - 1]);
    return c.alt[i - 1] + t * (c.alt[i] - c.alt[i - 1]);
  };
  const laps = Array.from({ length: c.laps + (c.partialKm > 0.05 ? 1 : 0) }, (_, i) => c.leadInKm + i * c.lapKm).filter((k) => k > 0.05 && k < c.distanceKm - 0.05);
  // Buttons closer than this share of the width take turns on two rows.
  let row = 0, lastX = -1;
  const tests = c.climbs.map((cl, i) => {
    const mid = ((cl.fromKm + cl.toKm) / 2 / c.distanceKm) * 100;
    row = lastX >= 0 && mid - lastX < 9 ? 1 - row : 0;
    lastX = mid;
    return { i, mid, row, cl };
  });
  const rows = tests.some((t) => t.row) ? 2 : 1;
  const testBtn = ({ i, mid, row: r, cl }: typeof tests[number]) => (
    <button key={i} class="sp-test" style={{ left: `${mid}%`, '--row': r }} onClick={() => onTest(i)}
      aria-label={`Test climb ${i + 1} (km ${cl.fromKm.toFixed(1)}, ${cl.grade.toFixed(1)} %) in the planner: everyone flat out to the top`}
      title={`Climb ${i + 1}: ${(cl.toKm - cl.fromKm).toFixed(1)} km at ${cl.grade.toFixed(1)} % from km ${cl.fromKm.toFixed(1)}. Opens the planner with a hard test there: who is in the front group at the top`}>
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      Test {i + 1}
    </button>
  );
  return (
    <div class="panel sp-course" aria-label="Course">
      <span class="lbl">Course{c.laps > 1 ? ` · ${c.laps} laps` : ''} · {c.distanceKm.toFixed(1)} km</span>
      {canTest && tests.length > 0 && <div class="sp-tests-m">{tests.map(testBtn)}</div>}
      <div class={`sp-prof sp-rows${rows}`}>
        {canTest && tests.length > 0 && <div class="sp-tests">{tests.map(testBtn)}</div>}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H} aria-hidden="true" class="sp-svg">
          {c.climbs.map((cl) => <rect key={cl.fromKm} x={x(cl.fromKm)} y="0" width={Math.max(2, x(cl.toKm) - x(cl.fromKm))} height={H} class="sp-climb" />)}
          <path d={`${line}L${W} ${H}L0 ${H}Z`} class="sp-area" />
          <path d={line} class="sp-line" vector-effect="non-scaling-stroke" />
          {laps.map((k) => <line key={k} x1={x(k)} x2={x(k)} y1="0" y2={H} class="sp-lap" vector-effect="non-scaling-stroke" />)}
          {pins.map((m) => <line key={m} x1={x(m / 1000)} x2={x(m / 1000)} y1="0" y2={H} class="sp-pinl" vector-effect="non-scaling-stroke" />)}
        </svg>
        {pins.map((m, n) => (
          <span key={m} class="sp-pin mono" style={{ left: `${(m / 1000 / c.distanceKm) * 100}%`, top: `${y(altAt(m / 1000))}px` }} title={`Attack ${n + 1} of the plan, km ${kmText(m)}`}>{n + 1}</span>
        ))}
      </div>
      <div class="sp-axis mono">
        <span>0</span>
        {laps.map((k, i) => ({ k, n: i + (c.leadInKm > 0.05 ? 1 : 2) })).filter(({ k }) => k / c.distanceKm > 0.08 && k / c.distanceKm < 0.88).slice(0, 4)
          .map(({ k, n }) => <span key={k} style={{ left: `${(k / c.distanceKm) * 100}%` }} class="sp-axl">lap {n} · {k.toFixed(1)}</span>)}
        <span>{c.distanceKm.toFixed(1)} km</span>
      </div>
      <p class="sp-foot">{pins.length ? 'Orange pins: the plan\'s attacks. ' : ''}{canTest && c.climbs.length ? 'Test a climb: the planner opens with everyone flat out up it.' : !c.climbs.length ? 'No climbs on this course.' : ''}</p>
    </div>
  );
}

function Wdl({ label, win, draw, loss, side, colors }: { label: string; win: number; draw: number; loss: number; side: Side; colors: Record<Side, string> }) {
  return (
    <>
      <span>{label}</span>
      <div class="sp-stack" role="img" aria-label={`${label}: win ${pct(win)}, draw ${pct(draw)}, loss ${pct(loss)}`}>
        <i style={{ width: pct(win), background: colors[side] }} />
        <i class="sp-d" style={{ width: pct(draw) }} />
        <i style={{ width: pct(loss), background: colors[other(side)] }} />
      </div>
    </>
  );
}

export function PlanCard({ data: d, course, teams, colors, onOpen, why }: {
  data: PlanCardData | null;
  course: RaceCourse | null;
  teams: Record<Side, string>;
  colors: Record<Side, string>;
  onOpen(climb: number | null): void;
  why: string | null;
}) {
  const open = (label: string, pri = false, climb: number | null = null) => (
    <button class={`sp-open${pri ? ' pri' : ''}`} onClick={() => onOpen(climb)} disabled={!!why}>
      {label}
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
    </button>
  );
  if (!d) {
    return (
      <div class="panel sp-card" aria-label="Race plan">
        <div class="sp-hd"><span class="lbl sp-tx">Race plan</span>{why && <span class="sp-verdict sp-v-base">Not yet</span>}</div>
        <p class="sp-say">{why ?? 'Riding the race with no plan once the scouting is in…'}</p>
      </div>
    );
  }
  const side = d.side, r = d.r;
  const against = d.against && <p class="sp-say sm">Against {d.against}, as you expect them.</p>;
  const runBar = d.running && (
    <>
      <div class="sp-prog" role="progressbar" aria-label="Runs done" aria-valuemin={0} aria-valuemax={d.progress?.runs ?? 1} aria-valuenow={d.progress?.done ?? 0}>
        <i style={{ width: `${d.progress ? (d.progress.done / d.progress.runs) * 100 : 0}%` }} />
      </div>
      <span class="mono sp-progt">{d.progress ? `${d.progress.done.toLocaleString('en')} / ${d.progress.runs.toLocaleString('en')} runs` : 'starting'}{r ? ' · last result dimmed' : ''}</span>
    </>
  );
  if (d.failed) {
    return (
      <div class="panel sp-card" aria-label="Race plan">
        <div class="sp-hd"><span class="lbl sp-tx">Race plan</span><span class="sp-verdict sp-v-no">Failed</span></div>
        <p class="sp-say">The run failed: {d.failed}</p>
        {open('Open planner')}
      </div>
    );
  }
  if (!r) {
    return (
      <div class="panel sp-card" aria-label="Race plan">
        <div class="sp-hd"><span class="lbl sp-tx">Race plan</span><span class="lbl sp-run">Running</span></div>
        {runBar}
        <p class="sp-say">Riding the race with no plan: everyone as they have raced, their form on the day a little up or down.</p>
      </div>
    );
  }

  // Several plans with moves, all run: side by side.
  const done = d.plans.filter((p) => p.r);
  if (done.length >= 2) {
    const ps = done.slice(0, 3);
    const fails = (x: PlanResult) => (x.keyM !== null ? 1 - x.sticks : null);
    const best = ps.reduce((a, b) => (b.r!.win > a.r!.win ? b : a));
    const safe = ps.filter((p) => fails(p.r!) !== null).reduce<typeof ps[number] | null>((a, b) => (!a || fails(b.r!)! < fails(a.r!)! ? b : a), null);
    return (
      <div class="panel sp-card" aria-label="Plans against the baseline">
        <div class="sp-hd"><span class="lbl sp-tx">{ps.length} plans vs no plan</span>{d.running && <span class="lbl sp-run">Running</span>}</div>
        {runBar}
        <div class={`sp-cmp-t${d.running ? ' sp-dim' : ''}`} role="table" aria-label="The plans compared" style={{ '--n': ps.length }}>
          <div class="sp-cmp" role="row"><span role="columnheader" /><span role="columnheader" class="lbl" title="The race with no plan">Base</span>{ps.map((p) => <span key={p.key} role="columnheader" class="lbl" title={`${p.name}: ${p.title}`}>{p.key}</span>)}</div>
          <div class="sp-cmp" role="row"><span role="rowheader">Win chance</span><span role="cell">{pct(r.baseWin)}</span>{ps.map((p) => <span key={p.key} role="cell">{pct(p.r!.win)}</span>)}</div>
          <div class="sp-cmp" role="row"><span role="rowheader">Team points</span><span role="cell">{r.basePoints.toFixed(1)}</span>{ps.map((p) => <span key={p.key} role="cell" class={trend(p.r!.points - p.r!.basePoints)}>{p.r!.points.toFixed(1)}</span>)}</div>
          <div class="sp-cmp" role="row"><span role="rowheader" title="Share of runs the plan's first attack doesn't stay away to the line">Move fails</span><span role="cell">–</span>{ps.map((p) => <span key={p.key} role="cell">{fails(p.r!) !== null ? pct(fails(p.r!)!) : '–'}</span>)}</div>
        </div>
        <p class="sp-say sm">
          {ps.map((p) => <span key={p.key} class="sp-ptitle"><b>{p.key}</b> {p.title}</span>)}
        </p>
        <p class="sp-say sm">{safe && safe.key !== best.key ? <><b>{best.key}</b> wins more often; <b>{safe.key}</b> is the safer bet.</> : <><b>{best.key}</b> does best.</>}</p>
        {open('Open planner')}
      </div>
    );
  }

  const one = d.plans.find((p) => p.key === d.active && p.r) ?? done[0];
  // No plan yet (or limited data): the race as it goes, and a climb to test.
  if (!one) {
    const last = course && course.climbs.length ? course.climbs.length - 1 : -1;
    const cl = last >= 0 ? course!.climbs[last] : null;
    return (
      <div class="panel sp-card" aria-label="Race plan">
        <div class="sp-hd"><span class="lbl sp-tx">Race plan</span>{d.flat ? <span class="sp-verdict sp-v-no">Limited data</span> : <span class="sp-verdict sp-v-base">No plan</span>}{d.running && <span class="lbl sp-run">Running</span>}</div>
        {runBar}
        {against}
        <div class={d.running ? 'sp-dim' : ''}>
          <div class="sp-big"><span class="sp-hn">{pct(r.baseWin)}</span><span class="sp-k">{teams[side]} win, riding as they race</span></div>
          <div class="sp-wdl">
            <Wdl label={d.activeName} win={r.baseWin} draw={r.baseDraw} loss={r.baseLoss} side={side} colors={colors} />
            <Wdl label="No plan" win={r.baseWin} draw={r.baseDraw} loss={r.baseLoss} side={side} colors={colors} />
          </div>
          <p class="sp-say sm">{d.activeName}: no moves yet{d.onlyTests ? ' (a hard test isn\'t ridden in the runs: "flat out here, in the plan" under it races it)' : ''}, so the same {pct(r.baseWin)} as no plan.</p>
        </div>
        {d.flat ? (
          <>
            <p class="sp-say">No altitude profile for this route: the course is taken as flat. You can still plan team orders and the sprint; climbs can't be tested.</p>
            {open('Plan the sprint')}
          </>
        ) : cl ? (
          <>
            <p class="sp-say">Can a move change that? Test a climb in a few seconds.</p>
            {open(`Test climb ${last + 1}`, true, last)}
            <span class="sp-foot">Climb {last + 1}, km {cl.fromKm.toFixed(1)}: the last climb{course!.distanceKm - cl.toKm < 3 ? ', close to the line' : ' before the run-in'}. Or a TEST on any climb of the course.</span>
          </>
        ) : (
          <>
            <p class="sp-say">No climbs on this course: plan team orders and the sprint.</p>
            {open('Open planner', true)}
          </>
        )}
      </div>
    );
  }

  // One plan against the race with no plan.
  const x = one.r!, isActive = one.key === d.active;
  const dWin = x.win - x.baseWin, dPts = x.points - x.basePoints;
  const [vt, vc] = VERDICT[x.verdict];
  return (
    <div class="panel sp-card" aria-label={`${one.name} against the race with no plan`}>
      <div class="sp-hd"><span class="lbl sp-tx" title={`${one.name}: ${one.title}`}>{one.key} · {one.title}</span>{d.running ? <span class="lbl sp-run">Running</span> : <span class={`sp-verdict ${vc}`}>{vt}</span>}</div>
      {runBar}
      {against}
      <div class={d.running ? 'sp-dim' : ''}>
        <div class="sp-big"><span class="sp-hn">{pct(x.win)}</span><span class="sp-k">{teams[side]} win</span><span class={`mono sp-d ${trend(dWin, 0.005)}`}>{arrow(dWin)}{signed(dWin * 100, 0)}%</span></div>
        <div class="sp-wdl">
          <span class="sp-wdl-h">Share of runs {teams[side]} win · draw · {teams[other(side)]} win</span>
          <Wdl label="Plan" win={x.win} draw={x.draw} loss={x.loss} side={side} colors={colors} />
          <Wdl label="No plan" win={x.baseWin} draw={x.baseDraw} loss={x.baseLoss} side={side} colors={colors} />
        </div>
        <div class="sp-hrow">
          <span>Team <b class="mono">{x.points.toFixed(1)}</b> <span class={`mono ${trend(dPts)}`}>{signed(dPts)}</span></span>
          {x.focus && isActive && d.focus && <span>{d.focus} <b class="mono">{x.focus.points.toFixed(1)}</b> <span class={`mono ${trend(x.focus.points - x.focus.basePoints)}`}>{signed(x.focus.points - x.focus.basePoints)}</span></span>}
        </div>
        <p class="sp-say sm">Beats the race with no plan in <b class="mono">{pct(x.better)}</b> of runs{x.keyM !== null ? <>; the move sticks in <b class="mono">{pct(x.sticks)}</b></> : null}.{isActive && d.risk ? <> Risk: {d.risk}.</> : null}</p>
      </div>
      {open('Open planner')}
    </div>
  );
}

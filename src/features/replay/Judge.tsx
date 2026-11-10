import { useEffect, useState } from 'preact/hooks';
import type { Analysis } from '../../kernel/analysis';
import type { RaceData, Side } from '../../kernel/model/types';
import { behaviours } from '../../kernel/plan/behaviour';
import { RACE_SPREAD } from '../../kernel/plan/hardtest';
import type { PowerRace } from '../../kernel/zwiftpower/history';
import { AFTER_S, chanceOf, jobShare, livePlan, pairedOf, simOfRace, strideOf, type Chance, type Move } from '../../kernel/plan/live';
import * as fmt from '../../ui/kit/format';
import { scaledRuns } from '../../ui/kit/settings';
import { TEAM_COLOR } from '../../ui/kit/theme';
import { SimClient } from '../plan/simClient';

// Every attack of a race ridden, judged: the race as it stood is ridden on to the line many times
// (kernel/plan/live.ts) at points through the race, for the win-chance curve, and around each
// attack: the attacking team's chance just before it against just after (what it did), and the
// same moment ridden with the attack against without (what the model says it was worth).

/** Runs from every moment: enough for a few points of win chance, a few seconds in all. Scaled by the menu's setting. */
const RUNS = 200;
/** Points on the curve. */
const CURVE = 48;

interface Judged {
  curve: { t: number; home: Chance }[];
  moves: { move: Move; before: Chance; after: Chance; worth: ReturnType<typeof pairedOf> }[];
  runs: number;
  ms: number;
  kg: Map<number, number>;
}

/** Judged races, by event, runs and the riders' ZwiftPower races read, kept while the page is open: reopening the panel doesn't ride it all again. */
const kept = new Map<string, Judged>();

type Sort = 'time' | 'swing';

const pctText = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number, d = 1) => { const r = Number(v.toFixed(d)); return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${Math.abs(r).toFixed(d)}`; };
const tone = (v: number, eps: number) => (v > eps ? 'up' : v < -eps ? 'down' : 'flat');

export function JudgePanel({ race, analysis, zp, t, left, right, onPick, onClose }: {
  race: RaceData;
  analysis: Analysis;
  /** Each rider's ZwiftPower races, when read: their bests before the race day from those too. */
  zp?: Map<number, PowerRace[]>;
  /** The replay's second, for the cursor on the curve. */
  t: number;
  left: number;
  right: number;
  onPick(t: number, rider: number): void;
  onClose(): void;
}) {
  // The runs as the menu has them when the panel opens.
  const [runs] = useState(() => scaledRuns(RUNS));
  const key = `${race.eventId}|${runs}|${zp?.size ?? 0}`;
  const [judged, setJudged] = useState<Judged | null>(() => kept.get(key) ?? null);
  const [progress, setProgress] = useState<{ done: number; runs: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('time');
  const [hover, setHover] = useState<string | null>(null);

  // Rides again when the riders' ZwiftPower races arrive while the panel is open.
  useEffect(() => {
    const have = kept.get(key);
    setJudged(have ?? null);
    if (have) return;
    setFailed(null);
    const sim = simOfRace(race, zp);
    if (!sim) { setFailed('No course profile in this replay: nothing to ride on.'); return; }
    const lp = livePlan(race, analysis, sim.riders, sim.course.lengthM, CURVE, sim.course);
    const client = new SimClient();
    client.race(sim.course, sim.riders, behaviours(sim.riders, []));
    setProgress({ done: 0, runs: lp.jobs.length * runs });
    let live = true;
    client.live(lp.starts, lp.jobs, runs, RACE_SPREAD, 1, (done, of) => { if (live) setProgress({ done, runs: of }); })
      .then((d) => {
        if (!d || !live) return;
        const pts = d.result, S = strideOf(sim.riders.length), at = (job: number) => jobShare(lp, job, sim.course.lengthM);
        const j: Judged = {
          curve: lp.curve.map((c) => ({ t: c.t, home: chanceOf(pts, S, c.job, runs, 'home', -1, at(c.job)) })),
          moves: lp.moves.map((m) => {
            // The rider's own points, and their team's chance.
            const i = sim.riders.findIndex((r) => r.id === m.move.rider);
            return {
              move: m.move,
              before: chanceOf(pts, S, m.before, runs, m.move.side, i, at(m.before)),
              after: chanceOf(pts, S, m.after, runs, m.move.side, i, at(m.after)),
              worth: pairedOf(pts, S, m.forced, m.before, runs, m.move.side, i),
            };
          }),
          runs, ms: d.ms, kg: new Map(sim.riders.map((r) => [r.id, r.weightKg])),
        };
        kept.set(key, j);
        setJudged(j);
        setProgress(null);
      })
      .catch((e) => { if (live) { setFailed(e instanceof Error ? e.message : String(e)); setProgress(null); } });
    return () => { live = false; client.dispose(); };
  }, [key]);

  const riders = new Map(race.riders.map((r) => [r.id, r]));
  const name = (id: number) => riders.get(id)?.name ?? String(id);
  const teamName = (s: Side) => race.teams[s].name;
  const rows = judged ? [...judged.moves].sort((a, b) => (sort === 'time' ? a.move.t0 - b.move.t0 : Math.abs(b.after.own - b.before.own) - Math.abs(a.after.own - a.before.own))) : [];

  return (
    <section class="panel analysis judge" style={{ left: `${left}px`, right: `${right}px` }} aria-label="Moves judged">
      <div class="an-head">
        <span class="lbl" style={{ color: '#fff' }}>Moves judged</span>
        {judged && (
          <div class="seg" role="group" aria-label="Order of the moves">
            <button class={sort === 'time' ? 'on' : ''} aria-pressed={sort === 'time'} onClick={() => setSort('time')}>Race order</button>
            <button class={sort === 'swing' ? 'on' : ''} aria-pressed={sort === 'swing'} onClick={() => setSort('swing')}>Biggest swing</button>
          </div>
        )}
        <span class="mono jd-status" role="status">
          {progress ? `Riding on from ${Math.round(progress.runs / runs)} moments · ${Math.round((progress.done / progress.runs) * 100)}%` : judged ? `${judged.runs} runs from every moment` : ''}
        </span>
        <button class="btn" onClick={onClose} aria-label="Close" style={{ marginLeft: 'auto' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>

      {progress && <div class="jd-prog"><i style={{ width: `${(progress.done / progress.runs) * 100}%` }} /></div>}
      {failed && <p class="hint">Couldn't judge the race: {failed}</p>}
      {!judged && !failed && (
        <p class="hint">
          At points through the race, and just before and after every attack, the race as it stood (where everyone was, the groups, the W′ each had left from their power so far) is ridden on to the line {runs} times by the race planner's model.
        </p>
      )}

      {judged && (
        <>
          <Curve judged={judged} t={t} hover={hover} teams={{ home: teamName('home'), away: teamName('away') }} onPick={onPick} />
          <div class="an-scroll">
            <table class="an-table jd-table">
              <thead>
                <tr>
                  <th>Time</th><th>Rider</th><th>Move</th>
                  <th class="num" title={`The rider's team's chance to win, just before the move and ${AFTER_S} s after it ended`}><span class="jd-b">Team win</span><span class="jd-s">Win</span></th>
                  <th class="num" title={`The rider's own expected points: just before the move against ${AFTER_S} s after it`}>Pts</th>
                  <th class="num" title="The rider's own expected points, the same moment ridden with the move and without it (the rider racing as they do), on the same draws: what the move was worth to them in the model">Worth</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ move: m, before: b, after: a, worth: w }) => {
                  const kg = judged.kg.get(m.rider) ?? 75, dW = a.win - b.win, dP = a.own - b.own, dT = a.points - b.points;
                  return (
                    <tr key={m.id} tabIndex={0} onClick={() => onPick(m.t0, m.rider)} onKeyDown={(k) => { if (k.key === 'Enter') onPick(m.t0, m.rider); }}
                      onMouseEnter={() => setHover(m.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(m.id)} onBlur={() => setHover(null)}>
                      <td class="mono">{fmt.clock(m.t0)}</td>
                      <td><span class="an-who"><i style={{ background: TEAM_COLOR[m.side] }} />{name(m.rider)}</span></td>
                      <td>{m.kind === 'counter' ? 'Counter' : 'Attack'} <span class="mono jd-sub">{m.t1 - m.t0 + 1} s · {(m.power / kg).toFixed(1)} W/kg</span></td>
                      <td class="num mono"><span class="jd-b">{pctText(b.win)} → </span><b>{pctText(a.win)}</b> <span class={tone(dW, 0.02)}>{signed(dW * 100, 0)}</span></td>
                      <td class="num mono" title={`${name(m.rider)}: ${b.own.toFixed(1)} → ${a.own.toFixed(1)} points expected; the team ${b.points.toFixed(1)} → ${a.points.toFixed(1)} (${signed(dT)})`}><span class={tone(dP, 0.2)}>{signed(dP)}</span></td>
                      <td class="num mono" title={`With the move ${name(m.rider)} scores more in ${pctText(w.better)} of the same draws, less in ${pctText(w.worse)}, ${signed(w.dOwn, 2)} points on average; the team ${signed(w.dPoints, 2)}, its win chance ${signed(w.dWin * 100, 0)} points`}>
                        <span class={tone(w.dOwn, 0.2)}>{signed(w.dOwn)}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!rows.length && <p class="hint">No attacks found before the first rider reached the line.</p>}
          </div>
          <p class="hint jd-foot">
            Green and red: good or bad for the rider who made the move. <b>Team win</b>: their team's chance to win, and <b>pts</b>: the rider's own expected points, the race as it stood just before the move against {AFTER_S} s after it (what others did meanwhile counts too).
            {' '}<b>Worth</b>: the rider's points in the model's view, the same moment ridden with the move and without it, on the same draws: whether it was a good idea, however it went. Hover a number for the team's.
            {' '}Riders as they stood before the race, racing as the field typically does. A model: in a one-sided race the win chance sits near 0 or 100 %; the points still move.
          </p>
        </>
      )}
    </section>
  );
}

const W = 1000, H = 120;

function Curve({ judged, t, hover, teams, onPick }: { judged: Judged; t: number; hover: string | null; teams: Record<Side, string>; onPick(t: number, rider: number): void }) {
  const end = Math.max(1, ...judged.curve.map((c) => c.t), ...judged.moves.map((m) => m.move.t1)) * 1.02;
  const x = (s: number) => (s / end) * W;
  const y = (p: number) => 6 + (1 - p) * (H - 12);
  // One line: home's chance to win (a draw counted half); shaded from the even line in the colour of the team ahead.
  const share = (c: Chance) => c.win + c.draw / 2;
  const line = `M${judged.curve.map((c) => `${x(c.t).toFixed(1)} ${y(share(c.home)).toFixed(1)}`).join('L')}`;
  const last = judged.curve[judged.curve.length - 1], mid = y(0.5);
  const area = `${line}L${x(last.t).toFixed(1)} ${mid}L${x(judged.curve[0].t).toFixed(1)} ${mid}Z`;
  const [at, setAt] = useState<number | null>(null);
  const near = at === null ? null : judged.curve.reduce((a, c) => (Math.abs(c.t - at) < Math.abs(a.t - at) ? c : a));
  return (
    <div class="jd-curve">
      <div class="jd-axis-l mono"><span style={{ color: TEAM_COLOR.home }}>{teams.home} win</span><span>50%</span><span style={{ color: TEAM_COLOR.away }}>{teams.away} win</span></div>
      <div class="jd-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H} role="img" aria-label={`Win chance through the race: ${teams.home} ${pctText(judged.curve[0]?.home.win ?? 0)} at the start, ${pctText(judged.curve[judged.curve.length - 1]?.home.win ?? 0)} at the end`}
          onPointerMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); setAt(((e.clientX - r.left) / r.width) * end); }} onPointerLeave={() => setAt(null)}>
          <defs>
            <clipPath id="jd-up"><rect x="0" y="0" width={W} height={mid} /></clipPath>
            <clipPath id="jd-dn"><rect x="0" y={mid} width={W} height={H - mid} /></clipPath>
          </defs>
          <path d={area} fill={TEAM_COLOR.home} fill-opacity=".3" clip-path="url(#jd-up)" />
          <path d={area} fill={TEAM_COLOR.away} fill-opacity=".3" clip-path="url(#jd-dn)" />
          <line x1="0" x2={W} y1={y(0.5)} y2={y(0.5)} stroke="rgba(230,238,248,.25)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" />
          {judged.moves.map(({ move: m }) => (
            <rect key={m.id} x={x(m.t0)} y="0" width={Math.max(2, x(m.t1) - x(m.t0))} height={H} fill={TEAM_COLOR[m.side]} fill-opacity={hover === m.id ? 0.35 : 0.08} />
          ))}
          <path d={line} fill="none" stroke="#E6EEF8" stroke-width="1.6" vector-effect="non-scaling-stroke" />
          <line x1={x(t)} x2={x(t)} y1="0" y2={H} stroke="#fff" stroke-opacity=".7" vector-effect="non-scaling-stroke" />
          {near && <line x1={x(near.t)} x2={x(near.t)} y1="0" y2={H} stroke="#fff" stroke-opacity=".3" stroke-dasharray="2 3" vector-effect="non-scaling-stroke" />}
        </svg>
        <div class="jd-marks">
          {judged.moves.map(({ move: m }) => (
            <button key={m.id} class={`jd-mark${hover === m.id ? ' on' : ''}`} style={{ left: `${(x(m.t0) / W) * 100}%`, background: TEAM_COLOR[m.side] }}
              onClick={() => onPick(m.t0, m.rider)} aria-label={`${m.kind} at ${fmt.clock(m.t0)}`} title={`${m.kind === 'counter' ? 'Counter' : 'Attack'} at ${fmt.clock(m.t0)}`} />
          ))}
        </div>
        <div class="jd-read mono">
          {near
            ? <>{fmt.clock(near.t)} · <span style={{ color: TEAM_COLOR.home }}>{teams.home} {pctText(near.home.win)}</span> · draw {pctText(near.home.draw)} · <span style={{ color: TEAM_COLOR.away }}>{teams.away} {pctText(near.home.loss)}</span> · expected {near.home.points.toFixed(1)}–{near.home.them.toFixed(1)}</>
            : <>Chance to win from the race as it stood: up for {teams.home}, down for {teams.away} · bands: the attacks · white: the replay now</>}
        </div>
      </div>
    </div>
  );
}

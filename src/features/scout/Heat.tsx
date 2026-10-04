import { ACTING, REACTING, initiativeSentence, type Band, type Phase, type TeamHeat } from '../../kernel/scout/heat';
import { SMALL_SAMPLE } from '../../kernel/scout/aggregate';
import { CURVE_BINS } from '../../kernel/scout/digest';
import { Info, Warn } from '../../ui/kit/Info';

// The team's races at a glance, start to finish: does it act or react, and where? A bar coloured
// by initiative, the acting/reacting balance mirrored under it, the phases of the race, and the
// average HR (% of each race's average) and W′ balance with their range across riders.

const W = 1000;
const BAL_H = 70;
const PLOT_H = 130;
const ACT = '#F27B3A';
const REACT = '#5B8DEF';
const HR = '#FF8DA1';
const WBAL = '#7BE08F';
/** HR scale, % of race average: the plot's bottom and top. W′ gridlines 25 / 50 / 75 % then read 90 / 100 / 110 %. */
const HR_LO = 80, HR_HI = 120;
const BASE = [20, 28, 44];
/** Phases narrower than this many bins show only their percentage (the rest is in the tooltip). */
const NARROW_BINS = 6;

const INFO =
  'Every scouted race of this team\'s riders, start to finish by share of the distance (races differ in length). ' +
  'Acting: attacks (counter-attacks included) and sprint launches. Reacting: following an attack, closing a gap, hanging on to the pace, chasing after being dropped. ' +
  'The bar is orange where the team acts, blue where it reacts, brighter where it is busier; the balance underneath shows both, smoothed. ' +
  'Phases are the busy stretches (and long quiet ones), with their share of acting or reacting moves. ' +
  'HR: heart rate as % of the rider\'s average in that race, so 100 % is the race average (scale 80–120 %). ' +
  'W′: W′ balance (model), 100 % = fresh. Shaded: the range from the lowest to the highest rider.';

const x = (k: number) => ((k + 0.5) / CURVE_BINS) * W;
const pctLabel = (k: number) => `${Math.round((k / CURVE_BINS) * 100)}–${Math.round(((k + 1) / CURVE_BINS) * 100)} %`;
const y = (v: number, lo: number, hi: number) => PLOT_H - Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * PLOT_H;
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const blend = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/** Bar colour: blue to orange by the acting share, from the dark background by how busy. */
function barColor(act: number, react: number, peak: number): string {
  const busy = Math.max(0, Math.min(1, (act + react) / peak)) ** 0.8;
  const hue = act + react > 0 ? blend(rgb(REACT), rgb(ACT), act / (act + react)) : BASE;
  return `rgb(${blend(BASE, hue, busy).join(',')})`;
}

/** Path through values mapped from [lo, hi] to the plot height; gaps where there's no value. */
function line(values: (number | null)[], lo: number, hi: number): string {
  let d = '', pen = false;
  values.forEach((v, k) => {
    if (v === null) { pen = false; return; }
    d += `${pen ? 'L' : 'M'}${x(k).toFixed(1)},${y(v, lo, hi).toFixed(1)}`;
    pen = true;
  });
  return d;
}

/** Filled range between the band's lo and hi, one polygon per stretch where both exist. */
function area(b: Band, lo: number, hi: number): string[] {
  const out: string[] = [];
  let run: number[] = [];
  const pt = (k: number, v: number) => `${x(k).toFixed(1)},${y(v, lo, hi).toFixed(1)}`;
  const flush = () => {
    if (run.length > 1) out.push([...run.map((k) => pt(k, b.hi[k]!)), ...[...run].reverse().map((k) => pt(k, b.lo[k]!))].join(' '));
    run = [];
  };
  for (let k = 0; k < CURVE_BINS; k++) {
    if (b.lo[k] !== null && b.hi[k] !== null) run.push(k);
    else flush();
  }
  flush();
  return out;
}

/** Mirrored area: values up (sign 1) or down (-1) from the middle of the balance plot. */
function mirror(values: number[], peak: number, sign: 1 | -1): string {
  const mid = BAL_H / 2, h = mid - 2;
  const pts = values.map((v, k) => `${x(k).toFixed(1)},${(mid - sign * (v / peak) * h).toFixed(1)}`);
  return `0,${mid} ${pts.join(' ')} ${W},${mid}`;
}

const WHERE_LABEL = { early: 'Early', middle: 'Middle', late: 'Late', finale: 'Finale' } as const;

function phaseText(p: Phase): { label: string; cls: string; tip: string } {
  const range = `${Math.round((p.from / CURVE_BINS) * 100)}–${Math.round((p.to / CURVE_BINS) * 100)} % of the race`;
  const moves = p.acts + p.reacts;
  if (p.quiet || !moves) return { label: 'Quiet', cls: 'quiet', tip: `${range}: few moves` };
  const share = Math.round((Math.max(p.acts, p.reacts) / moves) * 100);
  const tip = `${range}: ${p.acts} acting, ${p.reacts} reacting moves`;
  if (p.acts === p.reacts) return { label: 'Even', cls: 'quiet', tip };
  return p.acts > p.reacts ? { label: `Acts ${share}%`, cls: 'act', tip } : { label: `Reacts ${share}%`, cls: 'react', tip };
}

function Phases({ phases }: { phases: Phase[] }) {
  return (
    <div class="heat-phases">
      {phases.map((p) => {
        const t = phaseText(p);
        const narrow = p.to - p.from < NARROW_BINS;
        return (
          <div key={p.from} class={'heat-phase ' + t.cls + (narrow ? ' narrow' : '')} style={{ left: `${(p.from / CURVE_BINS) * 100}%`, width: `${((p.to - p.from) / CURVE_BINS) * 100}%` }} title={t.tip}>
            <span class="mono dim">{WHERE_LABEL[p.where]}</span>
            <b class="mono">{narrow ? t.label.replace(/^\D+/, '') || t.label : t.label}</b>
          </div>
        );
      })}
    </div>
  );
}

/** Acting share of a team's moves, %, and the number of moves. */
function split(h: TeamHeat): { actPct: number; moves: number } {
  const total = (kinds: typeof ACTING) => kinds.reduce((s, m) => s + h.counts[m].reduce((a, b) => a + b, 0), 0);
  const acts = total(ACTING), moves = acts + total(REACTING);
  return { actPct: moves ? Math.round((acts / moves) * 100) : 0, moves };
}

export function HeatBar({ h, team }: { h: TeamHeat; team: string }) {
  if (!h.n) return null;
  const { actPct, moves } = split(h);
  const peak = Math.max(...h.heat, 1e-9);
  const balPeak = Math.max(...h.act, ...h.react, 1e-9);
  const cell = W / CURVE_BINS;
  const busy = h.phases.filter((p) => !p.quiet);

  return (
    <div class="panel heat">
      <div class="heat-head">
        <span class="heat-title">Initiative</span>
        <Info title="Initiative" text={INFO} />
        {h.n < SMALL_SAMPLE && <Warn title="Few races" text={`Based on ${h.n} rider-races.`} />}
        <span class="mono dim heat-n">
          Does {team} act or react? {moves} moves in {h.n} rider-races ({h.riders} rider{h.riders === 1 ? '' : 's'}), smoothed over distance
        </span>
        <span class="mono dim heat-legend">
          <span>reacting <span class="heat-ramp" /> acting</span>
          <span><span style={{ color: HR }}>━</span> avg HR % of race avg</span>
          <span><span style={{ color: WBAL }}>━</span> avg W′ left</span>
          <span><span class="heat-range" /> range across riders</span>
        </span>
      </div>

      <div class="heat-sum">
        {moves > 0 && (
          <span class="heat-split">
            <span class="heat-big" style={{ color: ACT }}>{actPct}%</span><span class="mono dim">acting</span>
            <span class="heat-big" style={{ color: REACT }}>{100 - actPct}%</span><span class="mono dim">reacting</span>
          </span>
        )}
        <span class="heat-sentence">{initiativeSentence(team, h.phases)}</span>
      </div>

      <div class="heat-grid">
        <div />
        <svg viewBox={`0 0 ${W} 20`} preserveAspectRatio="none" class="heat-bar" role="img" aria-label={`Initiative along the race: ${actPct} % of moves acting`}>
          {h.heat.map((_, k) => (
            <rect key={k} x={k * cell} y={0} width={cell + 0.5} height={20} fill={barColor(h.act[k], h.react[k], peak)}>
              <title>{`${pctLabel(k)} of the race: ${h.counts.attack[k]} attacks, ${h.counts.sprint[k]} sprints (acting); ${h.counts.follow[k]} follows, ${h.counts.close[k]} closes, ${h.counts.hold[k]} hanging on, ${h.counts.chase[k]} chases (reacting) in ${h.n} rider-races`}</title>
            </rect>
          ))}
        </svg>

        <div class="heat-side mono dim">Balance</div>
        <svg viewBox={`0 0 ${W} ${BAL_H}`} preserveAspectRatio="none" class="heat-bal" aria-hidden="true">
          <polygon points={mirror(h.act, balPeak, 1)} fill={ACT} fill-opacity="0.85" />
          <polygon points={mirror(h.react, balPeak, -1)} fill={REACT} fill-opacity="0.85" />
          <line x1={0} x2={W} y1={BAL_H / 2} y2={BAL_H / 2} stroke="#3A4A63" stroke-width="1" vector-effect="non-scaling-stroke" />
        </svg>

        <div />
        <Phases phases={h.phases} />

        <div class="heat-side mono dim">HR · W′</div>
        <div class="heat-plot-wrap">
          <svg viewBox={`0 0 ${W} ${PLOT_H}`} preserveAspectRatio="none" class="heat-plot" role="img" aria-label="Average heart rate as % of race average, and W′ balance, along the race, with the range across riders">
            {busy.map((p) => (
              <rect key={p.from} x={(p.from / CURVE_BINS) * W} width={((p.to - p.from) / CURVE_BINS) * W} y={0} height={PLOT_H}
                fill={p.acts >= p.reacts ? ACT : REACT} fill-opacity="0.07" />
            ))}
            {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={0} x2={W} y1={PLOT_H * (1 - f)} y2={PLOT_H * (1 - f)} stroke="#24405F" stroke-width="1" vector-effect="non-scaling-stroke" />)}
            {area(h.wbal, 0, 100).map((pts, i) => <polygon key={'w' + i} points={pts} fill={WBAL} fill-opacity="0.13" />)}
            {area(h.hr, HR_LO, HR_HI).map((pts, i) => <polygon key={'h' + i} points={pts} fill={HR} fill-opacity="0.12" />)}
            <path d={line(h.hr.mean, HR_LO, HR_HI)} fill="none" stroke={HR} stroke-width="2" vector-effect="non-scaling-stroke" />
            <path d={line(h.wbal.mean, 0, 100)} fill="none" stroke={WBAL} stroke-width="2" vector-effect="non-scaling-stroke" />
          </svg>
          {([[0.25, 75, 110], [0.5, 50, 100], [0.75, 25, 90]] as const).map(([top, w, hr]) => (
            <span key={top} class="heat-tick mono" style={{ top: `${top * 100}%` }}><span style={{ color: WBAL }}>{w}</span> <span style={{ color: HR }}>{hr}</span></span>
          ))}
        </div>

        <div />
        <div class="heat-axis mono dim"><span>start</span><span>25 %</span><span>50 %</span><span>75 %</span><span>finish</span></div>
      </div>
    </div>
  );
}

const NET_H = 64;

const COMPARE_INFO =
  'Every scouted race of each team\'s riders, start to finish by share of the distance (races differ in length). ' +
  'Acting: attacks (counter-attacks included) and sprint launches. Reacting: following an attack, closing a gap, hanging on to the pace, chasing after being dropped. ' +
  'Each team\'s bar is orange where it acts, blue where it reacts, brighter where it is busier. ' +
  'Net: acting minus reacting moves per rider-race, on one scale for both teams; above the line the team acts, below it reacts. ' +
  'Phases are each team\'s busy stretches (and long quiet ones), with their share of acting or reacting moves. ' +
  'HR: heart rate as % of the rider\'s average in that race (scale 80–120 %). W′: W′ balance (model), 100 % = fresh. Shaded: the range from the lowest to the highest rider.';

export interface HeatTeam { name: string; color: string; h: TeamHeat }

/** Two (or more) teams' initiative in one panel, on shared scales, so they compare at a glance. */
export function HeatCompare({ teams: all }: { teams: HeatTeam[] }) {
  const teams = all.filter((t) => t.h.n > 0);
  if (!teams.length) return null;
  const cell = W / CURVE_BINS;
  const peak = Math.max(...teams.flatMap((t) => t.h.heat), 1e-9);
  const nets = teams.map((t) => t.h.act.map((a, k) => a - t.h.react[k]));
  const netPeak = Math.max(...nets.flatMap((n) => n.map(Math.abs)), 1e-9);
  const ny = (v: number) => NET_H / 2 - (v / netPeak) * (NET_H / 2 - 3);
  const netLine = (n: number[]) => n.map((v, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${ny(v).toFixed(1)}`).join('');
  const moves = teams.reduce((s, t) => s + split(t.h).moves, 0);
  const n = teams.reduce((s, t) => s + t.h.n, 0);
  const label = (t: HeatTeam) => <div class="heat-side heat-team" style={{ color: t.color }} title={t.name}>{t.name}</div>;
  const plot = (aria: string, band: (h: TeamHeat) => Band, lo: number, hi: number, ticks: number[]) => (
    <div class="heat-plot-wrap">
      <svg viewBox={`0 0 ${W} ${PLOT_H}`} preserveAspectRatio="none" class="heat-plot short" role="img" aria-label={aria}>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={0} x2={W} y1={PLOT_H * (1 - f)} y2={PLOT_H * (1 - f)} stroke="#24405F" stroke-width="1" vector-effect="non-scaling-stroke" />)}
        {teams.map((t) => area(band(t.h), lo, hi).map((pts, i) => <polygon key={t.name + i} points={pts} fill={t.color} fill-opacity="0.1" />))}
        {teams.map((t) => <path key={t.name} d={line(band(t.h).mean, lo, hi)} fill="none" stroke={t.color} stroke-width="2" vector-effect="non-scaling-stroke" />)}
      </svg>
      {ticks.map((v, i) => <span key={v} class="heat-tick mono dim" style={{ top: `${(i + 1) * 25}%` }}>{v}</span>)}
    </div>
  );

  return (
    <div class="panel heat">
      <div class="heat-head">
        <span class="heat-title">Initiative</span>
        <Info title="Initiative" text={COMPARE_INFO} />
        <span class="mono dim heat-n">Who acts, who reacts? {moves} moves in {n} rider-races, smoothed over distance</span>
        <span class="mono dim heat-legend">
          <span>reacting <span class="heat-ramp" /> acting</span>
          {teams.map((t) => <span key={t.name}><span style={{ color: t.color }}>━</span> {t.name}</span>)}
          <span><span class="heat-range" /> range across riders</span>
        </span>
      </div>

      <div class="heat-sums">
        {teams.map((t) => {
          const { actPct, moves } = split(t.h);
          return [
            label(t),
            <div key={t.name} class="heat-sum">
              {moves > 0 && (
                <span class="heat-split">
                  <span class="heat-big" style={{ color: ACT }}>{actPct}%</span><span class="mono dim">acting</span>
                  <span class="heat-big" style={{ color: REACT }}>{100 - actPct}%</span><span class="mono dim">reacting</span>
                </span>
              )}
              <span class="heat-sentence">{initiativeSentence(t.name, t.h.phases)}</span>
              {t.h.n < SMALL_SAMPLE && <Warn title="Few races" text={`Based on ${t.h.n} rider-races.`} />}
            </div>,
          ];
        })}
      </div>

      <div class="heat-grid two">
        {teams.map((t) => [
          label(t),
          <svg key={t.name} viewBox={`0 0 ${W} 20`} preserveAspectRatio="none" class="heat-bar" role="img" aria-label={`${t.name}: ${split(t.h).actPct} % of moves acting`}>
            {t.h.heat.map((_, k) => (
              <rect key={k} x={k * cell} y={0} width={cell + 0.5} height={20} fill={barColor(t.h.act[k], t.h.react[k], peak)}>
                <title>{`${t.name}, ${pctLabel(k)} of the race: ${t.h.counts.attack[k]} attacks, ${t.h.counts.sprint[k]} sprints (acting); ${t.h.counts.follow[k]} follows, ${t.h.counts.close[k]} closes, ${t.h.counts.hold[k]} hanging on, ${t.h.counts.chase[k]} chases (reacting) in ${t.h.n} rider-races`}</title>
              </rect>
            ))}
          </svg>,
        ])}

        <div class="heat-side mono dim">Net</div>
        <svg viewBox={`0 0 ${W} ${NET_H}`} preserveAspectRatio="none" class="heat-bal" role="img" aria-label="Net initiative of each team: above the line acting, below reacting">
          <rect x={0} y={0} width={W} height={NET_H / 2} fill={ACT} fill-opacity="0.04" />
          <rect x={0} y={NET_H / 2} width={W} height={NET_H / 2} fill={REACT} fill-opacity="0.04" />
          <line x1={0} x2={W} y1={NET_H / 2} y2={NET_H / 2} stroke="#3A4A63" stroke-width="1" vector-effect="non-scaling-stroke" />
          {teams.map((t, i) => (
            <g key={t.name}>
              <path d={`M0,${NET_H / 2}${netLine(nets[i]).replace(/^M/, 'L')}L${W},${NET_H / 2}Z`} fill={t.color} fill-opacity="0.12" />
              <path d={netLine(nets[i])} fill="none" stroke={t.color} stroke-width="2" vector-effect="non-scaling-stroke" />
            </g>
          ))}
        </svg>

        {teams.map((t) => [label(t), <Phases key={t.name} phases={t.h.phases} />])}

        <div class="heat-side mono dim">HR</div>
        {plot('Average heart rate as % of race average, along the race, per team', (h) => h.hr, HR_LO, HR_HI, [110, 100, 90])}

        <div class="heat-side mono dim">W′ left</div>
        {plot('Average W′ balance along the race, per team', (h) => h.wbal, 0, 100, [75, 50, 25])}

        <div />
        <div class="heat-axis mono dim"><span>start</span><span>25 %</span><span>50 %</span><span>75 %</span><span>finish</span></div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Side } from '../../kernel/model/types';
import type { Behaviour } from '../../kernel/plan/behaviour';
import type { SimCourse } from '../../kernel/plan/course';
import type { Plan } from '../../kernel/plan/plan';
import { winShown } from '../../kernel/plan/options';
import { realChecks, type RealCheck } from '../../kernel/plan/realcheck';
import type { SimRider } from '../../kernel/plan/rider';
import { SEARCH_DEFAULTS, type Contender, type GenReport, type SearchConfig, type SearchResult, type Spot } from '../../kernel/plan/search';
import type { RaceCourse } from '../../kernel/scout/course';
import { altAt, moveText, pct, short, signed, type UiMove } from './planText';
import { SimClient } from './simClient';

// Find a plan: the genetic search (kernel/plan/search.ts) in a window of its own. The search runs in
// a worker of its own (with its helpers), so the planner's runs go on beside it; closing the window
// leaves it running, with its best plans glowing on the course profile. Graphs: how the best plan
// and the population improve generation by generation, where on the course it is trying attacks
// and how hard, and how fast it goes. At the end (time up, or Stop) the contenders are ridden again
// on fresh draws: their win chances with 95 % error bars, each a click away from being a plan.

export type SearchStatus = 'idle' | 'running' | 'stopping' | 'checking' | 'done' | 'failed';

/** One generation, kept for the graphs. */
interface GenSum {
  gen: number;
  ms: number;
  best: number;
  se: number;
  median: number;
  novelty: number;
  mutation: number;
  runs: number;
  plans: number;
  baseWin: number;
  /** The population's gains. */
  pop: number[];
}

/** An attack the population tries: where, how hard (share of CP; null: flat out), its plan's rank (0 best … 1 worst). */
interface Try { fromM: number; toM: number; cp: number | null; rank: number }

export interface SearchView {
  status: SearchStatus;
  cfg: SearchConfig | null;
  gens: GenSum[];
  last: GenReport | null;
  /** The attacks of the last few generations' populations, oldest first. */
  trail: Try[][];
  check: { done: number; of: number } | null;
  result: SearchResult | null;
  error: string | null;
  startedAt: number;
}

const IDLE: SearchView = { status: 'idle', cfg: null, gens: [], last: null, trail: [], check: null, result: null, error: null, startedAt: 0 };
/** Generations shown on the search map, fading. */
const TRAIL = 5;
/** Glowing attacks on the course profile while searching. */
const GHOSTS = 10;
const ATTACK_V = 11;

const attacksOf = (p: Plan, lineM: number, rank: number): Try[] => p.moves.flatMap((m) => (m.type === 'attack' && !m.rival
  ? [{ fromM: m.fromM, toM: Math.min(lineM, 'm' in m.until ? m.until.m : m.fromM + m.until.s * ATTACK_V), cp: 'cp' in m.intensity ? m.intensity.cp : 'flat' in m.intensity ? null : 1.5, rank }]
  : []));

/** The search's state and controls, kept by the planner (so it runs on with the window closed). */
export function useSearch(course: SimCourse, riders: SimRider[], bs: Behaviour[]) {
  const [view, setView] = useState<SearchView>(IDLE);
  // The settings, kept with the search: the window can close and open again.
  const [cfg, setCfg] = useState<Omit<SearchConfig, 'spread'>>(() => ({ ...SEARCH_DEFAULTS, riders: [] }));
  const client = useRef<SimClient | null>(null);
  const live = useRef(0);
  // A new race (riders, reactions): a search of the old one means nothing; give it up.
  useEffect(() => {
    if (client.current) { live.current++; client.current.dispose(); client.current = null; setView((v) => (v.status === 'running' || v.status === 'stopping' || v.status === 'checking' ? { ...IDLE, error: 'The race changed (riders or reactions): the search was stopped.', status: 'failed' } : v)); }
  }, [course, riders, bs]);
  useEffect(() => () => { client.current?.dispose(); }, []);

  const start = (plan: Plan, cfg: SearchConfig) => {
    const run = ++live.current;
    client.current?.dispose();
    const c = new SimClient();
    client.current = c;
    c.race(course, riders, bs);
    setView({ ...IDLE, status: 'running', cfg, startedAt: Date.now() });
    const L = course.lengthM;
    c.search(plan, cfg, (r) => {
      if (live.current !== run) return;
      setView((v) => ({
        ...v,
        last: r,
        gens: [...v.gens, { gen: r.gen, ms: r.ms, best: r.best.dWin, se: r.best.se, median: r.median, novelty: r.novelty, mutation: r.mutation, runs: r.runs, plans: r.plans, baseWin: r.baseWin, pop: r.pop.map((p) => p.dWin) }],
        trail: [...v.trail, r.pop.flatMap((p, i) => attacksOf(p.plan, L, i / Math.max(1, r.pop.length - 1)))].slice(-TRAIL),
      }));
    }, (done, of) => {
      if (live.current === run) setView((v) => ({ ...v, status: 'checking', check: { done, of } }));
    }).then((d) => {
      if (live.current !== run) return;
      setView((v) => (d ? { ...v, status: 'done', result: d.result, check: null } : { ...v, status: 'idle', check: null }));
      c.dispose();
      if (client.current === c) client.current = null;
    }, (e) => {
      if (live.current !== run) return;
      setView((v) => ({ ...v, status: 'failed', error: e instanceof Error ? e.message : String(e) }));
      c.dispose();
      if (client.current === c) client.current = null;
    });
  };
  /** Stop searching: the contenders so far are ridden again. */
  const stop = () => {
    if (!client.current || view.status !== 'running') return;
    client.current.stopSearch();
    setView((v) => ({ ...v, status: 'stopping' }));
  };
  /** Give up: no result. */
  const cancel = () => {
    live.current++;
    client.current?.dispose();
    client.current = null;
    setView((v) => ({ ...v, status: 'idle', check: null }));
  };
  const busy = view.status === 'running' || view.status === 'stopping' || view.status === 'checking';
  /** The population's best attacks, glowing on the course profile. */
  const ghosts = useMemo(() => {
    if (!busy || !view.last) return [];
    // One glow per stretch (the population's best plans share their attacks): they'd stack into a block.
    const seen = new Set<string>();
    return view.last.pop.slice(0, GHOSTS).flatMap((p, i) => attacksOf(p.plan, course.lengthM, i / GHOSTS)).filter((t) => {
      const k = `${Math.round(t.fromM / 200)}|${Math.round(t.toM / 200)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [busy, view.last, course]);
  return { view, start, stop, cancel, busy, ghosts, cfg, setCfg };
}

/** A plan in words: one line per move. */
export function planLines(p: Plan, name: (id: number) => string, c: RaceCourse): { title: string; sub: string; at: string }[] {
  return p.moves.filter((m) => !(m.type === 'attack' && m.rival)).map((m) => moveText({ ...m, id: 0 } as UiMove, name, c));
}

const mmss = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const pts = (x: number, d = 1) => `${signed(x * 100, d)} pts`;

export function SearchWindow({ s, side, team, teams, course, sim, plan, spread, name, onClose, onOpen }: {
  s: ReturnType<typeof useSearch>;
  side: Side;
  /** The team's riders (ids). */
  team: number[];
  teams: Record<Side, string>;
  course: RaceCourse;
  sim: SimCourse;
  /** The plan in the builder, as the sim takes it: where the search can start from, and the other team's tactics. */
  plan: Plan;
  spread: number;
  name(id: number): string;
  onClose(): void;
  /** Open a contender as a new plan. */
  onOpen(p: Plan, label: string): void;
}) {
  const { view } = s;
  const { cfg, setCfg } = s;
  const set = (patch: Partial<SearchConfig>) => setCfg((c) => ({ ...c, ...patch }));
  const own = plan.moves.some((m) => !(m.type === 'attack' && m.rival));
  const busy = s.busy;
  const riders = cfg.riders.length ? cfg.riders : team;
  // A clock while it runs.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!busy) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [busy]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [onClose]);

  const elapsed = busy ? Date.now() - view.startedAt : view.gens.at(-1)?.ms ?? 0;
  const limit = view.cfg?.minutes ?? null;
  const last = view.gens.at(-1);
  const runsPerS = last && last.ms > 0 ? last.runs / (last.ms / 1000) : 0;
  const statusText = view.status === 'running' ? `Searching · generation ${last?.gen ?? 0}` : view.status === 'stopping' ? 'Finishing the generation…' : view.status === 'checking' ? 'Riding the contenders again on fresh draws…' : view.status === 'done' ? 'Done' : view.status === 'failed' ? 'Failed' : 'Ready';

  return (
    <div class="pl-srch-back" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section class="pl-card pl-srch" role="dialog" aria-modal="true" aria-label="Find a plan">
        <header class="pl-srch-h">
          <div>
            <div class="lbl" style={{ color: 'var(--pl-B)' }}>Find a plan</div>
            <h2 class="pl-h2">{teams[side]}: the best plans for the win</h2>
          </div>
          <span class={`pl-srch-st mono${busy ? ' on' : ''}`} role="status"><i />{statusText}{busy && <> · {mmss(elapsed)}{limit !== null ? ` / ${limit}:00` : ''}</>}</span>
          <button class="btn" onClick={onClose} title={busy ? 'Close: the search keeps running, its best plans glowing on the course (Esc)' : 'Close (Esc)'}>{busy ? 'Hide' : 'Close'}</button>
        </header>

        <div class="pl-srch-body">
          <aside class="pl-srch-set" aria-label="Settings">
            <Slider label="Spread" hint="Plans kept from one generation to the next. More: a wider search, slower generations." min={8} max={64} step={4} v={cfg.population} on={(v) => set({ population: v })} dis={busy} />
            <Slider label="Depth" hint="Runs a new plan is first ridden: more, a surer score for each, fewer plans tried." min={20} max={300} step={10} v={cfg.depth} on={(v) => set({ depth: v })} dis={busy} show={(v) => `${v} runs`} />
            <Slider label="Rungs" hint="The best half gets twice the runs, the best quarter four times …: this many steps." min={1} max={4} step={1} v={cfg.rungs} on={(v) => set({ rungs: v })} dis={busy} show={(v) => `${v} (to ${cfg.depth * 2 ** (v - 1)} runs)`} />
            <Slider label="Attacks per plan" hint="The most attacks of your own a plan may have." min={0} max={4} step={1} v={cfg.maxAttacks} on={(v) => set({ maxAttacks: v })} dis={busy} show={(v) => (v ? `up to ${v}` : 'none')} />
            <Slider label="Mutation" hint="How much a child differs from its parents: about this many changes. It goes up by itself when the search stops finding new kinds of plan." min={0.5} max={4} step={0.25} v={cfg.mutation} on={(v) => set({ mutation: v })} dis={busy} show={(v) => v.toFixed(2)} />
            <div class="pl-field">
              <span class="lbl">Moves it may use</span>
              <div class="pl-frow">
                <button class="pl-chip" aria-pressed={cfg.maxAttacks > 0} disabled={busy} onClick={() => set({ maxAttacks: cfg.maxAttacks ? 0 : 2 })}>Attacks</button>
                <button class="pl-chip" aria-pressed={cfg.orders} disabled={busy} onClick={() => set({ orders: !cfg.orders })}>Team orders</button>
                <button class="pl-chip" aria-pressed={cfg.sprint} disabled={busy} onClick={() => set({ sprint: !cfg.sprint })} title="Off by default: in real ladder races, launching earlier or later or a lead-out made no difference to places, and the sim's sprint doesn't use them either">Sprint plan</button>
              </div>
            </div>
            <div class="pl-field">
              <span class="lbl">Riders it may use</span>
              <div class="pl-frow">
                {team.map((id) => (
                  <button key={id} class="pl-chip" aria-pressed={riders.includes(id)} disabled={busy}
                    onClick={() => { const on = riders.includes(id) ? riders.filter((x) => x !== id) : [...riders, id]; set({ riders: on.length === team.length ? [] : on.length ? on : riders }); }}>{short(name(id))}</button>
                ))}
              </div>
            </div>
            <div class="pl-field">
              <span class="lbl">Start from</span>
              <div class="pl-seg" role="group" aria-label="Start from">
                <button aria-pressed={cfg.fromCurrent && own} disabled={busy || !own} onClick={() => set({ fromCurrent: true })} title={own ? 'A quarter of the first plans are the builder\'s plan and variations of it; the rest at random' : 'The builder\'s plan has no moves yet'}>This plan + fresh</button>
                <button aria-pressed={!cfg.fromCurrent || !own} disabled={busy} onClick={() => set({ fromCurrent: false })}>Fresh only</button>
              </div>
            </div>
            <div class="pl-field">
              <span class="lbl">Run for</span>
              <div class="pl-seg" role="group" aria-label="Run for">
                {([1, 3, 5, 10, null] as (number | null)[]).map((m) => (
                  <button key={String(m)} aria-pressed={cfg.minutes === m} disabled={busy} onClick={() => set({ minutes: m })}>{m === null ? 'Until stopped' : `${m} min`}</button>
                ))}
              </div>
            </div>
            <Slider label="Contenders" hint="Different kinds of plan ridden again at the end." min={3} max={10} step={1} v={cfg.contenders} on={(v) => set({ contenders: v })} dis={busy} />
            <Slider label="Check runs" hint="Runs each contender is ridden again on fresh draws: more, tighter error bars." min={500} max={5000} step={250} v={cfg.checkRuns} on={(v) => set({ checkRuns: v })} dis={busy} show={(v) => v.toLocaleString('en')} />
            <div class="pl-srch-go">
              {!busy && <button class="btn primary" onClick={() => s.start(plan, { ...cfg, fromCurrent: cfg.fromCurrent && own, spread })}>{view.status === 'done' || view.gens.length ? 'Search again' : 'Start'}</button>}
              {view.status === 'running' && <button class="btn primary" onClick={s.stop} title="Stop searching and ride the contenders found so far again">Stop and check</button>}
              {busy && <button class="btn" onClick={s.cancel} title="Give up, with no result">Cancel</button>}
            </div>
            <p class="pl-note">The other team's tactics in this plan ({plan.moves.some((m) => m.type === 'attack' && m.rival) ? 'set' : 'none: as they usually race'}) are part of the race every plan is ridden in. Form on the day ± {Math.round(spread * 100)} %.</p>
          </aside>

          <div class="pl-srch-main">
            {view.error && <div class="pl-banner" role="alert"><span>{view.error}</span></div>}
            {!view.gens.length && !busy && !view.error && (
              <div class="pl-srch-empty">
                <p>Plans breed here: two plans make a child (the first's moves before a point of the course, the second's after it), changed a little; the ones that win more often stay. Every plan is ridden on the same draws as the race with no plan, so their gains compare on the same luck.</p>
                <p class="pl-note">A plan found is the sim's answer to the race as it models it: rivals answering moves, groups coming back together and what an attack costs the attacker as in real races (fitted to them), no more. Read the contenders' error bars, then try them in the builder.</p>
              </div>
            )}
            {(view.gens.length > 0 || busy) && (
              <>
                <div class="pl-srch-stats">
                  <Stat k="Best gain" v={last ? pts(last.best) : '…'} sub={last ? `± ${(1.96 * last.se * 100).toFixed(1)} on ${view.last?.best.n ?? 0} runs` : ''} hi />
                  <Stat k="Win chance" v={last ? `${pct(winShown(last.baseWin))} → ${pct(winShown(last.baseWin + last.best))}` : '…'} sub="no plan → best so far" />
                  <Stat k="Plans tried" v={last ? last.plans.toLocaleString('en') : '0'} sub={`generation ${last?.gen ?? 0}`} />
                  <Stat k="Runs ridden" v={last ? last.runs.toLocaleString('en') : '0'} sub={runsPerS ? `${Math.round(runsPerS).toLocaleString('en')} / s` : ''} />
                  <Stat k="New kinds" v={last ? pct(last.novelty) : '–'} sub={last ? `mutation ${last.mutation.toFixed(2)}` : ''} />
                </div>
                <div class="pl-srch-graphs">
                  <figure class="pl-srch-fig"><figcaption class="lbl">Win chance against no plan, by generation</figcaption><Convergence gens={view.gens} /></figure>
                  <figure class="pl-srch-fig"><figcaption class="lbl">Where it tries attacks, and how hard</figcaption><SearchMap course={course} sim={sim} trail={view.trail} busy={busy} /></figure>
                </div>
              </>
            )}
            {view.status === 'checking' && view.check && (
              <div class="pl-run" role="status"><span class="lbl pl-hi">Checking</span><div class="pl-prog"><i style={{ width: `${(view.check.done / view.check.of) * 100}%` }} /></div><span class="mono pl-progt">{view.check.done.toLocaleString('en')} / {view.check.of.toLocaleString('en')} runs</span></div>
            )}
            {view.result
              ? <Contenders r={view.result} name={name} course={course} sim={sim} onOpen={onOpen} />
              : view.last && view.last.leaders.length > 0 && <Leaders spots={view.last.leaders} baseWin={view.last.baseWin} name={name} course={course} />}
          </div>
        </div>
      </section>
    </div>
  );
}

function Slider({ label, hint, min, max, step, v, on, dis, show }: { label: string; hint: string; min: number; max: number; step: number; v: number; on(v: number): void; dis: boolean; show?(v: number): string }) {
  const id = `pl-s-${label.replace(/\W/g, '')}`;
  return (
    <div class="pl-field" title={hint}>
      <div class="pl-frow" style={{ justifyContent: 'space-between' }}><label class="lbl" for={id}>{label}</label><span class="mono pl-hi">{show ? show(v) : v}</span></div>
      <input id={id} type="range" min={min} max={max} step={step} value={v} disabled={dis} onInput={(e) => on(Number((e.currentTarget as HTMLInputElement).value))} />
    </div>
  );
}

function Stat({ k, v, sub, hi }: { k: string; v: string; sub: string; hi?: boolean }) {
  return <div class={`pl-srch-stat${hi ? ' hi' : ''}`}><span class="lbl">{k}</span><b class="mono">{v}</b><small class="mono">{sub}</small></div>;
}

const CW = 560, CH = 210, PADL = 44, PADR = 12, PADT = 12, PADB = 26;

/** The best plan's gain with its 95 % band, the population's median, every plan as a dot. */
function Convergence({ gens }: { gens: GenSum[] }) {
  if (!gens.length) return <svg viewBox={`0 0 ${CW} ${CH}`} class="pl-srch-svg" aria-hidden="true" />;
  const all = gens.flatMap((g) => [...g.pop, g.best + 1.96 * g.se, g.best - 1.96 * g.se]);
  const lo = Math.min(0, ...all), hi = Math.max(0.02, ...all), n = Math.max(1, gens.at(-1)!.gen);
  const x = (g: number) => PADL + (g / n) * (CW - PADL - PADR), y = (v: number) => PADT + (1 - (v - lo) / (hi - lo)) * (CH - PADT - PADB);
  const step = (hi - lo) * 100 > 20 ? 5 : (hi - lo) * 100 > 8 ? 2 : 1;
  const ticks: number[] = [];
  for (let t = Math.ceil((lo * 100) / step) * step; t <= hi * 100; t += step) ticks.push(t);
  const line = (f: (g: GenSum) => number) => gens.map((g, i) => `${i ? 'L' : 'M'}${x(g.gen).toFixed(1)},${y(f(g)).toFixed(1)}`).join('');
  const band = `${gens.map((g, i) => `${i ? 'L' : 'M'}${x(g.gen).toFixed(1)},${y(g.best + 1.96 * g.se).toFixed(1)}`).join('')}${[...gens].reverse().map((g) => `L${x(g.gen).toFixed(1)},${y(g.best - 1.96 * g.se).toFixed(1)}`).join('')}Z`;
  return (
    <svg viewBox={`0 0 ${CW} ${CH}`} class="pl-srch-svg" role="img" aria-label={`Best gain ${pts(gens.at(-1)!.best)} after ${gens.length} generations`}>
      {ticks.map((t) => <g key={t}><line x1={PADL} x2={CW - PADR} y1={y(t / 100)} y2={y(t / 100)} class={t === 0 ? 'pl-srch-zero' : 'pl-grid'} /><text x={PADL - 6} y={y(t / 100) + 4} class="pl-srch-ax" text-anchor="end">{t > 0 ? '+' : ''}{t}</text></g>)}
      {gens.flatMap((g) => g.pop.map((v, i) => <circle key={`${g.gen}-${i}`} cx={x(g.gen) + ((i % 7) - 3) * 0.9} cy={y(v)} r={1.8} class="pl-srch-dot" />))}
      <path d={band} class="pl-srch-band" />
      <path d={line((g) => g.median)} class="pl-srch-med" />
      <path d={line((g) => g.best)} class="pl-srch-best" />
      <circle cx={x(gens.at(-1)!.gen)} cy={y(gens.at(-1)!.best)} r={4} class="pl-srch-head" />
      <text x={PADL} y={CH - 6} class="pl-srch-ax">gen 0</text>
      <text x={CW - PADR} y={CH - 6} class="pl-srch-ax" text-anchor="end">gen {n}</text>
      <text x={CW / 2} y={CH - 6} class="pl-srch-ax" text-anchor="middle">— best · · median · dots: every plan · band: 95 %</text>
    </svg>
  );
}

const MW = 560, MH = 210, MB = 22, ML = 50, CP_LO = 1, CP_HI = 2.4;

/** The population's attacks on the course: km across, how hard up (flat out at the top), the best plans brightest; older generations fade. */
function SearchMap({ course, sim, trail, busy }: { course: RaceCourse; sim: SimCourse; trail: Try[][]; busy: boolean }) {
  const L = sim.lengthM;
  const x = (m: number) => ML + (m / L) * (MW - ML - 6);
  const top = 18, y = (cp: number | null) => (cp === null ? top / 2 : top + (1 - (Math.min(CP_HI, Math.max(CP_LO, cp)) - CP_LO) / (CP_HI - CP_LO)) * (MH - MB - top - 4));
  const alts = course.km.length ? course.alt : [0];
  const aLo = Math.min(...alts), aHi = Math.max(aLo + 1, ...alts);
  const prof = Array.from({ length: 121 }, (_, i) => { const k = (i / 120) * course.distanceKm; return `${i ? 'L' : 'M'}${x(k * 1000).toFixed(1)},${(MH - MB - ((altAt(course, k) - aLo) / (aHi - aLo)) * (MH - MB - top) * 0.6).toFixed(1)}`; }).join('');
  return (
    <svg viewBox={`0 0 ${MW} ${MH}`} class="pl-srch-svg" role="img" aria-label="Attacks the search is trying, along the course">
      {(sim.climbs ?? []).map((c) => <rect key={c.fromM} x={x(c.fromM)} y={0} width={Math.max(2, x(c.toM) - x(c.fromM))} height={MH - MB} class="pl-kom" />)}
      <path d={`${prof}L${x(L)},${MH - MB}L${ML},${MH - MB}Z`} class="pl-srch-prof" />
      <line x1={ML} x2={MW} y1={top} y2={top} class="pl-grid" />
      <text x={ML - 4} y={top - 5} class="pl-srch-ax" text-anchor="end">flat out</text>
      {[1, 1.4, 1.8, 2.2].map((c) => <g key={c}><line x1={ML} x2={MW} y1={y(c)} y2={y(c)} class="pl-grid" /><text x={ML - 4} y={y(c) + 3} class="pl-srch-ax" text-anchor="end">{Math.round(c * 100)}%</text></g>)}
      {trail.map((gen, gi) => gen.map((t, i) => {
        const age = trail.length - 1 - gi, o = (1 - t.rank * 0.75) * (age ? 0.5 / age : 1);
        return (
          <g key={`${gi}-${i}`} opacity={o.toFixed(2)}>
            {!age && <line x1={x(t.fromM)} x2={x(t.toM)} y1={y(t.cp)} y2={y(t.cp)} class="pl-srch-span" />}
            <circle cx={x(t.fromM)} cy={y(t.cp)} r={age ? 2 : 3.2} class={t.rank < 0.25 && !age ? 'pl-srch-top' : 'pl-srch-try'} />
          </g>
        );
      }))}
      {busy && <rect x={ML} y={0} width={3} height={MH - MB} class="pl-srch-scan" />}
      {Array.from({ length: Math.floor(course.distanceKm / 5) + 1 }, (_, k) => k * 5).map((k) => <text key={k} x={Math.min(MW - 24, x(k * 1000))} y={MH - 6} class="pl-srch-ax">{k} km</text>)}
    </svg>
  );
}

function PlanText({ p, name, course }: { p: Plan; name(id: number): string; course: RaceCourse }) {
  const lines = planLines(p, name, course);
  if (!lines.length) return <span class="pl-note">No moves: race as usual</span>;
  return <ul class="pl-srch-moves">{lines.map((l, i) => <li key={i}><b>{l.title}</b> <span class="pl-note">{l.at} · {l.sub}</span></li>)}</ul>;
}

/** While searching: the best so far, one of each kind, on the runs they were picked on. */
function Leaders({ spots, baseWin, name, course }: { spots: Spot[]; baseWin: number; name(id: number): string; course: RaceCourse }) {
  return (
    <section class="pl-srch-res" aria-label="Leading plans so far">
      <h3 class="lbl">Leading so far <span class="pl-note">(provisional: scored on the runs they were picked on; checked on fresh draws at the end)</span></h3>
      {spots.slice(0, 5).map((p, i) => (
        <div key={p.id} class="pl-srch-row lead">
          <span class="pl-srch-rk mono">{i + 1}</span>
          <div class="pl-srch-txt"><PlanText p={p.plan} name={name} course={course} /></div>
          <div class="pl-srch-num mono"><b>{pct(winShown(baseWin + p.dWin))}</b><small>{pts(p.dWin)} ± {(1.96 * p.se * 100).toFixed(1)} · {p.n} runs</small></div>
        </div>
      ))}
    </section>
  );
}

const VERDICT: Record<RealCheck['verdict'], string> = { yes: 'held up', partly: 'partly', untested: 'untested', no: 'no effect' };

/** How the plan's kinds of move held up in real races (realcheck.ts), one flag each. */
function RealFlags({ checks }: { checks: RealCheck[] }) {
  if (!checks.length) return null;
  return (
    <div class="pl-real">
      <span class="pl-note">In real races:</span>
      {checks.map((c) => (
        <span key={c.kind} class={`pl-flag ${c.verdict}`} title={c.predicted === undefined ? `${c.label}: ${c.note} (${c.moves.toLocaleString('en')} sprints in ${c.races.toLocaleString('en')} races).` : `${c.label}: the sim predicted ${signed(c.predicted, 1)} points for real moves like this it said gain, they earned ${signed(c.real!, 1)} (95 % from ${signed(c.realLo!, 1)} to ${signed(c.realHi!, 1)}; ${c.moves.toLocaleString('en')} moves in ${c.races.toLocaleString('en')} races): ${c.note}.`}>
          {c.short} · {VERDICT[c.verdict]}
        </span>
      ))}
    </div>
  );
}

/** The contenders, ridden again on fresh draws: win chance with its 95 % bar against no plan's, the gain with its bar. */
function Contenders({ r, name, course, sim, onOpen }: { r: SearchResult; name(id: number): string; course: RaceCourse; sim: SimCourse; onOpen(p: Plan, label: string): void }) {
  const [opened, setOpened] = useState<number[]>([]);
  // Levels as shown (winShown, TASK-48): the bars and numbers; the gains stay as counted on the paired runs.
  const hi = Math.min(1, winShown(Math.min(1, Math.max(r.baseWin, ...r.contenders.map((c) => c.win + 1.96 * c.winSe)))) + 0.05);
  const lo = Math.max(0, winShown(Math.max(0, Math.min(r.baseWin, ...r.contenders.map((c) => c.win - 1.96 * c.winSe)))) - 0.05);
  const at = (v: number) => `${((winShown(Math.min(1, Math.max(0, v))) - lo) / Math.max(0.01, hi - lo)) * 100}%`;
  return (
    <section class="pl-srch-res" aria-label="Contenders">
      <h3 class="lbl">The contenders <span class="pl-note">· ridden again {r.contenders[0]?.runs.toLocaleString('en') ?? 0} times each on fresh draws · {r.gens + 1} generations, {r.plans.toLocaleString('en')} plans, {r.runs.toLocaleString('en')} runs in {mmss(r.ms)}</span></h3>
      {!r.contenders.length && <p class="pl-note">No plan with moves to check: try more time, or let it use more moves.</p>}
      {r.contenders.map((c: Contender, i) => {
        const sure = c.dWin - 1.96 * c.dWinSe > 0, worse = c.dWin + 1.96 * c.dWinSe < 0;
        return (
          <div key={i} class="pl-srch-row">
            <span class="pl-srch-rk mono">{i + 1}</span>
            <div class="pl-srch-txt">
              {c.current && <span class="pl-flag">The builder's plan</span>}
              <PlanText p={c.plan} name={name} course={course} />
              <RealFlags checks={realChecks(c.plan, sim)} />
            </div>
            <div class="pl-srch-bar" title={`Win chance ${pct(winShown(c.win))}, 95 % from ${pct(winShown(Math.max(0, c.win - 1.96 * c.winSe)))} to ${pct(winShown(Math.min(1, c.win + 1.96 * c.winSe)))}; no plan ${pct(winShown(r.baseWin))}`}>
              <i class="base" style={{ left: at(r.baseWin) }} />
              <i class="fill" style={{ left: at(Math.min(r.baseWin, c.win)), width: `calc(${at(Math.max(r.baseWin, c.win))} - ${at(Math.min(r.baseWin, c.win))})` }} data-down={c.win < r.baseWin} />
              <i class="ci" style={{ left: at(c.win - 1.96 * c.winSe), width: `calc(${at(c.win + 1.96 * c.winSe)} - ${at(c.win - 1.96 * c.winSe)})` }} />
              <i class="pt" style={{ left: at(c.win) }} />
            </div>
            <div class="pl-srch-num mono">
              <b>{pct(winShown(c.win))}</b>
              <small class={sure ? 'up' : worse ? 'down' : 'flat'}>{pts(c.dWin)} ± {(1.96 * c.dWinSe * 100).toFixed(1)}</small>
              <small title="Its gain in the search, on the runs it was picked on">search {pts(c.searchDWin, 0)}</small>
            </div>
            <button class="btn sm" disabled={opened.includes(i)} onClick={() => { onOpen(c.plan, `Found ${i + 1}`); setOpened([...opened, i]); }}>{opened.includes(i) ? 'Opened' : 'Open as plan'}</button>
          </div>
        );
      })}
      <p class="pl-note">Bars: win chance with its 95 % range; the line is no plan's ({pct(winShown(r.baseWin))}). Green: a gain clear of the noise. A plan's gain in the search is usually a little higher than on fresh draws: it was picked for luck as well as for being good.</p>
      <p class="pl-note">Real-race check, by kind of move: real moves in 2,437 ladder races, ridden in the sim from the second they started, with and without them. Where the sim said they gain, did they gain in the real race? Yes: about as much as the sim said; partly: less, or too few to tell; untested: the sim predicts almost nothing for real moves of the kind, so the real races can't back what a plan finds there. Sprint plans: in real races neither the launch nor a lead-out changed places (no effect). Orders aren't checked.</p>
    </section>
  );
}

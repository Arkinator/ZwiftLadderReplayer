import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LineupRider } from '../../kernel/model/lineup';
import type { RiderProfile, Side } from '../../kernel/model/types';
import { valueAt } from '../../kernel/ladder/profile';
import { behaviours, GUESS_RACES, type Reaction } from '../../kernel/plan/behaviour';
import type { RaceDigest } from '../../kernel/scout/digest';
import { simCourse } from '../../kernel/plan/course';
import { forecast } from '../../kernel/scout/forecast';
import { AFTER_M, GROUP_GAP_S, RACE_SPREAD, hardTest, type HardTest, type Sizes } from '../../kernel/plan/hardtest';
import { ownMoves, type PlanResult } from '../../kernel/plan/plan';
import type { Typical } from '../../kernel/plan/baseline';
import { replayPage, watchRun } from '../../kernel/plan/watch';
import { handOverTo } from '../../shell/start';
import { simRider, type SimRider } from '../../kernel/plan/rider';
import type { RaceCourse } from '../../kernel/scout/course';
import type { PowerRace } from '../../kernel/zwiftpower/history';
import { Logo } from '../../ui/kit/Chrome';
import { tipHandlers } from '../../ui/kit/Info';
import { scaledRuns, useSettings } from '../../ui/kit/settings';
import { Builder } from './Builder';
import { climbPick, CoursePanel, finishPick, type Mode } from './Course';
import { Fails, Groups, Headline, Rivals, typicalText, type GroupsAfter } from './Results';
import { Riders } from './Riders';
import { altAt, bunchPace, chasersOf, climbAt, climbsText, clock, failText, inOrder, km, moveText, newMove, teamFlatOut, ordersOf, other, pct, short, signed, toPlan, trend, type Pick, type UiMove, type UiPlan } from './planText';
import { SimClient } from './simClient';
import { SearchWindow, useSearch } from './Search';
import type { Plan } from '../../kernel/plan/plan';

// The race planner, opened from a fixture's scouting. A plan is a few moves for one team (attacks,
// team orders, a sprint plan); each is ridden many times against the race with no plan on the same
// draws (kernel/plan/plan.ts), in a worker. The page: the plans, the course with the moves on it and
// the groups through the race, the builder, the plan against the baseline (verdict, groups after
// the move, why it fails, the rivals), every rider's places and reserve. The hard test (everyone
// flat out up a climb) is a move of its own, outside the plan's runs.

/** Runs per plan, each paired with a baseline run: 1,000 take a second or two in the worker. Scaled by the menu's setting. */
export const UI_RUNS = 1000;
/** A pause after an edit before the plan is run again: sliders and typing settle first. */
const SETTLE_MS = 250;

const PLAN_KEYS = 'ABCDEFGH';

/** No altitude profile: the course as flat, at its distance. */
export function flatCourse(distanceKm: number): RaceCourse {
  return { km: [0, distanceKm], alt: [0, 0], distanceKm, climbM: 0, leadInKm: 0, lapKm: 0, laps: 1, partialKm: 0, climbs: [], steepest: null };
}

/** What the scouting page's plan card shows: the plans with moves and their last results, the run under way. */
export interface PlanCardData {
  side: Side;
  flat: boolean;
  /** The active plan's results; the baseline numbers are the same in every plan's. */
  r: PlanResult | null;
  active: string;
  /** The other team's tactics the active plan expects (its baseline rides them), in words; null: as they usually race. */
  against: string | null;
  /** The active plan's name, and whether it has hard tests and nothing the runs ride. */
  activeName: string;
  onlyTests: boolean;
  /** The plans with moves: a title from the first, their last result (null: not run yet). */
  plans: { key: string; name: string; title: string; r: PlanResult | null }[];
  progress: { done: number; runs: number } | null;
  running: boolean;
  failed: string | null;
  /** The active plan's focus rider, and its main risk. */
  focus: string | null;
  risk: string | null;
  /** The active plan's attacks, where they go (m), for pins on the profile. */
  pins: number[];
}

/** Opening the planner from the scouting page: on a climb (a hard test there), or as it was. */
export interface PlanGo { n: number; climb: number | null }

export function Planner({ course: course0, distanceKm, riders, profiles, zp, digests, mine, before, teams, onBack, shown: visible = true, go, onCard, race: about }: {
  /** The route's profile; null: none, the course is taken as flat at `distanceKm`. */
  course: RaceCourse | null;
  distanceKm: number;
  /** The racing riders, with their power bests; their profiles, for those without. */
  riders: LineupRider[];
  profiles: Map<number, RiderProfile>;
  /** Their ZwiftPower races, where had (the sprint model's bests too). */
  zp?: ReadonlyMap<number, PowerRace[]>;
  /** The scouted races: how the riders race. */
  digests: RaceDigest[];
  /** The user's team: the plans are theirs. Null: either team's. */
  mine: Side | null;
  /** A race already ridden: the riders as they were before it (ISO date). */
  before?: string;
  teams: Record<Side, string>;
  onBack(): void;
  /** False: kept in the background while the scouting shows, its plans and runs kept. */
  shown?: boolean;
  go?: PlanGo | null;
  onCard?(d: PlanCardData): void;
  /** The race, for a run watched in the replay viewer: when (ISO), where. */
  race?: { date: string | null; world: string | null; route: string | null };
}) {
  const flat = !course0;
  const course = useMemo(() => course0 ?? flatCourse(distanceKm), [course0, distanceKm]);
  const L = course.distanceKm * 1000;
  const day = before ?? about?.date?.slice(0, 10) ?? undefined, route = about?.route ?? null;
  const sim = useMemo(() => ({ course: simCourse(course, route), riders: riders.map((r) => simRider(r, profiles.get(r.id), before, day, zp?.get(r.id))) }), [course, route, riders, profiles, zp, before, day]);
  const nameOf = useMemo(() => new Map(sim.riders.map((r) => [r.id, r.name])), [sim]);
  const name = (id: number) => nameOf.get(id) ?? `#${id}`;

  // The colours and how many runs: the logo's menu (ui/kit/settings.ts).
  const { theme } = useSettings();
  const runs = scaledRuns(UI_RUNS);
  const [tab, setTab] = useState<'result' | 'groups' | 'riders' | 'plan'>('result');

  // The place picked on the course: the last climb (where races are often decided), else the finish.
  const [pick, setPick] = useState<Pick>(() => (course.climbs.length ? climbPick(course, course.climbs.length - 1) : finishPick(course)));
  const [mode, setMode] = useState<Mode>(course.climbs.length ? 'climb' : 'finish');

  const ids = useRef(1);
  const [plans, setPlans] = useState<UiPlan[]>(() => [{ key: 'A', name: 'Plan A', side: mine ?? 'home', moves: [] }]);
  const [active, setActive] = useState('A');
  const plan = plans.find((p) => p.key === active) ?? plans[0];
  const setPlan = (p: UiPlan) => setPlans((ps) => ps.map((x) => (x.key === p.key ? p : x)));
  const [sel, setSel] = useState<number | null>(null);

  const [reaction, setReaction] = useState<Reaction>('realistic');
  // How the plan's own team races besides its moves: as usual, or passive (defensive) or aggressive.
  const [style, setStyle] = useState<Reaction>('realistic');
  const [spread, setSpread] = useState(RACE_SPREAD);
  const rivals = other(plan.side);
  const bs = useMemo(() => behaviours(sim.riders, digests, reaction, rivals, style), [sim, digests, reaction, rivals, style]);
  const elo = useMemo(() => {
    const at = before ? `${before}T00:00:00Z` : new Date().toISOString();
    return forecast(riders.map((r) => {
      const p = profiles.get(r.id), v = p ? valueAt(p.velo1, at) : null;
      return { id: r.id, side: r.side === 'home' ? 0 : 1, rating: v || null };
    }));
  }, [riders, profiles, before]);

  // The sim runs in a worker, one for the planner's life; told the race again when riders or reactions change.
  const [client] = useState(() => new SimClient());
  useEffect(() => () => client.dispose(), [client]);
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).planSim = { client, sim, bs };
  const [race, setRace] = useState(0);
  const results = useRef(new Map<string, PlanResult>());
  // The last result per plan (shown dimmed while the next runs), and the signature it was run for.
  const [shown, setShown] = useState<Record<string, { sig: string; r: PlanResult }>>({});
  const [progress, setProgress] = useState<{ done: number; runs: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    client.race(sim.course, sim.riders, bs);
    results.current.clear();
    setRace((n) => n + 1);
  }, [client, sim, bs]);

  const simPlan = useMemo(() => toPlan(plan, L), [plan, L]);
  // Find a plan: its own worker, running on with the window closed.
  const search = useSearch(sim.course, sim.riders, bs);
  const [finding, setFinding] = useState(false);
  /** A plan the search found, as a new plan (with this plan's view of the other team's tactics). */
  const openFound = (found: Plan, label: string) => {
    const key = [...PLAN_KEYS].find((k) => !plans.some((p) => p.key === k));
    if (!key) { window.alert('Eight plans already: delete one to open another.'); return; }
    const theirs = plan.moves.filter((m) => m.type === 'rivals').map((m) => ({ ...m, id: ids.current++ }));
    const moves = [...found.moves.map((m) => ({ ...m, id: ids.current++ }) as UiMove), ...theirs];
    setPlans((ps) => [...ps, { key, name: label, side: plan.side, moves }]);
    setActive(key);
    setSel(null);
  };
  // The plan's own attacks, in course order: the groups are read after the one picked, else the first.
  const attacks = inOrder(plan.moves, L).filter((m): m is Extract<UiMove, { type: 'attack' }> => m.type === 'attack' && !m.rival && m.riders.length > 0);
  const after: GroupsAfter = {
    moves: attacks.map((m, i) => { const t = moveText(m, name, course); return { id: m.id, label: `${i + 1} · ${t.at}`, title: `${t.title} · ${t.sub}` }; }),
    on: (attacks.find((m) => m.id === plan.groupsAfter) ?? attacks[0])?.id ?? null,
    onPick: (id) => setPlan({ ...plan, groupsAfter: id === attacks[0]?.id ? null : id }),
  };
  const hasMoves = ownMoves(simPlan);
  // The other team's tactics, as this plan expects them: its baseline rides them too.
  const theirs = plan.moves.find((m) => m.type === 'rivals' && m.riders.length && m.at.length) as Extract<UiMove, { type: 'rivals' }> | undefined;
  const against = theirs ? `${teams[other(plan.side)]} flat out up ${climbsText(course, theirs.at)}` : null;
  const sig = `${race}|${spread}|${runs}|${JSON.stringify(simPlan)}`;
  useEffect(() => {
    if (!race) return;
    const have = results.current.get(sig);
    if (have) { setShown((s) => ({ ...s, [plan.key]: { sig, r: have } })); setProgress(null); return; }
    let live = true;
    const t = window.setTimeout(() => {
      setProgress({ done: 0, runs });
      setFailed(null);
      client.plan(simPlan, runs, spread, 1, (done, runs) => { if (live) setProgress({ done, runs }); })
        .then((d) => {
          if (!d) return;
          results.current.set(sig, d.result);
          if (live) { setShown((s) => ({ ...s, [plan.key]: { sig, r: d.result } })); setProgress(null); }
        })
        .catch((e) => { if (live) { setFailed(e instanceof Error ? e.message : String(e)); setProgress(null); } });
    }, SETTLE_MS);
    return () => { live = false; window.clearTimeout(t); };
  }, [client, sig, race]);

  const cur = shown[plan.key] ?? null;
  const r = cur?.r ?? null;
  const running = progress !== null || !cur || cur.sig !== sig;

  /**
   * A typical run in the replay viewer: run k ridden again here, second by second (the same draw as
   * the worker's run k), written as a replay page and handed to a new tab, opened in the click so no
   * popup blocker stops it.
   */
  const [watchMsg, setWatchMsg] = useState<string | null>(null);
  const watch = (mineRun: boolean, t: Typical) => {
    setWatchMsg(null);
    const tab = window.open('', '_blank');
    if (!tab) { setWatchMsg('The browser blocked the new tab: allow pop-ups for this page, then try again.'); return; }
    const fail = (e: unknown) => { tab.close(); setWatchMsg(`Couldn't open the race: ${e instanceof Error ? e.message : String(e)}`); };
    try {
      const title = `${mineRun ? plan.name || 'The plan' : 'No plan'}: ${typicalText(t, plan.side, teams)}, ${pct(t.share)} of runs`;
      const heights = new Map([...profiles.values()].filter((p) => p.heightCm).map((p) => [p.id, p.heightCm!]));
      const tr = watchRun(sim.course, sim.riders, bs, simPlan, spread, 1, t.k, mineRun);
      const html = replayPage(tr, sim.riders, course, course.track ?? null, { title, teams, date: about?.date ?? null, world: about?.world ?? null, route: about?.route ?? null, heights });
      handOverTo(tab, 'replay', { html, source: `planner: ${title}`, profiles: [...profiles.values()] })
        .then((ok) => { if (!ok) fail(new Error('this browser could not hand it over')); }, fail);
      if (!course.track) setWatchMsg(flat ? 'No altitude profile: the race is watched on a flat circle, on no map.' : 'No map of the route in this report (shared before it kept one): the race goes round a circle. Open the fixture from the ladder, with the bookmarklet, for the map.');
    } catch (e) {
      fail(e);
    }
  };

  // The hard test, if the selected move is one: on this thread, a fraction of a second.
  const test = plan.moves.find((m) => m.id === sel && m.type === 'test') as Extract<UiPlan['moves'][number], { type: 'test' }> | undefined;
  const [hard, setHard] = useState<{ key: string; r: HardTest } | null>(null);
  const testKey = test ? `${test.fromM}|${test.toM}|${race}` : '';
  useEffect(() => {
    if (!test) return;
    const t = window.setTimeout(() => setHard({ key: testKey, r: hardTest(sim.course, sim.riders, test.fromM, test.toM) }), 30);
    return () => window.clearTimeout(t);
  }, [testKey]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) onBack(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack, visible]);

  /**
   * A move at a point of the course, from the profile's menu: an attack there by `rider`, to the
   * top if it's on a climb. With `toM`, over a stretch dragged on the profile: the attack and the
   * hard test end there, the attack as hard as the bunch climbs its gradient.
   */
  const addAt = (type: UiMove['type'], m: number, rider?: number, team = true, toM?: number, flat = false) => {
    const ci = climbAt(course, m);
    const at: Pick = toM !== undefined ? { fromM: m, toM, climb: null }
      : ci >= 0 ? { fromM: m, toM: course.climbs[ci].toKm * 1000, climb: ci } : { fromM: m, toM: Math.min(L, m + 500), climb: null };
    let mv = flat ? teamFlatOut(ids.current++, at, plan.side, sim.riders, course) : newMove(type, ids.current++, at, plan.side, sim.riders, bs, course);
    if (mv.type === 'attack' && rider !== undefined) mv = { ...mv, riders: [rider], followers: team ? sim.riders.filter((x) => x.side === plan.side && x.id !== rider).map((x) => x.id) : [] };
    if (mv.type === 'attack' && toM !== undefined && !flat) {
      const grade = ((altAt(course, toM / 1000) - altAt(course, m / 1000)) / Math.max(1, toM - m)) * 100;
      mv = { ...mv, until: { m: toM }, intensity: { cp: Math.round(((grade >= 2 ? bunchPace(grade) : 1) + 0.3) * 20) / 20 } };
    } else if (mv.type === 'sprint') mv = { ...mv, launchM: Math.min(1000, Math.max(100, Math.round((L - m) / 25) * 25)) };
    else if (mv.type === 'orders') mv = { ...mv, fromM: m };
    // One sprint plan: a second replaces the first.
    setPlan({ ...plan, moves: [...plan.moves.filter((x) => !(type === 'sprint' && x.type === 'sprint')), mv] });
    setSel(mv.id);
    setPick(at);
    setTab('plan');
  };

  // Opened from the scouting page's TEST on a climb: a hard test there (the one already in the plan, if any), its result in view.
  useEffect(() => {
    if (!go) return;
    window.scrollTo(0, 0);
    if (go.climb === null || !course.climbs[go.climb]) return;
    const at = climbPick(course, go.climb);
    const have = plan.moves.find((m) => m.type === 'test' && m.fromM === at.fromM && m.toM === at.toM);
    const mv = have ?? newMove('test', ids.current++, at, plan.side, sim.riders, bs, course);
    if (!have) setPlan({ ...plan, moves: [...plan.moves, mv] });
    setSel(mv.id);
    setPick(at);
    setMode('climb');
    setTab('result');
  }, [go?.n]);

  const addPlan = () => {
    const key = [...PLAN_KEYS].find((k) => !plans.some((p) => p.key === k));
    if (!key) return;
    setPlans([...plans, { key, name: `Plan ${key}`, side: plan.side, moves: [] }]);
    setActive(key);
    setSel(null);
  };
  /** A copy of a plan, as a new one (its moves with new ids). */
  const copyPlan = (key: string) => {
    const from = plans.find((p) => p.key === key), to = [...PLAN_KEYS].find((k) => !plans.some((p) => p.key === k));
    if (!from || !to) return;
    setPlans([...plans, { ...from, key: to, name: `${from.name || `Plan ${from.key}`} (copy)`, moves: from.moves.map((m) => ({ ...m, id: ids.current++ })) }]);
    setActive(to);
    setSel(null);
  };
  // A plan's own menu (right-click its chip): where, on the page.
  const [planMenu, setPlanMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!planMenu) return;
    const away = (e: PointerEvent) => { if (!(e.target as Element).closest?.('.pl-planmenu')) setPlanMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setPlanMenu(null); } };
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    (document.querySelector('.pl-planmenu button') as HTMLElement | null)?.focus();
    return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
  }, [planMenu]);
  const dropPlan = (key: string) => {
    const rest = plans.filter((p) => p.key !== key);
    if (!rest.length) return;
    setPlans(rest);
    if (active === key) { setActive(rest[0].key); setSel(null); }
  };

  const noData = sim.riders.filter((x) => x.from === 'typical'), zwift = sim.riders.filter((x) => x.from === 'zwift');
  const guessed = sim.riders.filter((_, i) => bs[i].guessed);
  const mainFail = r && r.keyM !== null && r.fails.length ? (() => { return failText(r.fails[0], r.focus?.id ?? null, name, course, chasersOf(r.reactions)).risk; })() : null;
  const orders = useMemo(() => ordersOf(plan, name), [plan, nameOf]);

  const card = useMemo<PlanCardData>(() => ({
    side: plan.side, flat, r, active: plan.key, activeName: plan.name || `Plan ${plan.key}`, onlyTests: !hasMoves && plan.moves.some((m) => m.type === 'test'), progress, running, failed,
    against,
    plans: plans.filter((p) => ownMoves(toPlan(p, L))).map((p) => {
      const first = p.moves.find((m) => m.type !== 'test' && m.type !== 'rivals')!;
      return { key: p.key, name: p.name || `Plan ${p.key}`, title: moveText(first, name, course).title, r: shown[p.key]?.r ?? null };
    }),
    focus: r?.focus ? short(name(r.focus.id)) : null,
    risk: hasMoves ? mainFail : null,
    pins: plan.moves.flatMap((m) => (m.type === 'attack' && m.riders.length ? [m.fromM] : [])),
  }), [plan, plans, shown, progress, running, failed, r, mainFail, flat]);
  useEffect(() => { onCard?.(card); }, [card]);

  return (
    <div class={`scout plan pl-root${theme === 'light' ? ' pl-light' : ''} pl-tab-${tab}`} hidden={!visible}>
      <div class="backdrop" />
      <header class="scout-top" aria-label="Race planner">
        <Logo />
        <div style={{ minWidth: 0, flex: '1 1 auto' }}>
          <div class="lbl" style={{ color: 'var(--pl-B)' }}>Race planner</div>
          <h1 class="ttl"><span class="pl-c-home">{teams.home}</span> <span class="mono vs">vs</span> <span class="pl-c-away">{teams.away}</span></h1>
        </div>
        <button class="btn" onClick={onBack} title="Back to the scouting (Esc)">Scouting</button>
      </header>
      <main class="pl-wrap">
        <section class="pl-card pl-planbar" aria-label="Plans">
          <span class="lbl">Plans</span>
          {r && <span class="pl-basewin mono" title={`The race with no plan: ${teams[plan.side]} win`}>No plan <b>{pct(r.baseWin)}</b></span>}
          {plans.map((p) => {
            const s = shown[p.key], moved = ownMoves(toPlan(p, L)), d = s && moved ? s.r.win - s.r.baseWin : null;
            return (
              <span key={p.key} class="pl-plan-wrap">
                <button class="pl-plan" aria-pressed={p.key === active} onClick={() => { setActive(p.key); setSel(null); }} title="Right-click: rename, duplicate, delete"
                  onContextMenu={(e) => { e.preventDefault(); setPlanMenu({ key: p.key, x: e.clientX, y: e.clientY }); }}>
                  <span class="pk">{p.key}</span>{p.name || `Plan ${p.key}`}
                  {s && <span class="pw mono" title={moved ? `${teams[s.r.side]} win with this plan` : 'No moves yet: races as the baseline'}>{pct(moved ? s.r.win : s.r.baseWin)}</span>}
                  {d !== null && <span class={`pd mono ${trend(d, 0.005)}`} title="Win chance against the baseline">{signed(d * 100, 0)}</span>}
                </button>
                {plans.length > 1 && <button class="pl-x" onClick={() => dropPlan(p.key)} aria-label={`Delete ${p.name || `plan ${p.key}`}`}>×</button>}
              </span>
            );
          })}
          {plans.length < PLAN_KEYS.length && <button class="btn" onClick={addPlan}>+ New plan</button>}
          {planMenu && (() => {
            const p = plans.find((x) => x.key === planMenu.key);
            if (!p) return null;
            const go = (f: () => void) => () => { setPlanMenu(null); f(); };
            return (
              <div class="pl-menu pl-planmenu" role="menu" aria-label={`${p.name || `Plan ${p.key}`}`} style={{ position: 'fixed', left: `${Math.min(planMenu.x, window.innerWidth - 240)}px`, top: `${planMenu.y + 6}px` }}>
                <div class="pl-menu-h">{p.key} · {p.name || `Plan ${p.key}`}<small>{p.moves.length} move{p.moves.length === 1 ? '' : 's'}</small></div>
                <button role="menuitem" class="pl-menu-i" onClick={go(() => { setActive(p.key); setSel(null); setTab('plan'); window.setTimeout(() => { const el = document.getElementById('pl-name') as HTMLInputElement | null; el?.focus(); el?.select(); }, 30); })}>Rename</button>
                {plans.length < PLAN_KEYS.length && <button role="menuitem" class="pl-menu-i" onClick={go(() => copyPlan(p.key))}>Duplicate<span class="mono">as a new plan</span></button>}
                {p.moves.length > 0 && <button role="menuitem" class="pl-menu-i" onClick={go(() => { setPlans(plans.map((x) => (x.key === p.key ? { ...x, moves: [] } : x))); if (p.key === active) setSel(null); })}>Clear its moves</button>}
                {plans.length > 1 && <><div class="pl-menu-sep" /><button role="menuitem" class="pl-menu-i" onClick={go(() => dropPlan(p.key))}>Delete</button></>}
              </div>
            );
          })()}
          <button class={`btn pl-find${search.busy ? ' on' : ''}`} onClick={() => setFinding(true)} title="Search plans for the win chance (a genetic search)">
            {search.busy ? <><i class="pl-find-dot" />{search.view.status === 'checking' ? 'Checking…' : `Searching${search.view.last ? ` · ${signed(search.view.last.best.dWin * 100, 0)}` : '…'}`}</> : search.view.status === 'done' ? 'Found plans' : 'Find a plan'}
          </button>
          <span class="pl-spacer" />
          <span class="pl-status mono" role="status">
            {progress ? `Running ${progress.done.toLocaleString('en')} / ${progress.runs.toLocaleString('en')}` : running ? 'Running…' : r ? `${r.runs.toLocaleString('en')} runs` : ''}
          </span>
        </section>

        <CoursePanel course={course} flat={flat} pick={pick} onPick={setPick} mode={mode} onMode={setMode} moves={[...plan.moves].sort((a, b) => (a.type === 'sprint' ? L - a.launchM : a.fromM) - (b.type === 'sprint' ? L - b.launchM : b.fromM))}
          sel={sel} onSel={(id) => { setSel(id); setTab('plan'); }} result={r}
          onPut={(m) => setPlan({ ...plan, moves: plan.moves.map((x) => (x.id === m.id ? m : x)) })}
          onRemove={(id) => { setPlan({ ...plan, moves: plan.moves.filter((x) => x.id !== id) }); if (sel === id) setSel(null); }} hasMoves={hasMoves} running={running} name={name}
          ours={sim.riders.filter((x) => x.side === plan.side)} side={plan.side} teams={teams} onAdd={addAt} ghosts={search.ghosts} />

        {finding && (
          <SearchWindow s={search} side={plan.side} team={sim.riders.filter((x) => x.side === plan.side).map((x) => x.id)} teams={teams} course={course} sim={sim.course}
            plan={simPlan} spread={spread} name={name} onClose={() => setFinding(false)} onOpen={openFound} />
        )}

        <nav class="pl-tabs" aria-label="Planner sections">
          {([['result', 'Result'], ['groups', 'Groups'], ['riders', 'Riders'], ['plan', 'Plan']] as const).map(([k, l]) => (
            <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>
          ))}
        </nav>

        <div class="pl-main">
          <Builder plan={plan} onPlan={setPlan} sideFixed={mine} teams={teams} riders={sim.riders} bs={bs} course={course} flat={flat} pick={pick}
            sel={sel} onSel={setSel} nextId={() => ids.current++} reaction={reaction} onReaction={setReaction} teamStyle={style} onTeamStyle={setStyle} spread={spread} onSpread={setSpread} name={name} />

          <div class="pl-results">
            {running && (
              <div class="pl-run" role="status" data-tab="result">
                <span class="lbl pl-hi">Running</span>
                <div class="pl-prog"><i style={{ width: `${progress ? (progress.done / progress.runs) * 100 : 0}%` }} /></div>
                <span class="mono pl-progt">{progress ? `${progress.done.toLocaleString('en')} / ${progress.runs.toLocaleString('en')} runs` : 'starting'}{r ? ' · previous result dimmed' : ''}</span>
              </div>
            )}
            {failed && <div class="pl-banner" role="alert" data-tab="result"><span>The run failed: {failed}</span></div>}
            {test && (
              <section class={`pl-card${!hard || hard.key !== testKey ? ' pl-dim' : ''}`} aria-label="Hard test" data-tab="result">
                <div class="pl-chd"><h2 class="pl-h2">Hard test · km {km(test.fromM)}–{km(test.toM)} flat out</h2></div>
                <p class="pl-note" style={{ marginTop: 0 }}>
                  Everyone reaches the foot together and fresh, then rides as hard as they can to the top, on a wheel where they can hold it. The front group: whoever crosses less than {GROUP_GAP_S} s from the first rider.
                  Not part of the plan's runs.
                </p>
                {hard && <HardTestResult r={hard.r} teams={teams} riders={sim.riders} />}
                {!plan.moves.some((m) => m.type === 'attack' && 'flat' in m.intensity && m.fromM === test.fromM) && (
                  <div class="pl-frow" style={{ marginTop: '10px' }}>
                    <button class="btn" onClick={() => {
                      const ci = course.climbs.findIndex((x) => Math.abs(x.fromKm * 1000 - test.fromM) < 1 && Math.abs(x.toKm * 1000 - test.toM) < 1);
                      const mv = teamFlatOut(ids.current++, { fromM: test.fromM, toM: test.toM, climb: ci >= 0 ? ci : null }, plan.side, sim.riders, course);
                      setPlan({ ...plan, moves: [...plan.moves, mv] });
                      setSel(mv.id);
                    }}>{teams[plan.side]} flat out here, in the plan</button>
                    <span class="pl-note">The test has everyone fresh. In the plan your whole team goes flat out here in the race as it goes, and the runs give its win chance against no plan.</span>
                  </div>
                )}
              </section>
            )}
            {r && (
              <div class={`pl-results${running ? ' pl-dim' : ''}`} aria-busy={running}>
                <div class="pl-r2">
                  <Headline r={r} hasMoves={hasMoves} against={against} onlyTests={plan.moves.some((m) => m.type === 'test')} name={name} planName={plan.name} teams={teams} elo={elo} mainFail={mainFail} onWatch={watch} running={running} />
                  {watchMsg && <p class="pl-watch-msg" role="status">{watchMsg}</p>}
                  {hasMoves && <Groups r={r} c={course} name={name} after={after} />}
                </div>
                {hasMoves && (
                  <div class="pl-r2">
                    <Fails r={r} c={course} name={name} />
                    <Rivals r={r} teams={teams} name={name} bs={bs} />
                  </div>
                )}
              </div>
            )}
            {!r && (
              <div class="pl-card pl-wait" data-tab="result">
                <p class="pl-note" style={{ margin: 0 }}>Riding the race with no plan, {runs.toLocaleString('en')} times: everyone as they have raced, their form on the day a little up or down…</p>
              </div>
            )}
          </div>
        </div>

        {r && (
          <div class={running ? 'pl-dim' : ''}>
            <Riders r={r} hasMoves={hasMoves} teams={teams} sim={sim.riders} bs={bs} orders={orders} elo={elo} name={name} />
          </div>
        )}

        <footer class="pl-conf">
          <span><b>{(r?.runs ?? runs).toLocaleString('en')}</b> runs, each with the plan and without it on the same draw</span>
          <span>Rivals <b>{reaction}</b>{style !== 'realistic' && <> · {teams[plan.side]} <b>{style}</b></>} · form on the day <b>± {Math.round(spread * 100)}%</b></span>
          {guessed.length > 0 && <span>Guessed (under {GUESS_RACES} scouted races): <b>{guessed.length === sim.riders.length ? 'everyone' : guessed.map((x) => x.name).join(', ')}</b></span>}
          <span style={{ marginLeft: 'auto' }}>A model of likely outcomes, not a prediction.</span>
        </footer>
        <p class="hint pl-foot">
          Everyone races as they have raced: at their own pace, harder up the climbs and easier down, in a group that rides together; each attacks as often and where they do, goes with an opponent's attack as often as they do (and, letting it go, still fights for its wheel and chases hard while it's close, as riders do in real races), and sprints where they usually do.
          With only teammates up the road a rider sits in; with only opponents, they chase.
          CP and W′ come from each rider's 90-day power bests{before ? ' before the race' : ''}, held to their 1-minute best.
          {zwift.length > 0 && <> No bests for {zwift.map((x) => x.name).join(', ')}: Zwift's estimates on their profile (zFTP, zMAP) stand in.</>}
          {noData.length > 0 && <> No power data for {noData.map((x) => x.name).join(', ')}: typical numbers for their category stand in.</>}
          {flat && <> No altitude profile for this route: the course is taken as flat, so climbs can't be picked or tested; team orders and the sprint plan still work.</>}
        </p>
      </main>
    </div>
  );
}

const SIZE_NAMES = ['alone', '2–3', '4–6', '7+'];

function sizesText(s: Sizes): string {
  return s.map((v, i) => ({ v, i })).filter((x) => x.v >= 0.01).sort((a, b) => b.v - a.v)
    .map((x) => `${x.i ? `${SIZE_NAMES[x.i]} riders` : 'one rider alone'} in ${pct(x.v)}`).join(' · ');
}

const watts = (w: number, kg: number) => `${Math.round(w)} W · ${(w / kg).toFixed(1)}/kg`;

function HardTestResult({ r, teams, riders }: { r: HardTest; teams: Record<Side, string>; riders: SimRider[] }) {
  const rows = [...r.riders].sort((a, b) => b.top - a.top || b.after - a.after || a.climbS - b.climbS);
  const byId = new Map(riders.map((x) => [x.id, x]));
  const on = `${km(AFTER_M)} km on`;
  const team = (v: Record<Side, number>, d = 1) => <><b class="mono pl-c-home">{v.home.toFixed(d)}</b> {teams.home} · <b class="mono pl-c-away">{v.away.toFixed(d)}</b> {teams.away}</>;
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
              <span role="cell" class={`plan-name pl-c-${x.side}`}>{x.name}{x.from === 'typical' ? <span class="plan-flag">No data</span> : x.from === 'zwift' && <span class="plan-flag est" title="No power bests: Zwift's estimates (zFTP, zMAP)">Zwift est.</span>}</span>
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
        <div>Points if the race finished {on}: {team(r.points)}.</div>
      </div>
    </>
  );
}

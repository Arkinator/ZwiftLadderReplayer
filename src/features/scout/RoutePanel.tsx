import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { RiderProfile, Side } from '../../kernel/model/types';
import type { Lineup, LineupRider } from '../../kernel/model/lineup';
import { stripTags } from '../../kernel/ladder/fixture';
import type { Pages } from '../../kernel/pages/pages';
import { loadProfiles } from '../../kernel/scout/run';
import { fromRaces, withBests } from '../../kernel/scout/bests';
import { historyFromProfiles, riderPower, type RiderPower } from '../../kernel/scout/lineup';
import { simRider } from '../../kernel/plan/rider';
import type { PowerRace } from '../../kernel/zwiftpower/history';
import { courseWords, PANEL_LINEUPS, PANEL_RUNS, panelRoutes, planPanel, riderWords, whyWords, type PanelPlan, type PanelRider, type PanelRun } from '../../kernel/scout/routePanel';
import { ROUTE_POOL, SHORTLIST_K } from '../../kernel/scout/routeScreen';
import { log, logError } from '../../kernel/debug';
import { Info } from '../../ui/kit/Info';
import { TEAM_COLOR } from '../../ui/kit/theme';
import { other } from './common';
import { pc } from './Roster';
import { ridePanel } from './routePanelRun';

// Route mode on the fixture page (TASK-101): while no route is set, for the team that picks it, the
// ladder's routes ranked for us. The screen (TASK-100) ranks the pool at once; the full sim then rides
// its top routes against their likely line-ups in sim workers, and the table fills in as routes come in.

const INFO =
  `The ladder's ${ROUTE_POOL.routes.length} routes raced most in the last year, ranked for your team. A quick screen ranks them all from the riders' power and the course; ` +
  `the race simulation then rides the screen's best ${SHORTLIST_K}, each against ${PANEL_LINEUPS} line-ups the other team is likely to bring (guessed from their roster and races), ` +
  `${PANEL_LINEUPS * PANEL_RUNS} runs a route. Ranked by the win chance against their stronger line-ups, so a route that wins only if they bring a weak side ranks lower. ` +
  'Routes marked ≈ are within the simulation\'s noise of the best. Spread: how much the points margin moves across their line-ups. ' +
  "Why: the riders' expected points there against their average on a ladder route (the screen), and against the other routes the simulation rode. " +
  "Your line-up: the riders signed up or ticked in Setup on your side; places left to your team's usual line-up size are guessed from your roster.";

/** Profiles fetched again when older than this (the chance to race reads the latest races). */
const MAX_AGE = 2 * 24 * 3600 * 1000;

type Stage = { label: string; done: number; total: number } | null;

export function RoutePanel({ lineup, mine, ticked, profiles, zp, past, pages, roster, onProfiles }: {
  lineup: Lineup;
  mine: Side | null;
  /** Riders ticked in Setup (any side). */
  ticked: number[];
  profiles: Map<number, RiderProfile>;
  zp: Map<number, PowerRace[]>;
  /** A fixture already ridden: the riders as before it (ISO date). */
  past?: string;
  pages: Pages;
  roster(side: Side): Promise<Lineup>;
  onProfiles(m: Map<number, RiderProfile>): void;
}) {
  const [stage, setStage] = useState<Stage>(null);
  const [plan, setPlan] = useState<PanelPlan | null>(null);
  const [runs, setRuns] = useState<(PanelRun | undefined)[]>([]);
  const [err, setErr] = useState('');
  const [ms, setMs] = useState<number | null>(null);
  // Our declared riders (signed up or ticked), and the places left that the guess fills from the roster.
  const [ourWho, setOurWho] = useState<{ names: string[]; open: number } | null>(null);
  const known = useRef(profiles);
  known.current = profiles;
  const theirs = mine && other(mine);
  const isOurs = (r: LineupRider) => r.side === mine && !r.notRacing && (!r.guess || ticked.includes(r.id));
  const ourDeclared = mine ? lineup.riders.filter(isOurs).map((r) => r.id).sort((a, b) => a - b) : [];
  const theirDeclared = theirs ? lineup.riders.filter((r) => r.side === theirs && !r.notRacing && !r.guess).map((r) => r.id).sort((a, b) => a - b) : [];
  const sig = mine ? `${mine}|${ourDeclared.join(',')}|${theirDeclared.join(',')}` : '';

  useEffect(() => {
    if (!mine || !theirs) return;
    const ctl = new AbortController();
    // A moment's wait: ticking riders in Setup changes our line-up a click at a time.
    const t = setTimeout(() => void go(ctl.signal), 1200);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [sig]);

  async function go(signal: AbortSignal) {
    const t0 = performance.now();
    setPlan(null); setRuns([]); setErr(''); setMs(null);
    try {
      setStage({ label: 'The teams\' rosters', done: 0, total: 0 });
      const get = (side: Side) => roster(side).then((l) => l.riders.map((r) => ({ ...r, side })), (e: unknown) => { logError(`the roster for the route panel (${side})`, e); return [] as LineupRider[]; });
      const [ourRoster, theirRoster] = await Promise.all([get(mine!), get(theirs!)]);
      if (signal.aborted) return;
      // Riders as the page lists them (signed up, or added from the roster), else as the roster does.
      const byId = new Map<number, LineupRider>();
      for (const r of [...ourRoster, ...theirRoster, ...lineup.riders]) if (!r.notRacing || !byId.has(r.id)) byId.set(r.id, r);
      const candidates = (side: Side) => [...byId.values()].filter((r) => r.side === side && !r.notRacing).map((r) => r.id);
      const ids = [...new Set([...candidates(mine!), ...candidates(theirs!)])];
      const missing = ids.filter((id) => !known.current.has(id));
      setStage({ label: 'Rider profiles', done: 0, total: missing.length });
      const got = missing.length ? await loadProfiles(pages, missing, MAX_AGE, (done, total) => { if (!signal.aborted) setStage({ label: 'Rider profiles', done, total }); }) : new Map<number, RiderProfile>();
      if (signal.aborted) return;
      if (got.size) onProfiles(got);
      const profs = new Map([...known.current, ...got]);
      const at = lineup.startsAt ?? (lineup.date ? `${lineup.date}T18:00:00Z` : new Date().toISOString());
      const day = past ?? lineup.date ?? new Date().toISOString().slice(0, 10);
      const riders = new Map<number, PanelRider>(), power = new Map<number, RiderPower>();
      for (const id of ids) {
        const r = byId.get(id), p = profs.get(id);
        if (!r) continue;
        const lr = withBests(r, p, Date.now(), past, zp.get(id));
        const sim = simRider(lr, p, past, day, zp.get(id));
        riders.set(id, { sim: { ...sim, name: stripTags(p?.name || r.name) }, allTime: Object.keys(lr.bests.all.wkg).length ? lr.bests.all : p ? fromRaces(p, '', day) : undefined });
        const pw = p && riderPower(p, at);
        if (pw) power.set(id, pw);
      }
      setStage({ label: 'Screening the routes', done: 0, total: 0 });
      await new Promise((r) => setTimeout(r, 0));
      const t1 = performance.now();
      const pl = planPanel({
        // Their line-ups as big as ours: ladder fixtures mostly are (backtest, training fixtures: r 0.48 → 0.59 on the real margin against their usual size).
        at, riders, power, sameSize: true,
        history: historyFromProfiles(ids.flatMap((id) => profs.get(id) ?? [])),
        ours: { team: lineup.teams[mine!].name, candidates: candidates(mine!), declared: ourDeclared },
        theirs: { team: lineup.teams[theirs!].name, candidates: candidates(theirs!), declared: theirDeclared },
      });
      log(`route panel: screen and ${pl.jobs.length} jobs planned in ${(performance.now() - t1).toFixed(0)} ms`);
      if (signal.aborted) return;
      setOurWho({ names: ourDeclared.map((id) => riders.get(id)?.sim.name ?? `#${id}`), open: pl.ours[0].length - ourDeclared.length });
      setPlan(pl);
      const got2: (PanelRun | undefined)[] = new Array(pl.jobs.length);
      let done = 0;
      setStage({ label: `Simulating ${pl.shortlist.length} routes`, done, total: pl.jobs.length });
      const t2 = performance.now();
      const ok = await ridePanel(pl.jobs, (i, run) => {
        got2[i] = run;
        done++;
        setRuns([...got2]);
        setStage({ label: `Simulating ${pl.shortlist.length} routes`, done, total: pl.jobs.length });
      }, signal);
      if (!ok) return;
      log(`route panel: ${pl.jobs.length} jobs × ${PANEL_RUNS} runs in ${((performance.now() - t2) / 1000).toFixed(1)} s, ${((performance.now() - t0) / 1000).toFixed(1)} s in all`);
      setMs(performance.now() - t2);
      setStage(null);
    } catch (e) {
      if (signal.aborted) return;
      logError('the route panel', e);
      setErr(e instanceof Error ? e.message : String(e));
      setStage(null);
    }
  }

  const ranked = useMemo(() => (plan ? panelRoutes(plan, runs) : []), [plan, runs]);
  const color = mine ? TEAM_COLOR[mine] : undefined, theirColor = theirs ? TEAM_COLOR[theirs] : undefined;

  return (
    <section class="panel route-panel" aria-label="Best route">
      <div class="lbl">Best route<span class="dim brt-if"> if you pick it</span><Info title="Best route" text={INFO} /></div>
      {!mine ? (
        <p class="hint">No route is set yet. Mark your team in <b>Setup</b> (My team) to rank the ladder's routes for it.</p>
      ) : (
        <>
          <p class="hint brt-who">
            {ourWho && <>Your line-up: {ourWho.names.length ? <b>{ourWho.names.join(', ')}</b> : 'nobody signed up or ticked yet'}{ourWho.open > 0 && <>{ourWho.names.length ? ', and' : ','} {ourWho.open} {ourWho.names.length ? 'more' : 'riders'} guessed from your roster ({PANEL_LINEUPS} likely line-ups)</>}.</>}
            {' '}Against {PANEL_LINEUPS} likely line-ups of {lineup.teams[theirs!].name}.
          </p>
          {stage && (
            <div class="brt-prog" role="status">
              <div class="loadbar" role="progressbar" aria-label={stage.label} aria-valuemin={0} aria-valuemax={stage.total} aria-valuenow={stage.done}>
                <i class={stage.total ? '' : 'indet'} style={stage.total ? { width: `${(stage.done / stage.total) * 100}%` } : undefined} />
              </div>
              <span class="mono dim">{stage.label}{stage.total ? ` · ${stage.done} / ${stage.total}` : '…'}</span>
            </div>
          )}
          {err && <p class="hint">The route ranking failed: {err}</p>}
          {ranked.length > 0 && (
            <div class="brt-scroll">
              <table class="an-table brt-table">
                <thead>
                  <tr>
                    <th>#</th><th>Route</th>
                    <th class="num" title="Expected ladder points, yours – theirs">Points</th>
                    <th class="num" title="Your chance to win (a draw counts half), over their likely line-ups; in brackets against their stronger half, the rank">Win</th>
                    <th class="num" title="How much your points margin moves across their likely line-ups (one SD)">Spread</th>
                    <th>Why</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((r, i) => {
                    const why = whyWords(plan!.screenRiders.get(r.route.routeId) ?? [], r.riders);
                    return (
                      <tr key={r.route.routeId} class={i === 0 ? 'me' : ''}>
                        <td class="mono">{i + 1}{i > 0 && r.tie && <span class="tag brt-tie" title="Within the simulation's noise of the best route">≈</span>}</td>
                        <td class="brt-route"><b>{r.route.name}</b> <span class="dim">{r.route.world}</span><div class="an-sub">{courseWords(r.route, r.features)}</div></td>
                        <td class="mono num"><span style={{ color }}>{r.ours.toFixed(1)}</span> – <span style={{ color: theirColor }}>{r.theirs.toFixed(1)}</span></td>
                        <td class="mono num">{pc(r.win)} %<div class="an-sub" title="Against their stronger half of line-ups">({pc(r.robust)} %)</div></td>
                        <td class="mono num">± {r.spread.toFixed(1)}</td>
                        <td class="brt-why">{why}{r.done < PANEL_LINEUPS && <span class="dim"> ({r.done} of {PANEL_LINEUPS} line-ups so far)</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {plan && plan.avoid.length > 0 && (
            <div class="brt-avoid">
              <div class="lbl">Routes to avoid<span class="dim brt-if"> the quick screen's worst</span></div>
              <ul>
                {plan.avoid.map((a) => {
                  const why = riderWords((plan.screenRiders.get(a.route.routeId) ?? []).filter((x) => x.delta < 0), 3, 0);
                  return (
                    <li key={a.route.routeId}>
                      <b>{a.route.name}</b> <span class="dim">{a.route.world}</span> · <span class="mono">{a.ours.toFixed(1)} – {a.theirs.toFixed(1)}</span>
                      <span class="dim"> · {courseWords(a.route, a.features)}{why && ` · ${why}`}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {ms !== null && <p class="an-foot">{plan!.jobs.length * PANEL_RUNS} runs in {(ms / 1000).toFixed(1)} s.</p>}
        </>
      )}
    </section>
  );
}

import type { Bests } from '../model/types';
import type { Baseline } from '../plan/baseline';
import type { SimCourse } from '../plan/course';
import type { SimRider } from '../plan/rider';
import { guessLineup, lineupCourse, type PastRace, type RiderPower } from './lineup';
import {
  expectedPoints, filled, poolCourse, poolSimCourse, ROUTE_POOL, screenRoutes, SHORTLIST_K, strengths, traitWeights,
  riderTraits, type CourseFeatures, type PoolRoute, type RouteScore, type ScreenRider,
} from './routeScreen';

// Route mode's panel (TASK-101): when we pick the route, the screen (routeScreen.ts) ranks the
// ladder's pool in milliseconds, and the full sim rides its shortlist against their likely line-ups
// (lineup.ts samples, drawn per route: the route fit shifts them a little). Per route: both teams'
// expected ladder points, our win chance, how far it swings across their line-ups, and which riders
// gain or lose there. Ranked by how robustly we win: the win chance against the stronger half of
// their line-ups, not only on average. The screen's bottom routes are the ones to avoid.
//
// The sim per route: PANEL_LINEUPS of their line-ups × PANEL_RUNS runs = 400 runs, the same draws for
// line-up k on every route (common random numbers: the seed is k's, ridden through panelSeed so the
// draws are the same whoever rides), so routes are compared on the same luck. Even so, routes within a couple of points of each other's
// win chance are noise apart: the panel marks those as ties with the best (`tie`).

/** Their line-ups per route, and runs per line-up: 400 runs a route (TASK-100: 200 left SE 0.24 pts, the shortlist's own gaps). */
export const PANEL_LINEUPS = 8;
export const PANEL_RUNS = 50;
/** Routes to avoid, from the bottom of the screen. */
export const PANEL_AVOID = 5;
/** A rider gains or loses on a route when their expected points move at least this much against their average (sim SE per rider ≈ 0.14 at 400 runs). */
export const REASON_MIN = 0.3;

/** A known rider as the sim sees them (`noData`: a stand-in rides instead), with all-time bests for the screen. */
export interface PanelRider {
  sim: SimRider;
  allTime?: Bests;
}

export interface PanelTeam {
  team: string;
  /** Who could ride: the roster and the signed-up riders, not those marked not racing. */
  candidates: number[];
  /** In for sure: signed up (ours: or ticked). */
  declared: number[];
  /** Riders per team, where known; default the team's usual line-up size (lineup.ts). */
  size?: number;
}

export interface PanelQuery {
  /** The fixture's start, ISO. */
  at: string;
  /** Ours: the declared riders (signed up or ticked), the places left to the team's usual size guessed from the candidates. */
  ours: PanelTeam;
  theirs: PanelTeam;
  riders: Map<number, PanelRider>;
  /** Both teams' riders' ladder races (lineup.ts historyFromProfiles) and power (riderPower). */
  history: Map<number, PastRace[]>;
  power: Map<number, RiderPower>;
  /** TASK-102: our line-ups per route (a line-up search), instead of the declared or guessed ones. */
  oursOn?: (route: PoolRoute) => number[][];
  /** Their line-ups as big as ours (ladder fixtures mostly are), unless `theirs.size` says; else their usual size. */
  sameSize?: boolean;
  lineups?: number;
  seed?: number;
  routes?: PoolRoute[];
}

/** One sim job: a route against their line-up k (with ours, the k-th of ours, cycled). Ours ride as home, theirs as away. */
export interface PanelJob {
  routeId: number;
  k: number;
  course: SimCourse;
  riders: SimRider[];
  /** The sim's seed: k's, the same on every route (ride it with panelSeed: the same draws whoever rides). */
  seed: number;
}

export interface PanelPlan {
  shortlist: RouteScore[];
  avoid: RouteScore[];
  /** Every pool route, best first by the screen. */
  screened: RouteScore[];
  jobs: PanelJob[];
  /** Our line-up(s) off any route (oursOn aside): what the panel shows as ours. */
  ours: number[][];
  /** Per route of the shortlist and the avoided ones, the riders' screen points against their average over the pool (screenDeltas). */
  screenRiders: Map<number, RiderDelta[]>;
}

/** What one job's sim gave: both teams' points, our win and draw chance, each rider's points. */
export interface PanelRun {
  home: number;
  away: number;
  win: number;
  draw: number;
  riders: { id: number; points: number }[];
}

export interface RiderDelta {
  id: number;
  /** 0 ours, 1 theirs. */
  side: 0 | 1;
  name: string;
  points: number;
  /** Against the rider's average over the routes ridden (the shortlist; for avoided routes the pool). */
  delta: number;
}

export interface PanelRoute {
  route: PoolRoute;
  features: CourseFeatures;
  /** Expected ladder points, ours and theirs, over their line-ups. */
  ours: number;
  theirs: number;
  /** Our chance to win (a draw counts half), over their line-ups; and against their stronger half (the rank). */
  win: number;
  robust: number;
  /** SD of our margin over their line-ups (sim noise included: about 1 pt at 50 runs each). */
  spread: number;
  /** Our win chance against their weakest and strongest line-up. */
  winRange: [number, number];
  /** The screen's points for us, for comparison. */
  screen: number;
  /** Within noise of the best route (the gap in `robust` under 2 SE of the win chance's paired differences over their line-ups). */
  tie: boolean;
  riders: RiderDelta[];
  /** Line-ups ridden so far (PANEL_LINEUPS when done). */
  done: number;
}

/** A stand-in for a rider nobody knows: the average of the known riders given. */
export function standIn(id: number, side: SimRider['side'], known: SimRider[]): SimRider {
  const m = (f: (r: SimRider) => number) => known.reduce((s, r) => s + f(r), 0) / known.length;
  const vs = known.filter((r) => r.velo);
  return {
    id, name: 'Someone new', side, weightKg: m((r) => r.weightKg), cp: m((r) => r.cp), wPrime: m((r) => r.wPrime), p5: m((r) => r.p5), p15: m((r) => r.p15), cda: m((r) => r.cda),
    curve: known[0].curve?.map((_, k) => m((r) => r.curve?.[k] ?? 0)), from: 'typical', noData: true, ml: null,
    velo: vs.length ? vs.reduce((s, r) => s + r.velo!, 0) / vs.length : null,
  };
}

const TYPICAL_B: Omit<SimRider, 'id' | 'name' | 'side'> = { weightKg: 75, cp: 3.5 * 75, wPrime: 160 * 75, p5: 12 * 75, p15: 10 * 75, cda: 0.265, from: 'typical', noData: true, ml: null, velo: null };

/** Our line-ups off the route: the declared riders, the open places (to the team's usual size) drawn from the candidates. */
function oursOff(q: PanelQuery): number[][] {
  const g = guessLineup({ team: q.ours.team, at: q.at, candidates: q.ours.candidates, declared: q.ours.declared, size: q.ours.size, history: q.history, power: q.power });
  const s = g.samples(q.lineups ?? PANEL_LINEUPS, (q.seed ?? 1) + 7);
  // Declared riders fill the line-up: one line-up, the same against each of theirs.
  return s.every((l) => l.join() === s[0].join()) ? [s[0]] : s;
}

/**
 * The seed that gives `riders` the draws of `seed` whoever they are: baseline.ts' master draw mixes in the riders' ids, so
 * without it one line-up of ours on two routes against different riders of theirs meets different luck. Common random
 * numbers: masterOf(riders, panelSeed(riders, s)) draws as mulberry32(s · 104729) (the ½ keeps the |0 off the boundary).
 */
export function panelSeed(riders: SimRider[], seed: number): number {
  return seed + (0.5 - riders.reduce((s, r) => s + r.id, 0)) / 104729;
}

/** Their line-ups on a route (the route fit), the same seed on every route. */
function theirsOn(q: PanelQuery, route: PoolRoute | null, oursSize: number): number[][] {
  const g = guessLineup({
    team: q.theirs.team, at: q.at, candidates: q.theirs.candidates, declared: q.theirs.declared, size: q.theirs.size ?? (q.sameSize ? oursSize : undefined), history: q.history, power: q.power,
    course: route ? lineupCourse(poolCourse(route)) : undefined,
  });
  return g.samples(q.lineups ?? PANEL_LINEUPS, q.seed ?? 1);
}

const known = (q: PanelQuery, id: number) => (id > 0 ? q.riders.get(id) : undefined);
const hasData = (r: PanelRider | undefined): r is PanelRider => !!r && !r.sim.noData;

/** The ids as the sim's riders: ours home, theirs away; nobody known (or no data) → their side's average. A rider on both sides rides theirs as −id. */
function simSide(q: PanelQuery, ids: number[], side: 'home' | 'away', avoid: Set<number>): SimRider[] {
  const team = side === 'home' ? q.ours : q.theirs;
  const pool = ids.flatMap((id) => (hasData(known(q, id)) ? [known(q, id)!.sim] : []));
  const fallback = pool.length ? pool : team.candidates.flatMap((id) => (hasData(known(q, id)) ? [known(q, id)!.sim] : []));
  const any = fallback.length ? fallback : [...q.riders.values()].filter(hasData).map((r) => r.sim);
  let nobody = 0;
  return ids.map((id) => {
    const r = known(q, id);
    const sid = side === 'away' && avoid.has(id) ? -id : id;
    if (r && !r.sim.noData) return { ...r.sim, id: sid, side };
    // Unknown ids: −1… theirs, −101… ours, so the two sides' stand-ins stay apart.
    const nid = id > 0 ? sid : (side === 'home' ? -101 : -1) - nobody++;
    const name = id > 0 && r ? r.sim.name : 'Someone new';
    return any.length ? { ...standIn(nid, side, any), name } : { ...TYPICAL_B, id: nid, name, side };
  });
}

function screenSide(q: PanelQuery, ids: number[], side: 0 | 1): ScreenRider[] {
  return ids.map((id) => {
    const r = known(q, id);
    return { id, side, traits: hasData(r) ? riderTraits(r.sim, r.allTime) : null };
  });
}

/** The screen over the pool, the shortlist's sim jobs, and the routes to avoid. */
export function planPanel(q: PanelQuery, k = SHORTLIST_K): PanelPlan {
  const ours = oursOff(q);
  const routes = q.routes ?? ROUTE_POOL.routes;
  const their = new Map<PoolRoute, number[][]>();
  const theirsAt = (r: PoolRoute) => { let s = their.get(r); if (!s) their.set(r, (s = theirsOn(q, r, ours[0].length))); return s; };
  const oursAt = (r: PoolRoute) => (q.oursOn ? q.oursOn(r) : ours);
  const screened = q.oursOn
    ? routes.map((r) => screenRoutes(oursAt(r).map((l) => screenSide(q, l, 0)), theirsAt(r).map((l) => screenSide(q, l, 1)), [r])[0]).filter(Boolean).sort((a, b) => b.ours - a.ours)
    : screenRoutes(ours.map((l) => screenSide(q, l, 0)), (r) => theirsAt(r).map((l) => screenSide(q, l, 1)), routes);
  const shortlist = screened.slice(0, k);
  const avoid = screened.slice(Math.max(k, screened.length - PANEL_AVOID)).reverse();
  const jobs: PanelJob[] = [];
  for (const s of shortlist) {
    const th = theirsAt(s.route), us = oursAt(s.route), course = poolSimCourse(s.route);
    th.forEach((ids, k) => {
      const mine = us[k % us.length], avoidIds = new Set(mine);
      jobs.push({ routeId: s.route.routeId, k, course, riders: [...simSide(q, mine, 'home', avoidIds), ...simSide(q, ids, 'away', avoidIds)], seed: k + 1 });
    });
  }
  return { shortlist, avoid, screened, jobs, ours, screenRiders: screenDeltas(q, screened, [...shortlist, ...avoid], oursAt, theirsAt) };
}

/**
 * Per route (the shortlist's and the avoided ones), each rider's screen points against their average over the pool: why
 * the screen puts it high or low. Ours, and theirs over the line-ups they're in (at least two).
 */
function screenDeltas(q: PanelQuery, screened: RouteScore[], routes: RouteScore[], oursAt: (r: PoolRoute) => number[][], theirsAt: (r: PoolRoute) => number[][]): Map<number, RiderDelta[]> {
  const per = (r: RouteScore) => {
    const w = traitWeights(r.features), sum = new Map<string, [number, number]>(), us = oursAt(r.route);
    theirsAt(r.route).forEach((ids, k) => {
      const rs = [...screenSide(q, us[k % us.length], 0), ...screenSide(q, ids, 1)];
      expectedPoints(strengths(filled(rs), w)).forEach((p, i) => {
        if (rs[i].id <= 0 || !rs[i].traits) return;
        const key = `${rs[i].side}:${rs[i].id}`, x = sum.get(key) ?? [0, 0];
        sum.set(key, [x[0] + p, x[1] + 1]);
      });
    });
    return new Map([...sum].filter(([, [, n]]) => n >= 2).map(([key, [s, n]]) => [key, s / n]));
  };
  // The pool's average from every 6th route: enough for an average, a sixth of the cost.
  const avg = new Map<string, [number, number]>();
  for (const m of screened.filter((_, i) => i % 6 === 0).map(per)) for (const [key, p] of m) { const x = avg.get(key) ?? [0, 0]; avg.set(key, [x[0] + p, x[1] + 1]); }
  return new Map(routes.map((r) => [r.route.routeId, [...per(r)].flatMap(([key, points]) => {
    const [side, id] = key.split(':').map(Number), a = avg.get(key);
    return a ? [{ id, side: side as 0 | 1, name: q.riders.get(id)?.sim.name ?? `#${id}`, points, delta: points - a[0] / a[1] }] : [];
  })]));
}

/** One job's result as the panel keeps it: from the home side's view (ours ride home). */
export const panelRun = (b: Baseline): PanelRun => ({ home: b.points.home, away: b.points.away, win: b.win, draw: b.draw, riders: b.riders.map((r) => ({ id: r.id, points: r.points })) });

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const sd = (xs: number[]) => { const m = mean(xs); return xs.length > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)) : 0; };

/**
 * The shortlist's routes from the runs in so far (`runs[i]` for `plan.jobs[i]`, undefined until ridden), best first:
 * by our win chance against the stronger half of their line-ups. Routes with no runs yet are left out.
 */
export function panelRoutes(plan: PanelPlan, runs: (PanelRun | undefined)[]): PanelRoute[] {
  const byRoute = new Map<number, { job: PanelJob; run: PanelRun }[]>();
  plan.jobs.forEach((job, i) => {
    const run = runs[i];
    if (!run) return;
    byRoute.set(job.routeId, [...(byRoute.get(job.routeId) ?? []), { job, run }]);
  });
  // Each rider's points per route (over the line-ups they ride in), and their average over the routes ridden.
  const riderPts = new Map<number, Map<number, number>>();
  const names = new Map<number, { name: string; side: 0 | 1 }>();
  for (const [routeId, xs] of byRoute) {
    const sum = new Map<number, [number, number]>();
    for (const { job, run } of xs) {
      run.riders.forEach((r) => {
        const sr = job.riders.find((x) => x.id === r.id);
        if (!sr || sr.noData) return;
        const id = Math.abs(r.id);
        names.set(id, { name: sr.name, side: sr.side === 'home' ? 0 : 1 });
        const s = sum.get(id) ?? [0, 0];
        sum.set(id, [s[0] + r.points, s[1] + 1]);
      });
    }
    riderPts.set(routeId, new Map([...sum].filter(([, [, n]]) => n >= 2).map(([id, [s, n]]) => [id, s / n])));
  }
  const avg = new Map<number, number>();
  const cnt = new Map<number, number>();
  for (const m of riderPts.values()) for (const [id, p] of m) { avg.set(id, (avg.get(id) ?? 0) + p); cnt.set(id, (cnt.get(id) ?? 0) + 1); }
  for (const [id, s] of avg) avg.set(id, s / cnt.get(id)!);

  const screenOf = new Map(plan.shortlist.map((s) => [s.route.routeId, s]));
  const out: (PanelRoute & { perK: Map<number, number> })[] = [];
  for (const [routeId, xs] of byRoute) {
    const s = screenOf.get(routeId)!;
    const wins = xs.map((x) => x.run.win + x.run.draw / 2), margins = xs.map((x) => x.run.home - x.run.away);
    const half = [...wins].sort((a, b) => a - b).slice(0, Math.max(1, Math.ceil(wins.length / 2)));
    const riders = [...(riderPts.get(routeId) ?? [])].map(([id, points]) => ({ id, ...names.get(id)!, points, delta: points - avg.get(id)! }));
    out.push({
      route: s.route, features: s.features,
      ours: mean(xs.map((x) => x.run.home)), theirs: mean(xs.map((x) => x.run.away)),
      win: mean(wins), robust: mean(half), spread: sd(margins), winRange: [Math.min(...wins), Math.max(...wins)],
      screen: s.ours, tie: false, riders, done: xs.length,
      perK: new Map(xs.map((x, i) => [x.job.k, wins[i]])),
    });
  }
  out.sort((a, b) => b.robust - a.robust || b.win - a.win || a.route.routeId - b.route.routeId);
  const top = out[0];
  return out.map(({ perK, ...r }, i) => {
    if (i === 0) return { ...r, tie: true };
    // The gap to the best against its noise, paired over their line-ups (the same draws on both routes): a tie under 2 SE.
    const d = [...perK].flatMap(([k, w]) => (top.perK.has(k) ? [top.perK.get(k)! - w] : []));
    return { ...r, tie: d.length >= 2 && top.robust - r.robust < 2 * Math.max(0.01, sd(d) / Math.sqrt(d.length)) };
  });
}

/** The course in a few words: its type (as the line-up guess's route fit types it), length, climbing, and an uphill finish. */
export function courseWords(route: PoolRoute, f: CourseFeatures): string {
  const c = poolCourse(route), lc = lineupCourse(c), big = Math.max(0, ...c.climbs.map((x) => x.gain));
  const type = big >= 150 || lc.upPerKm >= 18 ? 'Mountain' : lc.flat && route.lapKm <= 4.5 && route.laps >= 3 ? 'Crit' : big >= 60 || lc.upPerKm >= 11 ? 'Hilly' : big >= 20 ? 'Rolling' : 'Flat';
  const parts = [`${type}, ${route.distanceKm.toFixed(1)} km, ${Math.round(route.climbM)} m up`];
  if (big >= 20) parts.push(`biggest climb ${Math.round(big)} m`);
  if (f.fin500 >= 2) parts.push(`finish rises ${f.fin500.toFixed(0)} %`);
  return parts.join(', ');
}

const signed = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;

/** Who gains or loses most there, in words: our riders, then theirs; "" when nobody moves REASON_MIN or more. */
export function riderWords(riders: RiderDelta[], ourMax = 3, theirMax = 2): string {
  const top = (side: 0 | 1, n: number) => riders.filter((r) => r.side === side && Math.abs(r.delta) >= REASON_MIN).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, n);
  const list = (rs: RiderDelta[]) => rs.map((r) => `${r.name} ${signed(r.delta)}`).join(', ');
  const ours = top(0, ourMax), theirs = top(1, theirMax);
  return [ours.length && list(ours), theirs.length && `theirs: ${list(theirs)}`].filter(Boolean).join('; ');
}

/**
 * The reason a route ranks where it does: who gains or loses on it against an average ladder route (the screen over the
 * pool), then against the other routes the sim rode (the shortlist; `sim` empty for an avoided route).
 */
export function whyWords(screen: RiderDelta[], sim: RiderDelta[] = []): string {
  const a = riderWords(screen), b = riderWords(sim);
  return [a && `Against an average ladder route: ${a}.`, b && `Against the other routes here: ${b}.`].filter(Boolean).join(' ') || 'Nobody gains or loses much here.';
}

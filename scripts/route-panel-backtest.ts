// TASK-101: the route panel's forecast on the route actually raced, against the real score. Per past fixture: the
// home side as it rode ("ours", as if declared), the away side as the panel draws it (PANEL_LINEUPS line-ups from the
// history before the start, nobody declared, the raced route's course for the route fit), the raced route from the
// pool, PANEL_RUNS runs per line-up: the panel's points, win chance and spread exactly as the page works them out.
// Beside it: the sim on the away side as it rode (how much the line-up guess costs), forecast.ts on vELO (actual
// line-ups), and the screen on the raced route against its pool mean (did the home side beat the forecast when the
// model favoured the route for it?). Nothing is fitted: held fixtures are scored as they are.
//
//   node_modules/.bin/rolldown scripts/route-panel-backtest.ts --platform node --format esm --file $S/rpb.mjs
//   RESULTS=…/data/ladder/results PROFILES=…/data/ladder/profiles HELD=a.txt,b.txt,c.txt SET=held|train N=400 \
//     FROM=2026-04-01 TO=2026-10-29 OUT=rpb.jsonl SLICE=k/n nice -n 19 node --max-old-space-size=8192 $S/rpb.mjs
//   python3 -I scripts/route-panel-backtest.py rpb.jsonl
//
// Run with nice -n 19.

import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { readFixtures, heldFrom } from './ladder-results';
import { parseProfile } from '../src/kernel/ladder/profile';
import { fromRaces, withBests } from '../src/kernel/scout/bests';
import { LINEUP, riderPower, type PastRace, type RiderPower } from '../src/kernel/scout/lineup';
import { forecast } from '../src/kernel/scout/forecast';
import { ROUTE_POOL } from '../src/kernel/scout/routeScreen';
import { PANEL_LINEUPS, PANEL_RUNS, panelRoutes, panelRun, planPanel, type PanelQuery, type PanelRider } from '../src/kernel/scout/routePanel';
import { simRider } from '../src/kernel/plan/rider';
import { behaviours } from '../src/kernel/plan/behaviour';
import { baseline } from '../src/kernel/plan/baseline';
import { RACE_SPREAD } from '../src/kernel/plan/hardtest';
import { simOptions } from '../src/kernel/plan/options';
import type { LineupRider } from '../src/kernel/model/lineup';
import type { Bests, RiderProfile } from '../src/kernel/model/types';

const env = process.env;
const DAY = 86_400_000;
const [SL, SN] = (env.SLICE ?? '0/1').split('/').map(Number);
const PROFILES = env.PROFILES!;
const fx = readFixtures(env.RESULTS!, heldFrom(env.HELD));
const hash = (s: string) => createHash('md5').update(s).digest('hex');
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const spread = simOptions().raceSpread ?? RACE_SPREAD;
const pool = new Map(ROUTE_POOL.routes.map((r) => [r.routeId, r]));

const profiles = new Map<number, RiderProfile | null>();
function profileOf(id: number): RiderProfile | null {
  if (!profiles.has(id)) {
    const f = `${PROFILES}/${id}.html`;
    let p: RiderProfile | null = null;
    try { if (existsSync(f)) p = parseProfile(readFileSync(f, 'utf8'), id); } catch { /* none */ }
    profiles.set(id, p);
  }
  return profiles.get(id)!;
}
const blank = (): Bests => ({ wkg: {}, w: {} });

/** The rider as they stood before the race day, as the panel builds them (the page's bests blank: from the profile's races). */
function riderOf(id: number, day: string): PanelRider | null {
  const p = profileOf(id);
  if (!p) return null;
  const lr: LineupRider = { id, name: String(id), side: 'home', notRacing: false, racesPlayed: null, bests: { d30: blank(), d90: blank(), all: blank() } };
  const prior = new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);
  return { sim: simRider(withBests(lr, p, Date.now(), day), p, prior, day), allTime: fromRaces(p, '', day) };
}

const held = env.SET !== 'train', from = Date.parse(env.FROM ?? '2026-04-01'), to = Date.parse(env.TO ?? '2026-10-29');
const picked = fx.filter((f) => f.held === held && f.t >= from && f.t < to && f.routeId && pool.has(f.routeId) && f.score)
  .sort((a, b) => hash(`rpb${a.key}`).localeCompare(hash(`rpb${b.key}`))).slice(0, Number(env.N ?? 400))
  .filter((_, k) => k % SN === SL);

// The history and each team's riders, from every fixture (a fixture's own and later ones are cut by the line-up guess's `at`).
const history = new Map<number, PastRace[]>(), teamRiders = new Map<string, { t: number; id: number }[]>();
for (const f of fx) for (const s of [0, 1] as const) for (const id of f.riders[s]) {
  history.set(id, [...(history.get(id) ?? []), { key: f.key, at: f.at, team: f.teams[s] }]);
  const k = norm(f.teams[s]);
  teamRiders.set(k, [...(teamRiders.get(k) ?? []), { t: f.t, id }]);
}

for (const f of picked) {
  const t0 = Date.now(), day = f.at.slice(0, 10), route = pool.get(f.routeId!)!;
  const cands = [...new Set((teamRiders.get(norm(f.teams[1])) ?? []).filter((x) => x.t < f.t && f.t - x.t <= LINEUP.yearDays * DAY).map((x) => x.id))];
  const riders = new Map<number, PanelRider>(), power = new Map<number, RiderPower>();
  for (const id of new Set([...f.riders[0], ...f.riders[1], ...cands])) {
    const r = riderOf(id, day), p = profileOf(id), pw = p && riderPower(p, f.at);
    if (r) riders.set(id, r);
    if (pw) power.set(id, pw);
  }
  const q: PanelQuery = {
    at: f.at, riders, power, history, routes: [route], sameSize: env.SAME_SIZE === '1', seed: parseInt(hash(f.key).slice(0, 8), 16),
    ours: { team: f.teams[0], candidates: f.riders[0], declared: f.riders[0], size: f.riders[0].length },
    theirs: { team: f.teams[1], candidates: cands, declared: [] },
  };
  const plan = planPanel(q, 1);
  const runs = plan.jobs.map((j) => panelRun(baseline(j.course, j.riders, PANEL_RUNS, spread, j.seed, behaviours(j.riders, []))));
  const [pr] = panelRoutes(plan, runs);
  // The sim on the away side as it rode: the panel's runs, one line-up.
  const actual = planPanel({ ...q, theirs: { ...q.theirs, candidates: f.riders[1], declared: f.riders[1], size: f.riders[1].length } }, 1);
  const oj = actual.jobs[0];
  const ob = baseline(oj.course, oj.riders, PANEL_RUNS * PANEL_LINEUPS, spread, 1, behaviours(oj.riders, []));
  const fc = forecast([...f.riders[0].map((id) => ({ id, side: 0 as const, rating: riders.get(id)?.sim.velo ?? null })), ...f.riders[1].map((id) => ({ id, side: 1 as const, rating: riders.get(id)?.sim.velo ?? null }))]);
  // The screen: the raced route's points for home against the pool's mean (the same line-ups of theirs).
  const all = planPanel({ ...q, routes: ROUTE_POOL.routes }, 0).screened;
  const favour = all.find((s) => s.route.routeId === route.routeId)!.ours - all.reduce((s, x) => s + x.ours, 0) / all.length;
  const rank = all.findIndex((s) => s.route.routeId === route.routeId) / (all.length - 1);
  appendFileSync(env.OUT!, JSON.stringify({
    key: f.key, held: f.held, at: f.at, routeId: route.routeId, route: route.name, real: f.score, n: [f.riders[0].length, f.riders[1].length],
    sizes: plan.jobs.map((j) => j.riders.filter((r) => r.side === 'away').length),
    panel: { ours: r3(pr.ours), theirs: r3(pr.theirs), win: r3(pr.win), robust: r3(pr.robust), spread: r3(pr.spread) },
    oracle: { ours: r3(ob.points.home), theirs: r3(ob.points.away), win: r3(ob.win + ob.draw / 2) },
    velo: fc ? { ours: r3(fc.a), theirs: r3(fc.b), win: r3(fc.win + fc.draw / 2) } : null,
    screen: r3(all.find((s) => s.route.routeId === route.routeId)!.ours), favour: r3(favour), rank: r3(rank),
    known: [f.riders[0].filter((id) => riders.has(id)).length, f.riders[1].filter((id) => riders.has(id)).length],
  }) + '\n');
  console.log(`${f.key} ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

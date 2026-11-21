// TASK-100: the route screen (src/kernel/scout/routeScreen.ts) against the full sim, and against real results.
//
//   node_modules/.bin/rolldown scripts/route-screen-bench.ts --platform node --format esm --file $S/rs.mjs
//   common env: RESULTS=…/data/ladder/results SHARES=…/data/ladder/shares-crawled PROFILES=…/data/ladder/profiles HELD=a.txt,b.txt,c.txt
//
// MODE=pool OUT=src/kernel/scout/routePool.json [MIN_USES=5] [POOL_TO=iso]
//   The ladder's route pool: every route (Zwift route id, from the result pages) raced MIN_USES+ times in the
//   year to POOL_TO (default: the last fixture), at its usual distance; the profile from the newest replay
//   at that distance (training races first).
// MODE=pick SET=train|held N=120 FROM=2026-03-01 TO=2026-10-28 OUT=keys.txt
//   Fixtures for the sim check: with a replay, both sides known, in the window; a fixed pseudo-random order.
// MODE=sim KEYS=keys.txt OUT=sim.jsonl [SAMPLES=8 RUNS=25 SEED=1 SLICE=k/n]
//   Per fixture: our side (home) as it rode; theirs (away) as SAMPLES line-ups drawn by lineup.ts from the
//   history before the start; every pool route ridden RUNS times per line-up by the full sim (as it ships,
//   typical behaviour), the same draws on every route (common random numbers). One header line per fixture
//   (riders' traits, line-ups) and one line per route (each line-up's per-rider mean points; home points of
//   even and odd runs, for the sim's own split-half noise).
// MODE=feats OUT=feats.json: the pool's course features, raw and scaled (for the fit, scripts/route-screen-fit.py).
// MODE=screen SIM=sim.jsonl,… OUT=screen.jsonl: the kernel's screen (SCREEN_COEF) on those fixtures, our points per route.
// MODE=real SET=train|held OUT=real.jsonl [SLICE=k/n]
//   Raced fixtures: the riders as they rode, the course of the replay; the screen's points and forecast.ts's
//   against the real score; each rider's traits and real points (for a fit on real results).
//
// Run with nice -n 19. Held fixtures (md5(event) mod 5 = 0, or in HELD) are never fitted on.

import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFixtures, heldFrom, type Fixture } from './ladder-results';
import { parseReplay } from '../src/kernel/ladder/replay';
import { parseProfile } from '../src/kernel/ladder/profile';
import { unpackShare } from '../src/kernel/share/gist';
import { lineupOfRace } from '../src/kernel/scout/fromRace';
import { fromRaces, withBests } from '../src/kernel/scout/bests';
import { guessLineup, LINEUP, lineupCourse, riderPower, type LineupCourse, type PastRace } from '../src/kernel/scout/lineup';
import { forecast } from '../src/kernel/scout/forecast';
import { courseFeatures, poolCourse, poolSimCourse, riderTraits, ROUTE_POOL, scaledFeatures, screenCourse, screenRoutes, type ScreenRider } from '../src/kernel/scout/routeScreen';
import { simOfRace } from '../src/kernel/plan/live';
import { simRider, type SimRider } from '../src/kernel/plan/rider';
import { behaviours } from '../src/kernel/plan/behaviour';
import { drawRun, raceRun } from '../src/kernel/plan/racing';
import { masterOf, result } from '../src/kernel/plan/baseline';
import { RACE_SPREAD } from '../src/kernel/plan/hardtest';
import { simOptions } from '../src/kernel/plan/options';
import type { LineupRider } from '../src/kernel/model/lineup';
import type { Bests, RaceData, RiderProfile } from '../src/kernel/model/types';

const env = process.env, MODE = env.MODE!;
const DAY = 86_400_000;
const [SL, SN] = (env.SLICE ?? '0/1').split('/').map(Number);
const SHARES = env.SHARES!, PROFILES = env.PROFILES!;
const fx = readFixtures(env.RESULTS!, heldFrom(env.HELD));
const hasShare = new Set(readdirSync(SHARES).filter((f) => f.endsWith('.zra')).map((f) => f.slice(0, -4)));
const hash = (s: string) => createHash('md5').update(s).digest('hex');
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const r1 = (v: number) => Math.round(v * 10) / 10;

async function loadRace(key: string): Promise<RaceData> {
  const shared = await unpackShare(readFileSync(`${SHARES}/${key}.zra`, 'utf8'));
  const race = parseReplay(shared.replay);
  for (const r of race.riders) r.profile = shared.profiles.find((p) => p.id === r.id) ?? null;
  return race;
}

// ── MODE=pool ──────────────────────────────────────────────────────────────────────────────────
async function makePool() {
  const to = env.POOL_TO ? Date.parse(env.POOL_TO) : fx[fx.length - 1].t, from = to - 365 * DAY, min = Number(env.MIN_USES ?? 5);
  const year = fx.filter((f) => f.routeId && f.t > from && f.t <= to);
  const uses = new Map<number, Fixture[]>();
  for (const f of year) uses.set(f.routeId!, [...(uses.get(f.routeId!) ?? []), f]);
  const routes = [];
  for (const [routeId, fs] of [...uses].filter(([, fs]) => fs.length >= min).sort((a, b) => b[1].length - a[1].length)) {
    // Replays on the route, newest first, training races before held ones.
    const cands = fx.filter((f) => f.routeId === routeId && hasShare.has(f.key)).sort((a, b) => Number(a.held) - Number(b.held) || b.t - a.t).slice(0, 8);
    const courses = [];
    for (const f of cands) {
      try {
        const race = await loadRace(f.key), c = lineupOfRace(race).course;
        if (c) courses.push({ f, c, name: race.routeName, world: race.world });
      } catch { /* skipped */ }
    }
    if (!courses.length) { console.log(`no replay for ${routeId} ${fs[0].route}`); continue; }
    // The usual distance: the commonest to 0.1 km among the race days on the route in the year.
    const dist = new Map<number, number>();
    for (const f of fs) for (const x of courses) if (x.f.key === f.key) dist.set(r1(x.c.distanceKm), (dist.get(r1(x.c.distanceKm)) ?? 0) + 1);
    const all = new Map<number, number>();
    for (const x of courses) all.set(r1(x.c.distanceKm), (all.get(r1(x.c.distanceKm)) ?? 0) + 1);
    const usual = [...(dist.size ? dist : all)].sort((a, b) => b[1] - a[1])[0][0];
    const { c, name, world } = courses.find((x) => Math.abs(x.c.distanceKm - usual) < 0.15)!;
    routes.push({
      routeId, name: fs[fs.length - 1].route ?? name, world: fs[fs.length - 1].world ?? world, uses: fs.length,
      distanceKm: Math.round(c.distanceKm * 1000) / 1000, leadInKm: Math.round(c.leadInKm * 1000) / 1000, lapKm: Math.round(c.lapKm * 1000) / 1000, laps: c.laps,
      climbM: c.climbM, climbs: c.climbs, alt: c.alt.map(r1),
    });
    if (name !== fs[0].route) console.log(`name: page ${fs[0].route}, replay ${name}`);
  }
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  writeFileSync(env.OUT!, JSON.stringify({ from: iso(from), to: iso(to), routes }) + '\n');
  console.log(`${routes.length} routes, ${year.length} fixtures in the year, ${routes.reduce((s, r) => s + r.uses, 0)} on the pool's routes`);
}

// ── MODE=pick ──────────────────────────────────────────────────────────────────────────────────
function pick() {
  const from = Date.parse(env.FROM ?? '2026-03-01'), to = Date.parse(env.TO ?? '2026-10-29'), held = env.SET === 'held';
  const ok = fx.filter((f) => f.held === held && f.t >= from && f.t < to && hasShare.has(f.key) && f.routeId && f.score);
  const keys = ok.map((f) => f.key).sort((a, b) => hash(`rs${a}`).localeCompare(hash(`rs${b}`))).slice(0, Number(env.N ?? 120));
  writeFileSync(env.OUT!, keys.join('\n') + '\n');
  console.log(`${keys.length} of ${ok.length}`);
}

// ── Riders ─────────────────────────────────────────────────────────────────────────────────────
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

/** The rider as they stood before the race day: the sim's rider and their all-time bests; null without a profile. */
function riderOf(id: number, side: 'home' | 'away', day: string, p = profileOf(id)): { sr: SimRider; all: Bests } | null {
  if (!p) return null;
  const lr: LineupRider = { id, name: String(id), side, notRacing: false, racesPlayed: null, bests: { d30: blank(), d90: blank(), all: blank() } };
  const prior = new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);
  const sr = simRider(withBests(lr, p, Date.now(), day), p, prior, day);
  return { sr, all: fromRaces(p, '', day) };
}

/** A stand-in for a rider nobody knows: the average of their side's known riders. */
function standIn(id: number, side: 'home' | 'away', known: SimRider[]): SimRider {
  const m = (f: (r: SimRider) => number) => known.reduce((s, r) => s + f(r), 0) / known.length;
  const vs = known.filter((r) => r.velo);
  return {
    id, name: 'new', side, weightKg: m((r) => r.weightKg), cp: m((r) => r.cp), wPrime: m((r) => r.wPrime), p5: m((r) => r.p5), p15: m((r) => r.p15), cda: m((r) => r.cda),
    curve: known[0].curve?.map((_, k) => m((r) => r.curve?.[k] ?? 0)), from: 'typical', noData: true, ml: null,
    velo: vs.length ? vs.reduce((s, r) => s + r.velo!, 0) / vs.length : null,
  };
}

// ── MODE=sim ───────────────────────────────────────────────────────────────────────────────────
async function sim() {
  const keys = readFileSync(env.KEYS!, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean).filter((_, k) => k % SN === SL);
  const S = Number(env.SAMPLES ?? 8), RUNS = Number(env.RUNS ?? 25), SEED = Number(env.SEED ?? 1);
  const spread = simOptions().raceSpread ?? RACE_SPREAD;
  const history = new Map<number, PastRace[]>(), teamRiders = new Map<string, { t: number; id: number }[]>();
  for (const f of fx) for (const s of [0, 1] as const) for (const id of f.riders[s]) {
    history.set(id, [...(history.get(id) ?? []), { key: f.key, at: f.at, team: f.teams[s] }]);
    const k = norm(f.teams[s]);
    teamRiders.set(k, [...(teamRiders.get(k) ?? []), { t: f.t, id }]);
  }
  const byKey = new Map(fx.map((f) => [f.key, f]));
  const routes = ROUTE_POOL.routes.map((r) => ({ r, c: poolSimCourse(r) }));
  for (const key of keys) {
    const t0 = Date.now(), f = byKey.get(key)!, day = f.at.slice(0, 10);
    const cands = [...new Set((teamRiders.get(norm(f.teams[1])) ?? []).filter((x) => x.t < f.t && f.t - x.t <= LINEUP.yearDays * DAY).map((x) => x.id))];
    // TASK-99: their riders' power, and per route its course: the line-up shifts a little with the route. The same seed on every route.
    const power = new Map(cands.flatMap((id) => { const p = profileOf(id), x = p && riderPower(p, f.at); return x ? [[id, x] as const] : []; }));
    const seed = parseInt(hash(key).slice(0, 8), 16);
    const sampleOn = (course: LineupCourse | undefined) => guessLineup({ team: f.teams[1], at: f.at, candidates: cands, size: f.riders[1].length, history, power, course }).samples(S, seed);
    const known = new Map<number, { sr: SimRider; all: Bests } | null>();
    const get = (id: number, side: 'home' | 'away') => {
      if (!known.has(id)) known.set(id, riderOf(id, side, day));
      return known.get(id)!;
    };
    const sideOf = (ids: number[], side: 'home' | 'away') => {
      const ks = ids.flatMap((id) => (id > 0 && get(id, side) ? [{ ...get(id, side)!.sr, side }] : []));
      const pool = ks.length ? ks : [...known.values()].flatMap((x) => (x ? [{ ...x.sr, side }] : []));
      return ids.map((id) => (id > 0 && get(id, side) ? { ...get(id, side)!.sr, side } : standIn(id < 0 ? id : -id, side, pool)));
    };
    const ours = sideOf(f.riders[0], 'home');
    const traitsOf = (ids: number[]) => { for (const id of ids) if (id > 0) get(id, 'away'); };
    const actualSamples = sampleOn(undefined);
    traitsOf(actualSamples.flat());
    const header = { type: 'fixture', key, held: f.held, at: f.at, routeId: f.routeId, score: f.score, teams: f.teams, ours: f.riders[0], samples: actualSamples, actual: f.riders[1] };
    const rows: string[] = [];
    for (const { r, c } of routes) {
      const samples = sampleOn(lineupCourse(poolCourse(r)));
      const per = samples.map((ids, k) => {
        // A rider on both sides (moved teams): the away copy goes by a negative id so the sim keeps them apart.
        const theirs = sideOf(ids, 'away').map((x) => (f.riders[0].includes(x.id) ? { ...x, id: -x.id } : x));
        const riders = [...ours, ...theirs], bs = behaviours(riders, []);
        const master = masterOf(riders, SEED * 1000 + k), pts = new Float64Array(riders.length);
        let he = 0, ho = 0;
        for (let j = 0; j < RUNS; j++) {
          const run = raceRun(c, drawRun(c, riders, bs, spread, master), bs);
          const res = result(riders, run.finish);
          for (let i = 0; i < riders.length; i++) pts[i] += res.pts[i] / RUNS;
          if (j % 2) ho += res.team.home; else he += res.team.home;
        }
        return { pts: [...pts].map((v) => Math.round(v * 1000) / 1000), he: he / Math.ceil(RUNS / 2), ho: ho / Math.floor(RUNS / 2) };
      });
      rows.push(JSON.stringify({ type: 'route', key, routeId: r.routeId, samples, per }));
    }
    const traits = Object.fromEntries([...known].flatMap(([id, x]) => (x ? [[id, riderTraits(x.sr, x.all)]] : [])));
    appendFileSync(env.OUT!, [JSON.stringify({ ...header, traits }), ...rows].join('\n') + '\n');
    console.log(`${key} ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
}

// ── MODE=real ──────────────────────────────────────────────────────────────────────────────────
async function real() {
  const held = env.SET === 'held', from = Date.parse(env.FROM ?? '2024-01-01');
  const mine = fx.filter((f) => f.held === held && f.t >= from && hasShare.has(f.key) && f.score).filter((_, k) => k % SN === SL);
  for (const f of mine) {
    try {
      const race = await loadRace(f.key), s = simOfRace(race);
      if (!s) continue;
      const day = s.day;
      const side = (r: SimRider) => (r.side === 'home' ? 0 : 1) as 0 | 1;
      const allOf = (id: number) => { const p = race.riders.find((x) => x.id === id)?.profile; return p ? fromRaces(p, '', day) : undefined; };
      const sr: ScreenRider[] = s.riders.map((r) => ({ id: r.id, side: side(r), traits: r.noData ? null : riderTraits(r, allOf(r.id)) }));
      const rc = lineupOfRace(race).course;
      if (!rc) continue;
      const feats = courseFeatures(rc, s.course);
      const scr = screenCourse(feats, [sr.filter((r) => r.side === 0)], [sr.filter((r) => r.side === 1)]);
      const fc = forecast(s.riders.map((r) => ({ id: r.id, side: side(r), rating: r.velo ?? null })));
      // Real points per rider: by line time, DQ and DNF none.
      const fin = race.riders.filter((r) => r.lineTime !== null && !r.dq).sort((a, b) => a.lineTime! - b.lineTime!);
      const pts = Object.fromEntries(fin.map((r, i) => [r.id, Math.max(0, 10 - i)]));
      appendFileSync(env.OUT!, JSON.stringify({
        key: f.key, held: f.held, at: f.at, routeId: f.routeId, score: f.score, n: s.riders.length,
        screen: [scr.ours, scr.theirs], velo: fc ? [fc.a, fc.b, fc.win, fc.draw] : null,
        raw: feats, g: scaledFeatures(feats), riders: s.riders.map((r, i) => ({ id: r.id, side: side(r), x: sr[i].traits, pts: pts[r.id] ?? 0 })),
      }) + '\n');
    } catch (e) { console.log(f.key, String(e).slice(0, 200)); }
  }
}

// ── MODE=screen ────────────────────────────────────────────────────────────────────────────────
/** The kernel's screen on the sim check's fixtures (SIM=file,file): our points per route, as the app would rank them. */
function screen() {
  const byId = new Map(ROUTE_POOL.routes.map((r) => [r.routeId, r]));
  type Head = { key: string; ours: number[]; samples: number[][]; traits: Record<string, (number | null)[]> };
  const flush = (h: Head | null, per: Map<number, number[][]>) => {
    if (!h) return;
    const sr = (id: number, side: 0 | 1): ScreenRider => ({ id, side, traits: id > 0 && h.traits[id] ? h.traits[id].map((v) => v ?? NaN) : null });
    const t0 = performance.now();
    const ranked = screenRoutes([h.ours.map((id) => sr(id, 0))], (r) => (per.get(r.routeId) ?? h.samples).map((ids) => ids.map((id) => sr(id, 1))), [...byId.values()].filter((r) => !per.size || per.has(r.routeId)));
    const ms = performance.now() - t0;
    appendFileSync(env.OUT!, JSON.stringify({ key: h.key, ms, ours: Object.fromEntries(ranked.map((r) => [r.route.routeId, r.ours])) }) + '\n');
  };
  for (const file of env.SIM!.split(',')) {
    let h: Head | null = null, per = new Map<number, number[][]>();
    for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
      const o = JSON.parse(line);
      if (o.type === 'fixture') { flush(h, per); h = o; per = new Map(); } else if (o.samples) per.set(o.routeId, o.samples);
    }
    flush(h, per);
  }
}

if (MODE === 'pool') await makePool();
else if (MODE === 'pick') pick();
else if (MODE === 'sim') await sim();
else if (MODE === 'real') await real();
else if (MODE === 'screen') screen();
else if (MODE === 'feats') writeFileSync(env.OUT!, JSON.stringify(Object.fromEntries(ROUTE_POOL.routes.map((r) => { const f = courseFeatures(poolCourse(r), poolSimCourse(r)); return [r.routeId, { name: r.name, raw: f, g: scaledFeatures(f) }]; }))) + '\n');
else console.log('MODE=pool|pick|sim|real|feats');

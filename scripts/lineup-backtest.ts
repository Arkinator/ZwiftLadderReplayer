// TASK-98: the line-up guess (src/kernel/scout/lineup.ts) backtested against turnout alone on past
// ladder fixtures, strictly in time order: every fixture is predicted from the races before its start,
// and the score's weights from fits on earlier training fixtures only (refitted every quarter).
//
// History: the Ladder HUD's crawled result pages (zwiftLadderBuddy data/ladder/results/<id>.html): who
// rode for which side, the start time, the Zwift event id. A side is the data-winner group of the
// result table (in a draw, or without the flag, the riders' team badges settle it).
//
// Held fixtures (never fitted on, reported at the end): Zwift event ids with md5(id) mod 5 = 0 (the
// gates' 2,785 and courseBench's held races) and any id in the HELD files (the 307 bench, races-c3).
//
//   node_modules/.bin/rolldown scripts/lineup-backtest.ts --platform node --format esm --file /tmp/x/lineup.mjs
//   RESULTS=…/data/ladder/results HELD=a.txt,b.txt EVAL=train|held FEATURES=share,since,… nice -n 19 node /tmp/x/lineup.mjs
// EVAL=train scores the training fixtures out of time (for choosing features); held: the held ones.
// ABLATE=1 (SLICE=k/n): turnout refitted, each feature added, each left out. FEATURES: the weights fitted (newRider is always in); none: all. FIT=1 prints the weights fitted on
// every training fixture, for LINEUP_COEF (SE=1: with their 95 % CIs, cluster-robust by fixture). OUT=file: one JSON line per held side, for later checks.
// BASE=features: score against the model with those features (refitted the same way) instead of turnout; adds the log-likelihood per side.
// TASK-99 (route fit): COURSES=courseBench's meta.jsonl (the fixtures' courses), PROFILES=the ladder profiles directory (the riders' power).

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseProfile } from '../src/kernel/ladder/profile';
import { featureVector, inclusion, LINEUP, LINEUP_COEF, lineupFeatures, riderPower, setLogLik, type LineupCourse, type LineupFeatures, type PastRace } from '../src/kernel/scout/lineup';
import { turnout } from '../src/kernel/scout/turnout';
import { mulberry32 } from '../src/kernel/plan/random';
import type { RiderProfile } from '../src/kernel/model/types';

const env = process.env;
const DAY = 24 * 3600 * 1000;
type Coef = Record<string, number>;
type Key = string;

interface Fixture { key: string; at: string; t: number; teams: [string, string]; riders: [number[], number[]]; held: boolean; route: string }

// 1. Fixtures from the result pages.
function readFixtures(dir: string, heldIds: Set<string>): Fixture[] {
  const out: Fixture[] = [];
  const n = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    const html = readFileSync(`${dir}/${f}`, 'utf8');
    const at = /seasonForDate\("([^"]+)"\)/.exec(html)?.[1];
    const teams = [...html.matchAll(/class="teamOpener[^"]*"\s+data-team="([^"]*)"/g)].map((m) => dec(m[1]));
    if (!at || teams.length < 2) continue;
    const event = /\/flybyfitfiles\/(\d+)"/.exec(html)?.[1];
    const score = /\s(\d+)-(\d+)\s/.exec(dec(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? ''));
    const route = /^(.*?) \([^()]*\) \|/.exec(dec(/<meta property="og:description" content="([^"]*)"/.exec(html)?.[1] ?? ''))?.[1] ?? '';
    const rows: { id: number; badge: string; w: number }[] = [];
    for (const row of html.split('<tr data-rider-id=').slice(1)) {
      const id = Number(/locationOpen\('\/profile\/(\d+)'\)/.exec(row)?.[1]);
      if (!id || rows.some((r) => r.id === id) || /data-is-nonladder="true"/.test(row.slice(0, 200))) continue;
      rows.push({ id, badge: n(dec(/badge-sm bg-\w+'[^>]*>([^<]*)</.exec(row)?.[1]?.trim() ?? '')), w: Number(/data-winner="(\d)"/.exec(row)?.[1] ?? -1) });
    }
    // Which data-winner group is home: the score says, or in a draw a badge naming a team.
    const hs = score ? +score[1] : null, as = score ? +score[2] : null;
    let homeW = hs !== null && as !== null && hs !== as ? (hs > as ? 1 : 0) : null;
    for (const r of rows) {
      if (homeW !== null || r.w < 0) break;
      if (r.badge === n(teams[0])) homeW = r.w;
      else if (r.badge === n(teams[1])) homeW = 1 - r.w;
    }
    const badges = [...new Set(rows.map((r) => r.badge))];
    const byBadge = (b: string) => {
      if (b === n(teams[0])) return 0;
      if (b === n(teams[1])) return 1;
      const o = badges.length === 2 ? badges.find((x) => x !== b)! : '';
      return o === n(teams[0]) ? 1 : o === n(teams[1]) ? 0 : -1;
    };
    const riders: [number[], number[]] = [[], []];
    for (const r of rows) {
      const side = homeW !== null && r.w >= 0 ? (r.w === homeW ? 0 : 1) : byBadge(r.badge);
      if (side >= 0) riders[side].push(r.id);
    }
    if (!riders[0].length || !riders[1].length || n(teams[0]) === n(teams[1])) continue;
    const key = event ?? `r${f.replace('.html', '')}`;
    // Copies, so the page's text can go (a regex match keeps its whole string alive).
    const own = (x: string) => JSON.parse(JSON.stringify(x)) as string;
    out.push({ key: own(key), at: own(at), t: Date.parse(at), teams: [own(teams[0]), own(teams[1])], riders, held: !!event && (md5mod5(event) || heldIds.has(event)), route: own(route) });
  }
  return out.sort((a, b) => a.t - b.t);
}

const md5mod5 = (id: string) => BigInt(`0x${createHash('md5').update(id).digest('hex')}`) % 5n === 0n;
function dec(s: string): string {
  return s.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, x) => String.fromCodePoint(+x));
}

// 1b. TASK-99, route fit: each fixture's course (COURSES: courseBench's meta.jsonl, by Zwift event id;
// else the route's median over it, by name), typed as scripts/coursebench.py does; and each rider's
// power from their profile's races (PROFILES: the ladder profiles directory).
interface MetaRow { race: string; route: string; km: number; laps: number | null; lapKm: number | null; upPerKm: number; climbs: { gain: number }[] }

function ctype(m: MetaRow): string {
  const big = Math.max(0, ...m.climbs.map((c) => c.gain));
  if (big >= 150 || m.upPerKm >= 18) return 'mountain';
  if (m.lapKm && m.lapKm <= 4.5 && (m.laps ?? 0) >= 3 && big < 60) return 'crit';
  if (big >= 60 || m.upPerKm >= 11) return 'hilly';
  return big >= 20 ? 'rolling' : 'flat';
}

function readCourses(file: string): { byKey: Map<string, LineupCourse>; byRoute: Map<string, LineupCourse> } {
  const byKey = new Map<string, LineupCourse>(), byName = new Map<string, LineupCourse[]>();
  for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    const m = JSON.parse(line) as MetaRow, t = ctype(m);
    const c = { upPerKm: m.upPerKm, flat: t === 'flat' || t === 'crit' };
    byKey.set(m.race, c);
    byName.set(m.route, [...(byName.get(m.route) ?? []), c]);
  }
  // A race without its own course: its route's median climbing and majority type.
  const byRoute = new Map<string, LineupCourse>();
  for (const [r, cs] of byName) byRoute.set(r, { upPerKm: cs.map((c) => c.upPerKm).sort((a, b) => a - b)[cs.length >> 1], flat: cs.filter((c) => c.flat).length * 2 > cs.length });
  return { byKey, byRoute };
}

/** Per rider, their profile's races with power (only what riderPower reads). */
type PowerRace = { date: string; curveWkg: Record<number, number>; curveW: Record<number, number> };
function readPower(dir: string, want: Set<number>): Map<number, PowerRace[]> {
  const out = new Map<number, PowerRace[]>();
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    const id = Number(f.replace('.html', ''));
    if (!want.has(id)) continue;
    try {
      const p = parseProfile(readFileSync(`${dir}/${f}`, 'utf8'), id);
      out.set(id, p.races.filter((r) => r.curveWkg[1200] > 0).map((r) => ({
        date: JSON.parse(JSON.stringify(r.date)) as string,
        curveWkg: { 15: r.curveWkg[15], 60: r.curveWkg[60], 1200: r.curveWkg[1200] },
        curveW: { 1200: r.curveW[1200] },
      })));
    } catch { /* not a profile */ }
  }
  return out;
}

// 2. Per fixture side: the candidates (anyone who rode for the team in the year before), their
// features, turnout, and who rode.
interface Side {
  key: string; t: number; held: boolean; size: number;
  ids: number[]; x: number[][]; chosen: boolean[]; turnout: number[];
  newcomers: number; newRate: number; feats: LineupFeatures[];
}

function sides(fx: Fixture[], courses: ReturnType<typeof readCourses> | null, power: Map<number, PowerRace[]> | null): Side[] {
  const history = new Map<number, PastRace[]>();
  const teamRiders = new Map<string, { t: number; id: number }[]>();
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const out: Side[] = [];
  for (const f of fx) {
    for (const s of [0, 1] as const) {
      const team = f.teams[s];
      const seen = (teamRiders.get(norm(team)) ?? []).filter((r) => f.t - r.t <= LINEUP.yearDays * DAY);
      const ids = [...new Set(seen.map((r) => r.id))].sort((a, b) => a - b);
      const rode = new Set(f.riders[s]);
      const course = courses?.byKey.get(f.key) ?? courses?.byRoute.get(f.route);
      const pw = new Map(ids.flatMap((id) => { const x = power?.get(id) && riderPower({ races: power.get(id)! }, f.at); return x ? [[id, x] as const] : []; }));
      const { features, newRate } = lineupFeatures({ team, at: f.at, candidates: ids, history, power: pw, course });
      // Turnout as the page has it (turnout.ts), from the candidates' race lists by day.
      const profiles = ids.map((id) => ({ id, races: (history.get(id) ?? []).map((r) => ({ eventId: Number(r.key) || null, date: r.at.slice(0, 10), team: r.team, opponent: '' })) }) as unknown as RiderProfile);
      const to = turnout(team, profiles, f.t);
      out.push({
        key: f.key, t: f.t, held: f.held, size: f.riders[s].length, ids,
        x: ids.map((id) => Object.values(featureVector(features.get(id)!))),
        chosen: ids.map((id) => rode.has(id)),
        turnout: ids.map((id) => (to.get(id)?.pct ?? 0) / 100),
        newcomers: f.riders[s].filter((id) => !ids.includes(id)).length,
        newRate,
        feats: ids.map((id) => features.get(id)!),
      });
    }
    // Only after both sides are predicted does the fixture join the history.
    for (const s of [0, 1] as const) for (const id of f.riders[s]) {
      const h = history.get(id) ?? [];
      h.push({ key: f.key, at: f.at, team: f.teams[s] });
      history.set(id, h);
      const tr = teamRiders.get(norm(f.teams[s])) ?? [];
      tr.push({ t: f.t, id });
      teamRiders.set(norm(f.teams[s]), tr);
    }
  }
  return out;
}

// 3. The fit: weights maximising the chosen sets' likelihood under the fixed-size model.
const XKEYS = Object.keys(LINEUP_COEF).filter((k) => k !== 'newRider' && k !== 'newRate');
const KEYS = [...XKEYS, 'newRider', 'newRate'];

function scores(s: Side, c: Coef): number[] {
  const sc = s.x.map((x) => XKEYS.reduce((a, k, j) => a + c[k] * x[j], 0));
  const nw = c.newRider + c.newRate * Math.log(s.newRate + 0.01);
  return [...sc, ...Array.from({ length: LINEUP.newSlots }, () => nw)];
}

function fit(train: Side[], use: Set<Key>, start?: Coef, iters = 250): Coef {
  const c = { ...(start ?? Object.fromEntries(KEYS.map((k) => [k, k === 'share' ? 1 : k === 'newRider' ? -3 : 0]))) } as Coef;
  for (const k of KEYS) if (!use.has(k)) c[k] = 0;
  const m = Object.fromEntries(KEYS.map((k) => [k, 0])) as Coef, v = { ...m };
  const lr = 0.05, l2 = 1e-3;
  for (let it = 1; it <= iters; it++) {
    const g = Object.fromEntries(KEYS.map((k) => [k, 0])) as Coef;
    let n = 0;
    for (const s of train) {
      const k = Math.min(s.size, s.ids.length + LINEUP.newSlots);
      const chosen = [...s.chosen, ...Array.from({ length: LINEUP.newSlots }, (_, i) => i < Math.min(s.newcomers, k - s.chosen.filter(Boolean).length))];
      if (chosen.filter(Boolean).length !== k) continue;
      const { grad } = setLogLik(scores(s, c), chosen);
      s.x.forEach((x, i) => XKEYS.forEach((key, j) => { g[key] += grad[i] * x[j]; }));
      for (let i = s.ids.length; i < grad.length; i++) { g.newRider += grad[i]; g.newRate += grad[i] * Math.log(s.newRate + 0.01); }
      n++;
    }
    for (const k of KEYS) {
      if (!use.has(k)) continue;
      const gk = g[k] / n - l2 * c[k];
      m[k] = 0.9 * m[k] + 0.1 * gk;
      v[k] = 0.999 * v[k] + 0.001 * gk * gk;
      c[k] += (lr * (m[k] / (1 - 0.9 ** it))) / (Math.sqrt(v[k] / (1 - 0.999 ** it)) + 1e-8);
    }
  }
  return c;
}

// 4. Scoring: Brier per rider (the candidates, and the riders the history didn't know at 0), the
// top-N hit rate (N the riders who rode), and the same with half the line-up declared.
interface Score { key: string; brier: number[]; hit: number; brierD: number[] | null; hitD: number | null; ll?: number | null }

function score(s: Side, p: number[], openP: ((declared: Set<number>) => number[]) | null, rnd: () => number): Score {
  const brier = s.ids.map((_, i) => (p[i] - (s.chosen[i] ? 1 : 0)) ** 2);
  for (let i = 0; i < s.newcomers; i++) brier.push(1);
  const top = (q: number[], pool: number[], n: number) => pool.sort((a, b) => q[b] - q[a] || a - b).slice(0, n);
  const hit = top(p, s.ids.map((_, i) => i), s.size).filter((i) => s.chosen[i]).length / s.size;
  // Half the known riders declared, at random; the rest guessed.
  const inIds = s.ids.map((_, i) => i).filter((i) => s.chosen[i]);
  const d = Math.floor(s.size / 2);
  if (!openP || inIds.length < d || d === 0 || s.size - d < 1) return { key: s.key, brier, hit, brierD: null, hitD: null };
  const declared = new Set(inIds.sort(() => rnd() - 0.5).slice(0, d));
  const q = openP(declared);
  const rest = s.ids.map((_, i) => i).filter((i) => !declared.has(i));
  const brierD = rest.map((i) => (q[i] - (s.chosen[i] ? 1 : 0)) ** 2);
  for (let i = 0; i < s.newcomers; i++) brierD.push(1);
  const hitD = top(q, rest, s.size - d).filter((i) => s.chosen[i]).length / (s.size - d);
  return { key: s.key, brier, hit, brierD, hitD };
}

function modelP(s: Side, c: Coef, declared = new Set<number>()): number[] {
  const open = s.ids.map((_, i) => i).filter((i) => !declared.has(i));
  const sc = scores(s, c);
  const pool = [...open.map((i) => sc[i]), ...sc.slice(s.ids.length)];
  const incl = inclusion(pool, s.size - declared.size);
  const p = s.ids.map((_, i) => (declared.has(i) ? 1 : 0));
  open.forEach((i, j) => { p[i] = incl[j]; });
  return p;
}

/** The side's chosen set's log-likelihood under the weights (null where the set can't be built). */
function sideLL(s: Side, c: Coef): number | null {
  const ch = chosenSet(s);
  return ch ? setLogLik(scores(s, c), ch).ll : null;
}

function chosenSet(s: Side): boolean[] | null {
  const k = Math.min(s.size, s.ids.length + LINEUP.newSlots);
  const chosen = [...s.chosen, ...Array.from({ length: LINEUP.newSlots }, (_, i) => i < Math.min(s.newcomers, k - s.chosen.filter(Boolean).length))];
  return chosen.filter(Boolean).length === k ? chosen : null;
}

/** Per fixture, the log-likelihood's gradient in the weights used (the score's sum over its sides). */
function gradients(sides: Side[], use: Key[], c: Coef): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const s of sides) {
    const ch = chosenSet(s);
    if (!ch) continue;
    const { grad } = setLogLik(scores(s, c), ch);
    const g = out.get(s.key) ?? use.map(() => 0);
    use.forEach((key, u) => {
      const j = XKEYS.indexOf(key);
      if (j >= 0) s.x.forEach((x, i) => { g[u] += grad[i] * x[j]; });
      else for (let i = s.ids.length; i < grad.length; i++) g[u] += grad[i] * (key === 'newRider' ? 1 : Math.log(s.newRate + 0.01));
    });
    out.set(s.key, g);
  }
  return out;
}

/** The weights' cluster-robust (by fixture) standard errors: H⁻¹ (Σ g gᵀ) H⁻¹, H by finite differences. */
function robustSE(sides: Side[], use: Key[], c: Coef): number[] {
  const n = use.length, eps = 1e-3;
  const total = (cc: Coef) => [...gradients(sides, use, cc).values()].reduce((a, g) => a.map((v, i) => v + g[i]), use.map(() => 0));
  const H = use.map((k) => {
    const up = total({ ...c, [k]: c[k] + eps }), dn = total({ ...c, [k]: c[k] - eps });
    return up.map((v, i) => -(v - dn[i]) / (2 * eps));
  });
  const B = use.map(() => use.map(() => 0));
  for (const g of gradients(sides, use, c).values()) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) B[i][j] += g[i] * g[j];
  const Hi = invert(H.map((r, i) => r.map((v, j) => (v + H[j][i]) / 2)));
  const V = mul(mul(Hi, B), Hi);
  return use.map((_, i) => Math.sqrt(Math.max(0, V[i][i])));
}

const mul = (a: number[][], b: number[][]) => a.map((r) => b[0].map((_, j) => r.reduce((s, v, k) => s + v * b[k][j], 0)));
function invert(m: number[][]): number[][] {
  const n = m.length, a = m.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i];
    for (let j = 0; j < 2 * n; j++) a[i][j] /= d;
    for (let r = 0; r < n; r++) if (r !== i) { const f = a[r][i]; for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[i][j]; }
  }
  return a.map((r) => r.slice(n));
}

/** Mean, and a 95 % bootstrap CI over fixtures (both sides of a fixture move together). */
function boot(per: Map<string, number[]>, reps = 2000): string {
  const keys = [...per.keys()];
  const mean = (ks: string[]) => { let s = 0, n = 0; for (const k of ks) for (const v of per.get(k)!) { s += v; n++; } return s / n; };
  const m = mean(keys), rnd = mulberry32(98), bs: number[] = [];
  for (let r = 0; r < reps; r++) bs.push(mean(keys.map(() => keys[Math.floor(rnd() * keys.length)])));
  bs.sort((a, b) => a - b);
  return `${m.toFixed(4)} [${bs[Math.floor(reps * 0.025)].toFixed(4)}, ${bs[Math.floor(reps * 0.975)].toFixed(4)}]`;
}

// 5. Run.
const heldIds = new Set((env.HELD ?? '').split(',').filter(Boolean).flatMap((f) => readFileSync(f, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean)));
const fx = readFixtures(env.RESULTS!, heldIds);
const courses = env.COURSES ? readCourses(env.COURSES) : null;
const power = env.PROFILES ? readPower(env.PROFILES, new Set(fx.flatMap((f) => [...f.riders[0], ...f.riders[1]]))) : null;
if (courses) console.log(`courses: ${fx.filter((f) => courses.byKey.has(f.key)).length} fixtures by event, ${fx.filter((f) => !courses.byKey.has(f.key) && courses.byRoute.has(f.route)).length} more by route name`);
if (power) console.log(`power: ${power.size} riders' profiles`);
const all = sides(fx, courses, power);
const FIRST = Date.parse(env.FROM ?? '2024-09-01');
const train = all.filter((s) => !s.held);
const evalHeld = env.EVAL === 'held';
console.log(`${fx.length} fixtures (${fx.filter((f) => f.held).length} held), ${all.length} sides; scored from ${new Date(FIRST).toISOString().slice(0, 10)}`);
const quarters: number[] = [];
for (let d = new Date(FIRST); d.getTime() < Date.now(); d.setUTCMonth(d.getUTCMonth() + 3)) quarters.push(d.getTime());

/** Every side in the evaluated part scored by turnout and by the model fitted on the quarters before. */
function evaluate(use: Set<Key>, out?: string[], baseUse?: Set<Key>) {
  const res = { base: [] as Score[], model: [] as Score[] };
  let c: Coef | undefined, cb: Coef | undefined;
  const rnd1 = mulberry32(1), rnd2 = mulberry32(1);
  for (const [qi, q0] of quarters.entries()) {
    const q1 = quarters[qi + 1] ?? Infinity;
    const before = train.filter((s) => s.t < q0);
    c = fit(before, use, c, c ? 80 : 300);
    if (baseUse) cb = fit(before, baseUse, cb, cb ? 80 : 300);
    for (const s of all.filter((x) => x.t >= q0 && x.t < q1 && x.held === evalHeld && x.ids.length)) {
      const coef = c, cbase = cb;
      res.model.push({ ...score(s, modelP(s, coef), (d) => modelP(s, coef, d), rnd1), ll: sideLL(s, coef) });
      // The base: turnout, or (BASE) the model with those features, fitted the same way.
      res.base.push(cbase ? { ...score(s, modelP(s, cbase), (d) => modelP(s, cbase, d), rnd2), ll: sideLL(s, cbase) } : score(s, s.turnout, () => s.turnout, rnd2));
      out?.push(JSON.stringify({ key: s.key, t: new Date(s.t).toISOString(), size: s.size, ids: s.ids, chosen: s.chosen, turnout: s.turnout, p: modelP(s, coef), newcomers: s.newcomers }));
    }
  }
  const per = (xs: Score[], f: (s: Score) => number[] | null) => {
    const m = new Map<string, number[]>();
    for (const s of xs) { const v = f(s); if (v) m.set(s.key, [...(m.get(s.key) ?? []), ...v]); }
    return m;
  };
  const diff = (f: (s: Score) => number[] | null) => {
    const m = new Map<string, number[]>();
    res.model.forEach((s, i) => {
      const a = f(s), b = f(res.base[i]);
      if (a && b) m.set(s.key, [...(m.get(s.key) ?? []), ...a.map((v, j) => v - b[j])]);
    });
    return m;
  };
  const brier = (s: Score) => s.brier, hit = (s: Score) => [s.hit], brierD = (s: Score) => s.brierD, hitD = (s: Score) => (s.hitD === null ? null : [s.hitD]);
  const ll = (s: Score) => (s.ll == null ? null : [s.ll]);
  return {
    coef: c!, n: res.model.length, fixtures: new Set(res.model.map((s) => s.key)).size,
    rows: ([['brier/rider', brier], ['top-N hit', hit], ['half declared: brier/rider', brierD], ['half declared: top-N hit', hitD], ...(baseUse ? [['log-lik/side', ll] as const] : [])] as const)
      .map(([name, f]) => ({ name, base: boot(per(res.base, f)), model: boot(per(res.model, f)), delta: boot(diff(f)) })),
  };
}

const show = (c: Coef) => JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, +c[k].toFixed(3)])));
if (env.FIT) {
  const use = new Set<Key>(env.FEATURES ? ['newRider', ...env.FEATURES.split(',')] as Key[] : KEYS);
  const c = fit(train, use, undefined, 800);
  console.log(`fitted on all ${train.length} training sides: ${show(c)}`);
  // SE=1: each weight with its 95 % CI (cluster-robust by fixture), and how far a one-SD step moves the odds.
  if (env.SE) {
    const keys = KEYS.filter((k) => use.has(k)), se = robustSE(train, keys, c);
    const sd = (k: Key) => { const j = XKEYS.indexOf(k); if (j < 0) return NaN; const v = train.flatMap((s) => s.x.map((x) => x[j])); const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
    keys.forEach((k, i) => console.log(`  ${k.padEnd(12)} ${c[k].toFixed(3)} [${(c[k] - 1.96 * se[i]).toFixed(3)}, ${(c[k] + 1.96 * se[i]).toFixed(3)}]  z ${(c[k] / se[i]).toFixed(1)}  sd ${sd(k).toFixed(3)}  odds×/sd ${Math.exp(c[k] * sd(k)).toFixed(3)}`));
  }
} else if (env.ABLATE) {
  // Turnout alone through the model (only its weight fitted), then each feature added to it, and
  // each left out of all of them.
  const xs = XKEYS.filter((k) => k !== 'share');
  const variants: [string, Key[]][] = [
    ['turnout, fitted', ['share']],
    ...xs.map((k) => [`+ ${k}`, ['share', k]] as [string, Key[]]),
    ['+ newRate', ['share', 'newRate']],
    ['all', [...XKEYS, 'newRate']],
    ...[...xs, 'newRate' as Key].map((k) => [`all − ${k}`, [...XKEYS, 'newRate' as Key].filter((x) => x !== k)] as [string, Key[]]),
  ];
  const [k0, kn] = (env.SLICE ?? '0/1').split('/').map(Number);
  for (const [name, keys] of variants.filter((_, i) => i % kn === k0)) {
    const r = evaluate(new Set<Key>(['newRider', ...keys]));
    console.log(`${name.padEnd(18)} Δbrier ${r.rows[0].delta}  Δhit ${r.rows[1].delta}  | declared Δbrier ${r.rows[2].delta}  Δhit ${r.rows[3].delta}`);
  }
} else {
  const use = new Set<Key>(env.FEATURES ? ['newRider', ...env.FEATURES.split(',')] as Key[] : KEYS);
  const lines: string[] = [];
  const baseUse = env.BASE ? new Set<Key>(['newRider', ...env.BASE.split(',')]) : undefined;
  const r = evaluate(use, env.OUT ? lines : undefined, baseUse);
  if (env.OUT) writeFileSync(env.OUT, lines.join('\n') + '\n');
  console.log(`last fit ${show(r.coef)}`);
  console.log(`${evalHeld ? 'held' : 'train (out of time)'}: ${r.n} sides, ${r.fixtures} fixtures; features ${[...use].join(',')}`);
  for (const x of r.rows) console.log(`${x.name.padEnd(28)} ${baseUse ? 'base' : 'turnout'} ${x.base}  model ${x.model}  Δ ${x.delta}`);
}

import type { Side } from '../model/types';
import type { Behaviour } from './behaviour';
import type { SimCourse } from './course';
import { masterOf, result } from './baseline';
import { compile, rivalsOf, type Move, type Order, type Plan } from './plan';
import { drawRun, raceRun } from './racing';
import { gaussian, mulberry32, type Random } from './random';
import type { SimRider } from './rider';

// Find a plan: a genetic search over plans for the team's win chance. A plan is its moves (up to a
// few attacks, team orders, a sprint plan): the genome. Children come from two parents cut at a
// point of the course (the first's moves before it, the second's after) and mutated: an attack moved
// up or down the road, harder or easier, another rider, a move added or dropped.
//
// Fitness: the paired win chance against no plan, on the same draws (runs 0, 1, 2, … of the
// race's draws for every plan, so they compare on the same luck). Runs in vELO's order (W2) end as
// they would with no plan, whatever the plan: they aren't ridden, only counted. A new plan is ridden
// `depth` runs; the better half of the pool gets twice that, the better quarter four times
// (successive halving, `rungs` deep), so runs go to the plans that might be best.
//
// The best of many noisy scores is lucky: the contenders are ridden again at the end on draws none
// of them was picked on (another seed), and those runs alone give their numbers and error bars.

export type AttackMove = Extract<Move, { type: 'attack' }>;
export type OrdersMove = Extract<Move, { type: 'orders' }>;
export type SprintMove = Extract<Move, { type: 'sprint' }>;

/** What the search may change. */
export interface Space {
  side: Side;
  lineM: number;
  climbs: { fromM: number; toM: number }[];
  /** The team's riders the search may give moves to (ids). */
  team: number[];
  /** The other team's riders (ids), for chase orders. */
  rivals: number[];
  maxAttacks: number;
  orders: boolean;
  sprint: boolean;
}

export interface SearchConfig {
  /** Plans kept from one generation to the next (spread). */
  population: number;
  /** Runs a new plan is first ridden (depth); the best get 2×, 4×, … up to `rungs` steps. */
  depth: number;
  rungs: number;
  maxAttacks: number;
  orders: boolean;
  /** Sprint plans (off by default, TASK-30): in real races a launch distance or a lead-out changes no places, and the sim's sprint order knows neither, so their gains are only the sprinter's and lead-out's silenced attacks. */
  sprint: boolean;
  /** Riders the search may use (ids, of the plan's team); empty: all of them. */
  riders: number[];
  /** Start from the plan in the builder too (a quarter of the first population from it). */
  fromCurrent: boolean;
  /** How much a child changes: about this many mutations each. */
  mutation: number;
  /** Stop after this long, minutes; null: until stopped. */
  minutes: number | null;
  /** Contenders ridden again at the end, and how many runs each. */
  contenders: number;
  checkRuns: number;
  spread: number;
  seed: number;
}

export const SEARCH_DEFAULTS: Omit<SearchConfig, 'riders' | 'spread'> = {
  population: 24, depth: 80, rungs: 3, maxAttacks: 2, orders: true, sprint: false, fromCurrent: true, mutation: 1.5, minutes: 3, contenders: 6, checkRuns: 1500, seed: 1,
};

/** A plan the search rode: its own moves, how it did so far against no plan (paired). */
export interface Cand {
  id: number;
  plan: Plan;
  sig: string;
  /** Like plans (attacks a few hundred metres apart, a little harder or easier) share it: contenders are one of each. */
  near: string;
  gen: number;
  from: 'current' | 'random' | 'child';
  n: number;
  /** Wins with the plan, and the paired differences (plan win − no-plan win) summed and squared. */
  wins: number;
  d: number;
  d2: number;
}

export const dWinOf = (c: Pick<Cand, 'n' | 'd'>) => (c.n ? c.d / c.n : 0);
export const seOf = (c: Pick<Cand, 'n' | 'd' | 'd2'>) => (c.n > 1 ? Math.sqrt(Math.max(0, c.d2 / c.n - (c.d / c.n) ** 2) / (c.n - 1)) : 0.5);

/** One generation, for the window's graphs. */
export interface GenReport {
  gen: number;
  ms: number;
  /** Plans ridden so far, runs ridden, runs counted (vELO's not ridden). */
  plans: number;
  runs: number;
  counted: number;
  /** No plan's win chance on the runs ridden so far (the search's draws). */
  baseWin: number;
  /** The best (by the paired gain), the median of the population. */
  best: Spot;
  median: number;
  /** Share of this generation's children that are a new kind of plan (by `near`): how much the search still explores. */
  novelty: number;
  mutation: number;
  pop: Spot[];
  /** The best so far, one per `near`: provisional (their runs are the ones they were picked on). */
  leaders: Spot[];
}

export interface Spot {
  id: number;
  plan: Plan;
  dWin: number;
  se: number;
  n: number;
  from: Cand['from'];
}

/** A contender ridden again on fresh draws. */
export interface Contender {
  plan: Plan;
  /** The plan in the builder, ridden with them. */
  current: boolean;
  runs: number;
  win: number;
  winSe: number;
  baseWin: number;
  dWin: number;
  dWinSe: number;
  /** In the search: its gain there, on how many runs. */
  searchDWin: number;
  searchN: number;
}

export interface SearchResult {
  gens: number;
  plans: number;
  runs: number;
  ms: number;
  baseWin: number;
  contenders: Contender[];
}

// ---- Riding ---------------------------------------------------------------------------------

/** A job for a rider of runs: runs k0 to k1 of a plan (null: no plan) on the draws of `seed`. */
export interface ScoreJob {
  plan: Plan | null;
  /** The other team's tactics, which no plan rides too. */
  rivals: Plan | null;
  side: Side;
  spread: number;
  seed: number;
  k0: number;
  k1: number;
  /** For a plan: the no-plan runs' results, and which were in vELO's order (not ridden: the same as no plan). */
  base?: Int8Array;
  velo?: Uint8Array;
}

/** Each run's result for the side: 1 a win, 0 a draw, −1 a loss; and (no plan) which runs ended in vELO's order. */
export interface Scored {
  out: Int8Array;
  velo: Uint8Array | null;
  /** Runs actually ridden. */
  rode: number;
}

export function scoreRange(course: SimCourse, riders: SimRider[], bs: Behaviour[], j: ScoreJob): Scored {
  const n = j.k1 - j.k0, out = new Int8Array(n), velo = j.plan ? null : new Uint8Array(n);
  const plan = j.plan ? { ...j.plan, moves: [...j.plan.moves, ...(j.rivals?.moves ?? [])] } : j.rivals;
  const rp = plan && plan.moves.length ? compile(plan, riders, course.lengthM) : null;
  const master = masterOf(riders, j.seed), them: Side = j.side === 'home' ? 'away' : 'home';
  for (let k = 0; k < j.k0; k++) master();
  let rode = 0;
  for (let k = 0; k < n; k++) {
    const d = drawRun(course, riders, bs, j.spread, master);
    if (j.velo?.[k]) { out[k] = j.base![k]; continue; }
    const run = raceRun(course, d, bs, rp, null, null, undefined, true);
    rode++;
    const t = result(riders, run.finish).team;
    out[k] = Math.sign(t[j.side] - t[them]);
    if (velo) velo[k] = run.velo ? 1 : 0;
  }
  return { out, velo, rode };
}

/** Rides jobs: in the worker, shared out to its helpers; in tests, on the spot. */
export type Rider = (jobs: ScoreJob[]) => Promise<Scored[] | null>;

export const localRider = (course: SimCourse, riders: SimRider[], bs: Behaviour[]): Rider => async (jobs) => jobs.map((j) => scoreRange(course, riders, bs, j));

/** Runs per job: a few dozen milliseconds. */
export const JOB_RUNS = 20;

// ---- The genome -----------------------------------------------------------------------------

const snap = (x: number, s: number) => Number((Math.round(x / s) * s).toFixed(3));
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const pick = <T>(xs: T[], rnd: Random): T => xs[Math.floor(rnd() * xs.length)];
const startOf = (m: Move, lineM: number) => (m.type === 'sprint' ? lineM - m.launchM : m.fromM);
const CP_MIN = 1, CP_MAX = 2.4;

/** Climbs an attack can start on: not the last few hundred metres. */
const climbsOf = (s: Space) => s.climbs.filter((c) => c.fromM < s.lineM - 400 && c.toM > c.fromM + 50);
const climbAt = (s: Space, m: number) => s.climbs.find((c) => m >= c.fromM - 20 && m < c.toM - 50) ?? null;

function newAttack(s: Space, rnd: Random): AttackMove {
  const cs = climbsOf(s);
  let fromM: number, until: AttackMove['until'];
  if (cs.length && rnd() < 0.65) {
    const c = pick(cs, rnd);
    fromM = snap(rnd() < 0.5 ? c.fromM : c.fromM + rnd() * 0.6 * (c.toM - c.fromM), 50);
    until = rnd() < 0.75 ? { m: Math.min(s.lineM, c.toM) } : { s: snap(15 + rnd() * 200, 5) };
  } else {
    fromM = snap(rnd() * Math.max(100, s.lineM - 400), 100);
    until = { s: snap(15 + rnd() * 285, 5) };
  }
  const first = pick(s.team, rnd), riders = [first];
  if (s.team.length > 1 && rnd() < 0.2) riders.push(pick(s.team.filter((id) => id !== first), rnd));
  return {
    type: 'attack', riders, fromM, until, shape: rnd() < 0.2 ? 'ramp' : 'steady',
    intensity: rnd() < 0.25 ? { flat: true } : { cp: snap(1.05 + rnd() * 0.8, 0.05) },
    followers: rnd() < 0.5 ? s.team.filter((id) => !riders.includes(id)) : [],
  };
}

function newOrder(s: Space, rider: number, rnd: Random): Order {
  const mates = s.team.filter((id) => id !== rider), u = rnd();
  if (u < 0.4) return { kind: 'free' };
  if (u < 0.55) return { kind: 'cover' };
  if (u < 0.7) return { kind: 'sitIn' };
  if (u < 0.85 && mates.length) return { kind: 'protect', rider: pick(mates, rnd) };
  if (s.rivals.length) return { kind: 'chase', rider: pick(s.rivals, rnd) };
  return { kind: 'free' };
}

function newOrders(s: Space, rnd: Random): OrdersMove {
  const cs = climbsOf(s);
  return { type: 'orders', fromM: cs.length && rnd() < 0.4 ? snap(pick(cs, rnd).fromM, 50) : 0, orders: s.team.map((rider) => ({ rider, order: newOrder(s, rider, rnd) })) };
}

function newSprint(s: Space, rnd: Random): SprintMove {
  const sprinter = pick(s.team, rnd), others = s.team.filter((id) => id !== sprinter);
  const leadOut = others.length && rnd() < 0.5 ? [pick(others, rnd)] : [];
  return { type: 'sprint', sprinter, leadOut, launchM: snap(150 + rnd() * 450, 25) };
}

function mutateAttack(s: Space, a: AttackMove, rnd: Random): AttackMove {
  const m: AttackMove = { ...a, riders: [...a.riders], followers: [...(a.followers ?? [])] };
  switch (Math.floor(rnd() * 6)) {
    case 0: {
      // Up or down the road: on a climb it rides to the top, off one for a time.
      m.fromM = snap(clamp(m.fromM + gaussian(rnd) * 700, 0, s.lineM - 300), 50);
      const c = climbAt(s, m.fromM);
      if ('m' in m.until) m.until = c ? { m: Math.min(s.lineM, c.toM) } : { s: 60 };
      break;
    }
    case 1:
      if ('flat' in m.intensity) m.intensity = { cp: 1.4 };
      else if (rnd() < 0.15) m.intensity = { flat: true };
      else m.intensity = { cp: snap(clamp(('cp' in m.intensity ? m.intensity.cp : 1.3) + gaussian(rnd) * 0.12, CP_MIN, CP_MAX), 0.05) };
      break;
    case 2: m.shape = m.shape === 'ramp' ? 'steady' : 'ramp'; break;
    case 3: {
      const c = climbAt(s, m.fromM);
      if ('s' in m.until) m.until = c && rnd() < 0.6 ? { m: Math.min(s.lineM, c.toM) } : { s: snap(clamp(m.until.s * Math.exp(gaussian(rnd) * 0.35), 10, 600), 5) };
      else m.until = { s: snap(clamp((m.until.m - m.fromM) / 9, 15, 300), 5) };
      break;
    }
    case 4: {
      // Another rider, or one more, or one fewer.
      const free = s.team.filter((id) => !m.riders.includes(id));
      if (m.riders.length > 1 && rnd() < 0.4) m.riders.splice(Math.floor(rnd() * m.riders.length), 1);
      else if (free.length && m.riders.length < 3 && rnd() < 0.3) m.riders.push(pick(free, rnd));
      else if (free.length) m.riders[Math.floor(rnd() * m.riders.length)] = pick(free, rnd);
      break;
    }
    default: {
      const free = s.team.filter((id) => !m.riders.includes(id));
      m.followers = m.followers!.length ? (rnd() < 0.5 ? [] : m.followers!.filter(() => rnd() < 0.6)) : free;
    }
  }
  return m;
}

function mutateOrders(s: Space, o: OrdersMove, rnd: Random): OrdersMove {
  if (rnd() < 0.25) {
    const cs = climbsOf(s);
    return { ...o, fromM: cs.length && rnd() < 0.6 ? snap(pick(cs, rnd).fromM, 50) : 0 };
  }
  const k = Math.floor(rnd() * o.orders.length);
  return { ...o, orders: o.orders.map((x, i) => (i === k ? { rider: x.rider, order: newOrder(s, x.rider, rnd) } : x)) };
}

function mutateSprint(s: Space, sp: SprintMove, rnd: Random): SprintMove {
  const u = rnd(), others = s.team.filter((id) => id !== sp.sprinter);
  if (u < 0.5) return { ...sp, launchM: snap(clamp(sp.launchM + gaussian(rnd) * 90, 150, 600), 25) };
  if (u < 0.75 && others.length) { const to = pick(others, rnd); return { ...sp, sprinter: to, leadOut: sp.leadOut.filter((id) => id !== to) }; }
  const free = others.filter((id) => !sp.leadOut.includes(id));
  return { ...sp, leadOut: sp.leadOut.length && (rnd() < 0.5 || !free.length) ? sp.leadOut.slice(1) : [...sp.leadOut, ...(free.length ? [pick(free, rnd)] : [])] };
}

const attacksOf = (p: Plan) => p.moves.filter((m): m is AttackMove => m.type === 'attack' && !m.rival);
const ordersOf = (p: Plan) => p.moves.find((m): m is OrdersMove => m.type === 'orders') ?? null;
const sprintOf = (p: Plan) => p.moves.find((m): m is SprintMove => m.type === 'sprint') ?? null;

/** A plan from its parts, tidied: in race order, riders the space allows, followers without jobs of their own (as the builder's toPlan). */
export function assemble(s: Space, attacks: AttackMove[], orders: OrdersMove | null, sprint: SprintMove | null): Plan {
  const ok = new Set(s.team);
  const roled = new Set<number>();
  if (orders) for (const o of orders.orders) if (o.order.kind !== 'free') roled.add(o.rider);
  if (sprint) for (const r of [sprint.sprinter, ...sprint.leadOut]) roled.add(r);
  const as = attacks.slice(0, s.maxAttacks).map((a): AttackMove => {
    const riders = [...new Set(a.riders.filter((id) => ok.has(id)))];
    const until = 'm' in a.until ? { m: Math.min(s.lineM, Math.max(a.fromM + 100, a.until.m)) } : a.until;
    return { ...a, riders, until, followers: (a.followers ?? []).filter((id) => ok.has(id) && !riders.includes(id) && !roled.has(id)) };
  }).filter((a) => a.riders.length);
  const moves: Move[] = [...as];
  if (orders && s.orders) moves.push({ ...orders, orders: orders.orders.filter((o) => ok.has(o.rider)) });
  if (sprint && s.sprint && ok.has(sprint.sprinter)) moves.push({ ...sprint, leadOut: sprint.leadOut.filter((id) => ok.has(id) && id !== sprint.sprinter) });
  moves.sort((a, b) => startOf(a, s.lineM) - startOf(b, s.lineM));
  const first = as[0]?.riders[0] ?? (sprint && s.sprint ? sprint.sprinter : null);
  return { side: s.side, focus: first, moves };
}

export function randomPlan(s: Space, rnd: Random): Plan {
  const n = s.maxAttacks ? 1 + Math.floor(rnd() * s.maxAttacks) : 0;
  const attacks = Array.from({ length: n }, () => newAttack(s, rnd));
  return assemble(s, attacks, s.orders && rnd() < 0.35 ? newOrders(s, rnd) : null, s.sprint && rnd() < 0.5 ? newSprint(s, rnd) : null);
}

/** A plan changed about `rate` times (at least once). */
export function mutate(s: Space, p: Plan, rnd: Random, rate: number): Plan {
  let attacks = attacksOf(p), orders = ordersOf(p), sprint = sprintOf(p);
  let times = 1;
  while (times < 6 && rnd() < (rate - 1) / rate) times++;
  for (let t = 0; t < times; t++) {
    const u = rnd();
    if (u < 0.5 && attacks.length) { const k = Math.floor(rnd() * attacks.length); attacks = attacks.map((a, i) => (i === k ? mutateAttack(s, a, rnd) : a)); }
    else if (u < 0.62 && attacks.length < s.maxAttacks) attacks = [...attacks, newAttack(s, rnd)];
    else if (u < 0.7 && attacks.length) attacks = attacks.filter((_, i) => i !== Math.floor(rnd() * attacks.length));
    else if (u < 0.85 && s.sprint) sprint = sprint && rnd() < 0.85 ? mutateSprint(s, sprint, rnd) : sprint ? null : newSprint(s, rnd);
    else if (s.orders) orders = orders && rnd() < 0.8 ? mutateOrders(s, orders, rnd) : orders ? null : newOrders(s, rnd);
    else if (attacks.length) attacks = attacks.map((a, i) => (i === 0 ? mutateAttack(s, a, rnd) : a));
  }
  return assemble(s, attacks, orders, sprint);
}

/** A child of two plans cut at a point of the course: the first's moves before it, the second's from it. */
export function cross(s: Space, a: Plan, b: Plan, rnd: Random): Plan {
  const at = rnd() * s.lineM, before = (m: Move) => startOf(m, s.lineM) < at;
  const attacks = [...attacksOf(a).filter(before), ...attacksOf(b).filter((m) => !before(m))];
  const oa = ordersOf(a), ob = ordersOf(b), sa = sprintOf(a), sb = sprintOf(b);
  const orders = oa && before(oa) ? oa : ob && !before(ob) ? ob : null;
  const sprint = sb && !before(sb) ? sb : sa && before(sa) ? sa : null;
  // Too many attacks: drop some at random.
  while (attacks.length > s.maxAttacks) attacks.splice(Math.floor(rnd() * attacks.length), 1);
  return assemble(s, attacks, orders, sprint);
}

export const sigOf = (p: Plan) => JSON.stringify(p.moves);

/**
 * The kind of plan, for one of each among the contenders and the population: the same riders
 * attacking in the same km, about as hard (flat out, or CP in steps of 20 %) and about as long (to
 * the top; under a minute, to three, longer), with or without the team; the same sprinter; the same
 * orders.
 */
export function nearOf(p: Plan): string {
  return JSON.stringify(p.moves.map((m) => {
    if (m.type === 'attack') {
      const hard = 'flat' in m.intensity ? 'f' : 'cp' in m.intensity ? Math.round(m.intensity.cp * 5) : Math.round(m.intensity.wkg);
      const long = 'm' in m.until ? 'top' : m.until.s < 60 ? 's' : m.until.s < 180 ? 'm' : 'l';
      return ['a', [...m.riders].sort((a, b) => a - b), Math.round(m.fromM / 1000), hard, long, (m.followers ?? []).length > 0];
    }
    if (m.type === 'sprint') return ['s', m.sprinter];
    return ['o', m.orders.filter((o) => o.order.kind !== 'free').map((o) => [o.rider, o.order.kind]).sort()];
  }));
}

/** The plan's own moves only (the other team's tactics are the search's context). */
export const ownOf = (p: Plan): Plan => ({ side: p.side, focus: p.focus ?? null, moves: p.moves.filter((m) => !(m.type === 'attack' && m.rival)) });

/** The search's room from the race and the settings. */
export function spaceOf(course: SimCourse, riders: SimRider[], side: Side, cfg: Pick<SearchConfig, 'riders' | 'maxAttacks' | 'orders' | 'sprint'>): Space {
  const ours = riders.filter((r) => r.side === side).map((r) => r.id);
  const team = cfg.riders.length ? ours.filter((id) => cfg.riders.includes(id)) : ours;
  return {
    side, lineM: course.lengthM, climbs: course.climbs ?? [], team, rivals: riders.filter((r) => r.side !== side).map((r) => r.id),
    maxAttacks: cfg.maxAttacks, orders: cfg.orders && team.length > 0, sprint: cfg.sprint && team.length > 0,
  };
}

// ---- The search -----------------------------------------------------------------------------

export interface SearchHooks {
  ride: Rider;
  /** True: stop at the next step and check the contenders found so far. */
  stopped(): boolean;
  /** True: give up altogether (no result). */
  cancelled?(): boolean;
  onGen?(r: GenReport): void;
  /** While the contenders are ridden again: runs done of all. */
  onCheck?(done: number, of: number): void;
  now?(): number;
}

/**
 * The search: `current` is the plan in the builder (its own moves seed the population if asked,
 * its rival tactics are the race's: every plan, and no plan, ride them). Returns null if cancelled.
 */
export async function search(cfg: SearchConfig, s: Space, current: Plan, h: SearchHooks): Promise<SearchResult | null> {
  const now = h.now ?? (() => performance.now()), t0 = now(), rnd = mulberry32(cfg.seed * 7919 + 17);
  const rivals = rivalsOf(current).moves.length ? rivalsOf(current) : null;
  const base = { out: new Int8Array(0), velo: new Uint8Array(0) };
  let runs = 0, counted = 0, ids = 0, gen = 0, rate = cfg.mutation, novelty = 1;
  const kindsSeen = new Set<string>();
  const all = new Map<string, Cand>();
  const over = () => (cfg.minutes !== null && now() - t0 >= cfg.minutes * 60000) || h.stopped();
  const gone = () => !!h.cancelled?.();

  const job = (plan: Plan | null, k0: number, k1: number, seed = cfg.seed, b = base): ScoreJob => ({
    plan, rivals, side: s.side, spread: cfg.spread, seed, k0, k1,
    ...(plan ? { base: b.out.slice(k0, k1), velo: b.velo.slice(k0, k1) } : {}),
  });
  const split = (k0: number, k1: number) => { const out: [number, number][] = []; for (let k = k0; k < k1; k += JOB_RUNS) out.push([k, Math.min(k1, k + JOB_RUNS)]); return out; };

  /** No plan's runs up to n. */
  async function baseTo(n: number, seed = cfg.seed, b = base): Promise<typeof base | null> {
    if (b.out.length >= n) return b;
    const parts = split(b.out.length, n), got = await h.ride(parts.map(([k0, k1]) => job(null, k0, k1, seed)));
    if (!got) return null;
    const out = new Int8Array(n), velo = new Uint8Array(n);
    out.set(b.out); velo.set(b.velo);
    parts.forEach(([k0], i) => { out.set(got[i].out, k0); velo.set(got[i].velo!, k0); runs += got[i].rode; });
    return { out, velo };
  }

  /** Rides each plan on to n runs (those with fewer). */
  async function extend(cs: Cand[], n: number): Promise<boolean> {
    const b = await baseTo(n);
    if (!b) return false;
    base.out = b.out; base.velo = b.velo;
    const work = cs.filter((c) => c.n < n).flatMap((c) => split(c.n, n).map(([k0, k1]) => ({ c, k0, k1 })));
    if (!work.length) return true;
    const got = await h.ride(work.map((w) => job(w.c.plan, w.k0, w.k1)));
    if (!got) return false;
    work.forEach((w, i) => {
      const o = got[i].out;
      for (let k = 0; k < o.length; k++) {
        const p = o[k] > 0 ? 1 : 0, q = base.out[w.k0 + k] > 0 ? 1 : 0;
        w.c.wins += p; w.c.d += p - q; w.c.d2 += (p - q) ** 2;
      }
      runs += got[i].rode; counted += o.length;
    });
    for (const c of cs) c.n = Math.max(c.n, n);
    return true;
  }

  const add = (plan: Plan, from: Cand['from']): Cand => {
    const sig = sigOf(plan), had = all.get(sig);
    if (had) return had;
    const c: Cand = { id: ++ids, plan, sig, near: nearOf(plan), gen, from, n: 0, wins: 0, d: 0, d2: 0 };
    all.set(sig, c);
    kindsSeen.add(c.near);
    return c;
  };
  const byGain = (a: Cand, b: Cand) => dWinOf(b) - dWinOf(a) || b.n - a.n;
  /** Lower edge: for ranking plans ridden different numbers of runs. */
  const sure = (c: Cand) => dWinOf(c) - seOf(c);

  // The first population: the builder's plan and its mutants (a quarter), the rest at random.
  const own = ownOf(current), hasOwn = own.moves.length > 0;
  let pop: Cand[] = [];
  if (cfg.fromCurrent && hasOwn) {
    const tidy = assemble(s, attacksOf(own), ordersOf(own), sprintOf(own));
    pop.push(add(tidy, 'current'));
    while (pop.length < Math.max(1, Math.round(cfg.population / 4))) pop.push(add(mutate(s, tidy, rnd, cfg.mutation), 'current'));
  }
  for (let tries = 0; pop.length < cfg.population && tries < cfg.population * 20; tries++) {
    const c = add(randomPlan(s, rnd), 'random');
    if (!pop.includes(c)) pop.push(c);
  }
  const currentCand = cfg.fromCurrent && hasOwn ? pop[0] : null;

  const halve = async (pool: Cand[]) => {
    if (!(await extend(pool, cfg.depth))) return false;
    for (let r = 1; r < cfg.rungs; r++) {
      if (gone()) return false;
      const top = [...pool].sort(byGain).slice(0, Math.max(1, Math.ceil(pool.length / 2 ** r)));
      if (!(await extend(top, cfg.depth * 2 ** r))) return false;
    }
    return true;
  };

  const spot = (c: Cand): Spot => ({ id: c.id, plan: c.plan, dWin: dWinOf(c), se: seOf(c), n: c.n, from: c.from });
  const report = () => {
    const sorted = [...pop].sort(byGain), seen = new Set<string>(), leaders: Spot[] = [];
    for (const c of [...all.values()].filter((c) => c.n >= cfg.depth * 2 ** Math.max(0, cfg.rungs - 2)).sort((a, b) => sure(b) - sure(a))) {
      if (seen.has(c.near)) continue;
      seen.add(c.near); leaders.push(spot(c));
      if (leaders.length >= 8) break;
    }
    const ds = sorted.map(dWinOf);
    h.onGen?.({
      gen, ms: now() - t0, plans: all.size, runs, counted, baseWin: base.out.reduce((a, x) => a + (x > 0 ? 1 : 0), 0) / Math.max(1, base.out.length), best: spot(sorted[0]), median: ds[ds.length >> 1] ?? 0,
      novelty, mutation: rate, pop: sorted.map(spot), leaders,
    });
  };

  if (!(await halve(pop))) return null;
  report();

  while (!over()) {
    if (gone()) return null;
    gen++;
    // Children: parents by tournament (the better of two), cut and mutated; a few mutants only.
    const tour = () => { const a = pick(pop, rnd), b = pick(pop, rnd); return byGain(a, b) <= 0 ? a : b; };
    const kids: Cand[] = [], kinds0 = kindsSeen.size;
    for (let tries = 0; kids.length < cfg.population && tries < cfg.population * 20; tries++) {
      const a = tour(), child = rnd() < 0.75 ? mutate(s, cross(s, a.plan, tour().plan, rnd), rnd, rate) : mutate(s, a.plan, rnd, rate);
      const c = add(child, 'child');
      if (!pop.includes(c) && !kids.includes(c)) kids.push(c);
    }
    novelty = (kindsSeen.size - kinds0) / Math.max(1, kids.length);
    const pool = [...new Set([...pop, ...kids])];
    if (!(await halve(pool))) { if (gone()) return null; break; }
    // The next population: the best, one per kind of plan first, then the best of the rest.
    const sorted = pool.sort(byGain), next: Cand[] = [], kinds = new Set<string>();
    for (const c of sorted) if (next.length < cfg.population && !kinds.has(c.near)) { kinds.add(c.near); next.push(c); }
    for (const c of sorted) if (next.length < cfg.population && !next.includes(c)) next.push(c);
    pop = next;
    // Children mostly like plans already ridden: mutate more, to look further.
    rate = novelty < 0.35 ? Math.min(4, rate * 1.25) : Math.max(cfg.mutation, rate / 1.1);
    report();
  }
  if (gone()) return null;

  // The contenders, one per kind of plan, ridden again on draws of another seed.
  const picks: Cand[] = [], kinds = new Set<string>();
  for (const c of [...all.values()].filter((c) => c.n >= cfg.depth).sort((a, b) => sure(b) - sure(a))) {
    if (picks.length >= cfg.contenders) break;
    if (kinds.has(c.near) || !c.plan.moves.length) continue;
    kinds.add(c.near); picks.push(c);
  }
  if (currentCand && !picks.includes(currentCand)) picks.push(currentCand);
  const seed = cfg.seed + 1000, N = cfg.checkRuns;
  let done = 0;
  const of = N * (picks.length + 1);
  const ride: Rider = async (jobs) => { const r = await h.ride(jobs); if (r) { done += jobs.reduce((s_, j) => s_ + j.k1 - j.k0, 0); h.onCheck?.(done, of); } return r; };
  const parts = split(0, N);
  const fresh = { out: new Int8Array(N), velo: new Uint8Array(N) };
  // In parts, so a stop between them is heard and progress shows.
  for (const [k0, k1] of parts) {
    if (gone()) return null;
    const got = await ride([job(null, k0, k1, seed)]);
    if (!got) return null;
    fresh.out.set(got[0].out, k0); fresh.velo.set(got[0].velo!, k0); runs += got[0].rode;
  }
  const bw = fresh.out.reduce((a, x) => a + (x > 0 ? 1 : 0), 0) / N;
  const contenders: Contender[] = [];
  for (const c of picks) {
    let wins = 0, d = 0, d2 = 0;
    for (let i = 0; i < parts.length; i += 4) {
      if (gone()) return null;
      const chunk = parts.slice(i, i + 4), got = await ride(chunk.map(([k0, k1]) => job(c.plan, k0, k1, seed, fresh)));
      if (!got) return null;
      chunk.forEach(([k0], j) => {
        const o = got[j].out;
        for (let k = 0; k < o.length; k++) { const p = o[k] > 0 ? 1 : 0, q = fresh.out[k0 + k] > 0 ? 1 : 0; wins += p; d += p - q; d2 += (p - q) ** 2; }
        runs += got[j].rode;
      });
    }
    const w = wins / N;
    contenders.push({
      plan: c.plan, current: c === currentCand, runs: N, win: w, winSe: Math.sqrt((w * (1 - w)) / N), baseWin: bw,
      dWin: d / N, dWinSe: seOf({ n: N, d, d2 }), searchDWin: dWinOf(c), searchN: c.n,
    });
  }
  contenders.sort((a, b) => b.dWin - a.dWin);
  return { gens: gen, plans: all.size, runs, ms: now() - t0, baseWin: bw, contenders };
}

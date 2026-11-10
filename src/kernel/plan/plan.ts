import type { Side } from '../model/types';
import type { SimCourse } from './course';
import type { Behaviour } from './behaviour';
import { masterOf, result, summarize, typicalRuns, type Baseline, type Typical } from './baseline';
import { RACE_SPREAD } from './hardtest';
import { CHECKPOINTS, clusters, drawRun, FLAT_MIN_S, GROUP_GAP_S, raceRun, type Order, type Run, type RunPlan } from './racing';
import type { SimRider } from './rider';
import { holdPower } from './engine';
import { winChance } from './options';

// A plan: a short list of moves for one team. Each run of the race is ridden twice on the same draw
// (form on the day, sprint luck, where everyone would attack): once with no plan (the baseline),
// once with the plan; everything the plan panels show is the difference between the two.
//
// Moves:
// - Attack: riders of the team go at a km (or the foot of a climb), at a W/kg or a share of their
//   CP, steady or ramping up, for some seconds or to a point (the top). Rivals go with it or let it
//   go as they usually do (behaviour.ts, scaled by the reaction level); teammates let it go.
// - Team orders, per rider from a km: protect a teammate (stay with them, wait if they're dropped,
//   shelter them), cover moves (go with every rival attack), chase a rival (go with their attacks,
//   chase them down when they're up the road), sit in for the sprint, or a free role (as they race).
// - Sprint: the sprinter launches at a set distance; the lead-out riders ride flat out for the last
//   LEAD_M before it, with the sprinter on their wheel.

export type { Order } from './racing';

export type Move =
  | {
    type: 'attack';
    /** Rider ids, all of the plan's team. */
    riders: number[];
    /** Where it starts, m from the start. */
    fromM: number;
    /** How hard: W/kg, a share of each rider's CP (1 = CP), or flat out: each as hard as their W′ lasts to the end. */
    intensity: Intensity;
    shape: 'steady' | 'ramp';
    /** For how long: to a point (m from the start, e.g. the top of the climb), or seconds. */
    until: { m: number } | { s: number };
    /** Teammates in on it (told beforehand): they go with it on the wheel, with no jump to make. */
    followers?: number[];
    /** The other team's attack, as the plan expects them to race: its riders are theirs. */
    rival?: boolean;
  }
  | { type: 'orders'; fromM: number; orders: { rider: number; order: Order }[] }
  | { type: 'sprint'; sprinter: number; leadOut: number[]; launchM: number };

export type Intensity = { wkg: number } | { cp: number } | { flat: true };

export interface Plan {
  side: Side;
  moves: Move[];
  /** The rider the plan is for, if any: their points are the headline's third number. */
  focus?: number | null;
  /** The move (index in `moves`, an attack of the plan's own) whose end is the key point; else its first attack. */
  key?: number | null;
}

/** Groups at the key point: who is in the front group (ids), how often, and what came of it. */
export interface Outcome {
  /** Of the group the attack was launched from: 'split', the attacker in front with some of it, rivals left behind; 'together', every rival of it still in front with the attacker; 'dropped', the attacker not in its front. */
  kind: 'split' | 'together' | 'dropped';
  front: number[];
  share: number;
  /** Median gap from the front group to the next, s (0 when together). */
  gapS: number;
  /** Share of these runs where the move stays away: the rivals it left behind cross the line behind the attacker. */
  away: number;
}

export interface Fail {
  reason: 'together' | 'empty' | 'dropped' | 'caught';
  /** Share of the failed runs. */
  share: number;
  /** Where, m: median and middle half. */
  atM: number;
  fromM: number;
  toM: number;
}

export interface Reaction {
  id: number;
  /** Shares of runs: went with the plan's attack, chased (30 s or more with only opponents up the road), sat in (60 s or more). */
  followed: number;
  chased: number;
  satIn: number;
  /** The same in the baseline (no plan): chasing and sitting in happen there too. */
  baseChased: number;
  baseSatIn: number;
}

export interface PlanRider {
  id: number;
  side: Side;
  /** Share of runs in each place 1–10, then outside the top 10 or not finishing: plan and baseline. */
  places: number[];
  basePlaces: number[];
  points: number;
  basePoints: number;
  /** Median W′ left at the key point and at the sprint, share: plan and baseline. */
  wKey: number | null;
  baseWKey: number | null;
  wSprint: number;
  baseWSprint: number;
  /** Paid for the plan: 12 % points less W′ at the sprint, or 25 % less at the key point, than in the baseline. */
  paid: boolean;
}

/** Through the race, at each checkpoint: shares of runs with 1, 2, 3 and 4+ groups; the gap front → next, s (median, middle half). */
export interface Timeline {
  atM: number[];
  groups: [number, number, number, number][];
  /** Riders in the front group, on average: the plan's team, and the other. */
  front: [number, number][];
  gap: { med: number; lo: number; hi: number }[];
}

export type Verdict = 'worth' | 'marginal' | 'dont';

export interface PlanResult {
  runs: number;
  side: Side;
  base: Baseline;
  /** The plan's team: expected points, and the chance to win, draw, lose; plan and baseline. */
  points: number;
  basePoints: number;
  win: number; draw: number; loss: number;
  baseWin: number; baseDraw: number; baseLoss: number;
  /** The focus rider's expected points, plan and baseline. */
  focus: { id: number; points: number; basePoints: number } | null;
  /** Paired runs: share where the plan's team scores more than in the same run with no plan, less, and the mean difference with its standard error. */
  better: number;
  worse: number;
  dPoints: number;
  dPointsSe: number;
  verdict: Verdict;
  /** Where the groups are read: the end of the key attack (the plan's pick, else its first; m), else null (no attack: the finish). */
  keyM: number | null;
  /** Most frequent groupings there, most first (at most 5; the rest summed into the last). */
  outcomes: Outcome[];
  /** Share of runs the move sticks: a split at the key point that stays away to the line. */
  sticks: number;
  fails: Fail[];
  reactions: Reaction[];
  riders: PlanRider[];
  timeline: Timeline;
  baseTimeline: Timeline;
  /** The plan's runs to watch, one per result (the baseline's are in `base`). */
  typical: Typical[];
}

export const PLAN_RUNS = 500;
/**
 * Verdict: worth it with the win chance up WORTH_WIN, or the team's points up WORTH_POINTS (a win
 * already sure can't get surer), and the paired points difference clearly above 0 (SURE_SE standard
 * errors); don't with the win chance down DONT_WIN or the points clearly below; else marginal (no
 * plan does about as well).
 */
export const WORTH_WIN = 0.05, WORTH_POINTS = 1, DONT_WIN = -0.02, SURE_SE = 2;
/** The speed a duration-limited attack is taken to cover, to place its key point, m/s. */
const ATTACK_V = 11;

/** The verdict from the win chances and the paired points difference. */
export function verdictOf(dWin: number, dPoints: number, se: number): Verdict {
  if (dWin <= DONT_WIN || dPoints < -SURE_SE * se) return 'dont';
  if ((dWin >= WORTH_WIN || dPoints >= WORTH_POINTS) && dPoints > SURE_SE * se) return 'worth';
  return 'marginal';
}

/** The plan as a run rides it: rider indices, watts. */
export function compile(plan: Plan, riders: SimRider[], lineM: number): RunPlan {
  const idx = new Map(riders.map((r, i) => [r.id, i]));
  const at = (id: number) => { const i = idx.get(id); if (i === undefined) throw new Error(`rider ${id} is not in the race`); return i; };
  const out: RunPlan = { side: plan.side, attacks: [], orders: riders.map(() => null), sprint: null, key: -1 };
  let keyed: RunPlan['attacks'][number] | null = null;
  for (const [mi, m] of plan.moves.entries()) {
    if (m.type === 'attack') {
      const ids = m.riders.map(at);
      if (ids.some((i) => (riders[i].side === plan.side) === !!m.rival)) throw new Error(m.rival ? "the other team's attack has a rider of the plan's team" : 'an attack of the plan has a rider of the other team');
      out.attacks.push({
        riders: ids,
        with: (m.followers ?? []).map(at).filter((i) => !ids.includes(i)),
        fromM: m.fromM,
        // Flat out: the power it would take to empty W′ at the end, at the attack's typical speed (what rivals see at the jump); ridden second by second.
        power: ids.map((i) => {
          const r = riders[i], I = m.intensity;
          if ('wkg' in I) return I.wkg * r.weightKg;
          if ('cp' in I) return I.cp * r.cp;
          const secs = 'm' in m.until ? (Math.min(lineM, m.until.m) - m.fromM) / ATTACK_V : m.until.s;
          return Math.min(r.p5, holdPower(r, Math.max(FLAT_MIN_S, secs)));
        }),
        flat: 'flat' in m.intensity,
        rival: !!m.rival,
        ramp: m.shape === 'ramp',
        untilM: 'm' in m.until ? Math.min(lineM, m.until.m) : null,
        durS: 's' in m.until ? m.until.s : null,
      });
      if (mi === plan.key && !m.rival) keyed = out.attacks[out.attacks.length - 1];
    } else if (m.type === 'orders') {
      for (const o of m.orders) {
        const order = o.order.kind === 'protect' || o.order.kind === 'chase' ? { ...o.order, rider: at(o.order.rider) } : o.order;
        out.orders[at(o.rider)] = { order, fromM: m.fromM };
      }
    } else out.sprint = { sprinter: at(m.sprinter), leadOut: m.leadOut.map(at), launchM: m.launchM };
  }
  // In order along the course, so a rider in several rides them one after the other; the key: the one picked, else the plan's own first.
  out.attacks.sort((a, b) => a.fromM - b.fromM);
  out.key = keyed ? out.attacks.indexOf(keyed) : out.attacks.findIndex((a) => !a.rival);
  return out;
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const quantile = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };

function timeline(runs: Run[], lineM: number, riders: SimRider[], side: Side): Timeline {
  const atM: number[] = [], groups: Timeline['groups'] = [], gap: Timeline['gap'] = [], front: Timeline['front'] = [];
  for (let c = 0; c < CHECKPOINTS; c++) {
    const g: [number, number, number, number] = [0, 0, 0, 0], gaps: number[] = [], f: [number, number] = [0, 0];
    for (const r of runs) {
      const cl = clusters(r.rec.cross[c]);
      if (!cl.length) continue;
      g[Math.min(3, cl.length - 1)]++;
      for (const i of cl[0]) f[riders[i].side === side ? 0 : 1]++;
      const times = r.rec.cross[c];
      gaps.push(cl.length > 1 ? times[cl[1][0]] - times[cl[0][cl[0].length - 1]] : 0);
    }
    atM.push(((c + 1) / CHECKPOINTS) * lineM);
    groups.push(g.map((x) => x / runs.length) as [number, number, number, number]);
    front.push([f[0] / runs.length, f[1] / runs.length]);
    gap.push({ med: median(gaps), lo: quantile(gaps, 0.25), hi: quantile(gaps, 0.75) });
  }
  return { atM, groups, gap, front };
}

/** Where a plan's groups are read: the end of its key attack (Plan.key, else its first); null without one. */
export function keyOf(plan: Plan, riders: SimRider[], lineM: number): number | null {
  const rp = compile(plan, riders, lineM), first = rp.attacks[rp.key];
  return first ? Math.min(lineM, first.untilM ?? first.fromM + (first.durS ?? 0) * ATTACK_V) : null;
}

/**
 * The other team's tactics in a plan (its rival attacks), which its baseline rides too: the plan's
 * own moves are then judged against the race as the plan expects the other team to ride it.
 */
export const rivalsOf = (plan: Plan): Plan => ({ side: plan.side, moves: plan.moves.filter((m) => m.type === 'attack' && m.rival) });
/** Whether a plan has moves of its own (not only the other team's tactics). */
export const ownMoves = (plan: Plan | null) => !!plan?.moves.some((m) => !(m.type === 'attack' && m.rival));
/** What a plan's baseline runs depend on of it: the other team's tactics. */
export const baseSig = (plan: Plan | null) => (plan ? JSON.stringify(rivalsOf(plan).moves) : '[]');

/** The baseline runs a plan with this key point and these rival tactics pairs with: worked out once, reused while only the plan's own moves change. */
export interface BaseRuns {
  keyM: number | null;
  spread: number;
  seed: number;
  /** baseSig of the plans they pair with. */
  rivals: string;
  runs: Run[];
}

export function baseRuns(course: SimCourse, riders: SimRider[], bs: Behaviour[], keyM: number | null, runs = PLAN_RUNS, spread = RACE_SPREAD, seed = 1, rivals: Plan | null = null): BaseRuns {
  return drain(baseRunSteps(course, riders, bs, keyM, runs, spread, seed, STEP_RUNS, rivals));
}

/** baseRuns a step at a time: yields the runs done every `every` runs (for the worker's progress and cancel). */
export function* baseRunSteps(course: SimCourse, riders: SimRider[], bs: Behaviour[], keyM: number | null, runs = PLAN_RUNS, spread = RACE_SPREAD, seed = 1, every = STEP_RUNS, rivals: Plan | null = null): Generator<number, BaseRuns> {
  const out: Run[] = [], only = rivals && rivalsOf(rivals);
  for (let k = 0; k < runs; k += every) {
    out.push(...rideRange(course, riders, bs, only, keyM, spread, seed, k, Math.min(runs, k + every), true).base!);
    if (k + every < runs) yield k + every;
  }
  return { keyM, spread, seed, rivals: baseSig(rivals), runs: out };
}

/** Runs a step generator to its end. */
export function drain<T>(g: Generator<number, T>): T {
  for (;;) { const x = g.next(); if (x.done) return x.value; }
}

/** Runs between progress steps: a few dozen milliseconds of work. */
export const STEP_RUNS = 20;

/**
 * Runs k0 to k1 (not included) of the race's draws: the baseline's (`withBase`) and the plan's
 * (none for no plan, or one with no moves: that is the baseline). Run k is the same whoever rides
 * it and whatever else they ride, so runs can be shared out (runner.ts) and put back in order.
 */
export function rideRange(course: SimCourse, riders: SimRider[], bs: Behaviour[], plan: Plan | null, keyM: number | null, spread: number, seed: number, k0: number, k1: number, withBase: boolean): { base: Run[] | null; mine: Run[] | null } {
  // The plan's runs with all of it; the baseline's with the other team's tactics in it alone.
  const rp = ownMoves(plan) ? compile(plan!, riders, course.lengthM) : null;
  const bp = plan && rivalsOf(plan).moves.length ? compile(rivalsOf(plan), riders, course.lengthM) : null;
  const master = masterOf(riders, seed);
  // Each draw takes one number from the master random: skip the runs before k0.
  for (let k = 0; k < k0; k++) master();
  const base: Run[] | null = withBase ? [] : null, mine: Run[] | null = rp ? [] : null;
  for (let k = k0; k < k1; k++) {
    const d = drawRun(course, riders, bs, spread, master);
    base?.push(raceRun(course, d, bs, bp, keyM));
    mine?.push(raceRun(course, d, bs, rp, keyM));
  }
  return { base, mine };
}

/** Whether cached baseline runs pair with a plan of key point `keyM` and rival tactics `rivals` (baseSig). */
export const pairs = (cached: BaseRuns | undefined, keyM: number | null, runs: number, spread: number, seed: number, rivals = '[]'): cached is BaseRuns =>
  !!cached && cached.keyM === keyM && cached.spread === spread && cached.seed === seed && cached.rivals === rivals && cached.runs.length === runs;

/**
 * The plan against the baseline over `runs` paired runs. `bs`: every rider's behaviour (rivals'
 * already at their reaction level). `cached`: baseline runs from baseRuns for the same course,
 * riders and behaviour, used if they match the plan's key point, draws and number of runs.
 */
export function runPlan(course: SimCourse, riders: SimRider[], bs: Behaviour[], plan: Plan, runs = PLAN_RUNS, spread = RACE_SPREAD, seed = 1, cached?: BaseRuns): PlanResult {
  return drain(planSteps(course, riders, bs, plan, runs, spread, seed, cached)).result;
}

/**
 * runPlan a step at a time: yields the paired runs done every `every` runs; returns the result and
 * the baseline runs it paired with (to cache for the next edit of the plan).
 */
export function* planSteps(course: SimCourse, riders: SimRider[], bs: Behaviour[], plan: Plan, runs = PLAN_RUNS, spread = RACE_SPREAD, seed = 1, cached?: BaseRuns, every = STEP_RUNS): Generator<number, { result: PlanResult; base: BaseRuns }> {
  compile(plan, riders, course.lengthM);
  const keyM = keyOf(plan, riders, course.lengthM), sig = baseSig(plan), reuse = pairs(cached, keyM, runs, spread, seed, sig);
  const base: Run[] = reuse ? cached.runs : [], mine: Run[] = [];
  for (let k = 0; k < runs; k += every) {
    const k1 = Math.min(runs, k + every), r = rideRange(course, riders, bs, plan, keyM, spread, seed, k, k1, !reuse);
    if (r.base) base.push(...r.base);
    // No moves of its own: the plan is the baseline, run for run; no need to ride it twice.
    mine.push(...(r.mine ?? base.slice(k, k1)));
    if (k1 < runs) yield k1;
  }
  return { result: planResult(course, riders, plan, base, mine), base: reuse ? cached : { keyM, spread, seed, rivals: sig, runs: base } };
}

/** The plan against the baseline from their runs, paired by index (as rideRange rides them). */
export function planResult(course: SimCourse, riders: SimRider[], plan: Plan, base: Run[], mine: Run[]): PlanResult {
  const n = riders.length, runs = mine.length, rp = compile(plan, riders, course.lengthM), side = plan.side;
  const first = rp.key >= 0 ? rp.attacks[rp.key] : undefined;
  const keyM = keyOf(plan, riders, course.lengthM);

  // Team points and results, paired.
  let pts = 0, bpts = 0, win = 0, draw = 0, bwin = 0, bdraw = 0, better = 0, worse = 0, sd = 0, sd2 = 0;
  const placeN = riders.map(() => new Float64Array(11)), bplaceN = riders.map(() => new Float64Array(11));
  const rpts = new Float64Array(n), brpts = new Float64Array(n);
  const tally = (run: Run, places: Float64Array[], rp_: Float64Array) => {
    const r = result(riders, run.finish), other: Side = side === 'home' ? 'away' : 'home';
    r.order.forEach((i, at) => { places[i][Number.isNaN(run.finish[i]) ? 10 : Math.min(10, at)]++; rp_[i] += r.pts[i]; });
    return { us: r.team[side], them: r.team[other] };
  };
  for (let k = 0; k < runs; k++) {
    const p = tally(mine[k], placeN, rpts), b = tally(base[k], bplaceN, brpts);
    pts += p.us; bpts += b.us;
    if (p.us > p.them) win++; else if (p.us === p.them) draw++;
    if (b.us > b.them) bwin++; else if (b.us === b.them) bdraw++;
    if (p.us > b.us) better++; else if (p.us < b.us) worse++;
    sd += p.us - b.us; sd2 += (p.us - b.us) ** 2;
  }
  const dPoints = sd / runs, dPointsSe = Math.sqrt(Math.max(0, sd2 / runs - dPoints ** 2) / Math.max(1, runs - 1));

  // Groups at the key point, against the group the attack was launched from, and what came of them.
  const outcomes: Outcome[] = [], fails: Fail[] = [];
  let sticks = 0;
  if (keyM !== null && first) {
    const by = new Map<string, { kind: Outcome['kind']; front: number[]; n: number; gaps: number[]; away: number }>();
    const failAt: Record<Fail['reason'], number[]> = { together: [], empty: [], dropped: [], caught: [] };
    const lead = first.riders[0];
    for (const run of mine) {
      const t = run.rec.keyT!, start = run.rec.startGroup;
      // Never launched (the attacker never got there): counted as dropped.
      const cl = start.length ? clusters(Float64Array.from(t, (x, i) => (start.includes(i) ? x : NaN))) : [];
      const front = cl[0] ?? [];
      // Rivals from the group it was launched from who aren't in the front group: none, and the move shook no one off.
      const behind = start.filter((i) => !front.includes(i) && riders[i].side !== side);
      const kind: Outcome['kind'] = !front.includes(lead) ? 'dropped' : !behind.length ? 'together' : 'split';
      const key = kind === 'split' ? [...front].sort((a, b) => a - b).join(',') : kind;
      const o = by.get(key) ?? { kind, front: kind === 'split' ? front.map((i) => riders[i].id) : [], n: 0, gaps: [], away: 0 };
      o.n++;
      o.gaps.push(cl.length > 1 ? t[cl[1][0]] - t[front[front.length - 1]] : 0);
      // Stays away: those rivals cross the line at least GROUP_GAP_S behind the attacker.
      const away = kind === 'split' && behind.every((i) => !(run.finish[i] < run.finish[lead] + GROUP_GAP_S));
      if (away) { o.away++; sticks++; }
      by.set(key, o);
      if (!away) {
        if (kind === 'together') failAt.together.push(keyM);
        else if (kind === 'dropped') (Number.isNaN(run.rec.emptyAtM) ? failAt.dropped : failAt.empty).push(Number.isNaN(run.rec.emptyAtM) ? keyM : run.rec.emptyAtM);
        else {
          // Caught: the first checkpoint after the key point where a rival from behind is with the attacker, or ahead.
          let atM = course.lengthM;
          for (let c = 0; c < CHECKPOINTS; c++) {
            const m = ((c + 1) / CHECKPOINTS) * course.lengthM, x = run.rec.cross[c];
            if (m <= keyM || Number.isNaN(x[lead])) continue;
            if (behind.some((i) => x[i] < x[lead] + GROUP_GAP_S)) { atM = m; break; }
          }
          failAt.caught.push(atM);
        }
      }
    }
    const all = [...by.values()].sort((a, b) => b.n - a.n);
    const top = all.slice(0, 4), rest = all.slice(4);
    for (const o of top) outcomes.push({ kind: o.kind, front: o.front, share: o.n / runs, gapS: median(o.gaps), away: o.n ? o.away / o.n : 0 });
    if (rest.length) {
      const n_ = rest.reduce((s, o) => s + o.n, 0);
      outcomes.push({ kind: 'split', front: [], share: n_ / runs, gapS: median(rest.flatMap((o) => o.gaps)), away: rest.reduce((s, o) => s + o.away, 0) / n_ });
    }
    const failed = runs - sticks;
    for (const reason of ['caught', 'together', 'empty', 'dropped'] as const) {
      const xs = failAt[reason];
      if (xs.length) fails.push({ reason, share: xs.length / Math.max(1, failed), atM: median(xs), fromM: quantile(xs, 0.25), toM: quantile(xs, 0.75) });
    }
    fails.sort((a, b) => b.share - a.share);
  }

  // Rivals' reactions.
  const reactions: Reaction[] = riders.flatMap((r, i) => r.side === side ? [] : [{
    id: r.id,
    followed: mine.filter((x) => x.rec.followers.has(i)).length / runs,
    chased: mine.filter((x) => x.rec.chaseS[i] >= 30).length / runs,
    satIn: mine.filter((x) => x.rec.sitS[i] >= 60).length / runs,
    baseChased: base.filter((x) => x.rec.chaseS[i] >= 30).length / runs,
    baseSatIn: base.filter((x) => x.rec.sitS[i] >= 60).length / runs,
  }]).sort((a, b) => b.followed + b.chased - b.baseChased - (a.followed + a.chased - a.baseChased));

  const share = (c: Float64Array) => [...c].map((x) => x / runs);
  const med = (rs: Run[], f: (run: Run) => number) => median(rs.map(f));
  const ridersOut: PlanRider[] = riders.map((r, i) => {
    const wKey = keyM === null ? null : med(mine, (x) => x.rec.keyW![i]), baseWKey = keyM === null ? null : med(base, (x) => x.rec.keyW![i]);
    const wSprint = med(mine, (x) => x.rec.wSprint[i]), baseWSprint = med(base, (x) => x.rec.wSprint[i]);
    return {
      id: r.id, side: r.side, places: share(placeN[i]), basePlaces: share(bplaceN[i]),
      points: rpts[i] / runs, basePoints: brpts[i] / runs,
      wKey, baseWKey, wSprint, baseWSprint,
      paid: baseWSprint - wSprint >= 0.12 || (wKey !== null && baseWKey !== null && baseWKey - wKey >= 0.25),
    };
  });
  const focusI = plan.focus == null ? -1 : riders.findIndex((r) => r.id === plan.focus);
  const dWin = (win - bwin) / runs;
  const out: PlanResult = {
    runs, side, base: summarize(riders, base),
    points: pts / runs, basePoints: bpts / runs,
    // As shown (TASK-48): the temperature at the start; the verdict reads the paired runs as counted.
    ...winChance({ win: win / runs, draw: draw / runs, loss: 1 - (win + draw) / runs }, 0),
    ...(({ win: baseWin, draw: baseDraw, loss: baseLoss }) => ({ baseWin, baseDraw, baseLoss }))(winChance({ win: bwin / runs, draw: bdraw / runs, loss: 1 - (bwin + bdraw) / runs }, 0)),
    focus: focusI < 0 ? null : { id: plan.focus!, points: rpts[focusI] / runs, basePoints: brpts[focusI] / runs },
    better: better / runs, worse: worse / runs, dPoints, dPointsSe,
    verdict: verdictOf(dWin, dPoints, dPointsSe),
    keyM, outcomes, sticks: keyM === null ? 0 : sticks / runs, fails, reactions, riders: ridersOut,
    timeline: timeline(mine, course.lengthM, riders, side), baseTimeline: timeline(base, course.lengthM, riders, side),
    typical: typicalRuns(riders, mine),
  };
  return out;
}

export { GROUP_GAP_S };

import type { Side } from '../model/types';
import type { SimCourse } from './course';
import { gradeAt } from './course';
import { aeroShare, holdPower, layOut, newNoise, resistance, riderPos, startRace, step, tailOf, type Group, type Policy, type Race } from './engine';
import { climbFactorAt } from './effort';
import { frontAir, gapAir } from '../model/draft';
import { gaussian, mulberry32, type Random } from './random';
import { onTheDay, type SimRider } from './rider';
import { typicalBehaviour, type Behaviour } from './behaviour';
import { climbPaceAt, lookup, simOptions, type Movers, type RegroupWhy } from './options';
import { bestFor, w2Begin, w2ClimbAt, w2Climbs, w2Draw, w2Dropped, w2Finish, w2Glued, w2Move, w2MoveOff, w2Second, outEase, w2Spent, w2VeloOrder, w2VeloRated, w2VeloWeight, type W2Draw, type W2Run, type W2Start } from './w2';

// One race over the whole course, as the baseline and the plans ride it. Everyone rides at their race
// pace (PACE of CP), harder up the climbs and easier down, and holds the wheel ahead as long as their
// W′ lasts; then each launches their sprint somewhere in the last few hundred metres, at their 15 s
// power with some luck on the day, as far as the W′ they have left takes them.
//
// With the riders' behaviour (behaviour.ts) they race as they have raced: each attacks where and as
// often as they do, rides it as hard and as long, and the others in their group go with it or let
// it go (teammates always let it go, and no one follows on an empty W′). A rider with only
// teammates up the road sits in; one with only opponents up the road rides harder to close the gap,
// as readily as they close gaps. Sprints start where each rider starts theirs.
//
// A plan (plan.ts) changes what some riders do: an attack, team orders, a sprint with a lead-out.
// Plan and baseline share each run's draw (form on the day, sprint luck, where everyone would
// attack), so the difference between them is the plan's.

/** Share of CP everyone rides at the front: what riders averaged against their CP in ladder races (Innsbruckring, 30 minutes). */
export const PACE = 0.97;
/** Sprints are launched this far from the line, give or take SPRINT_SPREAD_M. */
export const SPRINT_M = 250;
const SPRINT_SPREAD_M = 100;
/** A rider's sprint on the day: their 15 s power, give or take this. */
const SPRINT_LUCK = 0.05;
/** Riders crossing a point less than this after the one before them are in the same group. */
export const GROUP_GAP_S = 2;
/**
 * Riders ride climbs harder and descents easier than the flat: power × (1 + GRADE_K × grade),
 * within these bounds. Ladder riders put out about 1.5 times their flat power on the climbs
 * (5 replays, grades over 2 %).
 */
const GRADE_K = 10, GRADE_MIN = 0.5, GRADE_MAX = 1.8;
/**
 * An attack is only launched with this share of W′ left, and followed with this much: none, but not in debt (TASK-67:
 * on training races real attackers launch with the W′ of the riders around them, median 0.65 against 0.67, 31 % of
 * them under half; with real W′ in the engine the old 0.5 and 0.25, set on its smooth power, held back a third of the
 * moves; retuned with the rest, 0 and 0).
 */
const ATTACK_WBAL = 0, FOLLOW_WBAL = 0;
/** A plan's flat-out attack is paced over at least this long, s: W′ isn't spent in a single kick. */
export const FLAT_MIN_S = 15;
/** No attacks this close to a rider's sprint, m. */
const ATTACK_CLEAR_M = 300;
/** Sitting in behind a teammate: this share of their pace. Chasing: this much harder, times their readiness. */
const SIT_IN = 0.85, CHASE = 0.15;
/**
 * A move's group reacts to it this late, s: each rider's delay drawn from an exponential with this mean (at most
 * REACT_MAX_S), riding on at their own pace in the draft till then (engine.ts Intent.late). Real moves (TASK-64,
 * training races): the riders who hold the wheel raise their power a median 3 s after the launch, a quarter 7 s
 * or more, and 27 % of them not at all in a move under 15 s. Teammates told beforehand react at once. Refitted with LAG_S
 * (engine.ts, TASK-72): 6 → 12 (the holders' reaction a median 5 s late, 90 % reacting; real 4 s, 85 %).
 */
export const REACT_S = 12, REACT_MAX_S = 15;
/** Ordered to chase a rival: this much harder than their pace. Waiting for a rider they protect: this share of it. */
const CHASE_ORDER = 0.3, WAIT = 0.6;
/** A lead-out starts this far before the sprinter's launch. */
export const LEAD_M = 400;
const BIN_M = 100;
/** Points along the course where crossing times are recorded. */
export const CHECKPOINTS = 100;

/** A team order, from where it applies. */
export type Order =
  | { kind: 'protect'; rider: number }
  | { kind: 'cover' }
  | { kind: 'chase'; rider: number }
  | { kind: 'sitIn' }
  | { kind: 'free' };

/** A plan as one run rides it: rider indices, metres. */
export interface RunPlan {
  side: Side;
  /** `with`: teammates in on it, who go with it on the wheel from the start; `rival`: the other team's, as the plan expects them to race. In order along the course. */
  attacks: { riders: number[]; with: number[]; fromM: number; power: number[]; flat?: boolean; rival?: boolean; ramp: boolean; untilM: number | null; durS: number | null }[];
  /** The plan's own first attack (its groups are read where it ends); −1: none. */
  key: number;
  orders: ({ order: Order; fromM: number } | null)[];
  sprint: { sprinter: number; leadOut: number[]; launchM: number } | null;
}

/** One run's draw, shared by a plan and its baseline. */
export interface Draw {
  day: SimRider[];
  /** The riders as scouted (the climbs' drop model reads their bests, as it was fitted: TASK-68). */
  base: SimRider[];
  sprint: { at: number; power: number }[];
  /** Where each rider would attack, m from the start. */
  attacks: number[][];
  seed: number;
  /** W2: the models' draws. */
  w2?: W2Draw;
}

/** What a run recorded, for the plan's panels. */
export interface RunRecord {
  /** Crossing time of every rider at each checkpoint (CHECKPOINTS of them, evenly to the line), s; NaN: never got there. Empty in a light run. */
  cross: Float64Array[];
  /** At the key point (null: none): crossing times and W′ (share) there. */
  keyT: Float64Array | null;
  keyW: Float64Array | null;
  /** W′ left at the rider's sprint launch (or the line), share. */
  wSprint: Float64Array;
  /** The plan's first attack: the group it was launched from and who went with it (rider indices), where an attacker ran out of W′ during it (m; NaN: never). */
  startGroup: number[];
  followers: Set<number>;
  emptyAtM: number;
  /** Seconds each rider spent chasing (only opponents up the road), and sitting in. */
  chaseS: Float64Array;
  sitS: Float64Array;
}

export interface Run {
  finish: Float64Array;
  rec: RunRecord;
  /** W2: the order at the line is vELO's (the sim's runs only are watched). */
  velo?: boolean;
}

/** The bunch's pace on a grade, share of CP, fresh (a full W′): what an attack there has to beat. */
export const paceOnGrade = (grade: number) => PACE * Math.min(GRADE_MAX, Math.max(GRADE_MIN, 1 + GRADE_K * grade));

/** The CP a rider's pace is a share of: the scouted one with `paceOnScouted` (the pace was fitted on it). */
const paceCp = (r: SimRider) => { const o = simOptions(); return o.paceOnScouted ? r.cp / (o.cpScale ?? 1) : r.cp; };

/**
 * How hard a rider rides on a grade, against their pace on the flat: harder up, easier down. With the pace table
 * (paceF), its power ÷ CP, whatever W′ they have left (TASK-67: real riders climb as hard with little W′ as with
 * a full one; the most they can put out still falls with it, engine.ts capacity). Without, W0's: the extra above
 * CP as far as W′ lasts.
 */
const onGrade = (r: SimRider, wbal: number, grade: number, f: number | null = null) => {
  const cp = paceCp(r);
  wbal = Math.max(0, wbal);
  if (f !== null) return cp * f;
  const flat = cp * PACE, h = Math.min(GRADE_MAX, Math.max(GRADE_MIN, 1 + GRADE_K * grade));
  return h > 1 ? flat + (h - 1) * flat * (wbal / r.wPrime) : flat * h;
};
/**
 * W1.1's pace factor for a group this second (grade × race share × group size × whether it is the front group or
 * one behind it; the same for every member), on a listed climb × its class's factor (effort.ts, TASK-67), or null
 * without the table.
 */
const paceF = (race: Race, g: Group, grade: number): number | null => {
  const t = simOptions().paceTable;
  if (!t) return null;
  const m = memo(race, g);
  if (Number.isNaN(m.f)) m.f = lookup(t, [grade, g.pos / race.course.lengthM, g.members.length, race.groups[0] === g ? 0 : 1]) * climbFactorAt(race.course, race.riders, g.pos);
  return m.f;
};
/**
 * TASK-38: a climb's set intensity (options.ts climbPace) for a group of 2+ on it: each rider's pace is
 * that share of their CP, as far as their legs go (not eased as W′ falls, as the table's is); null: none.
 */
const setPace = (g: Group): number | null => (g.members.length >= 2 ? climbPaceAt(g.pos) : null);
/** A rider's pace in group g on a grade: the set intensity's, else onGrade's. */
const paceAt = (race: Race, i: number, g: Group, grade: number) => {
  const r = race.riders[i], f = setPace(g);
  return f !== null ? paceCp(r) * f : onGrade(r, race.wbal[i], grade, paceF(race, g, grade));
};

/**
 * TASK-72 (doc-6): racing near another group. Off the climbs real riders ride harder the nearer the group ahead (alone: 0.72–0.82
 * × CP a minute or more behind it, 0.88–0.94 within 15 s) and a front harder with a group close behind it (alone 0.92–0.96 × CP
 * with one within 15 s); the pace table holds the average over gaps, and the sim's riders rode the same 0.80–0.88 × CP near a
 * group or far from one (training races, fold A, |grade| < 2 %, no move under way, 60 s in to 1.5 km out; one reading for
 * real streams and sim runs). On the pace where it was read (grades under 2 %, off the listed climbs; on a 4 % climb a front
 * defending pulled away from its chasers): e^(ahead[size][gap ahead] + behind[size][gap behind]), by the group's size (1, 2–3,
 * 4+), the gap from its head to the last rider of the group ahead (none: the front; < 5, 5–15, 15–30,
 * 30–60, 60+ s) and from its last rider to the head of the group behind (none; < 5, 5–15, 15–30, 30+ s), fitted on fold A to
 * the real power ÷ CP by size and gaps (checked on fold B).
 */
export const NEAR = {ahead: [[0.0061, 0.0646, 0.0598, 0.0338, 0.0163, -0.0672], [0.0845, 0.0053, 0.0539, 0.0282, 0.0071, -0.0354], [0.0351, -0.07, -0.001, 0.0047, -0.0114, -0.0376]], behind: [[0, 0.0115, 0.0677, 0.0562, 0.0062], [0, 0.0045, 0.0113, -0.0231, -0.0424], [0, 0.0747, 0.054, 0.0169, -0.0086]]};
const NEAR_AHEAD_S = [5, 15, 30, 60], NEAR_BEHIND_S = [5, 15, 30], NEAR_GRADE = 0.02;
const nearBin = (gapS: number, edges: number[]) => { if (!Number.isFinite(gapS)) return 0; let b = 1; while (b - 1 < edges.length && gapS >= edges[b - 1]) b++; return b; };
/** NEAR's factor for group g (k its place, front first) on its pace where it was read: on grades under NEAR_GRADE, off the listed climbs (1 elsewhere). */
function nearOf(race: Race, g: Group, k: number, grade: number): number {
  if (Math.abs(grade) >= NEAR_GRADE) return 1;
  for (const c of race.course.climbs ?? []) if (g.pos >= c.fromM && g.pos < c.toM) return 1;
  const n = g.members.length, sz = n <= 1 ? 0 : n <= 3 ? 1 : 2, next = k > 0 ? race.groups[k - 1] : null, back = race.groups[k + 1];
  const a = next ? Math.max(0, tailOf(race, next) - g.pos) / Math.max(1, g.v) : NaN, b = back ? Math.max(0, tailOf(race, g) - back.pos) / Math.max(1, g.v) : NaN;
  return Math.exp(NEAR.ahead[sz][nearBin(a, NEAR_AHEAD_S)] + NEAR.behind[sz][nearBin(b, NEAR_BEHIND_S)]);
}

/**
 * The parts of a race behaviour.ts counts moves in: its thirds, the last of them to 90 %, then the last 10 %. TASK-72 (doc-6):
 * each part's share spread over its own length (they were spread over 0.3 each, which put 0.268 of the moves into 0.233 of the
 * race too few); with the training races' shares (options.ts TYPICAL_67) the sim's moves per tenth of a race came out
 * front-loaded (1.41 … 0.64 / 0.63 / 0.40 against a real 0.92 … 1.06 / 0.98 / 0.57); spread this way 1.16 … 1.00 / 0.95 / 0.46.
 */
const PART_LEN = [1 / 3, 1 / 3, 0.9 - 2 / 3, 0.1];
/**
 * TASK-75 (doc-6): a move's length by where it is launched (× the rider's own length, behaviour.ts attackS). Real moves on climbs are
 * long and those on the flat short: on TASK-63's training folds (fold A, every rider's stream; 14,200 moves from a launch group of 3+)
 * a median 25 s off the listed climbs, 52 s within 500 m before a foot, on a climb 33 / 52 / 61 s (climbs under a minute / 1–3 min /
 * longer at the move's speed); the sim's were 34 / 32 / 37 / 33 / 33 s wherever they came, its riders' lengths being the median
 * over all their moves. Off the climbs, `pre` within preM of a foot, on a climb by its class (its length at the group's speed).
 */
export const MOVE_LEN = { off: 0.735, pre: 1.64, climb: [0.89, 1.58, 1.85], preM: 500 };
function moveLenK(course: SimCourse, g: Group): number {
  for (const c of course.climbs ?? []) if (g.pos >= c.fromM && g.pos < c.toM) { const S = (c.toM - c.fromM) / Math.max(1, g.v); return MOVE_LEN.climb[S < 60 ? 0 : S < 180 ? 1 : 2]; }
  for (const c of course.climbs ?? []) if (g.pos >= c.fromM - MOVE_LEN.preM && g.pos < c.fromM) return MOVE_LEN.pre;
  return MOVE_LEN.off;
}

/**
 * TASK-75 (doc-6): where on a listed climb moves are launched, by the climb's class (under a minute, 1–3 min, longer) × fifth of the
 * way up: a weight on attackPlan's bins on it (mean 1 over each climb). Real moves take a short climb at its foot (fold A: half in its
 * first fifth, 0.02 in its last) and a long one all the way up (0.26 / 0.19 / 0.22 / 0.15 / 0.17); the sim's, spread evenly over
 * the climbs' bins, came out 0.17 / 0.23 / 0.22 / 0.22 / 0.16 on short climbs and 0.33 … 0.10 on long ones (its groups break up on
 * them). Two iterations of real ÷ sim: short climbs 0.43 / 0.31 / 0.11 / 0.08 / 0.06, 1–3 min 0.42 / 0.16 / 0.15 / 0.16 / 0.11 (real
 * 0.43 / 0.15 / 0.14 / 0.17 / 0.11), long 0.27 / 0.20 / 0.22 / 0.16 / 0.16.
 */
export const CLIMB_AT = [[4.05, 1.5, 0.22, 0.16, 0.05], [1.84, 0.65, 0.7, 0.98, 0.61], [0.75, 0.71, 1.24, 1.12, 2.26]];
/** A listed climb's duration for CLIMB_AT's class, s: at a typical pace for its grade. */
const climbS = (course: SimCourse, c: { fromM: number; toM: number }) => { let g = 0, k = 0; for (let x = c.fromM; x < c.toM; x += 25) { g += gradeAt(course, x); k++; } const v = Math.min(12, Math.max(3.5, 12 - 110 * (k ? g / k : 0))); return (c.toM - c.fromM) / v; };
function climbAt(course: SimCourse, w: Float64Array) {
  for (const c of course.climbs ?? []) {
    const S = climbS(course, c), row = CLIMB_AT[S < 60 ? 0 : S < 180 ? 1 : 2], ks: number[] = [];
    for (let k = Math.floor(c.fromM / BIN_M); k < w.length && (k + 0.5) * BIN_M < c.toM; k++) if ((k + 0.5) * BIN_M >= c.fromM) ks.push(k);
    if (!ks.length) continue;
    const m = ks.map((k) => row[Math.min(4, Math.floor((((k + 0.5) * BIN_M - c.fromM) / (c.toM - c.fromM)) * 5))]), mean = m.reduce((a, b) => a + b, 0) / m.length;
    ks.forEach((k, j) => { w[k] *= m[j] / mean; });
  }
}

/** Where a rider attacks in one run, m from the start: as many as their rate gives (Poisson), placed by where and on what they attack. */
function attackPlan(course: SimCourse, b: Behaviour, rnd: Random): number[] {
  const bins = Math.max(1, Math.floor(course.lengthM / BIN_M)), w = new Float64Array(bins);
  let climbs = 0;
  for (let k = 0; k < bins; k++) if (gradeAt(course, (k + 0.5) * BIN_M) >= 0.02) climbs++;
  const onClimb = climbs ? b.attackClimb / climbs : 0, offClimb = climbs < bins ? (climbs ? 1 - b.attackClimb : 1) / (bins - climbs) : 0;
  for (let k = 0; k < bins; k++) {
    const frac = (k + 0.5) / bins, part = frac >= 0.9 ? 3 : Math.min(2, Math.floor(frac * 3));
    // Each part's share spread over its own length (behaviour.ts counts thirds of the race before the last 10 %, then it).
    w[k] = (b.attackWhere[part] / PART_LEN[part]) * (gradeAt(course, (k + 0.5) * BIN_M) >= 0.02 ? onClimb : offClimb);
  }
  climbAt(course, w);
  let total = 0;
  for (let k = 0; k < bins; k++) total += w[k];
  // Poisson count by inversion.
  const mean = b.attackPerKm * (course.lengthM / 1000);
  let n = 0;
  for (let p = Math.exp(-mean), c = p, u = rnd(); u > c && n < 20; ) { n++; p *= mean / n; c += p; }
  const out: number[] = [];
  for (let a = 0; a < n && total > 0; a++) {
    let u = rnd() * total, k = 0;
    while (k < bins - 1 && u > w[k]) u -= w[k++];
    out.push((k + rnd()) * BIN_M);
  }
  return out.sort((x, y) => x - y);
}

/** Run k's draw from the master random: form on the day, sprints, where everyone would attack. */
export function drawRun(course: SimCourse, riders: SimRider[], bs: Behaviour[] | null, spread: number, master: Random): Draw {
  const seed = Math.floor(master() * 2 ** 32), rnd = mulberry32(seed);
  const day = onTheDay(riders, rnd, spread);
  const sprint = day.map((r, i) => ({ at: (bs?.[i].sprintM ?? SPRINT_M) + SPRINT_SPREAD_M * (2 * rnd() - 1), power: r.p15 * Math.max(0.7, 1 + SPRINT_LUCK * gaussian(rnd)) }));
  const attacks = bs ? bs.map((b) => attackPlan(course, b, rnd)) : riders.map(() => []);
  return { day, base: riders, sprint, attacks, seed, ...(simOptions().w2 ? { w2: w2Draw(w2Climbs(course).length, riders.length, rnd) } : {}) };
}

/** One run's state beyond the engine's: attacks under way, who lets whom go, the plan's progress. */
interface State {
  bs: Behaviour[] | null;
  plan: RunPlan | null;
  next: Int32Array;
  /** Attacking since and until (s) and at what power, W (natural attacks). */
  since: Float64Array;
  until: Float64Array;
  power: Float64Array;
  /** The attacker each rider lets go (−1: none): while in the attacker's group and the attack lasts, they hold no more than their own pace. */
  letGo: Int32Array;
  /** When each rider reacts to the move under way in their group (s; REACT_S). */
  reactAt: Float64Array;
  /** W2, off the listed climbs: until when (s) a rider who couldn't hold a move is dropped by it (w2MoveOff, TASK-72). */
  mvDrop: Float64Array;
  /** The plan's attacks: started at (s; NaN: not yet), ended (true: over). */
  planT0: Float64Array;
  planFrom: Float64Array;
  planDone: Uint8Array;
  /** Rider → their plan attacks, and the plan attacks they're in on as a follower, in order along the course. */
  inAttack: number[][];
  inOn: number[][];
  /** Riders with a role in the plan don't attack on their own. */
  roled: Uint8Array;
  /** Riders some teammate is ordered to protect. */
  protected: Uint8Array;
  rnd: Random;
  rec: RunRecord;
  /** Last step each rider's chase/sit was counted. */
  counted: Float64Array;
  /** This second's paces, per rider in the group they were worked out for; and who is up the road of a group. */
  paceT: Float64Array;
  paceG: (Group | null)[];
  pace: { p: number; sits: boolean; chases: boolean }[];
  /** sitUp: per listed climb, whether the front sits up over its top in this run (1). */
  sitUp: Uint8Array;
  /** W2's run (the climbs' draw), once begun. */
  w2: W2Run | null;
  /** Regroup (TASK-74): per group behind another, the gap's band and whether it rides up; and the run's seed for its draws. */
  rg: WeakMap<Group, { band: number; chase: boolean }>;
  /** Regroup: per rider, the bands they have decided in since they last caught a group (bits). */
  seen: Uint8Array;
  seed: number;
  /** Movers (TASK-78): per rider their static log-weight and ln CP/kg (as scouted), their moves so far; the field's behaviour. */
  mv: { x: Float64Array; lcp: Float64Array; n: Int32Array; t: Behaviour } | null;
  /** Roll-offs (TASK-78): per rider, the roller they let go (−1: none); per roller, when their roll-off ends. */
  rollBy: Int32Array;
  rollT: Float64Array;
}

const orderOf = (s: State, i: number, pos: number): Order | null => {
  const o = s.plan?.orders[i];
  return o && pos >= o.fromM ? o.order : null;
};

/**
 * Whether rider j goes with an attack by rider i. Ordered to sit in or to protect a teammate, they let it go. With the models
 * (W2) everyone else goes with it: who can't hold it was drawn by ability (w2MoveOff, TASK-72). Without, of the other team
 * (or a teammate's in the plan) as often as they go with moves, on W′ left.
 */
function goesWith(race: Race, s: State, i: number, j: number, pos: number): boolean {
  const o = orderOf(s, j, pos);
  if (o?.kind === 'sitIn' || o?.kind === 'protect') return false;
  if (s.w2) return true;
  const r = race.riders[i], q = race.riders[j];
  if (race.wbal[j] < FOLLOW_WBAL * q.wPrime) return false;
  if (q.side === r.side) return false;
  if (o?.kind === 'cover' || (o?.kind === 'chase' && o.rider === i)) return true;
  return s.rnd() < (s.bs ? s.bs[j].follow : 0);
}

/**
 * Everyone in the attacker's group but the attackers decides: go with it, or let it go. On a listed climb (W2) no one
 * decides: the climb's drop draw picks who can't hold it at the move's power `power` for `durS` (w2.ts w2Move, TASK-68),
 * and the rest go with it, on the wheel whatever it costs (policy: glued). Off the listed climbs (W2) the move's own draw
 * picks who can't hold it (w2MoveOff, TASK-72): they drop for its length (mvDrop; not on their legs, so they may regroup once
 * it is over) and the rest go with it, glued, unless ordered to let it go.
 */
function react(race: Race, s: State, attackers: number[], g: Group, record: boolean, planned = -1, power = 0, durS = 0) {
  const k = s.w2 ? w2ClimbAt(s.w2, g.pos) : -1;
  if (k >= 0) w2Move(s.w2!, k, g.members, attackers[0], g.pos);
  const off = s.w2 && k < 0 ? new Set(w2MoveOff(s.w2, g.members, attackers[0], g.pos, power, durS, gradeAt(race.course, g.pos), gaussian(s.rnd), () => s.rnd())) : null;
  for (const j of g.members) {
    if (attackers.includes(j)) continue;
    if (off?.has(j)) { s.mvDrop[j] = Math.max(s.mvDrop[j], race.t + Math.max(1, durS)); continue; }
    // Teammates told beforehand (the plan's followers, on the team's voice chat) are on the wheel when it goes.
    if (planned >= 0 && s.inOn[j].includes(planned)) continue;
    s.reactAt[j] = race.t + Math.min(REACT_MAX_S, -REACT_S * Math.log(1 - s.rnd()));
    if (k >= 0 || goesWith(race, s, attackers[0], j, g.pos)) {
      // Caught out, they take up its speed late and close the gap in the draft (engine.ts LAG_S).
      if (record) s.rec.followers.add(j);
    } else s.letGo[j] = attackers[0];
  }
}


/**
 * TASK-77 (doc-6): a lone attacker eases once clear. Real riders alone ahead after a move of theirs (TASK-63's training folds, 250 m
 * marks) ride 1.28 × CP over the split and 1.00 / 0.97 / 0.95 × CP 500 m / 1 km / 2 km on, the chase behind 0.86–0.83: their lead
 * grows a median 1.6 s a km from 2–5 s (caught 0.48 of the time within 1 km). The sim's kept riding the move (1.45 × CP drawn around
 * the rider's own, for its drawn length) and their lead grew 5 s a km. Once alone and clearS s ahead of the group behind, the attacker
 * rides the rest of the move at no more than f × CP (fitted on fold A's lone leaders: their catches and leads 500 m and 1 km on).
 */
export const EASE = { clearS: 3, f: 0.95 };

/**
 * Launches the next move of rider i's plan if they've reached its place with the legs for it: their own, or with MOVERS the group's
 * mover's (TASK-78). TASK-78: a place passed while the rider couldn't move (dropped on a climb or by a move, in on a plan's attack)
 * is gone, not kept for when they can: those saved up came out just past the climbs' tops (fold A, the 500 m past a climb of 3 min+:
 * 0.54 moves per chain-km, real 0.30).
 */
function naturalAttack(race: Race, i: number, g: Group, lineM: number, sprintAt: number, s: State, d: Draw) {
  const at = d.attacks[i], r = race.riders[i];
  if (s.next[i] >= at.length || g.pos < at[s.next[i]]) return;
  let last = -Infinity;
  while (s.next[i] < at.length && at[s.next[i]] <= g.pos) last = at[s.next[i]++];
  if (last < g.pos - 2 * Math.max(1, g.v)) return;
  if (!s.bs || (s.roled[i] && !simOptions().roledAttack) || g.members.length < 2 || race.t < s.until[i] || race.wbal[i] < ATTACK_WBAL * r.wPrime || lineM - g.pos < sprintAt + ATTACK_CLEAR_M) return;
  const mv = simOptions().movers;
  if (mv && s.mv) {
    const j = mover(race, g, lineM, s, d, mv, u01(s.seed ^ 0x77686f21, i, race.t));
    if (j >= 0) s.mv.n[j]++;
    launch(race, j >= 0 ? j : i, g, s);
  } else launch(race, i, g, s);
}

/** Rider i launches a move of their own from group g: its length and power drawn around their medians. */
function launch(race: Race, i: number, g: Group, s: State) {
  const b = s.bs![i], r = race.riders[i];
  // TASK-49 (attackSpread): each move's length and power drawn around the rider's medians, as real moves spread.
  const sp = simOptions().attackSpread;
  let durK = 1, powK = 1;
  if (sp) {
    const z1 = gaussian(s.rnd), z2 = gaussian(s.rnd);
    durK = Math.exp(sp.lnDur * z1);
    powK = Math.exp(sp.lnPow * (sp.rho * z1 + Math.sqrt(1 - sp.rho * sp.rho) * z2));
  }
  s.since[i] = race.t;
  s.until[i] = race.t + b.attackS * durK * moveLenK(race.course, g);
  // A share of the scouted CP (the riders' attackPower was measured on it; the sim's CP is cpScale × that).
  s.power[i] = b.attackPower * powK * (r.cp / (simOptions().cpScale ?? 1));
  react(race, s, [i], g, false, -1, s.power[i], s.until[i] - race.t);
}

/** Movers: the run's per-rider part: the static log-weight from the riders as scouted (bests ÷ CP, CP/kg), ln CP/kg, the field's behaviour. */
function moversOf(d: Draw, mv: Movers) {
  const n = d.base.length, x = new Float64Array(n);
  d.base.forEach((r, i) => {
    const v = mv.beta.an * Math.log(bestFor(r, 60) / r.cp) + mv.beta.b3 * Math.log(bestFor(r, 300) / r.cp) + mv.beta.cp * Math.log(r.cp / r.weightKg);
    x[i] = Number.isFinite(v) ? v : 0;
  });
  return { x, lcp: Float64Array.from(d.base, (r) => Math.log(r.cp / r.weightKg)), n: new Int32Array(n), t: typicalBehaviour(-1) };
}

/**
 * TASK-78 (doc-6): who in group g launches the move a plan has put here (options.ts MOVERS): drawn by e^(β·x) from those who could
 * go now (not ordered otherwise, not in a move, not dropped, clear of their sprint), times their scouted rate and where they move
 * against the field's; `u` a uniform. Real moves come from the punchy riders of a group, the fresh, those with fewer teammates
 * around them and those who have moved before; the plans' own riders were anyone. None who could: the plan's rider, as before.
 */
function mover(race: Race, g: Group, lineM: number, s: State, d: Draw, mv: Movers, u: number): number {
  const n = g.members.length, sp = s.plan?.sprint, M = s.mv!, T = M.t, w2 = s.w2;
  const f0 = g.pos / race.course.lengthM, pt = f0 >= 0.9 ? 3 : Math.min(2, Math.floor(f0 * 3)), climb = gradeAt(race.course, g.pos) >= 0.02;
  const ok: number[] = [], wt: number[] = [];
  let sum = 0;
  for (const j of g.members) {
    const r = race.riders[j], b = s.bs![j];
    const at = sp && sp.sprinter === j ? sp.launchM : d.sprint[j].at;
    if ((s.roled[j] && !simOptions().roledAttack) || race.t < s.until[j] || race.wbal[j] < ATTACK_WBAL * r.wPrime || lineM - g.pos < at + ATTACK_CLEAR_M) continue;
    if (w2 && (race.t < s.mvDrop[j] || w2Dropped(w2, j, riderPos(race, g, j)))) continue;
    if (s.plan && s.inOn[j].length && following(j, g, s)) continue;
    const f = (b.attackPerKm / T.attackPerKm) * (b.attackWhere[pt] / T.attackWhere[pt]) * (climb ? b.attackClimb / T.attackClimb : (1 - b.attackClimb) / (1 - T.attackClimb));
    let mates = 0;
    for (const q of g.members) if (q !== j && race.riders[q].side === r.side) mates++;
    const w = f * Math.exp(M.x[j] + mv.beta.w * Math.max(0, race.wbal[j] / r.wPrime) + mv.beta.mates * (mates / (n - 1)) + mv.beta.again * Math.min(mv.beta.againMax, M.n[j]));
    ok.push(j); wt.push(w); sum += w;
  }
  if (!ok.length) return -1;
  let v = u * sum, q = 0;
  while (q < ok.length - 1 && v > wt[q]) v -= wt[q++];
  return ok[q];
}

/**
 * TASK-78 (doc-6): riding off the front, the roller by ability (MOVERS.roll). Per second the front group of 3+ (off the listed climbs
 * and offM around them, from `from` of the race to toM from the line, no move under way in it) lets one of its riders ride off with
 * chance perKm (by its size: 3–4, 5–8, 9+) per km: drawn by e^(beta · ln CP/kg as scouted), riding f × CP for durS s; the rest let
 * them go together, as one group (a "move" for the regroup: decided once it is over). Both draws are counter hashes of the run's
 * seed, the group's head and the second. Real roll-offs (fold A, the front chain on flat ground: 0.032 per km, the chain's head
 * alone 2 s+ ahead at the next 250 m mark) are by its stronger riders (ln CP/kg against the chain's +5.9) riding on at 0.95 × CP as
 * the chain behind eases; TASK-77's roll-off by the group's first rider (anyone) cost the order within the front.
 */
function rollOff(race: Race, g: Group, lineM: number, s: State, R: NonNullable<Movers['roll']>) {
  const n = g.members.length, m = memo(race, g);
  if (m.ro || !s.mv || n < 3 || race.groups[0] !== g || g.pos < R.from * lineM || lineM - g.pos < R.toM) return;
  m.ro = true;
  for (const c of race.course.climbs ?? []) if (g.pos >= c.fromM - R.offM && g.pos < c.toM + R.offM) return;
  for (const j of g.members) if (race.t < s.until[j] || race.t < s.mvDrop[j]) return;
  const C = race.course.crit ? R.crit : undefined;
  if (u01(s.seed ^ 0x2011, g.members[0], race.t) >= ((C ?? R).perKm[n <= 4 ? 0 : n <= 8 ? 1 : 2] * Math.max(1, g.v)) / 1000) return;
  const w = g.members.map((j) => Math.exp(R.beta * s.mv!.lcp[j])), mx = Math.max(...w);
  let u = u01(s.seed ^ 0x2012, g.members[0], race.t) * w.reduce((a, b) => a + b / mx, 0), q = 0;
  while (q < n - 1 && u > w[q] / mx) u -= w[q++] / mx;
  const i = g.members[q], go = [i];
  // TASK-80: on a crit (R.crit), with chance `small` 1–2 more of the group go with them (a third with chance `third`), drawn the same way.
  if (C && u01(s.seed ^ 0x2013, g.members[0], race.t) < C.small) {
    const k = 1 + (u01(s.seed ^ 0x2014, g.members[0], race.t) < C.third ? 1 : 0);
    for (let z = 0; z < k && go.length < n - 2; z++) {
      let tot = 0;
      for (let j = 0; j < n; j++) if (!go.includes(g.members[j])) tot += w[j] / mx;
      let v = u01(s.seed ^ (0x2015 + z), g.members[0], race.t) * tot, j = 0;
      for (; j < n - 1; j++) { if (go.includes(g.members[j])) continue; if (v <= w[j] / mx) break; v -= w[j] / mx; }
      while (go.includes(g.members[j])) j--;
      go.push(g.members[j]);
    }
  }
  for (const a of go) { s.since[a] = race.t; s.until[a] = race.t + R.durS; s.rollT[a] = s.until[a]; s.power[a] = R.f * race.riders[a].cp; }
  for (const j of g.members) if (!go.includes(j)) s.rollBy[j] = i;
}

/** The plan's attack for rider i, if it is under way: its power this second; null otherwise. */
function planAttack(race: Race, i: number, g: Group, s: State): number | null {
  // Their next attack not yet over: one reached only after its end (dropped before it) is skipped.
  let a = -1;
  for (const x of s.inAttack[i]) {
    if (s.planDone[x]) continue;
    const q = s.plan!.attacks[x];
    if (Number.isNaN(s.planT0[x]) && q.untilM !== null && g.pos >= q.untilM) { s.planDone[x] = 1; continue; }
    a = x;
    break;
  }
  if (a < 0) return null;
  const p = s.plan!.attacks[a], key = a === s.plan!.key;
  if (Number.isNaN(s.planT0[a])) {
    if (g.pos < p.fromM) return null;
    s.planT0[a] = race.t;
    s.planFrom[a] = g.pos;
    const k0 = p.riders.indexOf(i), durS = p.untilM !== null ? (p.untilM - g.pos) / Math.max(1, g.v) : p.durS ?? 0;
    const pw = p.flat ? Math.min(race.riders[i].p5, holdPower(race.riders[i], Math.max(FLAT_MIN_S, durS), Math.max(0, race.wbal[i]))) : p.power[k0];
    react(race, s, p.riders, g, key, a, pw, durS);
    if (key) s.rec.startGroup = [...g.members];
    for (const k of p.riders) { s.since[k] = race.t; s.until[k] = Infinity; }
    }
  const t = race.t - s.planT0[a];
  const done = p.untilM !== null ? g.pos >= p.untilM : t >= (p.durS ?? 0);
  if (done) {
    s.planDone[a] = 1;
    for (const k of p.riders) s.until[k] = race.t;
      return null;
  }
  if (key && Number.isNaN(s.rec.emptyAtM) && race.wbal[i] < 0.02 * race.riders[i].wPrime) s.rec.emptyAtM = g.pos;
  const k = p.riders.indexOf(i);
  // Flat out: what's left of W′ spread over what's left of the effort, at most the 5 s best.
  if (p.flat) {
    const r = race.riders[i];
    const left = p.untilM !== null ? (p.untilM - g.pos) / Math.max(1, g.v) : (p.durS ?? 0) - t;
    return Math.min(r.p5, holdPower(r, Math.max(FLAT_MIN_S, left), Math.max(0, race.wbal[i])));
  }
  // A ramp: from 85 % to 115 % of the target over the effort, the same on average.
  const prog = p.untilM !== null ? (g.pos - s.planFrom[a]) / Math.max(1, p.untilM - s.planFrom[a]) : t / Math.max(1, p.durS ?? 1);
  return p.power[k] * (p.ramp ? 0.85 + 0.3 * Math.min(1, Math.max(0, prog)) : 1);
}

/** Whether rider i is with the plan attack they're in on: under way, and an attacker in their group. */
function following(i: number, g: Group, s: State): boolean {
  for (const a of s.inOn[i]) {
    if (s.planDone[a] || Number.isNaN(s.planT0[a])) continue;
    for (const k of s.plan!.attacks[a].riders) if (g.members.includes(k)) return true;
  }
  return false;
}

/** This second's scratch for a group. */
const memo = (race: Race, g: Group) => {
  const m = g.memo ?? (g.memo = { t: -1, pace: NaN, ahead: -1, f: NaN });
  if (m.t !== race.t) { m.t = race.t; m.pace = NaN; m.ahead = -1; m.f = NaN; m.rg = undefined; m.ro = false; }
  return m;
};

/** The riders up the road from a group, as bits: 1 any teammates of `side`, 2 any opponents (worked out once a second per group). */
function ahead(race: Race, g: Group, side: Side): number {
  const m = memo(race, g);
  if (m.ahead < 0) {
    // Bit 1: home riders up the road, bit 2: away riders.
    m.ahead = 0;
    for (const h of race.groups) {
      if (h === g) break;
      for (const j of h.members) m.ahead |= race.riders[j].side === 'home' ? 1 : 2;
      if (m.ahead === 3) break;
    }
  }
  // Bit 1: teammates up the road, bit 2: opponents (for `side`).
  return side === 'home' ? m.ahead : ((m.ahead & 1) << 1) | ((m.ahead & 2) >> 1);
}

/** The group a rider is in, and its place (0 = front). */
const groupOf = (race: Race, i: number) => race.groups.findIndex((h) => h.members.includes(i));

/** A rider's pace in their group, and whether they sit in (not setting its pace), by their behaviour and orders. */
function paceIn(race: Race, i: number, g: Group, grade: number, s: State | null): { p: number; sits: boolean; chases: boolean } {
  if (!s?.bs) return { p: paceAt(race, i, g, grade), sits: false, chases: false };
  // The same this second for every member asking, until the rider rides in another group.
  if (s.paceT[i] === race.t && s.paceG[i] === g) return s.pace[i];
  const q = paceOf(race, i, g, grade, s);
  s.paceT[i] = race.t; s.paceG[i] = g; s.pace[i] = q;
  return q;
}

function paceOf(race: Race, i: number, g: Group, grade: number, s: State): { p: number; sits: boolean; chases: boolean } {
  const r = race.riders[i], p = paceAt(race, i, g, grade);
  if (!s.bs) return { p, sits: false, chases: false };
  const o = orderOf(s, i, g.pos);
  if (o?.kind === 'sitIn') return { p: p * SIT_IN, sits: true, chases: false };
  // A rider sits in with a teammate protecting them in the group.
  if (s.protected[i]) for (const j of g.members) { const oj = orderOf(s, j, g.pos); if (oj?.kind === 'protect' && oj.rider === i) return { p: p * SIT_IN, sits: true, chases: false }; }
  if (o?.kind === 'chase') {
    const at = groupOf(race, o.rider), mine = race.groups.indexOf(g);
    if (at >= 0 && at < mine) return { p: p * (1 + CHASE_ORDER), sits: false, chases: true };
  }
  if (o?.kind === 'protect') {
    const at = groupOf(race, o.rider), mine = race.groups.indexOf(g);
    if (at > mine) return { p: p * WAIT, sits: false, chases: false };
  }
  const up = ahead(race, g, r.side), mate = (up & 1) > 0, opp = (up & 2) > 0;
  // The gap to the group ahead is to its last rider (TASK-70: groups have a length).
  const k = race.groups.indexOf(g), next = k > 0 ? race.groups[k - 1] : null, nextGapM = next ? Math.max(0, tailOf(race, next) - g.pos) : NaN;
  const su = simOptions().sitUp;
  // TASK-57 (sitUp): over a top where the front sits up, chasers within its reach of a group of both teams ride up to it in its closeS.
  const over = !!su && sitsUp(race, s, g.pos, su.afterM);
  const sitUpChase = over && !!next && mixed(race, next) && nextGapM / Math.max(1, g.v) <= su!.reachS && !(simOptions().regroup?.letMovesGo && next.members.some((j) => race.t < s.until[j]));
  // Regroup (TASK-74): whether the group rides up to the one ahead, decided by why it is apart and how far.
  const rg = next ? regroupOf(race, s, g, next, nextGapM) : null;
  // Regroup's sitters: riding up to the group ahead rather than sitting in.
  const bridging = !!simOptions().regroup?.sitters && (!!rg?.chase || sitUpChase);
  if (mate && !opp && !bridging) return { p: p * SIT_IN, sits: true, chases: false };
  let q = p * nearOf(race, g, k, grade);
  if (opp && !mate) {
    // R1: harder with the group ahead within reach.
    const rc = simOptions().react;
    const near = !!rc?.bridgeS && !!next && nextGapM / Math.max(1, g.v) <= rc.bridgeS;
    q = p * (1 + (near ? rc!.bridge ?? 0 : rc?.chase ?? CHASE) * s.bs[i].chase);
  }
  // Riding up: at the speed that closes the gap in closeS (W′ pays for it). Not riding up, the group rides its own pace near the
  // group ahead (NEAR): the gap opens or closes as the paces make it (TASK-81: no longer held at the group ahead's speed).
  const closeS = sitUpChase ? su!.closeS : rg?.chase ? rg.closeS : NaN;
  if (next && Number.isFinite(closeS)) {
    const v = next.v + nextGapM / closeS, n = g.members.length;
    // The group's draft, and the group ahead's while near it, at the intensity this takes (worked out twice: the draft falls as the effort rises).
    let need = resistance(r, v, grade, airOf(n, q / r.cp, nextGapM)) * v;
    need = resistance(r, v, grade, airOf(n, need / r.cp, nextGapM)) * v;
    q = Math.max(q, need);
  }
  // sitUp: and a group of both teams with a group behind within its reach eases, waiting for it.
  if (over) {
    const back = race.groups[k + 1];
    if (back && (tailOf(race, g) - back.pos) / Math.max(1, back.v) <= su!.reachS && mixed(race, g)) q *= su!.ease;
  }
  return { p: q, sits: false, chases: opp && !mate };
}

/** The air share a group of n pays on average at an intensity, gapM behind the last rider of the group ahead (as engine.ts step works it out). */
const airOf = (n: number, intensity: number, gapM: number) => { const gap = gapAir(gapM, intensity); return n === 1 ? gap : aeroShare(n, intensity) - (frontAir(n) * (1 - gap)) / n; };

/** Regroup: a group rides out of its band only this far past its edge, s. */
export const REGROUP_HYST_S = 2;
/** Race.why → regroup's p key. */
const WHY_KEY: RegroupWhy[] = ['other', 'move', 'climb', 'legs', 'other'];
/** Priority among a group's riders: a move's pick, then dropped on a climb, then on their legs, then anyone. */
const WHY_RANK = [4, 0, 1, 2, 3];

/**
 * TASK-74 (doc-6): who rides back up to the group ahead, by why they are apart and how far (regroup). Once a second per group: the
 * gap's band (to the last rider of the group ahead; out to a farther band only REGROUP_HYST_S past its edge). On entering a band,
 * nearer or farther (a new group, from a drop, enters its first), the group decides once whether to ride up: p[why][band] the first
 * time any of its riders decides in that band since they last caught a group, p.again[band] after (times the team's reaction level;
 * a counter hash of the run's seed, the group's head and the second, so the run's other draws stay as they were); not while a move
 * is under way in the group ahead (letMovesGo: decided once it is over). Riding up, it keeps at it into nearer bands. Real riders
 * apart come back by how far, little by why, and as often minutes after the gap opened as just after it. TASK-81: a group that
 * doesn't ride up rides its own pace near the group ahead (paceOf, NEAR); TASK-74's hold (no faster than the group ahead) froze the
 * gaps behind small fronts (real gaps random-walk around a slow drift) and let a small front's lead grow at its chasers' soft pace.
 */
function regroupOf(race: Race, s: State, g: Group, next: Group, gapM: number): { chase: boolean; closeS: number } | null {
  const rg = simOptions().regroup;
  if (!rg) return null;
  const m = memo(race, g);
  if (m.rg !== undefined) return m.rg;
  const gapS = gapM / Math.max(1, g.v);
  let band = 0;
  while (band < rg.reachS.length && gapS > rg.reachS[band]) band++;
  let st = s.rg.get(g);
  if (band >= rg.reachS.length) { if (st) { st.band = band; st.chase = false; } return (m.rg = null); }
  // R2: not up to a group with a move under way in it (holding its speed would hold any move); decided once it is over.
  if (rg.letMovesGo && next.members.some((j) => race.t < s.until[j])) return (m.rg = { chase: false, closeS: NaN });
  // Out to a farther band only past its edge by REGROUP_HYST_S (a group riding at the edge decides once).
  if (st && band > st.band && gapS <= rg.reachS[st.band] + REGROUP_HYST_S) band = st.band;
  // A decision on entering a band, nearer or farther, not while riding up into a nearer one.
  if (!st || (band !== st.band && !(st.chase && band < st.band))) {
    let w = 0, seen = false;
    for (const j of g.members) {
      if (WHY_RANK[race.why[j]] < WHY_RANK[w]) w = race.why[j];
      // A rider's decisions since they last caught a group (Race.why 0 again): any of them in this band already, 'again'.
      if (race.why[j] === 0) s.seen[j] = 0;
      if (s.seen[j] & (1 << band)) seen = true;
    }
    const key: RegroupWhy = seen ? 'again' : WHY_KEY[w];
    const p = Math.min(1, (rg.p?.[key]?.[band] ?? 1) * Math.max(...g.members.map((j) => s.bs?.[j].fight ?? 1)));
    st = { band, chase: u01(s.seed, g.members[0], race.t) < p };
    s.rg.set(g, st);
    for (const j of g.members) s.seen[j] |= 1 << band;
  } else if (band !== st.band) st.band = band;
  return (m.rg = { chase: st.chase, closeS: rg.closeS[Math.min(band, rg.closeS.length - 1)] });
}

/** A uniform in (0, 1) from a seed and two integers (a counter hash). */
function u01(seed: number, a: number, b: number): number {
  let h = (seed ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca77)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return ((h >>> 0) + 0.5) / 4294967296;
}

/** Whether a group holds riders of both teams. */
const mixed = (race: Race, g: Group) => { const s0 = race.riders[g.members[0]].side; return g.members.some((j) => race.riders[j].side !== s0); };

/** sitUp: whether pos is within afterM past the top of a listed climb where this run's front sits up. */
function sitsUp(race: Race, s: State, pos: number, afterM: number): boolean {
  const cs = race.course.climbs ?? [];
  for (let k = 0; k < cs.length; k++) if (pos >= cs[k].toM && pos < cs[k].toM + afterM) return s.sitUp[k] === 1;
  return false;
}

/** sitUp: per listed climb, from the run's seed (a stream of its own: the run's other draws stay as they were), whether the front sits up over its top. */
function sitUpDraw(course: SimCourse, seed: number): Uint8Array {
  const su = simOptions().sitUp, cs = course.climbs ?? [], out = new Uint8Array(cs.length);
  if (!su) return out;
  const rnd = mulberry32((seed ^ 0x51f15e) >>> 0);
  for (let k = 0; k < cs.length; k++) out[k] = rnd() < su.q ? 1 : 0;
  return out;
}

/** What rider i rides at in group g this second: their own pace, or in a group the group's (`own`: their pace, if worked out already). */
function groupPower(race: Race, i: number, g: Group, grade: number, s: State | null, own = paceIn(race, i, g, grade, s)): number {
  if (!(g.members.length > 1 && (grade < 0.02 || s?.bs))) return own.p;
  // Off the climbs a group rides together (racing, on them too: only a move splits it): at the average pace of those riding (not sitting in), each paying for the same speed (power over CdA).
  const m = memo(race, g);
  if (Number.isNaN(m.pace)) {
    let x = 0, k = 0, xs = 0;
    for (const j of g.members) {
      const q = j === i ? own : paceIn(race, j, g, grade, s), y = q.p / race.riders[j].cda;
      xs += y;
      if (!q.sits) { x += y; k++; }
    }
    m.pace = k ? x / k : xs / g.members.length;
  }
  return m.pace * race.riders[i].cda;
}

/** Race pace (and moves, with behaviour or a plan), then the sprint: each for themselves from their launch, no wheel held. */
const policy = (lineM: number, d: Draw, s: State | null, rec: RunRecord, w2: W2Run | null): Policy => (race, i, g) => {
  const r = race.riders[i];
  const plan = s?.plan, sp = plan?.sprint;
  const at = sp && sp.sprinter === i ? sp.launchM : d.sprint[i].at;
  if (lineM - g.pos > at) {
    const grade = gradeAt(race.course, g.pos);
    if (s) {
      const pa = plan ? planAttack(race, i, g, s) : null;
      if (pa !== null) return { power: pa, hold: Infinity, front: true };
      // W2: couldn't hold a move off the listed climbs (TASK-72): dropped, at their own pace, till the move is over.
      // TASK-77: they leave the move's riders together, and once only its picks are left in their group they ride on as one group.
      if (w2 && race.t < s.mvDrop[i]) {
        if (g.members.some((j) => !(race.t < s.mvDrop[j]))) return { power: paceAt(race, i, g, grade), hold: 0, dropped: true, move: true };
        return { power: groupPower(race, i, g, grade, s), hold: Infinity, move: true };
      }
      // In on a teammate's attack: on the wheel, at their own pace, as long as their legs hold it.
      if (plan && s.inOn[i].length && following(i, g, s)) return { power: paceIn(race, i, g, gradeAt(race.course, g.pos), s).p, hold: Infinity };
      // W2: dropped on this climb, from their own place in the group (TASK-70: behind its head) to its top, at the block's pace
      // eased as real outs ease (w2.ts OUT_EASE, TASK-72). They leave the riders the draw kept; with only dropped riders of the
      // same block around they ride together, holding the wheel as their legs allow.
      if (w2 && w2Dropped(w2, i, riderPos(race, g, i))) {
        const k = w2ClimbAt(w2, g.pos), f = w2.dropF[i], kept = k >= 0 && g.members.some((j) => j !== i && w2.z[k * race.riders.length + j] === w2.z[k * race.riders.length + i] && !w2Dropped(w2, j, riderPos(race, g, j)));
        return { power: (Number.isFinite(f) ? paceCp(r) * f : paceAt(race, i, g, grade)) * outEase(k >= 0 ? w2.climbS[k] : NaN), hold: kept || k < 0 ? 0 : Infinity, dropped: true };
      }
      // TASK-78: letting a rider roll off the front: their own pace, the rest together, till the roll-off is over.
      const ro = s.rollBy[i];
      if (ro >= 0 && race.t < s.until[ro] && g.members.includes(ro)) return { power: paceAt(race, i, g, grade), hold: 0, dropped: true, move: true };
      const mv = simOptions().movers;
      if (mv?.roll) rollOff(race, g, lineM, s, mv.roll);
      naturalAttack(race, i, g, lineM, at, s, d);
      if (race.t < s.until[i] && g.members.length === 1 && s.until[i] !== s.rollT[i]) {
        // TASK-77: a lone attacker clear of the group behind rides the rest of the move eased (EASE).
        const k = race.groups.indexOf(g), back = race.groups[k + 1];
        if (!back || (g.pos - back.pos) / Math.max(1, g.v) >= EASE.clearS) s.power[i] = Math.min(s.power[i], EASE.f * race.riders[i].cp);
      }
      if (race.t < s.until[i]) return { power: s.power[i], hold: Infinity, front: true };
      // A lead-out: from LEAD_M before the launch, as hard as they can for what's left of it, with the sprinter in the group.
      if (sp && sp.leadOut.includes(i) && g.members.includes(sp.sprinter)) {
        const toLaunch = lineM - g.pos - sp.launchM;
        if (toLaunch <= LEAD_M) return { power: holdPower(r, Math.max(10, toLaunch / Math.max(1, g.v)), race.wbal[i]), hold: Infinity };
      }
    }
    const own = paceIn(race, i, g, grade, s);
    const power = groupPower(race, i, g, grade, s, own);
    if (s && s.counted[i] !== race.t) {
      s.counted[i] = race.t;
      if (own.chases) s.rec.chaseS[i]++;
      if (own.sits) s.rec.sitS[i]++;
    }
    // Letting a move go: no more than their own pace to keep the attacker's wheel. Waiting for a rider they protect: not at all.
    // On a listed climb (W2) no one lets a move go, one launched before it either: the climb's draw decides (w2Move, TASK-68).
    const onClimb = !!w2 && w2ClimbAt(w2, g.pos) >= 0;
    const a = s && !onClimb ? s.letGo[i] : -1, letting = a >= 0 && race.t < s!.until[a] && g.members.includes(a);
    const o = s ? orderOf(s, i, g.pos) : null;
    const waiting = o?.kind === 'protect' && groupOf(race, o.rider) > race.groups.indexOf(g);
    // W2: on the wheel whatever it costs where the models say so, moves too: their draws have decided who can't hold them (w2Move on
    // a listed climb, w2MoveOff off them). climbDebt: not with W′ in full debt on a climb of 3 min+.
    const glue = !!w2 && !waiting && !letting && w2Glued(w2, i, riderPos(race, g, i)) && !w2Spent(w2, i, g.pos);
    // R1: letting it go still fights for the wheel: everyone alike (the riders' own readiness to close gaps predicts no better), scaled by the team's reaction level.
    // R2: less so the longer the move has gone on (fightS: the fight falls by e every fightS seconds).
    const rc = simOptions().react, age = letting ? race.t - s!.since[a] : 0;
    const fight = letting ? (rc?.letGo ?? 0) * (s!.bs?.[i].fight ?? 1) * (rc?.fightS ? Math.exp(-age / rc.fightS) : 1) : 0;
    return { power, hold: waiting ? 0 : letting ? power * (1 + fight) : Infinity, glue, late: !!s && race.t < s.reactAt[i] };
  }
  if (Number.isNaN(rec.wSprint[i])) rec.wSprint[i] = race.wbal[i] / r.wPrime;
  return { power: d.sprint[i].power, hold: 0 };
};

/**
 * A race under way, to ride on from (live.ts takes it from a replay): the second, the groups (front
 * first), every rider's W′ left as a share of their own, and the finish times of those already over
 * the line (NaN: still racing, or out of it: in no group).
 */
export interface Start {
  t: number;
  groups: { pos: number; v: number; members: number[] }[];
  wbal: Float64Array;
  finish: Float64Array;
  /** W′ spent so far, share of W′ (TASK-29 fatigue); none: fresh. */
  spent?: Float64Array;
  /** W2: the riders' state so far and how the climbs under way are going (live.ts w2Start). */
  ml?: W2Start;
}

/**
 * Rides one run of the draw: the baseline (no plan), or with a plan; `keyM` is recorded if given.
 * From `from`, if given: the race under way. `onStep`: called after every second (to watch the run, trace.ts).
 * `light`: no checkpoints recorded (the search, which only needs the line: TASK-31).
 */
export function raceRun(course: SimCourse, d: Draw, bs: Behaviour[] | null, plan: RunPlan | null = null, keyM: number | null = null, from: Start | null = null, onStep?: (race: Race) => void, light = false): Run {
  const n = d.day.length, race = startRace(course, d.day);
  // TASK-67: power varies second to second around what the race costs (engine.ts NOISE), from the run's seed.
  race.noise = newNoise(d.seed ^ 0x6e6f6973, n);
  if (from) {
    race.t = from.t;
    race.groups = from.groups.map((g) => ({ pos: g.pos, v: g.v, members: [...g.members] }));
    for (const g of race.groups) layOut(race, g);
    for (let i = 0; i < n; i++) race.wbal[i] = from.wbal[i] * d.day[i].wPrime;
    if (from.spent) for (let i = 0; i < n; i++) race.spent[i] = from.spent[i] * d.day[i].wPrime;
    race.finish.set(from.finish);
  }
  const rec: RunRecord = {
    cross: light ? [] : Array.from({ length: CHECKPOINTS }, () => new Float64Array(n).fill(NaN)),
    keyT: keyM === null ? null : new Float64Array(n).fill(NaN), keyW: keyM === null ? null : new Float64Array(n).fill(NaN),
    wSprint: new Float64Array(n).fill(NaN), startGroup: [], followers: new Set(), emptyAtM: NaN,
    chaseS: new Float64Array(n), sitS: new Float64Array(n),
  };
  const roled = new Uint8Array(n), inAttack: number[][] = Array.from({ length: n }, () => []), inOn: number[][] = Array.from({ length: n }, () => []), prot = new Uint8Array(n);
  if (plan) {
    // The plan's riders do its attacks instead of their own; the other team's, as the plan expects them, race as they do besides.
    plan.attacks.forEach((a, k) => {
      a.riders.forEach((i) => { inAttack[i].push(k); if (!a.rival) roled[i] = 1; });
      // Teammates in on it go with it, and otherwise race as they do (their own attacks too): only a job of their own changes that.
      a.with.forEach((i) => { if (!a.riders.includes(i)) inOn[i].push(k); });
    });
    plan.orders.forEach((o, i) => { if (o && o.order.kind !== 'free') roled[i] = 1; if (o?.order.kind === 'protect') prot[o.order.rider] = 1; });
    if (plan.sprint) for (const i of [plan.sprint.sprinter, ...plan.sprint.leadOut]) roled[i] = 1;
  }
  const s: State | null = bs || plan ? {
    bs, plan, next: new Int32Array(n), since: new Float64Array(n), until: new Float64Array(n), power: new Float64Array(n), letGo: new Int32Array(n).fill(-1), reactAt: new Float64Array(n), mvDrop: new Float64Array(n),
    planT0: new Float64Array(plan?.attacks.length ?? 0).fill(NaN), planFrom: new Float64Array(plan?.attacks.length ?? 0), planDone: new Uint8Array(plan?.attacks.length ?? 0),
    inAttack, inOn, roled, protected: prot, rnd: mulberry32(d.seed ^ 0x9e3779b9), rec, counted: new Float64Array(n).fill(-1),
    paceT: new Float64Array(n).fill(-1), paceG: new Array(n).fill(null), pace: new Array(n), sitUp: sitUpDraw(course, d.seed),
    w2: null, rg: new WeakMap(), seed: (d.seed ^ 0x7e6a0c5) >>> 0, seen: new Uint8Array(n), mv: simOptions().movers && bs ? moversOf(d, simOptions().movers!) : null, rollBy: new Int32Array(n).fill(-1), rollT: new Float64Array(n).fill(NaN),
  } : null;
  // W2 with someone the models know; a race of strangers (no profiles) is ridden as W1.
  const w2 = d.w2 && d.day.some((r) => r.ml) ? w2Begin(course, d.day, d.w2, from, race.wbal, d.base) : null;
  if (s) s.w2 = w2;
  const pol = policy(course.lengthM, d, s, rec, w2);
  const cpM = (c: number) => ((c + 1) / CHECKPOINTS) * course.lengthM;
  const pos = new Float64Array(n), prev = new Float64Array(n);
  if (from) {
    // Riding on: where everyone is, and none of the attacks they would have made before here.
    for (let i = 0; i < n; i++) if (!Number.isNaN(from.finish[i])) pos[i] = course.lengthM;
    for (const g of race.groups) for (const i of g.members) {
      pos[i] = riderPos(race, g, i);
      if (s) while (s.next[i] < d.attacks[i].length && d.attacks[i][s.next[i]] <= g.pos) s.next[i]++;
    }
  }
  const crossAt = (i: number, t0: number, a: number, b: number, t1: number) => {
    // Checkpoints in (a, b]: interpolated in time between t0 (at a) and t1 (at b).
    if (!light) for (let c = Math.max(0, Math.ceil((a / course.lengthM) * CHECKPOINTS - 1)); c < CHECKPOINTS; c++) {
      const m = cpM(c);
      if (m <= a) continue;
      if (m > b) break;
      rec.cross[c][i] = t0 + ((m - a) / Math.max(1e-6, b - a)) * (t1 - t0);
    }
    if (keyM !== null && a < keyM && keyM <= b) {
      rec.keyT![i] = t0 + ((keyM - a) / Math.max(1e-6, b - a)) * (t1 - t0);
      rec.keyW![i] = race.wbal[i] / race.riders[i].wPrime;
    }
  };
  const sub = simOptions().subSteps ?? 1, subM = simOptions().subStepM ?? 0;
  while (race.groups.length && race.t < 6 * 3600) {
    const t0 = race.t;
    prev.set(pos);
    // W1.6: near the line, the second in sub-steps (the 1 s step overshoots a sprint).
    if (sub > 1 && race.groups.some((g) => course.lengthM - g.pos < subM)) {
      for (let k = 0; k < sub && race.groups.length; k++) step(race, pol, 1 / sub);
      race.t = t0 + 1;
    } else step(race, pol);
    onStep?.(race);
    for (const g of race.groups) for (const i of g.members) pos[i] = riderPos(race, g, i);
    if (w2) w2Second(w2, race.groups, race.power, prev, race.back);
    // A light run without a key point records nothing on the way, only who finished (below, as ever).
    if (light && keyM === null) { for (let i = 0; i < n; i++) if (!Number.isNaN(race.finish[i]) && prev[i] < course.lengthM) pos[i] = course.lengthM; continue; }
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(race.finish[i]) && prev[i] < course.lengthM) {
        crossAt(i, t0, prev[i], course.lengthM, race.finish[i]);
        pos[i] = course.lengthM;
      } else if (pos[i] > prev[i]) crossAt(i, t0, prev[i], pos[i], race.t);
    }
  }
  for (let i = 0; i < n; i++) if (Number.isNaN(rec.wSprint[i])) rec.wSprint[i] = race.wbal[i] / race.riders[i].wPrime;
  if (!w2 || !d.w2) return { finish: race.finish, rec };
  w2Finish(w2, race.finish);
  // A share of runs in vELO's order: by how far the leader is into the race.
  const share = shareOf(from, course.lengthM);
  const velo = simOptions().w2Velo !== false && w2VeloRated(d.day) && d.w2.veloU < w2VeloWeight(share, simOptions().veloWeight);
  if (velo) w2VeloOrder(d.day, race.finish, d.w2, from?.finish ?? null);
  return { finish: race.finish, rec, velo };
}

/** How far the leader is into the race from a start (a rider over the line: 1); none: 0. */
export function shareOf(from: Start | null | undefined, lengthM: number): number {
  return from ? Math.max(0, ...from.groups.map((g) => g.pos), ...[...from.finish].map((f) => (Number.isNaN(f) ? 0 : lengthM))) / lengthM : 0;
}

/** Riders by crossing time at a point, split where the gap is GROUP_GAP_S or more: front group first. */
export function clusters(times: Float64Array): number[][] {
  // By time, ties in rider order (insertion sort: a few dozen riders).
  const order: number[] = [];
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (Number.isNaN(t)) continue;
    let j = order.length;
    for (; j > 0 && times[order[j - 1]] > t; j--) order[j] = order[j - 1];
    order[j] = i;
  }
  const out: number[][] = [];
  for (let k = 0; k < order.length; k++) {
    if (k === 0 || times[order[k]] - times[order[k - 1]] >= GROUP_GAP_S) out.push([]);
    out[out.length - 1].push(order[k]);
  }
  return out;
}

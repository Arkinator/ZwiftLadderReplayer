import type { SimCourse } from './course';
import { gradeAt } from './course';
import { frontAir, gapAir, groupAir, wheelAir } from '../model/draft';
import type { SimRider } from './rider';
import { simOptions } from './options';
import { ceiling, holdFor } from '../model/pd';

// The race, a second at a time. Riders ride in groups: a group shares one position and speed. Its
// pace is set by whoever wants to go fastest; the others pay what that pace costs them in the draft
// (model/draft.ts, TASK-64: measured on real streams through this physics). Riding together, the
// places churn (the front slows and is passed; real riders ride about the same power ÷ CP at the front
// as on a wheel), so everyone pays the group's average air, less the harder the group rides. In a move
// the attacker sets the speed and leads for LEAD of it, the group lined out behind them (each place its
// own air); the rest of the time the work is shared as in any group. The wheels take up the attacker's
// speed late (LAG_S): the jump to the wheel, closed in the draft. A rider who can't, or won't,
// pay it drops into a group of their own behind, still in the draft of the one ahead while near it
// (gapAir); a group that rides up to the one ahead joins it.
//
// A group has a length (TASK-70): its pos is its head's, and each rider rides behind it by the real spacing of their
// place in it (BUNCH), in the order the group last changed in (riders who join it go on the back). A rider who drops
// leaves from their own place, and the gap to the group ahead (its draft, catching it) is to its last rider.
//
// Power goes into speed through gravity, rolling resistance and drag (Zwift's physics, roughly).
// Above CP a rider spends W′, below it W′ comes back (Skiba's differential balance); with W′ empty
// a rider can hold CP at most. With fatigue (options.ts, TASK-29) CP falls with the W′ already spent.

/** What a rider wants this second: the power they'd ride at the front, and the most they'll pay to keep the wheel. */
export interface Intent {
  power: number;
  hold: number;
  /** W2: keeps the wheel whatever it costs (W′ run dry or not): the models say they survive the climb. With climbDebt the cost runs into a W′ debt (DEBT). */
  glue?: boolean;
  /** A move's attacker: setting the group's pace they lead it LEAD of the time, the group lined out behind them. */
  front?: boolean;
  /** Behind a move's attacker, not yet reacting: on at their own pace, in the draft (racing.ts REACT_S). */
  late?: boolean;
  /** Dropped on a climb (W2): leaves the group, whatever they ride, so doesn't set its pace (TASK-68). */
  dropped?: boolean;
  /**
   * Out of a move off the listed climbs by its draw (W2, TASK-72): as dropped, but marked WHY_MOVE (Race.why), not on their legs: they
   * regroup as real riders who let a move go do (racing.ts). Marked as on their legs they stayed out 2 min on 0.85 of them (real 0.60).
   */
  move?: boolean;
}

export interface Group {
  /** Metres from the start, and speed, m/s. */
  pos: number;
  v: number;
  /** Rider indices. */
  members: number[];
  /** Where it was a second ago. */
  from?: number;
  /** For policies: what they worked out for the group this second (t: the second). */
  memo?: { t: number; pace: number; ahead: number; f: number; rg?: { chase: boolean; closeS: number; hold: boolean } | null; ro?: boolean };
}

export type Policy = (race: Race, rider: number, group: Group) => Intent;

/** Race.why: out of a move by its draw, dropped on a climb, couldn't pay the pace, let it go (TASK-74). */
export const WHY_MOVE = 1, WHY_CLIMB = 2, WHY_LEGS = 3, WHY_CHOICE = 4;

export interface Race {
  course: SimCourse;
  riders: SimRider[];
  /** Seconds since the start. */
  t: number;
  /** Front group first; finished riders are in none. */
  groups: Group[];
  /** How far each rider rides behind their group's head, m (TASK-70: layOut; 0 at the head, alone or finished). */
  back: Float64Array;
  /** W′ left per rider, J, and their power over the last second, W. */
  wbal: Float64Array;
  /** W′ spent so far per rider, J (all the work above CP, however much came back since). */
  spent: Float64Array;
  power: Float64Array;
  /** Seconds to the line per rider; NaN until they finish. */
  finish: Float64Array;
  /** The speed each rider last paid for, m/s (behind a move's attacker it follows the group's LAG_S late). */
  lag: Float64Array;
  /**
   * Why each rider is apart from the group they last left (TASK-74; racing.ts's regroup decides by it): WHY_MOVE out of a move off the
   * listed climbs by its draw (TASK-72, w2.ts w2MoveOff), WHY_CLIMB dropped on a climb, WHY_LEGS couldn't pay the group's pace,
   * WHY_CHOICE let it go (letting a move go, waiting); 0 again once their group catches one ahead.
   */
  why: Uint8Array;
  /** TASK-67: each rider's second-to-second variation around the power the race costs them (racing.ts sets it per run; null: smooth power). */
  noise: Noise | null;
}

/**
 * TASK-67 (doc-6): real riders' power is not smooth. Around what the group's speed costs them it varies second to
 * second (surges, accelerations, the accordion of a bunch), and every second above CP spends W′ at once while a soft
 * second gives back only part of what is missing. On training races, against its 3 min mean, real 1 Hz power varies
 * by 0.31–0.38 (cv) in groups, 0.25 alone and 0.37–0.40 downhill, its correlation falling as two processes, one of a
 * few seconds and one of about fifteen (0.83 a second on, 0.36 five seconds on, 0.04 twenty on, on the flat). The
 * engine's power, of the same mean, varied by 0.12–0.27, and its riders ended the race fresher than real ones (W′ at
 * 25 / 50 / 75 % 0.80 / 0.79 / 0.83, real 0.57 / 0.63 / 0.68). A rider's power this second is the smooth power ×
 * (1 + amp · y), y the sum of two AR(1) processes of unit variance (fastS, slowS, weight fastW), drawn per rider and
 * second from the run's seed (the same in a plan and its baseline), amp by terrain and whether they ride alone,
 * fitted on 1,400 training races so the sim's power, read through the same code as real streams, varies as real
 * power does (checked on 1,400 others: cv 0.36 against 0.36). It drains W′ and is the power the models read
 * (w2.ts); the group's speed is the smooth power's. Not within toLineM of the line (the sprint) or a sub-step, nor
 * for a rider riding all they have.
 */
export const NOISE = {
  /** By terrain (a listed climb, other ground of upGrade+, flat, downGrade or steeper), [in a group, alone]. */
  amp: { climb: [0.24, 0.225], up: [0.251, 0.234], flat: [0.28, 0.249], down: [0.489, 0.532] },
  upGrade: 0.02, downGrade: -0.02, fastS: 3, slowS: 15, fastW: 0.6, toLineM: 300,
};

export interface Noise { seed: number; fast: Float64Array; slow: Float64Array }

/** A run's noise state from its seed (each rider starts at a draw of their stationary state). */
export function newNoise(seed: number, n: number): Noise {
  const z = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) normals(seed, i, -1, z, 2 * i);
  return { seed: seed >>> 0, fast: z.filter((_, k) => k % 2 === 0), slow: z.filter((_, k) => k % 2 === 1) };
}

/** A uniform in (0, 1) from three integers (a counter hash: the draw for a rider and second doesn't depend on who else is riding). */
function u01(a: number, b: number, c: number): number {
  let h = (a ^ Math.imul(b + 1, 0x9e3779b1) ^ Math.imul(c + 7, 0x85ebca77)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return ((h >>> 0) + 0.5) / 4294967296;
}

/** Two standard normals for rider i at second t (Box–Muller), into out[o], out[o + 1]. */
function normals(seed: number, i: number, t: number, out: Float64Array, o: number) {
  const r = Math.sqrt(-2 * Math.log(u01(seed, i, 2 * t))), th = 2 * Math.PI * u01(seed ^ 0x5bd1e995, i, 2 * t + 1);
  out[o] = r * Math.cos(th);
  out[o + 1] = r * Math.sin(th);
}

const zBuf = new Float64Array(2);
const RHO_F = () => Math.exp(-1 / NOISE.fastS), RHO_S = () => Math.exp(-1 / NOISE.slowS);

/**
 * Rider i's power this second with its variation (one second on of their processes): never below 0, nor above the
 * most they can put out; a rider already riding all they have rides it smooth (their W′ runs out as it did).
 */
function noisy(race: Race, i: number, p: number, n: number, grade: number, pos: number): number {
  const nz = race.noise!, rf = RHO_F(), rs = RHO_S();
  normals(nz.seed, i, Math.round(race.t), zBuf, 0);
  nz.fast[i] = rf * nz.fast[i] + Math.sqrt(1 - rf * rf) * zBuf[0];
  nz.slow[i] = rs * nz.slow[i] + Math.sqrt(1 - rs * rs) * zBuf[1];
  const cap = capacity(race, i);
  if (p >= 0.99 * cap) return p;
  let listed = false;
  for (const c of race.course.climbs ?? []) if (pos >= c.fromM && pos < c.toM) { listed = true; break; }
  const a = grade <= NOISE.downGrade ? NOISE.amp.down : listed ? NOISE.amp.climb : grade >= NOISE.upGrade ? NOISE.amp.up : NOISE.amp.flat;
  const amp = a[n === 1 ? 1 : 0];
  const y = Math.sqrt(NOISE.fastW) * nz.fast[i] + Math.sqrt(1 - NOISE.fastW) * nz.slow[i];
  return Math.min(cap, p * Math.max(0, 1 + amp * y));
}

/**
 * TASK-70 (doc-6): a group's length. Real riders in a group (the 2 s chain) are strung out: on TASK-63's training races
 * (fold A; 3.2 million gaps in 710,000 chains, every 10 s) the gap from one rider to the next is 0.34 s on average, 0.65 s
 * in a pair, 0.44 s behind the head and in front of the last rider, 0.25 s between; it shrinks in bigger groups (a group
 * of 6–8 is 1.9 s long, of 9+ 2.2 s), is longest in seconds at the lowest speeds and grows with the grade at a speed. A
 * log-linear fit by place class (a pair, the first gap, the last, the rest) × ln n, ln and ln² of the speed (÷ 9 m/s) and
 * the grade (% ÷ 10) gives fold B's means by size × speed and by grade to ±0.02 s. Membership follows the chain: a real
 * rider 1.5–2 s behind the one ahead is still in the chain 30 s later 84 % of the time on the flat (75 % on a listed
 * climb, against 99 % / 97 % for one within 0.25 s), so a group's members are every rider within its spacing.
 */
export const BUNCH = { pair: -0.4904, first: -0.3481, last: -0.3439, mid: 0.1952, nFirst: -0.3035, nLast: -0.3001, nMid: -0.814, lv: 0.0911, lv2: 0.567, grade: 0.2803, vMin: 3 };

/** The gap behind the rider at `place` (0: the head) to the one after them in a group of n, at speed v (m/s) on a grade, s. */
export function spacingS(place: number, n: number, v: number, grade: number): number {
  if (n < 2 || place >= n - 1) return 0;
  const b = BUNCH, ln = Math.log(n), lv = Math.log(Math.max(b.vMin, v) / 9);
  const k = n === 2 ? b.pair : place === 0 ? b.first + b.nFirst * ln : place === n - 2 ? b.last + b.nLast * ln : b.mid + b.nMid * ln;
  return Math.exp(k + b.lv * lv + b.lv2 * lv * lv + (b.grade * Math.max(-8, Math.min(12, 100 * grade))) / 10);
}

/** Lays a group's riders out behind its head (race.back), in its order, at its speed and grade. Returns its length, m. */
export function layOut(race: Race, g: Group): number {
  const n = g.members.length, grade = gradeAt(race.course, g.pos), v = Math.max(V_MIN, g.v);
  let at = 0;
  for (let k = 0; k < n; k++) {
    race.back[g.members[k]] = at;
    at += spacingS(k, n, v, grade) * v;
  }
  return n ? race.back[g.members[n - 1]] : 0;
}

/** Where a rider of group g is, m from the start: the group's head less their place behind it. */
export const riderPos = (race: Race, g: Group, i: number) => g.pos - race.back[i];

/** Where a group's last rider is, m from the start. */
export const tailOf = (race: Race, g: Group) => (g.members.length ? g.pos - race.back[g.members[g.members.length - 1]] : g.pos);

const G = 9.81, CRR = 0.004, RHO = 1.225, BIKE_KG = 8;
/** A group this close to the one ahead, and not slower, has caught it. */
export const MERGE_M = 5;
const V_MIN = 1, A_MAX = 1.5;

/**
 * The air share a group's riders pay on average (a fraction of riding alone), ridden at `intensity`
 * (power ÷ CP; the pace's): model/draft.ts groupAir. A group of eight saves 12 % at 0.7 × CP, 20 % at CP.
 */
export const aeroShare = (n: number, intensity = 0.8) => groupAir(n, intensity);

/**
 * Behind a move's attacker the wheels take up the group's speed this late, s (an exponential lag, never slower
 * than their own pace would carry them): the attacker opens a few metres, which the wheels close in the draft,
 * the jump to the wheel. Real short moves open a median 0.5 s (p90 1.3 s) and the riders who hold the wheel
 * react a median 3 s late, a quarter 7 s or more. Fitted on real moves (TASK-64): the followers' power ÷ CP and
 * against the attacker's by the move's length. Refitted with REACT_S (TASK-72) when moves' drops became the draw's (w2.ts
 * w2MoveOff): every rider it keeps holds the wheel, and at 6 / 6 they paid 1.19 × CP and 0.89 of the attacker's watts (real
 * 1.08 / 0.80, fold A); at 12 / 12 1.08 / 0.81, by the move's length within 0.03 (LEAD 0.4 / 0.7 / 1 × LAG_S 6 / 12 × REACT_S 6 / 12).
 */
export const LAG_S = 12;

/**
 * The share of a move the attacker rides at the front (real moves, training races: 0.37–0.44 of the seconds a
 * rider holding their wheel is in their group, whatever the move's length; the holder 0.08–0.12).
 */
export const LEAD = 0.4;

/** Gravity and rolling resistance per kg on a grade, N/kg. */
const slopeForce = (grade: number) => { const th = Math.atan(grade); return G * (Math.sin(th) + CRR * Math.cos(th)); };

/** The force against a rider at speed v, N (`slope` from slopeForce). */
const force = (r: SimRider, v: number, slope: number, aero: number) => (r.weightKg + BIKE_KG) * slope + 0.5 * RHO * r.cda * aero * v * v;

/** The force against a rider at speed v on a grade, N. */
export const resistance = (r: SimRider, v: number, grade: number, aero: number) => force(r, v, slopeForce(grade), aero);

/** Steady speed at a power on a grade, m/s (bisection; for tests and starting speeds). */
export function speedAt(r: SimRider, power: number, grade: number, aero = 1): number {
  let lo = 0.1, hi = 30;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (resistance(r, mid, grade, aero) * mid > power) hi = mid; else lo = mid;
  }
  return lo;
}

/** A rider's CP now: as scouted, or with fatigue lower by `k` for each W′ (a full tank) spent so far, to `floor`. */
export const cpNow = (race: Race, i: number) => {
  const r = race.riders[i], f = simOptions().fatigue;
  return f ? r.cp * Math.max(f.floor ?? 0.8, 1 - (f.k * race.spent[i]) / r.wPrime) : r.cp;
};

/** The most a rider can put out this second: up to their 5 s best while W′ lasts, then CP (with a power-duration model, TASK-47: its ceiling on the W′ left). */
export const capacity = (race: Race, i: number) => {
  const r = race.riders[i], bal = race.wbal[i], cp = cpNow(race, i);
  if (!(bal > 0)) return cp;
  return Math.min(r.p5, r.pmax ? ceiling({ cp, wPrime: r.wPrime, pmax: r.pmax }, bal) : cp + bal);
};

/**
 * The power a rider holds for s seconds on the W′ they have (`bal`, J; default full): CP + W′ / s, or
 * with a power-duration model (TASK-47) its curve, as far as that W′ goes.
 */
export const holdPower = (r: SimRider, s: number, bal = r.wPrime) => (r.pmax ? holdFor({ cp: r.cp, wPrime: r.wPrime, pmax: r.pmax }, s, bal) : r.cp + bal / s);

export function startRace(course: SimCourse, riders: SimRider[], at = 0, v = 10): Race {
  return {
    course,
    riders,
    t: 0,
    groups: [{ pos: at, v, members: riders.map((_, i) => i) }],
    back: new Float64Array(riders.length),
    wbal: Float64Array.from(riders, (r) => r.wPrime),
    spent: new Float64Array(riders.length),
    power: new Float64Array(riders.length),
    finish: new Float64Array(riders.length).fill(NaN),
    lag: new Float64Array(riders.length),
    why: new Uint8Array(riders.length),
    noise: null,
  };
}

/** Scratch for step(): what each member of a group will pay to hold the pace, whether they're glued (1), a move's attacker (2), yet to react to one (4) or dropped (8), and their power ÷ CP. */
let holdBuf = new Float64Array(64);
let glueBuf = new Uint8Array(64);
let intBuf = new Float64Array(64);
let wantBuf = new Float64Array(64);
let preBuf = new Float64Array(16);

/**
 * TASK-67 (doc-6): in a group the stronger riders do more of the work. On training races, riding in groups of 3+ on
 * the flat, riders 10 % above the group's median CP/kg put out 1.09 × the group's mean W/kg and those 10 % below 0.92
 * (the same air for all gave 1.05 and 0.95; uphill real 1.06 / 0.95). Each member's share of the group's air is
 * 1 + WORK × (their CP/CdA ÷ the group's mean − 1), the mean unchanged, fitted to that.
 */
export const WORK = 0.9;

/** climbDebt (TASK-42): how far below empty a rider holding the wheel can run W′, share of W′. */
export const DEBT = 1;

/** One second of the race (or `dt` of one: a sub-step, options.ts subSteps). */
export function step(race: Race, policy: Policy, dt = 1): void {
  const { riders, course } = race;
  const moved: Group[] = [], queue = race.groups.slice(), n0 = queue.length;
  // Where each group's last rider was at the start of the second (front first), for the draft from the group ahead.
  if (preBuf.length < n0) preBuf = new Float64Array(2 * n0);
  for (let q = 0; q < n0; q++) preBuf[q] = tailOf(race, queue[q]);
  // Groups dropped riders form go on the end of the queue, and are stepped this second too (policies see race.groups as it was); the group they left is just ahead.
  for (let q = 0; q < queue.length; q++) {
    const g = queue[q], n = g.members.length, grade = gradeAt(course, g.pos), slope = slopeForce(grade);
    const gapM = q < n0 ? (q > 0 ? Math.max(0, preBuf[q - 1] - g.pos) : NaN) : 0;
    const v = Math.max(V_MIN, g.v);
    if (holdBuf.length < n) { holdBuf = new Float64Array(2 * n); glueBuf = new Uint8Array(2 * n); intBuf = new Float64Array(2 * n); wantBuf = new Float64Array(2 * n); }
    const hold = holdBuf, flags = glueBuf, intensity = intBuf, want = wantBuf, debt = !!simOptions().climbDebt;
    // What everyone wants, and the group's intensity: its members' power ÷ CP on average.
    let sumI = 0;
    for (let k = 0; k < n; k++) {
      const i = g.members[k], cap = capacity(race, i), it = policy(race, i, g);
      want[k] = Math.min(it.power, cap);
      hold[k] = it.glue ? Infinity : Math.min(it.hold, cap);
      flags[k] = (it.glue ? 1 : 0) | (it.front ? 2 : 0) | (it.late ? 4 : 0) | (it.dropped ? 8 : 0) | (it.move ? 16 : 0);
      intensity[k] = want[k] / cpNow(race, i);
      sumI += intensity[k];
    }
    // The front pays the front's air, in the draft of the group ahead when near it; everyone the group's average.
    const gap = gapAir(gapM, sumI / n), front = frontAir(n) * gap, aero = aeroShare(n, sumI / n) - (frontAir(n) * (1 - gap)) / n;
    // The pace: the fastest any member would make it at their power (an attacker leading LEAD of the time). A rider dropped
    // on a climb leaves the group whatever they ride, so doesn't set its pace (TASK-68: one riding harder than the group
    // took it along), unless no one else is left to.
    let setter = -1, v1 = V_MIN, free = false;
    for (let k = 0; k < n; k++) if (!(flags[k] & 8)) { free = true; break; }
    for (let k = 0; k < n; k++) {
      if (free && flags[k] & 8) continue;
      const r = riders[g.members[k]], air = flags[k] & 2 && n > 1 ? LEAD * front + (1 - LEAD) * (aeroShare(n, intensity[k]) - (frontAir(n) * (1 - gap)) / n) : aero;
      const a = Math.min(A_MAX, (want[k] / v - force(r, v, slope, air)) / (r.weightKg + BIKE_KG));
      const vk = Math.max(V_MIN, v + a * dt);
      if (vk > v1 || setter < 0) { v1 = vk; setter = k; }
    }
    // Behind an attacker setting the pace: lined out LEAD of the time (each place its own air), the work shared the rest, at the attacker's intensity.
    const lined = n > 1 && (flags[setter] & 2) > 0, linedI = intensity[setter];
    const shared = lined ? aeroShare(n, linedI) - (frontAir(n) * (1 - gap)) / n : aero;
    // What the pace costs each member; who can't pay it drops.
    const vm = (v + v1) / 2, acc = (v1 - v) / dt, stay: number[] = [];
    let drop: number[] | null = null, place = 2;
    // The work in a group (not lined out) falls to the stronger: each pays the group's air × (1 + WORK × (r − 1)), r their CP/CdA against the group's mean.
    let meanR = 0;
    if (n > 1 && !lined) { for (let k = 0; k < n; k++) { const r = riders[g.members[k]]; meanR += r.cp / r.cda; } meanR /= n; }
    for (let k = 0; k < n; k++) {
      const i = g.members[k], r = riders[i];
      let air = aero, a = acc, u = v1, um = vm;
      if (n === 1) air = gap;
      else if (!lined) air = aero * Math.max(0.5, 1 + WORK * (r.cp / r.cda / meanR - 1));
      else if (k === setter && lined) air = LEAD * front + (1 - LEAD) * shared;
      else if (lined) {
        air = LEAD * front * wheelAir(place++, linedI) + (1 - LEAD) * shared;
        // Their own speed: the group's, LAG_S late, but at least what their own pace would make of it.
        const m = r.weightKg + BIKE_KG, u0 = race.lag[i] > 0 ? Math.min(race.lag[i], v1) : v;
        const free = u0 + Math.min(A_MAX, (want[k] / Math.max(V_MIN, u0) - force(r, u0, slope, air)) / m) * dt;
        u = Math.min(v1, flags[k] & 4 ? free : Math.max(free, u0 + (v1 - u0) * Math.min(1, dt / LAG_S)));
        um = (u0 + u) / 2;
        a = (u - u0) / dt;
      }
      race.lag[i] = u;
      const p = Math.max(0, (force(r, um, slope, air) + (r.weightKg + BIKE_KG) * a) * um);
      if (k !== setter && p > hold[k] + 1) { (drop ??= []).push(i); race.why[i] = flags[k] & 16 ? WHY_MOVE : flags[k] & 8 ? WHY_CLIMB : hold[k] >= capacity(race, i) ? WHY_LEGS : WHY_CHOICE; continue; }
      stay.push(i);
      const pe = race.noise && dt === 1 && g.pos < course.lengthM - NOISE.toLineM ? noisy(race, i, p, n, grade, g.pos) : p;
      spend(race, i, pe, dt, debt && flags[k] & 1 ? -DEBT * r.wPrime : 0);
    }
    // Who drops leaves from their place in the group (the first of them: TASK-70); the group they left is just ahead.
    if (drop) queue.push({ pos: g.pos - race.back[drop[0]], v: g.v, members: drop });
    // Lined out: the attacker at the front, the places behind in order.
    if (lined && stay[0] !== g.members[setter]) { const j = stay.indexOf(g.members[setter]); if (j > 0) stay.unshift(...stay.splice(j, 1)); }
    const from = g.pos;
    g.from = from;
    g.members = stay;
    g.v = v1;
    g.pos += vm * dt;
    if (g.pos >= course.lengthM) {
      for (const i of stay) race.finish[i] = race.t + (course.lengthM + race.back[i] - from) / vm;
    } else moved.push(g);
  }
  race.t += dt;
  race.groups = merge(race, moved);
  for (const g of race.groups) layOut(race, g);
}

/** Skiba's balance over one second (or dt) at power p; above CP it falls to `floor` at most (0, or a debt below it), and a debt already run up stays. */
function spend(race: Race, i: number, p: number, dt = 1, floor = 0) {
  const r = race.riders[i], cp = cpNow(race, i);
  race.power[i] = p;
  const bal = race.wbal[i];
  if (p > cp) race.spent[i] += (p - cp) * dt;
  race.wbal[i] = p > cp ? Math.max(Math.min(floor, bal), bal - (p - cp) * dt) : bal + ((cp - p) * dt * (r.wPrime - bal)) / r.wPrime;
}

/**
 * Front first, a group that has caught the one ahead (its last rider: TASK-70) joined to it on the back (or been passed by
 * it: its riders jump on, for as long as they can hold it).
 */
function merge(race: Race, groups: Group[]): Group[] {
  // Insertion sort, front first: the groups are nearly in order already (stable, as sort() is).
  for (let k = 1; k < groups.length; k++) {
    const g = groups[k];
    let j = k - 1;
    for (; j >= 0 && groups[j].pos < g.pos; j--) groups[j + 1] = groups[j];
    groups[j + 1] = g;
  }
  const out: Group[] = [];
  for (const g of groups) {
    const ahead = out[out.length - 1];
    const passed = ahead && (g.from ?? g.pos) > (ahead.from ?? ahead.pos);
    if (ahead && ahead.pos - layOut(race, ahead) - g.pos < MERGE_M && (g.v >= ahead.v || passed)) {
      for (const i of g.members) race.why[i] = 0;
      ahead.members.push(...g.members);
    } else out.push(g);
  }
  return out;
}

/** Steps until every group is past `untilM` (or the line), or `maxS` seconds. */
export function rideTo(race: Race, policy: Policy, untilM = race.course.lengthM, maxS = 6 * 3600): Race {
  while (race.groups.some((g) => g.pos < untilM) && race.t < maxS) step(race, policy);
  return race;
}

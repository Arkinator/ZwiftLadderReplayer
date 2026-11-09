import type { Analysis } from '../analysis';
import type { RaceData, Side } from '../model/types';
import { wPrimeBalance } from '../model/wbal';
import type { Behaviour } from './behaviour';
import { simCourse, type SimCourse } from './course';
import { withBests } from '../scout/bests';
import type { PowerRace } from '../zwiftpower/history';
import { lineupOfRace } from '../scout/fromRace';
import { masterOf, result } from './baseline';
import { drawRun, GROUP_GAP_S, raceRun, type RunPlan, type Start } from './racing';
import { simRider, type SimRider } from './rider';
import { hrRow, newTracker, push, w2Climbs, type Row, type Tracker, type W2Start } from './w2';

// A race already ridden, judged as it went: at any second of the replay, the race as it stood
// (where everyone was, in which groups, with how much W′ left from their power so far) is ridden on
// to the line many times, for each team's chance to win from there. Through the race that is a
// win-chance curve; around an attack it says what the move did: the chance just before it against
// just after, and against the same moment had the rider not gone (paired draws).

/** Riders closer than this in time are in one group, as the planner reads groups. */
const GROUP_S = GROUP_GAP_S;
/** Speed smoothed over this many seconds before the moment. */
const SPEED_S = 5;
/** Where an attack is judged after its end: the dust settled, before the next move. */
export const AFTER_S = 30;

/**
 * The race for the sim: its course from the replay, every rider as they stood before it (their profile's races and their
 * ZwiftPower races before the race day, else Zwift's estimates). Null: no course.
 */
export function simOfRace(race: RaceData, zp?: ReadonlyMap<number, PowerRace[]>): { course: SimCourse; riders: SimRider[]; day: string } | null {
  const lineup = lineupOfRace(race), day = lineup.date ?? race.date.slice(0, 10);
  if (!lineup.course) return null;
  const profile = (id: number) => race.riders.find((r) => r.id === id)?.profile ?? undefined;
  // Zwift's estimates and weight dated the day before: a value of the race day itself can be from after the race.
  const prior = new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
  return { course: simCourse(lineup.course, lineup.route), riders: lineup.riders.map((r) => simRider(withBests(r, profile(r.id), Date.now(), day, zp?.get(r.id)), profile(r.id), prior, day)), day };
}

/** Index of the last sample at or before t (−1: none). */
function at(ts: Float64Array, t: number): number {
  let lo = 0, hi = ts.length - 1;
  if (hi < 0 || ts[0] > t) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ts[mid] <= t) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/**
 * The race as it stood at second t, for the sim's riders (same order). Course distance is scaled to
 * the sim course's length. A rider over the line keeps their line time; one whose data stops
 * before t (out of the race) is in no group and scores nothing.
 */
export function startAt(race: RaceData, riders: SimRider[], lengthM: number, t: number, course?: SimCourse): Start {
  const n = riders.length, scale = lengthM / (race.course.total || lengthM);
  const wbal = new Float64Array(n).fill(1), finish = new Float64Array(n).fill(NaN), spent = new Float64Array(n);
  const live: { i: number; pos: number; v: number }[] = [];
  riders.forEach((sr, i) => {
    const r = race.riders.find((x) => x.id === sr.id), s = r?.stream;
    if (!r || !s || !s.t.length) return;
    if (r.lineTime !== null && r.lineTime <= t) { finish[i] = r.lineTime; return; }
    const k = at(s.t, t);
    if (k < 0) { live.push({ i, pos: 0, v: 0 }); return; }
    // Data that stops well before t (and no line time): out of the race.
    if (s.t[s.t.length - 1] < t - 10) return;
    let v = 0, m = 0;
    for (let j = Math.max(0, k - SPEED_S + 1); j <= k; j++, m++) v += s.speed[j];
    live.push({ i, pos: s.d[k] * scale, v: m ? v / m : 0 });
    wbal[i] = Math.max(0, wPrimeBalance(s, sr.cp, sr.wPrime, t)[k] / sr.wPrime);
    // The work above CP so far (fatigue, TASK-29), share of W′.
    let w = 0;
    for (let j = 1; j <= k; j++) w += Math.max(0, s.power[j] - sr.cp) * (s.t[j] - s.t[j - 1]);
    spent[i] = w / sr.wPrime;
  });
  live.sort((a, b) => b.pos - a.pos);
  const groups: Start['groups'] = [];
  let cur: typeof live = [];
  const close = () => {
    if (!cur.length) return;
    groups.push({ pos: cur.reduce((s, x) => s + x.pos, 0) / cur.length, v: Math.max(1, cur.reduce((s, x) => s + x.v, 0) / cur.length), members: cur.map((x) => x.i) });
    cur = [];
  };
  for (const x of live) {
    const last = cur[cur.length - 1];
    if (last && last.pos - x.pos > GROUP_S * Math.max(5, (last.v + x.v) / 2)) close();
    cur.push(x);
  }
  close();
  const start: Start = { t, groups, wbal, finish, spent };
  if (course && riders.some((r) => r.ml)) start.ml = w2Start(race, riders, course, start);
  return start;
}

/** A sample stands for this long (the HUD's): after it, no power. */
const HOLD_S = 5;
/** A climb's riders' power so far counts from this many seconds on it. */
const SOFAR_MIN_S = 5;

/**
 * W2's start (w2.ts): each rider's state from their power so far, second by second as the HUD
 * feeds it, and for each group on a climb how it is going (ml-live.js #steps): how long since its
 * first rider reached the foot, how far up it is, the others' power on it against the rider's CP,
 * the rider's gap to the group's middle; raced hard so far if the group's middle rode at CP or more.
 */
export function w2Start(race: RaceData, riders: SimRider[], course: SimCourse, start: Start): W2Start {
  const t = start.t, scale = course.lengthM / (race.course.total || course.lengthM);
  const P: Float64Array[] = [], D: Float64Array[] = [], hr: (Row | null)[] = riders.map(() => null);
  const trackers: (Tracker | null)[] = riders.map((sr, i) => {
    const s = race.riders.find((x) => x.id === sr.id)?.stream;
    const p = new Float64Array(t), d = new Float64Array(t).fill(NaN);
    let k = -1;
    for (let u = 0; u < t; u++) {
      while (s && k + 1 < s.t.length && s.t[k + 1] <= u) k++;
      if (s && k >= 0 && u - s.t[k] < HOLD_S) { p[u] = s.power[k] || 0; d[u] = s.d[k] * scale; } else d[u] = u ? d[u - 1] : NaN;
    }
    P[i] = p; D[i] = d;
    if (s && sr.ml) {
      const h = new Float64Array(t);
      let q = -1;
      for (let u = 0; u < t; u++) {
        while (q + 1 < s.t.length && s.t[q + 1] <= u) q++;
        if (q >= 0 && u - s.t[q] < HOLD_S) h[u] = s.hr[q] || 0;
      }
      hr[i] = hrRow(p, h, t, sr.ml);
    }
    if (!sr.ml) return null;
    const x = newTracker(sr.ml);
    for (let u = 0; u < t; u++) push(x, sr.ml, p[u]);
    return x;
  });
  const climbs = w2Climbs(course), on: W2Start['on'] = [];
  const med = (a: number[]) => { const q = a.filter(Number.isFinite).sort((x, y) => x - y); return q.length ? (q.length % 2 ? q[q.length >> 1] : (q[q.length / 2 - 1] + q[q.length / 2]) / 2) : NaN; };
  for (const g of start.groups) {
    if (g.members.length < 2) continue;
    const at = (i: number, u: number) => (u >= 0 && u < t ? D[i][u] : NaN);
    const dMed = med(g.members.map((i) => at(i, t - 1)));
    const k = climbs.findIndex((c) => dMed >= c.fromM && dMed < c.toM);
    if (k < 0) continue;
    const c = climbs[k];
    const v0 = Math.max(1, med(g.members.map((i) => (at(i, t - 1) - at(i, t - 31)) / 30)) || 1);
    const arrive = (i: number) => { let a = NaN; for (let u = t - 1; u >= 0 && at(i, u) >= c.fromM; u--) a = u; return a; };
    const arr = g.members.map(arrive);
    const first = Math.min(...arr.filter(Number.isFinite));
    const so = g.members.map((i, j) => { const a = arr[j], b = riders[i].ml; return b && Number.isFinite(a) && t - a >= SOFAR_MIN_S ? P[i].slice(a, t).reduce((x, y) => x + y, 0) / (t - a) / b.kg : NaN; });
    const steps: Row[] = g.members.map((i, j) => {
      const b = riders[i].ml, sofar = med(so.filter((_, m) => m !== j));
      return {
        climb_s: Number.isFinite(first) ? t - first : 0, climb_done: (dMed - c.fromM) / (c.toM - c.fromM),
        sofar_wkg: Number.isFinite(sofar) ? sofar : null, sofar_ratio: Number.isFinite(sofar) && b ? sofar / (b.cp0 / b.kg) : null,
        gap_med_s: Number.isFinite(at(i, t - 1)) ? (dMed - at(i, t - 1)) / v0 : 0,
      };
    });
    const hard = med(g.members.map((i, j) => { const b = riders[i].ml; return b ? so[j] / (b.cp0 / b.kg) : NaN; }));
    on.push({ climb: k, members: [...g.members], steps, hardSoFar: hard >= 1 });
  }
  {
    // The place in the group over the last 30 s (ml-live.js #group): the gap to its front, s, and the share of seconds among its first three.
    for (const g of start.groups) {
      if (g.members.length < 2) continue;
      const at = (i: number, u: number) => (u >= 0 && u < t ? D[i][u] : NaN);
      const v0 = Math.max(1, med(g.members.map((i) => (at(i, t - 1) - at(i, t - 31)) / 30)) || 1);
      const gap = g.members.map(() => [] as number[]), front = g.members.map(() => [] as number[]);
      for (let u = t - 30; u < t; u++) {
        const here = g.members.map((i, j) => [j, at(i, u)] as const).filter(([, d]) => Number.isFinite(d));
        if (here.length < 2) continue;
        const ds = here.map(([, d]) => d).sort((a, b) => b - a), third = ds[Math.min(3, ds.length) - 1];
        for (const [j, d] of here) { gap[j].push((ds[0] - d) / v0); front[j].push(d >= third ? 1 : 0); }
      }
      const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
      g.members.forEach((i, j) => { hr[i] = { ...(hr[i] ?? {}), gap_front_30s: mean(gap[j]), front3_30s: mean(front[j]) }; });
    }
  }
  return { trackers, on, hr };
}

/** One thing to ride on from: a start (index into the starts sent) and a plan forced on it, or none. */
export interface LiveJob { start: number; plan: RunPlan | null }

/** Numbers kept per run: the team points [home, away], then every rider's points. */
export const strideOf = (riders: number) => 2 + riders;

/**
 * Units u0 to u1 of the jobs, `runs` runs each (unit u: job ⌊u / runs⌋, run u mod runs), each run's
 * team points [home, away] and every rider's points (strideOf). Run k is draw k for every job,
 * whoever rides it: jobs from the same moment pair up run for run.
 */
export function liveRange(course: SimCourse, riders: SimRider[], bs: Behaviour[], starts: Start[], jobs: LiveJob[], runs: number, spread: number, seed: number, u0: number, u1: number): Float64Array {
  const S = strideOf(riders.length), out = new Float64Array(S * (u1 - u0));
  for (let u = u0; u < u1;) {
    const j = Math.floor(u / runs), k0 = u % runs, k1 = Math.min(runs, k0 + (u1 - u));
    const master = masterOf(riders, seed);
    for (let k = 0; k < k0; k++) master();
    const job = jobs[j], from = starts[job.start];
    for (let k = k0; k < k1; k++, u++) {
      const d = drawRun(course, riders, bs, spread, master);
      const run = raceRun(course, d, bs, job.plan, null, from);
      const { team, pts } = result(riders, run.finish), o = S * (u - u0);
      out[o] = team.home;
      out[o + 1] = team.away;
      out.set(pts, o + 2);
    }
  }
  return out;
}

/** A job's runs from `side`'s point of view: the share won, drawn, lost, the team's mean points and the other's; `own`: rider `i`'s mean points (NaN without one). */
export interface Chance { win: number; draw: number; loss: number; points: number; them: number; own: number }

export function chanceOf(pts: Float64Array, S: number, job: number, runs: number, side: Side, i = -1): Chance {
  const c = { win: 0, draw: 0, loss: 0, points: 0, them: 0, own: 0 };
  for (let k = 0; k < runs; k++) {
    const o = S * (job * runs + k), h = pts[o], a = pts[o + 1];
    const us = side === 'home' ? h : a, th = side === 'home' ? a : h;
    if (us > th) c.win++; else if (us < th) c.loss++; else c.draw++;
    c.points += us; c.them += th;
    if (i >= 0) c.own += pts[o + 2 + i];
  }
  return { win: c.win / runs, draw: c.draw / runs, loss: c.loss / runs, points: c.points / runs, them: c.them / runs, own: i >= 0 ? c.own / runs : NaN };
}

/**
 * Paired, job a against job b on the same draws, for rider i of `side`: the share of runs the rider
 * scores more and less, and the mean difference in the rider's points; the team's points and win chance.
 */
export function pairedOf(pts: Float64Array, S: number, a: number, b: number, runs: number, side: Side, i: number): { better: number; worse: number; dOwn: number; dPoints: number; dWin: number } {
  let better = 0, worse = 0, dOwn = 0, d = 0, dw = 0;
  const o = side === 'home' ? 0 : 1;
  for (let k = 0; k < runs; k++) {
    const ia = S * (a * runs + k), ib = S * (b * runs + k);
    const x = pts[ia + o] - pts[ia + 1 - o], y = pts[ib + o] - pts[ib + 1 - o];
    const ra = pts[ia + 2 + i], rb = pts[ib + 2 + i];
    if (ra > rb) better++; else if (ra < rb) worse++;
    dOwn += ra - rb;
    d += pts[ia + o] - pts[ib + o];
    dw += (x > 0 ? 1 : x === 0 ? 0.5 : 0) - (y > 0 ? 1 : y === 0 ? 0.5 : 0);
  }
  return { better: better / runs, worse: worse / runs, dOwn: dOwn / runs, dPoints: d / runs, dWin: dw / runs };
}

/** An attack of the race, as the analysis read it: who, when, how hard. */
export interface Move {
  id: string;
  rider: number;
  side: Side;
  kind: 'attack' | 'counter';
  t0: number;
  t1: number;
  /** Where it went, m (sim course), and its mean power, W. */
  atM: number;
  power: number;
}

/** The race's attacks and counters, in order, that the sim can judge: by riders in it, before the first is over the line. */
export function movesOf(race: RaceData, a: Analysis, riders: SimRider[], lengthM: number): Move[] {
  const idx = new Map(riders.map((r, i) => [r.id, i]));
  const scale = lengthM / (race.course.total || lengthM);
  const firstLine = Math.min(...race.riders.map((r) => r.lineTime ?? Infinity));
  const events = new Map(a.events.map((e) => [e.id, e]));
  return a.interpretations
    .filter((x) => (x.type === 'attack' || x.type === 'counter') && idx.has(x.rider) && x.t1 + AFTER_S < firstLine)
    .flatMap((x) => {
      const e = events.get(x.events[0]), r = race.riders.find((y) => y.id === x.rider);
      const s = r?.stream;
      if (!e || !r || !s) return [];
      const k = at(s.t, x.t0);
      return [{ id: x.id, rider: x.rider, side: r.side, kind: x.type as 'attack' | 'counter', t0: x.t0, t1: x.t1, atM: k < 0 ? 0 : s.d[k] * scale, power: e.power.avg }];
    })
    .sort((p, q) => p.t0 - q.t0);
}

/** The attack as a plan forced on the race from just before it: the rider goes at its power for its length, no one told. */
export function moveAsPlan(m: Move, riders: SimRider[], from: Start): RunPlan {
  const i = riders.findIndex((r) => r.id === m.rider);
  const g = from.groups.find((x) => x.members.includes(i));
  return {
    side: m.side,
    attacks: [{ riders: [i], with: [], fromM: g ? g.pos : m.atM, power: [m.power], ramp: false, untilM: null, durS: Math.max(5, m.t1 - m.t0 + 1) }],
    orders: riders.map(() => null),
    sprint: null,
    key: 0,
  };
}

/** The moments to ride on from: the curve's (evenly to the first rider over the line), then each move's before and after. */
export interface LivePlan {
  starts: Start[];
  jobs: LiveJob[];
  /** Curve: second and job index. */
  curve: { t: number; job: number }[];
  /** Per move: the jobs just before it (no plan), just after it, and from just before with the move forced. */
  moves: { move: Move; before: number; after: number; forced: number }[];
}

export function livePlan(race: RaceData, a: Analysis, riders: SimRider[], lengthM: number, points = 40, course?: SimCourse): LivePlan {
  const starts: Start[] = [], jobs: LiveJob[] = [];
  const end = Math.min(...race.riders.map((r) => r.lineTime ?? Infinity));
  const add = (t: number, plan: ((s: Start) => RunPlan) | null = null) => {
    const s = startAt(race, riders, lengthM, t, course);
    starts.push(s);
    jobs.push({ start: starts.length - 1, plan: plan ? plan(s) : null });
    return jobs.length - 1;
  };
  const curve = Number.isFinite(end) ? Array.from({ length: points }, (_, p) => {
    const t = Math.round((p / points) * end);
    return { t, job: add(t) };
  }) : [];
  const moves = movesOf(race, a, riders, lengthM).map((m) => {
    const before = add(Math.max(0, m.t0 - 1));
    const after = add(m.t1 + AFTER_S);
    jobs.push({ start: jobs[before].start, plan: moveAsPlan(m, riders, starts[jobs[before].start]) });
    return { move: m, before, after, forced: jobs.length - 1 };
  });
  return { starts, jobs, curve, moves };
}

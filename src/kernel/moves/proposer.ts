import { proposerScore, type LoadedModel } from './model';
import { median, type Grid } from './physics';

// Candidate moves, recall first (Ladder Buddy's T-74, ml/proposals.py): rule proposers and a learned
// one, each giving start seconds, windows of the export's scales from each start, the union of all
// of them with near-duplicates dropped. A missed candidate is a move no later stage can see; a false
// one is a row the classifier calls 'none'.
//   rise     5 s power ≥ ratio × the 30 s before (and ≥ min × CP) for min_run_s or more
//   ease     5 s power ≤ to × the 30 s before, after 30 s at `after` × CP or more
//   wheel    on a wheel (gap to the rider ahead under on_wheel_s, median over median_over_s) and the
//            gap opens by opens_s within within_s
//   place    group ↔ alone for persist_s or more on both sides, or `places`+ places up or back within
//            within_s in a group of min_group or more
//   learned  a small MLP per rider-second: 'a move starts here'; runs over its threshold

export type Window = [number, number, string];

/** What the proposers and the features read, per rider (row) and second. */
export interface Race {
  T: number;
  d: Grid;
  v: Grid;
  live: Uint8Array[];
  /** Power over CP: as is, centred 5 s and 15 s, trailing 30 s. */
  e1: Grid;
  e5: Grid;
  e15: Grid;
  e30b: Grid;
  gid: Int32Array[];
  rank: Int32Array[];
  size: Int32Array[];
  /** Time gap to the nearest rider ahead and behind, s (NaN: nobody). */
  ga: Grid;
  gb: Grid;
  role: Int8Array[];
  x: Grid;
  share: Grid;
  grade: Grid;
}

const fin = Number.isFinite;
const z = (x: number, fill = 0) => (fin(x) ? x : fill);

/** Mean over n s, missing left out; centred or trailing (ml/proposals.py smooth). */
export function smooth(x: ArrayLike<number>, n: number, centred = true): Float64Array {
  const T = x.length, sh = centred ? n >> 1 : 0, out = new Float64Array(T);
  // Window for t: x[t + sh − n + 1 … t + sh], summed in order as numpy does (power over CP often
  // lands exactly on a threshold, so a running sum's rounding would move segment edges).
  for (let t = 0; t < T; t++) {
    let s = 0, c = 0;
    for (let k = Math.max(0, t + sh - n + 1); k <= Math.min(T - 1, t + sh); k++) if (fin(x[k])) { s += x[k]; c++; }
    out[t] = c > 0 ? s / c : NaN;
  }
  return out;
}

/** [a, b] (inclusive) of each run of true. */
export function runs(mask: ArrayLike<boolean | number>): [number, number][] {
  const out: [number, number][] = [];
  let a = -1;
  for (let t = 0; t <= mask.length; t++) {
    const on = t < mask.length && !!mask[t];
    if (on && a < 0) a = t;
    if (!on && a >= 0) { out.push([a, t - 1]); a = -1; }
  }
  return out;
}

/** Group id, place in it (1 = first) and its size per rider-second; the 2 s rule. */
export function groups(d: Grid, v: Grid, T: number) {
  const R = d.length;
  const gid = Array.from({ length: R }, () => new Int32Array(T).fill(-1));
  const rank = Array.from({ length: R }, () => new Int32Array(T));
  const size = Array.from({ length: R }, () => new Int32Array(T));
  for (let t = 0; t < T; t++) {
    const o: number[] = [];
    for (let i = 0; i < R; i++) if (fin(d[i][t]) && z(v[i][t]) > 1) o.push(i);
    if (!o.length) continue;
    o.sort((a, b) => d[b][t] - d[a][t]);
    let g = 0, start = 0;
    const close = (end: number) => { for (let k = start; k < end; k++) { size[o[k]][t] = end - start; rank[o[k]][t] = k - start + 1; } };
    for (let k = 0; k < o.length; k++) {
      if (k > 0 && d[o[k - 1]][t] - d[o[k]][t] > 2 * Math.max(v[o[k]][t], 3)) { close(k); g++; start = k; }
      gid[o[k]][t] = g;
    }
    close(o.length);
  }
  return { gid, rank, size };
}

/** Time gap to the nearest rider ahead and behind (any rider on the road), s, at most 60. */
export function gaps(d: Grid, v: Grid, T: number): { ga: Grid; gb: Grid } {
  const R = d.length;
  const ga = Array.from({ length: R }, () => new Float64Array(T).fill(NaN));
  const gb = Array.from({ length: R }, () => new Float64Array(T).fill(NaN));
  for (let t = 0; t < T; t++) {
    const o: number[] = [];
    for (let i = 0; i < R; i++) if (fin(d[i][t])) o.push(i);
    o.sort((a, b) => d[b][t] - d[a][t]);
    for (let k = 0; k < o.length; k++) {
      const i = o[k], me = d[i][t], sp = Math.max(z(v[i][t]), 3);
      let a = Infinity, b = Infinity;
      for (let j = k - 1; j >= 0; j--) { const r = d[o[j]][t] - me; if (r > 0.05) { a = r; break; } }
      for (let j = k + 1; j < o.length; j++) { const r = me - d[o[j]][t]; if (r > 0.05) { b = r; break; } }
      if (fin(a)) ga[i][t] = Math.min(a / sp, 60);
      if (fin(b)) gb[i][t] = Math.min(b / sp, 60);
    }
  }
  return { ga, gb };
}

/** Windows of each scale from each start (ml/proposals.py windows). */
function windows(starts: number[], T: number, src: string, scales: number[]): Window[] {
  const out: Window[] = [];
  for (const s0 of starts) {
    const s = Math.max(1, Math.trunc(s0));
    for (const L of scales) out.push([s, Math.min(s + L - 1, T - 2), src]);
  }
  return out;
}

/** The rule proposers for rider i (ml/proposals.py rule_proposals). */
export function ruleProposals(c: Race, i: number, m: LoadedModel): Window[] {
  const P = m.file.candidates, T = c.T;
  const e5 = Float64Array.from(c.e5[i], (x) => z(x)), e30b = Float64Array.from(c.e30b[i], (x) => z(x));
  const before = new Float64Array(T);
  for (let t = 1; t < T; t++) before[t] = e30b[t - 1];
  const out: Window[] = [];
  const rise = Array.from(e5, (x, t) => x >= P.rise.ratio * before[t] && x >= P.rise.min && before[t] > 0);
  out.push(...windows(runs(rise).filter(([a, b]) => b - a + 1 >= P.rise.min_run_s).map(([a]) => a - 3), T, 'rise', P.rise.scales_s));
  const ease = Array.from(e5, (x, t) => x <= P.ease.to * before[t] && before[t] >= P.ease.after);
  out.push(...windows(runs(ease).filter(([a, b]) => b - a + 1 >= P.ease.min_run_s).map(([a]) => a - 5), T, 'ease', P.ease.scales_s));
  // On a wheel and the gap opens.
  const W = P.wheel, half = W.median_over_s - 1;
  const g = Float64Array.from(smooth(c.ga[i], 3), (x) => z(x, 60));
  const at = (t: number) => g[Math.max(0, Math.min(T - 1, t))];
  const wheel: boolean[] = [];
  for (let t = 0; t < T; t++) {
    const win: number[] = [];
    for (let k = t - half; k <= t; k++) win.push(at(k));
    let fut = -Infinity;
    for (let k = t; k <= t + W.within_s; k++) fut = Math.max(fut, at(k));
    wheel.push(median(win) < W.on_wheel_s && fut >= g[t] + W.opens_s);
  }
  out.push(...windows(runs(wheel).map(([a]) => a - 3), T, 'wheel', W.scales_s));
  // Group ↔ alone, and places gained or lost.
  const Pl = P.place, ps = Pl.persist_s;
  const grp = Array.from(c.role[i], (r) => (r < 0 ? -1 : r <= 2 ? 1 : 0));
  const starts: number[] = [];
  for (const [a, b] of runs(grp.map((x) => x >= 0))) {
    const seg = grp.slice(a, b + 1);
    for (let t = 1; t < seg.length; t++) {
      if (seg[t] === seg[t - 1] || t < ps || t + ps > seg.length) continue;
      let ok = true;
      for (let k = t - ps; k < t && ok; k++) if (seg[k] !== seg[t - 1]) ok = false;
      for (let k = t; k < t + ps && ok; k++) if (seg[k] !== seg[t]) ok = false;
      if (ok) starts.push(a + t - ps);
    }
  }
  const { rank, size } = c, w = Pl.within_s;
  const moved = new Array<boolean>(T).fill(false);
  for (let t = 0; t + w < T; t++) {
    moved[t] = size[i][t] >= Pl.min_group && size[i][t + w] >= Pl.min_group && rank[i][t] > 0 && Math.abs(rank[i][t + w] - rank[i][t]) >= Pl.places;
  }
  starts.push(...runs(moved).map(([a]) => a - 5));
  out.push(...windows(starts, T, 'place', Pl.scales_s));
  return out;
}

/** Drop a window that starts and ends within 2 s of one already kept for the rider. */
export function dedupe(props: Window[]): Window[] {
  const keep: Window[] = [];
  const sorted = props.map((p, k) => [p, k] as const).sort((x, y) => x[0][0] - y[0][0] || x[0][1] - y[0][1] || x[1] - y[1]).map(([p]) => p);
  for (const [a, b, s] of sorted) {
    let dup = false;
    for (let k = Math.max(0, keep.length - 30); k < keep.length && !dup; k++) if (Math.abs(a - keep[k][0]) <= 2 && Math.abs(b - keep[k][1]) <= 2) dup = true;
    if (!dup) keep.push([a, b, s]);
  }
  return keep;
}

/** Shifted copy: value at t is a[t − k], clamped to the ends (ml/proposals.py second_features shift). */
const shift = (a: ArrayLike<number>, k: number, t: number) => a[Math.max(0, Math.min(a.length - 1, t - k))];

/** Per rider-second features of the learned proposer, by name; may look ahead (ml/proposals.py second_features). */
export function secondFeatures(c: Race): (i: number) => Record<string, Float64Array> {
  const { d, v, T, gid, rank, size } = c, R = d.length;
  const hard = c.e5.map((r) => Array.from(r, (x) => z(x) >= 1.3));
  const matesHard = Array.from({ length: R }, () => new Float64Array(T));
  const grpV = Array.from({ length: R }, () => new Float64Array(T));
  const med = Array.from({ length: R }, () => new Float64Array(T));
  for (let t = 0; t < T; t++) {
    const by = new Map<number, number[]>();
    for (let i = 0; i < R; i++) if (gid[i][t] >= 0) by.set(gid[i][t], [...(by.get(gid[i][t]) ?? []), i]);
    for (const mem of by.values()) {
      const nh = mem.filter((i) => hard[i][t]).length;
      const vm = median(mem.map((i) => v[i][t]).filter(fin)), dm = median(mem.map((i) => d[i][t]).filter(fin));
      for (const i of mem) { matesHard[i][t] = nh - (hard[i][t] ? 1 : 0); grpV[i][t] = vm; med[i][t] = dm; }
    }
  }
  return (i) => {
    const e1 = Float64Array.from(c.e1[i], (x) => z(x)), e5 = Float64Array.from(c.e5[i], (x) => z(x));
    const e15 = Float64Array.from(c.e15[i], (x) => z(x)), e30b = Float64Array.from(c.e30b[i], (x) => z(x));
    const e60b = Float64Array.from(smooth(c.e1[i], 60, false), (x) => z(x));
    const ga = Float64Array.from(c.ga[i], (x) => z(x, 60)), gb = Float64Array.from(c.gb[i], (x) => z(x, 60));
    const gv = smooth(grpV[i], 10, false);
    const rel = Float64Array.from(d[i], (x, t) => z(x - med[i][t]));
    const f = (fn: (t: number) => number) => Float64Array.from({ length: T }, (_, t) => fn(t));
    const out: Record<string, Float64Array> = {
      e1, e5, e15, e30b, e60b,
      rise5: f((t) => e5[t] - shift(e5, 5, t)), rise15: f((t) => e15[t] - shift(e15, 15, t)),
      ratio: f((t) => Math.min(5, Math.max(0, e5[t] / Math.max(shift(e30b, 1, t), 0.2)))),
      drop5: f((t) => shift(e5, -5, t) - e5[t]), x: Float64Array.from(c.x[i], (x) => z(x)), share: Float64Array.from(c.share[i], (x) => z(x)),
      ga, gb, ga_d5: f((t) => shift(ga, -5, t) - ga[t]), ga_d15: f((t) => shift(ga, -15, t) - ga[t]), gb_d15: f((t) => shift(gb, -15, t) - gb[t]),
      ga_back10: f((t) => ga[t] - shift(ga, 10, t)), rank_rel: f((t) => (rank[i][t] - 1) / Math.max(size[i][t] - 1, 1)),
      size: Float64Array.from(size[i]), rank_d15: f((t) => shift(rank[i], -15, t) - rank[i][t]), grade: Float64Array.from(c.grade[i], (x) => z(x)),
      race_frac: f((t) => t / T), mates_hard: matesHard[i], grp_v_d10: f((t) => z(shift(gv, -10, t) - gv[t])),
      gain15: f((t) => shift(rel, -15, t) - rel[t]), gain30: f((t) => shift(rel, -30, t) - rel[t]),
    };
    ['front', 'wheel', 'pack', 'ahead', 'between', 'behind'].forEach((r, k) => { out[`role_${r}`] = Float64Array.from(c.role[i], (x) => (x === k ? 1 : 0)); });
    return out;
  };
}

/** P(a move starts here) for rider i at every second it's on the road (0 elsewhere). */
export function proposerScores(c: Race, m: LoadedModel, feats: (i: number) => Record<string, Float64Array>, i: number): Float64Array {
  const names = m.file.proposer.features, F = feats(i);
  const cols = names.map((n) => {
    const col = F[n];
    if (!col) throw new Error(`move model: the proposer reads ${n}, which Wattson doesn't compute`);
    return col;
  });
  const p = new Float64Array(c.T), x = new Float64Array(names.length);
  for (let t = 0; t < c.T; t++) {
    if (!c.live[i][t]) continue;
    for (let k = 0; k < cols.length; k++) x[k] = cols[k][t];
    p[t] = proposerScore(m, x);
  }
  return p;
}

/** Runs over the threshold: windows from 5 s before their start, and the whole run when it's long (ml/proposals.py learned_proposals). */
export function learnedProposals(p: Float64Array, T: number, m: LoadedModel): Window[] {
  const L = m.file.candidates.learned, out: Window[] = [];
  for (const [a, b] of runs(Array.from(p, (x) => x >= m.file.proposer.threshold))) {
    out.push(...windows([a - 5], T, 'learned', L.scales_s));
    if (b - a + 1 > 20) out.push([Math.max(1, a - 5), Math.min(b + 5, a + 595, T - 2), 'learned']);
  }
  return out;
}

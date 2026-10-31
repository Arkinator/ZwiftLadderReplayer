import type { MoveModel } from './model';
import { heightProfile, median, physics, type Grid, type MoveInput, type Physics } from './physics';

// Candidate moves and what the move model reads of each (Ladder Buddy's ml/moves.py), per rider:
//   effort     5 s power ≥ hot × CP for minHotS or more; pieces under mergeS apart merged; stretched
//              back and on while ≥ ease × CP, at most stretchS each way
//   sustained  15 s power ≥ sustain × CP for minSustainS or more, outside any effort
//   wattson    a Wattson surge or sprint that neither found
//   steady     a quiet steadyS (5 s power under CP throughout), one per steadyEveryS of quiet riding
// Features may use hindsight (centred windows, what the gaps did after): a replay has it.
// Steady samples are drawn at random in Ladder Buddy; here they're spread evenly over the quiet
// stretch, so they never match one for one (the parity tests leave them out).

export type Source = 'effort' | 'sustained' | 'wattson' | 'steady';

export interface Segment {
  /** Zwift id */
  rider: number;
  t0: number;
  /** First second at hot × CP (else t0). */
  onset: number;
  /** Last second, inclusive. */
  t1: number;
  src: Source;
  /** In `model.features` order; NaN where there's none. */
  features: Float64Array;
}

const fin = Number.isFinite;
const z = (x: number, fill = 0) => (fin(x) ? x : fill);

/** Mean over n s, missing left out; centred or trailing (moves.py smooth). */
export function smooth(x: Float64Array, n: number, centred = true): Float64Array {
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
export function runs(mask: ArrayLike<boolean>): [number, number][] {
  const out: [number, number][] = [];
  let a = -1;
  for (let t = 0; t <= mask.length; t++) {
    const on = t < mask.length && mask[t];
    if (on && a < 0) a = t;
    if (!on && a >= 0) { out.push([a, t - 1]); a = -1; }
  }
  return out;
}

/** Group id, place in it (1 = first) and its size per rider-second; the 2 s rule (moves.py groups). */
function groups(d: Grid, v: Grid, T: number) {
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

function candidates(e5: Float64Array, e15: Float64Array, surges: [number, number][], m: MoveModel): [number, number, Source][] {
  const D = m.detect, T = e5.length;
  const hot = [...e5].map((x) => z(x) >= D.hot);
  const merged: [number, number][] = [];
  for (const [a, b] of runs(hot)) {
    if (b - a + 1 < D.minHotS) continue;
    if (merged.length && a - merged[merged.length - 1][1] <= D.mergeS) merged[merged.length - 1][1] = b;
    else merged.push([a, b]);
  }
  const ease = [...e5].map((x) => z(x) >= D.ease);
  const out: [number, number, Source][] = [];
  for (const [a, b] of merged) {
    let a0 = a, b0 = b;
    while (a0 > 0 && a - a0 < D.stretchS && ease[a0 - 1]) a0--;
    while (b0 < T - 1 && b0 - b < D.stretchS && ease[b0 + 1]) b0++;
    out.push([a0, Math.min(b0, a0 + D.maxS), 'effort']);
  }
  const covered = new Uint8Array(T);
  for (const [a, b] of out) covered.fill(1, a, b + 1);
  for (const [a, b] of runs([...e15].map((x, t) => z(x) >= D.sustain && !covered[t]))) {
    if (b - a + 1 >= D.minSustainS) out.push([a, Math.min(b, a + D.maxS), 'sustained']);
  }
  for (const [a, b] of surges) {
    if (b <= a || b >= T) continue;
    if (!out.some(([x, y]) => Math.min(b, y) - Math.max(a, x) + 1 >= D.wattsonOverlap * (b - a + 1))) out.push([a, Math.min(b, a + D.maxS), 'wattson']);
  }
  for (const [a, b] of runs([...e5].map((x) => z(x, 9) < D.quiet))) {
    const len = b - a + 1;
    if (len < D.steadyS) continue;
    const n = Math.max(1, Math.floor(len / D.steadyEveryS));
    for (let k = 0; k < n; k++) {
      const s = a + Math.floor(((k + 0.5) * (len - D.steadyS + 1)) / n);
      out.push([s, s + D.steadyS - 1, 'steady']);
    }
  }
  return out;
}

const nanMax = (a: ArrayLike<number>) => { let m = -Infinity, any = false; for (let i = 0; i < a.length; i++) if (fin(a[i])) { any = true; if (a[i] > m) m = a[i]; } return any ? m : NaN; };
const nanMean = (a: ArrayLike<number>) => { let s = 0, n = 0; for (let i = 0; i < a.length; i++) if (fin(a[i])) { s += a[i]; n++; } return n ? s / n : NaN; };
const nanMedian = (a: number[]) => median(a.filter(fin));

/** Every candidate move of every rider, with its features; null when the race's physics can't be fitted. */
export function segments(inp: MoveInput, m: MoveModel, ph: Physics | null = physics(inp, m)): Segment[] | null {
  if (!ph) return null;
  const { d, v, power, grade, T, ids, cp, kg } = inp, R = ids.length, D = m.detect;
  const e1 = power.map((p, i) => p.map((w) => w / cp[i]));
  const e5 = e1.map((x) => smooth(x, 5)), e15 = e1.map((x) => smooth(x, 15)), e30b = e1.map((x) => smooth(x, 30, false));
  const { gid, rank, size } = groups(d, v, T);
  const h = heightProfile(d, grade);
  let finish = -Infinity;
  for (const r of d) finish = Math.max(finish, nanMax(r));
  const hard = e5.map((x) => [...x].map((y) => z(y) >= D.hard));
  const by = new Map<number, [number, number][]>();
  for (const s of inp.surges) by.set(s.rider, [...(by.get(s.rider) ?? []), [s.t0, s.t1]]);
  const idx = new Map(m.features.map((f, k) => [f, k]));
  const out: Segment[] = [];

  for (let i = 0; i < R; i++) {
    for (const [t0, t1, src] of candidates(e5[i], e15[i], by.get(ids[i]) ?? [], m)) {
      if (t0 < 1 || t1 >= T - 1 || !fin(d[i][t0])) continue;
      const p5 = e5[i].subarray(t0, t1 + 1);
      if (!p5.some(fin)) continue;
      let pk = t0;
      for (let t = t0; t <= t1; t++) if (fin(e5[i][t]) && !(e5[i][t] <= z(e5[i][pk], -Infinity))) pk = t;
      let onset = t0;
      for (let t = t0; t <= pk; t++) if (z(e5[i][t]) >= D.hot) { onset = t; break; }
      const tb = t0 - 1;
      const others: number[] = [];
      if (gid[i][tb] >= 0) for (let j = 0; j < R; j++) if (j !== i && gid[j][tb] === gid[i][tb]) others.push(j);
      const at = (t: number) => Math.min(t, T - 1);
      const ref = (tt: number) => d[i][tt] - nanMedian(others.map((j) => d[j][tt]));
      const gain = (t: number) => (!others.length || !fin(d[i][at(t)]) ? NaN : ref(at(t)) - ref(tb));
      const clear = (t: number) => {
        t = at(t);
        if (!others.length || !fin(d[i][t])) return NaN;
        return (d[i][t] - nanMax(others.map((j) => d[j][t]))) / Math.max(z(v[i][t]), 3);
      };
      // The group ahead at the start (nearest rider ahead not in my group) and whether I reached it.
      let jAhead = -1;
      for (let j = 0; j < R; j++) {
        if (z(d[j][tb], -1e9) > d[i][tb] && gid[j][tb] !== gid[i][tb] && (jAhead < 0 || d[j][tb] < d[jAhead][tb])) jAhead = j;
      }
      let gapAhead = NaN, closed = 0;
      if (jAhead >= 0) {
        gapAhead = (d[jAhead][tb] - d[i][tb]) / Math.max(z(v[i][tb]), 3);
        const te = at(t1 + 10);
        closed = gid[i][te] >= 0 && gid[i][te] === gid[jAhead][te] ? 1 : 0;
      }
      const firsts: number[] = [];
      let after = 0, during = 0;
      for (const j of others) {
        for (let t = Math.max(0, onset - 15); t < onset; t++) if (hard[j][t]) { firsts.push(t - Math.max(0, onset - 15)); break; }
        for (let t = onset + 1; t < Math.min(T, onset + 16); t++) if (hard[j][t]) { after++; break; }
        for (let t = t0; t <= t1; t++) if (hard[j][t]) { during++; break; }
      }
      const ro = ph.role[i][tb];
      const seg = (g: Grid) => g[i].subarray(t0, t1 + 1);
      const gr = seg(grade);
      const rk = rank[i].subarray(t0, t1 + 1).filter((r) => r > 0);
      const sz = size[i][tb];
      const f: Record<string, number> = {
        dur: t1 - t0 + 1, peak1: nanMax(seg(e1)), peak5: nanMax(p5), mean: nanMean(seg(e1)),
        pre30: e30b[i][tb], post30: t1 + 1 < T ? nanMean(e1[i].subarray(t1 + 1, t1 + 31)) : NaN,
        ramp_s: pk - t0, rise_s: pk - onset, frac_15: [...p5].filter((x) => x >= 1.5).length / p5.length,
        x_peak: nanMax(seg(ph.x)), x_mean: nanMean(seg(ph.x)),
        size: sz, rank: rank[i][tb], rank_rel: (rank[i][tb] - 1) / Math.max(sz - 1, 1),
        rank_min: rk.length ? Math.min(...rk) : NaN,
        gain_end: gain(t1), gain_10: gain(t1 + 10), gain_30: gain(t1 + 30),
        clear_end: clear(t1), clear_30: clear(t1 + 30),
        gap_ahead_s: gapAhead, closed_ahead: closed,
        alone_after: size[i][at(t1 + 10)] === 1 ? 1 : 0,
        grade: gr.some(fin) ? nanMean(gr) : 0,
        grade_next: (h(d[i][t0] + 500) - h(d[i][t0])) / 500,
        race_frac: t0 / T, to_finish_km: (finish - d[i][t0]) / 1000,
        mates_before: firsts.length, lag_first: firsts.length ? 15 - Math.min(...firsts) : 99,
        mates_after: after, mates_during: others.length ? during / others.length : 0,
        share: nanMean(seg(ph.share)), riders: R, cp_kg: kg[i] > 0 ? cp[i] / kg[i] : NaN,
      };
      D.roles.forEach((r, k) => { f[`role_${r}`] = ro === k ? 1 : 0; });
      const features = new Float64Array(m.features.length).fill(NaN);
      for (const [name, k] of idx) if (name in f) features[k] = f[name];
      out.push({ rider: ids[i], t0, onset, t1, src, features });
    }
  }
  return out;
}

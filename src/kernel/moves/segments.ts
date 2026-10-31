import type { LoadedModel } from './model';
import { heightProfile, median, physics, type Grid, type MoveInput, type Physics } from './physics';
import { dedupe, gaps, groups, learnedProposals, proposerScores, ruleProposals, runs, secondFeatures, smooth, type Race, type Window } from './proposer';

// Candidate moves and what the move model reads of each (Ladder Buddy's ml/moves.py), per rider:
//   effort     5 s power ≥ hot × CP for min_hot_s or more; pieces under merge_s apart merged; stretched
//              back and on while ≥ ease × CP, at most stretch_s each way
//   sustained  15 s power ≥ sustain × CP for min_s or more, outside any effort
//   wattson    a Wattson surge or sprint that neither found
//   rise, ease, wheel, place, learned   the proposers of proposer.ts (T-74), windows of a few lengths
//   steady     a quiet len_s (5 s power under CP throughout), one per every_s of quiet riding
// All but steady are pooled and near-duplicates dropped; then every candidate gets its features.
// Features may use hindsight (centred windows, what the gaps did after): a replay has it.
// Steady samples are drawn at random in Ladder Buddy; here they're spread evenly over the quiet
// stretch, so they never match one for one (the parity tests leave them out).

export { runs, smooth };

export interface Segment {
  /** Zwift id */
  rider: number;
  t0: number;
  /** First second at hot × CP (else t0). */
  onset: number;
  /** Last second, inclusive. */
  t1: number;
  /** The proposer that found it: effort, sustained, wattson, rise, ease, wheel, place, learned, steady. */
  src: string;
  /** In the classifier's feature order; NaN where there's none. */
  features: Float64Array;
}

const fin = Number.isFinite;
const z = (x: number, fill = 0) => (fin(x) ? x : fill);
/** 5 s power over CP that counts as a group-mate going hard (ml/moves.py). */
const HARD = 1.3;
/** A Wattson surge counts as found when a candidate covers this share of it; quiet: 5 s power under this × CP. */
const WATTSON_OVERLAP = 0.5, QUIET = 1.0;

/** effort, sustained, wattson and steady (ml/moves.py candidates). */
function candidates(e5: Float64Array, e15: Float64Array, surges: [number, number][], m: LoadedModel): Window[] {
  const C = m.file.candidates, E = C.effort, T = e5.length;
  const hot = Array.from(e5, (x) => z(x) >= E.hot);
  const merged: [number, number][] = [];
  for (const [a, b] of runs(hot)) {
    if (b - a + 1 < E.min_hot_s) continue;
    if (merged.length && a - merged[merged.length - 1][1] <= E.merge_s) merged[merged.length - 1][1] = b;
    else merged.push([a, b]);
  }
  const ease = Array.from(e5, (x) => z(x) >= E.ease);
  const out: Window[] = [];
  for (const [a, b] of merged) {
    let a0 = a, b0 = b;
    while (a0 > 0 && a - a0 < E.stretch_s && ease[a0 - 1]) a0--;
    while (b0 < T - 1 && b0 - b < E.stretch_s && ease[b0 + 1]) b0++;
    out.push([a0, Math.min(b0, a0 + E.max_s), 'effort']);
  }
  const covered = new Uint8Array(T);
  for (const [a, b] of out) covered.fill(1, a, b + 1);
  for (const [a, b] of runs(Array.from(e15, (x, t) => z(x) >= C.sustained.sustain && !covered[t]))) {
    if (b - a + 1 >= C.sustained.min_s) out.push([a, Math.min(b, a + C.sustained.max_s), 'sustained']);
  }
  for (const [a, b] of surges) {
    if (b <= a || b >= T) continue;
    if (!out.some(([x, y]) => Math.min(b, y) - Math.max(a, x) + 1 >= WATTSON_OVERLAP * (b - a + 1))) out.push([a, Math.min(b, a + E.max_s), 'wattson']);
  }
  const S = C.steady;
  for (const [a, b] of runs(Array.from(e5, (x) => z(x, 9) < QUIET))) {
    const len = b - a + 1;
    if (len < S.len_s) continue;
    const n = Math.max(1, Math.floor(len / S.every_s));
    for (let k = 0; k < n; k++) {
      const s = a + Math.floor(((k + 0.5) * (len - S.len_s + 1)) / n);
      out.push([s, s + S.len_s - 1, 'steady']);
    }
  }
  return out;
}

const nanMax = (a: ArrayLike<number>) => { let m = -Infinity, any = false; for (let i = 0; i < a.length; i++) if (fin(a[i])) { any = true; if (a[i] > m) m = a[i]; } return any ? m : NaN; };
const nanMean = (a: ArrayLike<number>) => { let s = 0, n = 0; for (let i = 0; i < a.length; i++) if (fin(a[i])) { s += a[i]; n++; } return n ? s / n : NaN; };
const nanMedian = (a: number[]) => median(a.filter(fin));

/** Every candidate move of every rider, with its features; null when the race's physics can't be fitted. */
/** What the proposers and features read of a race, with its physics. */
export function raceArrays(inp: MoveInput, ph: Physics): Race {
  const { d, v, power, grade, T, cp } = inp;
  const e1 = power.map((p, i) => p.map((w) => w / cp[i]));
  return {
    T, d, v, grade, e1, e5: e1.map((x) => smooth(x, 5)), e15: e1.map((x) => smooth(x, 15)), e30b: e1.map((x) => smooth(x, 30, false)),
    live: d.map((r, i) => Uint8Array.from(r, (x, t) => (fin(x) && z(v[i][t]) > 1 ? 1 : 0))),
    ...groups(d, v, T), ...gaps(d, v, T), role: ph.role, x: ph.x, share: ph.share,
  };
}

/** Every candidate move of every rider, with its features; null when the race's physics can't be fitted. */
export function segments(inp: MoveInput, m: LoadedModel, ph: Physics | null = physics(inp, m)): Segment[] | null {
  if (!ph) return null;
  const { d, v, grade, T, ids, cp, kg } = inp, R = ids.length;
  const c = raceArrays(inp, ph);
  const { e1, e5, e30b, gid, rank, size } = c;
  const h = heightProfile(d, grade);
  let finish = -Infinity;
  for (const r of d) finish = Math.max(finish, nanMax(r));
  const hard = e5.map((x) => Array.from(x, (y) => z(y) >= HARD));
  const by = new Map<number, [number, number][]>();
  for (const s of inp.surges) by.set(s.rider, [...(by.get(s.rider) ?? []), [s.t0, s.t1]]);
  const idx = new Map(m.file.classifier.features.map((f, k) => [f, k]));
  const hot = m.file.candidates.effort.hot, roles = m.file.physics.roles;
  const feats = m.proposer ? secondFeatures(c) : null;
  const out: Segment[] = [];

  for (let i = 0; i < R; i++) {
    const base = candidates(e5[i], c.e15[i], by.get(ids[i]) ?? [], m);
    let props = [...base.filter((q) => q[2] !== 'steady'), ...ruleProposals(c, i, m)];
    if (feats) props.push(...learnedProposals(proposerScores(c, m, feats, i), T, m));
    props = dedupe(props);
    for (const [t0, t1, src] of [...props, ...base.filter((q) => q[2] === 'steady')]) {
      if (t0 < 1 || t1 >= T - 1 || !fin(d[i][t0])) continue;
      const p5 = e5[i].subarray(t0, t1 + 1);
      if (!p5.some(fin)) continue;
      let pk = t0;
      for (let t = t0; t <= t1; t++) if (fin(e5[i][t]) && !(e5[i][t] <= z(e5[i][pk], -Infinity))) pk = t;
      let onset = t0;
      for (let t = t0; t <= pk; t++) if (z(e5[i][t]) >= hot) { onset = t; break; }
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
      roles.forEach((r, k) => { f[`role_${r}`] = ro === k ? 1 : 0; });
      const features = new Float64Array(idx.size).fill(NaN);
      for (const [name, k] of idx) if (name in f) features[k] = f[name];
      out.push({ rider: ids[i], t0, onset, t1, src, features });
    }
  }
  return out;
}

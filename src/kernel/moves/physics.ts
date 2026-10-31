import type { LoadedModel } from './model';

// The physics the move model's features read, as Ladder Buddy works it out on a replay
// (ml/replay_physics.py, ml/actions.py): the draft share from the gaps, each rider's air drag
// fitted on the race with the course's height scale, the role in the group and the effort over
// what holding the spot takes. Ported line for line so the features match; where Wattson has
// better (its own draft model, sideways positions), it is not used here on purpose.

/** Per rider (row) and second (column); NaN where the rider isn't racing. */
export type Grid = Float64Array[];

/** What the move model reads of a race: the riders it can read (CP and weight known), by second. */
export interface MoveInput {
  event: number;
  date: string | null;
  ids: number[];
  /** W */
  cp: number[];
  /** Rider's weight, kg (without the bike). */
  kg: number[];
  /** Seconds, 0 … T − 1. */
  T: number;
  /** Distance, m; speed, m/s (distance gained over the second before); power, W; grade (0.05 = 5 %). */
  d: Grid;
  v: Grid;
  power: Grid;
  grade: Grid;
  /** Wattson's surges and sprints, rider by Zwift id: candidates where the detectors found none. */
  surges: { rider: number; t0: number; t1: number }[];
}

export interface Physics {
  share: Grid;
  /** Effort over what holding the spot takes, in CP. */
  x: Grid;
  /** Index into `detect.roles`, −1 where none. */
  role: Int8Array[];
  /** Air drag per rider, W per (m/s)³. */
  c: Float64Array;
  heightScale: number;
}

/** ml/replay_physics.py: riders this close ahead count for the draft, m; the nearest within this, m. */
const AHEAD_M = 20, MAX_GAP_M = 50;
/** ml/replay_physics.py fit_c: riders with this many windows are fitted; the worst 5 % refitted out; air drag kept within these. */
const MIN_WINDOWS = 40, TRIM = 0.95, C_MIN = 0.1, C_MAX = 0.3, C_FALLBACK = 0.2;

const grid = (R: number, T: number, fill = NaN): Grid => Array.from({ length: R }, () => new Float64Array(T).fill(fill));
const fin = Number.isFinite;

export function median(a: ArrayLike<number>): number {
  const s = Float64Array.from(a).sort();
  const n = s.length;
  if (!n) return NaN;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/** numpy's default (linear) percentile, p in 0…100. */
function percentile(a: ArrayLike<number>, p: number): number {
  const s = Float64Array.from(a).sort();
  const k = (p / 100) * (s.length - 1), lo = Math.floor(k), hi = Math.ceil(k);
  return s[lo] + (s[hi] - s[lo]) * (k - lo);
}

/** Trailing mean over n s, missing as 0 and always over n (actions.py roll). */
export function roll(x: Float64Array, n: number): Float64Array {
  const out = new Float64Array(x.length);
  let s = 0;
  for (let t = 0; t < x.length; t++) {
    s += fin(x[t]) ? x[t] : 0;
    if (t >= n) s -= fin(x[t - n]) ? x[t - n] : 0;
    out[t] = s / n;
  }
  return out;
}

/** Riders on the road at second t (distance known, moving), front first. */
function onRoad(d: Grid, v: Grid, t: number): number[] {
  const live: number[] = [];
  for (let i = 0; i < d.length; i++) if (fin(d[i][t]) && v[i][t] > 1) live.push(i);
  return live.sort((a, b) => d[b][t] - d[a][t]);
}

/** Draft share per rider-second: riders within aheadM ahead and the gap to the nearest (replay_physics.py). */
export function draftShares(inp: MoveInput, m: LoadedModel): Grid {
  const { d, v, T } = inp, D = m.file.physics.draft;
  const share = grid(d.length, T, 0);
  for (let t = 0; t < T; t++) {
    const o = onRoad(d, v, t);
    if (o.length < 2) continue;
    for (let k = 0; k < o.length; k++) {
      const me = d[o[k]][t];
      let n = 0, gap = Infinity;
      for (let j = k - 1; j >= 0; j--) {
        const rel = d[o[j]][t] - me;
        if (rel <= 0.05) continue;
        if (rel < gap) gap = rel;
        if (rel > AHEAD_M) break;
        n++;
      }
      if (!n) continue;
      const g = gap < MAX_GAP_M ? gap : 99;
      const base = n >= 3 ? D.s3 : n === 2 ? D.s2 : D.s1;
      share[o[k]][t] = base * (g <= D.g0_m ? 1 : Math.exp(-(g - D.g0_m) / D.L_m)) * D.side;
    }
  }
  return share;
}

/** Height along the road from the grades: the mean grade per 10 m, integrated (replay_physics.py profile). */
export function heightProfile(d: Grid, grade: Grid): (x: number) => number {
  let n = 0;
  for (let i = 0; i < d.length; i++) for (let t = 0; t < d[i].length; t++) if (fin(d[i][t]) && fin(grade[i][t])) n = Math.max(n, Math.floor(d[i][t] / 10) + 1);
  const sum = new Float64Array(n), cnt = new Float64Array(n);
  for (let i = 0; i < d.length; i++) for (let t = 0; t < d[i].length; t++) {
    if (!fin(d[i][t]) || !fin(grade[i][t])) continue;
    const b = Math.floor(d[i][t] / 10);
    sum[b] += grade[i][t];
    cnt[b]++;
  }
  const h = new Float64Array(n);
  for (let b = 1; b < n; b++) h[b] = h[b - 1] + (sum[b - 1] / Math.max(cnt[b - 1], 1)) * 10;
  return (x) => {
    const u = x / 10;
    if (!(u > 0)) return h[0] ?? 0;
    if (u >= n - 1) return h[n - 1] ?? 0;
    const k = Math.floor(u);
    return h[k] + (h[k + 1] - h[k]) * (u - k);
  };
}

interface Windows { lhs: number[]; v3: number[]; ke: number[]; dh: number[]; dist: number[] }

/** Energy over 5 s windows (replay_physics.py windows). */
function windows(inp: MoveInput, share: Grid, h: (x: number) => number, i: number, m: LoadedModel): Windows {
  const W = m.file.physics.fit_window_s, n = Math.floor(inp.T / W);
  const w: Windows = { lhs: [], v3: [], ke: [], dh: [], dist: [] };
  const v = inp.v[i], P = inp.power[i], d = inp.d[i], gr = inp.grade[i], sh = share[i];
  const tz = (f: (t: number) => number, a: number) => { let s = 0; for (let t = a; t < a + W - 1; t++) s += (f(t) + f(t + 1)) / 2; return s; };
  for (let k = 0; k < n; k++) {
    const a = k * W;
    let ok = true;
    for (let t = a; t < a + W && ok; t++) {
      if (!fin(v[t]) || !fin(P[t]) || !(v[t] > 3)) ok = false;
      else if (v[t] > 16.1 && (fin(gr[t]) ? gr[t] : 0) <= -0.03 && P[t] < 11) ok = false;
    }
    if (!ok) continue;
    const dd = (t: number) => (fin(d[t]) ? d[t] : 0);
    w.lhs.push(tz((t) => P[t], a));
    w.v3.push(tz((t) => v[t] ** 3 * (1 - sh[t]), a));
    w.ke.push((v[a + W - 1] ** 2 - v[a] ** 2) / 2);
    w.dh.push(h(dd(a + W - 1)) - h(dd(a)));
    w.dist.push(tz((t) => v[t], a));
  }
  return w;
}

/** Air drag c for one rider and height scale s, least squares; trimmed: refit without the worst 5 %. */
function fitC(w: Windows, mass: number, s: number, m: LoadedModel, trim: boolean): [number, number] {
  const { g, crr } = m.file.physics, n = w.lhs.length;
  const y = w.lhs.map((l, k) => l - mass * (w.ke[k] + g * s * w.dh[k] + crr * g * w.dist[k]));
  const fit = (idx: number[]) => {
    let a = 0, b = 0;
    for (const k of idx) { a += w.v3[k] * y[k]; b += w.v3[k] * w.v3[k]; }
    const c = a / b;
    let sse = 0;
    for (const k of idx) sse += (y[k] - c * w.v3[k]) ** 2;
    return [c, sse] as [number, number];
  };
  let idx = Array.from({ length: n }, (_, k) => k);
  let [c, sse] = fit(idx);
  if (trim && n > MIN_WINDOWS) {
    const r = idx.map((k) => Math.abs(y[k] - c * w.v3[k]));
    const cut = percentile(r, TRIM * 100);
    idx = idx.filter((k) => r[k] <= cut);
    [c, sse] = fit(idx);
  }
  return [c, sse];
}

/** The draft, air drag, height scale, role and effort of every rider-second; null when too few riders can be fitted. */
export function physics(inp: MoveInput, m: LoadedModel): Physics | null {
  const R = inp.ids.length, P = m.file.physics;
  const share = draftShares(inp, m);
  const h = heightProfile(inp.d, inp.grade);
  const mass = inp.kg.map((k) => k + P.bike_kg);
  const ws = inp.ids.map((_, i) => windows(inp, share, h, i, m));
  const use = ws.map((w, i) => (w.lhs.length >= MIN_WINDOWS && fin(mass[i]) ? i : -1)).filter((i) => i >= 0);
  if (use.length < 2) return null;
  let best = Infinity, s = P.height_scales[0];
  for (const sc of P.height_scales) {
    let sse = 0;
    for (const i of use) sse += fitC(ws[i], mass[i], sc, m, false)[1];
    if (sse < best) { best = sse; s = sc; }
  }
  const c0 = new Float64Array(R).fill(NaN);
  for (const i of use) c0[i] = fitC(ws[i], mass[i], s, m, true)[0];
  const fallback = median(use.map((i) => c0[i]).filter(fin));
  const c = c0.map((x) => (fin(x) && x > C_MIN && x < C_MAX ? x : fin(fallback) ? fallback : C_FALLBACK));
  const { role, x } = roleEffort(inp, share, c, mass, s, m);
  return { share, x, role, c, heightScale: s };
}

/** Role in the group and effort over holding the spot (actions.py label). */
function roleEffort(inp: MoveInput, share: Grid, c: Float64Array, mass: number[], s: number, m: LoadedModel) {
  const { d, v, power, grade, T } = inp, R = d.length, { g, crr } = m.file.physics, wheelM = m.file.groups.wheel_m;
  const role = Array.from({ length: R }, () => new Int8Array(T).fill(-1));
  const vref = grid(R, T);
  for (let t = 0; t < T; t++) {
    const o = onRoad(d, v, t);
    if (o.length < 2) continue;
    let start = 0;
    const groups: number[][] = [];
    for (let k = 1; k <= o.length; k++) {
      if (k === o.length || d[o[k - 1]][t] - d[o[k]][t] > 2 * Math.max(v[o[k]][t], 3)) { groups.push(o.slice(start, k)); start = k; }
    }
    groups.forEach((mem, k) => {
      if (mem.length === 1) { role[mem[0]][t] = k === 0 ? 3 : k === groups.length - 1 ? 5 : 4; return; }
      const vm = median(mem.map((i) => v[i][t]));
      for (const i of mem) vref[i][t] = vm;
      role[mem[0]][t] = 0;
      role[mem[1]][t] = d[mem[0]][t] - d[mem[1]][t] <= wheelM ? 1 : 2;
      for (const i of mem.slice(2)) role[i][t] = 2;
    });
  }
  const x = grid(R, T);
  for (let i = 0; i < R; i++) {
    const v30 = roll(v[i], 30);
    const valid = (t: number) => fin(d[i][t]) && v[i][t] > 1;
    const vr = vref[i].map((y, t) => (!fin(y) && valid(t) ? v30[t] : y));
    const r5 = roll(vr, 5);
    const p3 = roll(power[i], 3);
    for (let t = 0; t < T; t++) {
      if (!valid(t)) { role[i][t] = -1; continue; }
      // numpy.gradient: central inside, one-sided at the ends.
      const a = T < 2 ? 0 : t === 0 ? r5[1] - r5[0] : t === T - 1 ? r5[t] - r5[t - 1] : (r5[t + 1] - r5[t - 1]) / 2;
      const vt = vr[t];
      const draft = c[i] * v[i][t] ** 3 * share[i][t];
      const dr = (fin(draft) ? draft : 0) * (vt / Math.max(v[i][t], 1)) ** 3;
      const gr = fin(grade[i][t]) ? grade[i][t] : 0;
      const hold = c[i] * vt ** 3 - dr + mass[i] * vt * (g * (s * gr + crr) + a);
      x[i][t] = (p3[t] - hold) / inp.cp[i];
    }
  }
  return { role, x };
}

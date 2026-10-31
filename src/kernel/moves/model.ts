// The move model (TASK-17): Ladder Buddy's learned move classifier and candidate proposer, as its
// T-73 exports them (ml/move_export.py, format 1): one versioned JSON Wattson loads and runs, never
// trains. Numbers that set how candidates are found and read come from the file; the rules
// themselves (what a 'rise' or a 'wheel' is) are code, ported from the Python the file names as
// its reference. A new export of the same format needs no code change.

export const MODEL_FORMAT = 1;

/** A dense layer, W: in × out (h = x·W + b). */
interface Layer {
  W: number[][];
  b: number[];
}

/** The parts of the export Wattson reads; the file has more (scores, references, prose). */
export interface MoveModel {
  format: typeof MODEL_FORMAT;
  /** e.g. 'classifier-v1-v0+proposer-v2': shown wherever the model's output is. */
  version: string;
  classifier: {
    features: string[];
    mu: number[];
    sd: number[];
    /** Hidden layers, each followed by a ReLU. */
    body: Layer[];
    heads: { form: Layer & { classes: string[] }; tactic: Layer & { classes: string[] } };
  };
  /** The learned proposer: per rider-second, how likely a move starts here (sigmoid). */
  proposer: {
    features: string[];
    mu: number[];
    sd: number[];
    /** ReLU between layers; the last has one output. */
    layers: Layer[];
    threshold: number;
  };
  /** Vocabulary version the classes come from. */
  vocab: string;
  groups: { wheel_m: number };
  physics: {
    g: number;
    crr: number;
    bike_kg: number;
    fit_window_s: number;
    height_scales: number[];
    draft: { s1: number; s2: number; s3: number; g0_m: number; L_m: number; side: number };
    effort: { bands: number[] };
    roles: string[];
  };
  candidates: {
    effort: { hot: number; ease: number; merge_s: number; stretch_s: number; min_hot_s: number; max_s: number };
    sustained: { sustain: number; min_s: number; max_s: number };
    rise: { ratio: number; min: number; min_run_s: number; scales_s: number[] };
    ease: { to: number; after: number; min_run_s: number; scales_s: number[] };
    wheel: { on_wheel_s: number; median_over_s: number; opens_s: number; within_s: number; scales_s: number[] };
    place: { persist_s: number; places: number; within_s: number; min_group: number; scales_s: number[] };
    learned: { threshold: number; scales_s: number[] };
    steady: { every_s: number; len_s: number };
  };
}

/** Flattened weights for speed: W row-major in × out. */
export interface Net {
  mu: Float64Array;
  sd: Float64Array;
  layers: { W: Float64Array; b: Float64Array; nIn: number; nOut: number }[];
}

const flat = (l: Layer) => {
  const nIn = l.W.length, nOut = l.b.length, W = new Float64Array(nIn * nOut);
  for (let i = 0; i < nIn; i++) {
    if (l.W[i].length !== nOut) throw new Error('move model: a layer does not fit');
    for (let o = 0; o < nOut; o++) W[i * nOut + o] = l.W[i][o];
  }
  return { W, b: Float64Array.from(l.b), nIn, nOut };
};

function net(features: string[], mu: number[], sd: number[], layers: Layer[]): Net {
  if (mu.length !== features.length || sd.length !== features.length) throw new Error('move model: normalisation does not match the features');
  const ls = layers.map(flat);
  let width = features.length;
  for (const l of ls) {
    if (l.nIn !== width) throw new Error('move model: a layer does not fit');
    width = l.nOut;
  }
  return { mu: Float64Array.from(mu), sd: Float64Array.from(sd), layers: ls };
}

export interface LoadedModel {
  file: MoveModel;
  version: string;
  vocab: string;
  /** The classifier's body; its heads separately. */
  body: Net;
  form: { classes: string[]; W: Float64Array; b: Float64Array; nIn: number; nOut: number };
  tactic: { classes: string[]; W: Float64Array; b: Float64Array; nIn: number; nOut: number };
  /** The learned proposer; null in a file without one. */
  proposer: Net | null;
}

/** Checks a parsed export; throws on one Wattson can't run. */
export function loadMoveModel(json: unknown): LoadedModel {
  const m = json as MoveModel;
  if (!m || m.format !== MODEL_FORMAT) throw new Error(`move model: format ${String(m?.format)}, expected ${MODEL_FORMAT}`);
  const c = m.classifier;
  const body = net(c.features, c.mu, c.sd, c.body);
  const width = body.layers.length ? body.layers[body.layers.length - 1].nOut : c.features.length;
  const head = (h: Layer & { classes: string[] }) => {
    const l = flat(h);
    if (l.nIn !== width || l.nOut !== h.classes.length) throw new Error('move model: a head does not fit');
    return { classes: h.classes, ...l };
  };
  const p = m.proposer;
  const proposer = p?.layers?.length ? net(p.features, p.mu, p.sd, p.layers) : null;
  if (proposer && proposer.layers[proposer.layers.length - 1].nOut !== 1) throw new Error('move model: the proposer has more than one output');
  return { file: m, version: m.version, vocab: m.vocab, body, form: head(c.heads.form), tactic: head(c.heads.tactic), proposer };
}

/** x · W + b, then a ReLU unless last; `x` normalised in place first when `norm`. */
function forward(n: Net, x: Float64Array, relu = true): Float64Array {
  let h = x;
  n.layers.forEach((l, k) => {
    const out = Float64Array.from(l.b);
    for (let i = 0; i < l.nIn; i++) {
      const v = h[i];
      if (v === 0) continue;
      const row = i * l.nOut;
      for (let o = 0; o < l.nOut; o++) out[o] += v * l.W[row + o];
    }
    if (relu || k < n.layers.length - 1) for (let o = 0; o < out.length; o++) if (out[o] < 0) out[o] = 0;
    h = out;
  });
  return h;
}

/** (x − mu) / sd, missing → 0; the classifier clips to ±clip first. */
function normalise(n: Net, features: ArrayLike<number>, clip = Infinity): Float64Array {
  const z = new Float64Array(n.mu.length);
  for (let i = 0; i < z.length; i++) {
    const v = features[i];
    const y = Number.isFinite(v) ? (Math.min(clip, Math.max(-clip, v)) - n.mu[i]) / n.sd[i] : NaN;
    z[i] = Number.isFinite(y) ? y : 0;
  }
  return z;
}

export interface Prediction {
  form: string;
  formP: number;
  tactic: string;
  tacticP: number;
  /** Every class's probability, in the head's class order. */
  formProbs: number[];
  tacticProbs: number[];
}

function head(h: LoadedModel['form'], x: Float64Array): number[] {
  const z = Float64Array.from(h.b);
  for (let i = 0; i < h.nIn; i++) for (let o = 0; o < h.nOut; o++) z[o] += x[i] * h.W[i * h.nOut + o];
  const mx = Math.max(...z);
  const e = [...z].map((v) => Math.exp(v - mx));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

const argmax = (p: number[]) => p.reduce((k, v, i) => (v > p[k] ? i : k), 0);

/** The classifier on one segment's features (in `classifier.features` order; NaN where missing). */
export function predict(m: LoadedModel, features: ArrayLike<number>): Prediction {
  const h = forward(m.body, normalise(m.body, features, 1000));
  const formProbs = head(m.form, h), tacticProbs = head(m.tactic, h);
  const f = argmax(formProbs), t = argmax(tacticProbs);
  return { form: m.form.classes[f], formP: formProbs[f], tactic: m.tactic.classes[t], tacticP: tacticProbs[t], formProbs, tacticProbs };
}

/** The learned proposer on one rider-second's features: P(a move starts here). */
export function proposerScore(m: LoadedModel, features: ArrayLike<number>): number {
  const z = forward(m.proposer!, normalise(m.proposer!, features), false)[0];
  return 1 / (1 + Math.exp(-z));
}

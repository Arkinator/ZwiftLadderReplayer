// The move model (TASK-17): Ladder Buddy's learned move classifier, as it exports it (its T-73; until
// then scripts/move-model-convert.py), a versioned JSON Wattson loads and runs, never trains. The
// format is written down in analysis.md ("Move model"). Everything that sets how segments are found
// and read is in the file, so a new export needs no code change; only a new `schema` does.

export const MODEL_SCHEMA = 'wattson-move-model/1';

interface Layer {
  /** out × in */
  w: number[][];
  b: number[];
}

export interface MoveModel {
  schema: typeof MODEL_SCHEMA;
  /** e.g. 'classifier-v0-v0': shown wherever the model's output is. */
  version: string;
  /** Version of the move vocabulary the classes come from. */
  vocab: string;
  /** Where the file came from. */
  export: string;
  /** Feature names, in the order the network reads them. */
  features: string[];
  /** Inputs are clipped to ±clip, then (x − mu) / sd; missing ones become 0 (the mean). */
  norm: { mu: number[]; sd: number[]; clip: number };
  /** Hidden layers, each followed by a ReLU. */
  body: Layer[];
  /** One softmax head per layer of the vocabulary. */
  heads: { form: Layer & { classes: string[] }; tactic: Layer & { classes: string[] } };
  /** Candidate segments (ml/moves.py). Power in multiples of CP. */
  detect: {
    hot: number; ease: number; sustain: number;
    mergeS: number; stretchS: number; minHotS: number; minSustainS: number; maxS: number;
    steadyEveryS: number; steadyS: number; quiet: number;
    /** 5 s power over CP that counts as a group-mate going hard. */
    hard: number;
    /** A Wattson surge counts as found when a candidate covers this share of it. */
    wattsonOverlap: number;
    roles: string[];
  };
  /** The physics the features read (ml/replay_physics.py, ml/actions.py). */
  physics: {
    draft: { s1: number; s2: number; s3: number; fullM: number; fallM: number; side: number; aheadM: number; maxGapM: number };
    g: number; crr: number; bikeKg: number; winS: number;
    /** Height scale grid: from, to, step. */
    scales: [number, number, number];
    c: { min: number; max: number; fallback: number; minWindows: number; trim: number };
    wheelM: number; groupGapS: number;
  };
}

/** Checks a parsed model file; throws on one Wattson can't run. */
export function loadMoveModel(json: unknown): MoveModel {
  const m = json as MoveModel;
  if (!m || m.schema !== MODEL_SCHEMA) throw new Error(`move model: schema ${String(m?.schema)}, expected ${MODEL_SCHEMA}`);
  const n = m.features.length;
  if (m.norm.mu.length !== n || m.norm.sd.length !== n) throw new Error('move model: normalisation does not match the features');
  let width = n;
  for (const l of m.body) {
    if (l.w[0]?.length !== width || l.b.length !== l.w.length) throw new Error('move model: a hidden layer does not fit');
    width = l.w.length;
  }
  for (const h of [m.heads.form, m.heads.tactic]) {
    if (h.w[0]?.length !== width || h.w.length !== h.classes.length || h.b.length !== h.classes.length) throw new Error('move model: a head does not fit');
  }
  return m;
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

function dense(l: Layer, x: ArrayLike<number>, relu: boolean): Float64Array {
  const out = new Float64Array(l.b.length);
  for (let o = 0; o < out.length; o++) {
    const w = l.w[o];
    let s = l.b[o];
    for (let i = 0; i < x.length; i++) s += w[i] * x[i];
    out[o] = relu && s < 0 ? 0 : s;
  }
  return out;
}

function softmax(z: Float64Array): number[] {
  const mx = Math.max(...z);
  const e = [...z].map((v) => Math.exp(v - mx));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

const argmax = (p: number[]) => p.reduce((k, v, i) => (v > p[k] ? i : k), 0);

/** The network on one segment's features (in `model.features` order; NaN where missing). */
export function predict(m: MoveModel, features: ArrayLike<number>): Prediction {
  const { mu, sd, clip } = m.norm;
  const z = new Float64Array(mu.length);
  for (let i = 0; i < z.length; i++) {
    const v = features[i];
    z[i] = Number.isFinite(v) ? (Math.min(clip, Math.max(-clip, v)) - mu[i]) / sd[i] : 0;
  }
  let x: Float64Array = z;
  for (const l of m.body) x = dense(l, x, true);
  const formProbs = softmax(dense(m.heads.form, x, false));
  const tacticProbs = softmax(dense(m.heads.tactic, x, false));
  const f = argmax(formProbs), t = argmax(tacticProbs);
  return {
    form: m.heads.form.classes[f], formP: formProbs[f],
    tactic: m.heads.tactic.classes[t], tacticP: tacticProbs[t],
    formProbs, tacticProbs,
  };
}

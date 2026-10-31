import { loadMoveModel, predict, type LoadedModel, type Prediction } from './model';
import type { MoveInput } from './physics';
import { segments, type Segment } from './segments';
import modelJson from './model.json';

// Ladder Buddy's learned move model (TASK-17) on a race: candidate segments, their features, the
// classifier's form and tactic, and one reading per move. Its own output beside Wattson's readings,
// never mixed into them: it carries the model's version, apart from ANALYSIS_VERSION.

export { loadMoveModel, predict, proposerScore, MODEL_FORMAT, type LoadedModel, type MoveModel, type Prediction } from './model';
export type { MoveInput } from './physics';
export type { Segment } from './segments';
export { moveInput } from './input';

export interface MoveReading extends Prediction {
  rider: number;
  t0: number;
  onset: number;
  t1: number;
  src: string;
  features: Float64Array;
}

export interface MoveReadings {
  /** Model version, e.g. 'classifier-v1-v0+proposer-v2', and its vocabulary's. */
  model: string;
  vocab: string;
  /** Every candidate and how the model reads it. */
  readings: MoveReading[];
  /** One per move (onePerMove): what the replay shows. */
  moves: MoveReading[];
}

let bundled: LoadedModel | null = null;
/** The model that ships with Wattson (src/kernel/moves/model.json, Ladder Buddy's export). */
export function bundledMoveModel(): LoadedModel {
  return (bundled ??= loadMoveModel(modelJson));
}

/** Forms that make a candidate a move even when the tactic is none (ml/rider_moves.py FORMS). */
const MOVE_FORMS = ['jump', 'push', 'tempo'];

/**
 * The proposers overlap: several windows hold the same move. Per rider, the most confident call
 * (the tactic's probability, or the form's when the tactic is none) is kept, and a window is dropped
 * when half of it is already taken by kept ones (ml/rider_moves.py one_per_move).
 */
export function onePerMove<R extends Pick<MoveReading, 'rider' | 't0' | 't1' | 'form' | 'tactic' | 'formP' | 'tacticP'>>(rs: R[]): R[] {
  const hit = rs.map((r, k) => ({ r, k, conf: r.tactic !== 'none' ? r.tacticP : r.formP }))
    .filter(({ r }) => r.tactic !== 'none' || MOVE_FORMS.includes(r.form))
    .sort((a, b) => b.conf - a.conf || a.k - b.k);
  const taken = new Map<number, Uint8Array>();
  const keep: number[] = [];
  for (const { r, k } of hit) {
    let t = taken.get(r.rider);
    if (!t || t.length < r.t1 + 2) {
      const n = new Uint8Array(Math.max(r.t1 + 2, (t?.length ?? 0) * 2));
      if (t) n.set(t);
      taken.set(r.rider, (t = n));
    }
    let on = 0;
    for (let s = r.t0; s <= r.t1; s++) on += t[s];
    if (on / (r.t1 - r.t0 + 1) < 0.5) {
      t.fill(1, r.t0, r.t1 + 1);
      keep.push(k);
    }
  }
  return keep.sort((a, b) => a - b).map((k) => rs[k]);
}

/** Every candidate move on the race and how the model reads it; null when the race can't be read. */
export function readMoves(inp: MoveInput, m: LoadedModel = bundledMoveModel()): MoveReadings | null {
  const segs = segments(inp, m);
  if (!segs) return null;
  const readings = segs.map((s: Segment) => ({ ...s, ...predict(m, s.features) }));
  return { model: m.version, vocab: m.vocab, readings, moves: onePerMove(readings.filter((r) => r.src !== 'steady')) };
}

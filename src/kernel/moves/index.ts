import { loadMoveModel, predict, type MoveModel, type Prediction } from './model';
import type { MoveInput } from './physics';
import { segments, type Segment } from './segments';
import modelJson from './model.json';

// Ladder Buddy's learned move model (TASK-17) on a race: candidate segments, their features and the
// classifier's form and tactic. Its own output beside Wattson's readings, never mixed into them:
// it carries the model's version, apart from ANALYSIS_VERSION.

export { loadMoveModel, predict, MODEL_SCHEMA, type MoveModel, type Prediction } from './model';
export type { MoveInput } from './physics';
export type { Segment, Source } from './segments';
export { moveInput } from './input';

export interface MoveReading extends Prediction {
  rider: number;
  t0: number;
  onset: number;
  t1: number;
  src: Segment['src'];
  features: Float64Array;
}

export interface MoveReadings {
  /** Model version, e.g. 'classifier-v0-v0', and its vocabulary's. */
  model: string;
  vocab: string;
  readings: MoveReading[];
}

let bundled: MoveModel | null = null;
/** The model that ships with Wattson (src/kernel/moves/model.json). */
export function bundledMoveModel(): MoveModel {
  return (bundled ??= loadMoveModel(modelJson));
}

/** Every candidate move on the race and how the model reads it; null when the race can't be read. */
export function readMoves(inp: MoveInput, m: MoveModel = bundledMoveModel()): MoveReadings | null {
  const segs = segments(inp, m);
  if (!segs) return null;
  return {
    model: m.version,
    vocab: m.vocab,
    readings: segs.map((s) => ({ ...s, ...predict(m, s.features) })),
  };
}

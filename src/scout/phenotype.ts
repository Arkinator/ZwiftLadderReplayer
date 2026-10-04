import type { Bests } from '../parse/fixture';

// Power profile: where a rider's bests rank among cyclists, and the rider type that shape suggests.
//
// Percentiles come from Cycling Analytics' population of power meter users (the tables ZwiftPower
// uses for its phenotype chart), for men and women, in W and W/kg, at 5 s, 1 min, 5 min and 20 min:
// https://www.cyclinganalytics.com/blog/2018/06/how-does-your-cycling-power-output-compare
// The radar's in-between durations (15 s, 30 s, 2 min) rank against the same tables interpolated
// row by row on log duration.
//
// The type reads the shape of the curve, not the level: at each duration the rider's best against
// the population median, as a ratio, compared with the rider's own average ratio. That works for
// riders well below or above the median too, where percentiles bunch up at the ends. It is
// zwiftracing.app's rule applied to that shape: an all-rounder when no duration stands more than
// ALL_ROUNDER_MARGIN % above the average; otherwise named after the strongest: sprinter 5–30 s,
// puncheur 1–2 min, pursuiter 5 min, and at 20 min a climber when they rank higher per kg than in
// watts (light for their engine), else a time trialist.

export type Gender = 'male' | 'female';
export type Unit = 'wkg' | 'w';

export const AXES: { secs: number; label: string }[] = [
  { secs: 5, label: '5s' },
  { secs: 15, label: '15s' },
  { secs: 30, label: '30s' },
  { secs: 60, label: '1m' },
  { secs: 120, label: '2m' },
  { secs: 300, label: '5m' },
  { secs: 1200, label: '20m' },
];

const ANCHORS = [5, 60, 300, 1200];

/** Percentile rows: [percentile, 5 s, 1 min, 5 min, 20 min]. */
type Rows = [number, number, number, number, number][];

const TABLES: Record<Gender, Record<Unit, Rows>> = {
  male: {
    w: [
      [5, 501, 323, 239, 202], [10, 601, 354, 261, 222], [20, 712, 403, 287, 244], [30, 795, 437, 306, 260],
      [40, 865, 464, 322, 274], [50, 930, 491, 339, 286], [60, 992, 522, 354, 298], [70, 1054, 548, 370, 312],
      [80, 1136, 582, 389, 329], [90, 1254, 627, 416, 349], [95, 1343, 666, 444, 375], [98, 1436, 722, 470, 398],
      [99, 1527, 759, 502, 432],
    ],
    wkg: [
      [5, 6.26, 3.9, 2.86, 2.39], [10, 7.66, 4.48, 3.21, 2.71], [20, 9.28, 5.23, 3.72, 3.11], [30, 10.43, 5.73, 3.99, 3.38],
      [40, 11.24, 6.14, 4.24, 3.6], [50, 12.14, 6.49, 4.48, 3.8], [60, 13.13, 6.92, 4.74, 3.99], [70, 14.13, 7.35, 5.01, 4.23],
      [80, 15.3, 7.84, 5.3, 4.5], [90, 16.74, 8.55, 5.73, 4.86], [95, 17.84, 9.11, 6.03, 5.13], [98, 19.01, 9.58, 6.43, 5.41],
      [99, 19.8, 10.29, 6.81, 5.8],
    ],
  },
  female: {
    w: [
      [5, 319, 213, 169, 151], [10, 391, 240, 187, 168], [20, 466, 276, 212, 183], [30, 509, 296, 223, 199],
      [40, 565, 323, 237, 208], [50, 632, 352, 256, 223], [60, 685, 372, 270, 238], [70, 744, 395, 290, 251],
      [80, 803, 432, 307, 263], [90, 860, 455, 324, 278], [95, 924, 477, 339, 306],
    ],
    wkg: [
      [5, 4.98, 3.28, 2.65, 2.31], [10, 6.09, 3.76, 3.1, 2.7], [20, 8.03, 4.59, 3.41, 2.95], [30, 8.67, 5.0, 3.74, 3.26],
      [40, 9.43, 5.56, 4.13, 3.61], [50, 10.03, 5.91, 4.29, 3.8], [60, 11.15, 6.16, 4.52, 3.94], [70, 11.89, 6.45, 4.59, 4.07],
      [80, 13.06, 6.89, 4.95, 4.33], [90, 14.27, 7.48, 5.43, 4.61], [95, 15.36, 7.94, 5.59, 4.84],
    ],
  },
};

/** The table's [percentile, value] pairs at a duration; between anchors, interpolated on log duration. */
export function reference(gender: Gender, unit: Unit, secs: number): [number, number][] {
  const rows = TABLES[gender][unit];
  const k = ANCHORS.indexOf(secs);
  if (k >= 0) return rows.map((r) => [r[0], r[k + 1]]);
  const hi = ANCHORS.findIndex((a) => a > secs);
  if (hi <= 0) throw new Error(`no reference for ${secs} s`);
  const lo = hi - 1;
  const f = Math.log(secs / ANCHORS[lo]) / Math.log(ANCHORS[hi] / ANCHORS[lo]);
  return rows.map((r) => [r[0], r[lo + 1] * (1 - f) + r[hi + 1] * f]);
}

/** Percentile of a value against [percentile, value] pairs, 0–100; extrapolated linearly past the ends. */
export function percentile(value: number, ref: [number, number][]): number {
  if (value <= ref[0][1]) return clamp((value / ref[0][1]) * ref[0][0]);
  for (let k = 1; k < ref.length; k++) {
    const [p0, v0] = ref[k - 1], [p1, v1] = ref[k];
    if (value <= v1) return p0 + ((value - v0) / (v1 - v0)) * (p1 - p0);
  }
  const [p0, v0] = ref[ref.length - 2], [p1, v1] = ref[ref.length - 1];
  return clamp(p1 + ((value - v1) / (v1 - v0)) * (p1 - p0));
}

/** Percentile per radar axis; null where the rider has no best for that duration. */
export function scores(bests: Bests, gender: Gender, unit: Unit): (number | null)[] {
  return AXES.map(({ secs }) => {
    const v = bests[unit][secs];
    return v ? percentile(v, reference(gender, unit, secs)) : null;
  });
}

/** % above the rider's own average that still counts as even. */
export const ALL_ROUNDER_MARGIN = 5;

export type RiderType = 'Sprinter' | 'Puncheur' | 'Pursuiter' | 'Time trialist' | 'Climber' | 'All-rounder';

export interface Phenotype {
  type: RiderType;
  /** The strongest duration and how far it stands above the rider's average, % (vs the population median). */
  best: { label: string; abovePct: number };
  /** The next type by its strongest duration, and how many % points behind; null for an all-rounder. */
  runnerUp: { type: RiderType; behind: number } | null;
  /** Each axis vs the rider's average, %; null where there is no best. */
  shape: (number | null)[];
}

const GROUPS: { type: RiderType; secs: number[] }[] = [
  { type: 'Sprinter', secs: [5, 15, 30] },
  { type: 'Puncheur', secs: [60, 120] },
  { type: 'Pursuiter', secs: [300] },
  { type: 'Time trialist', secs: [1200] },
];

const median = (gender: Gender, unit: Unit, secs: number) => reference(gender, unit, secs).find(([p]) => p === 50)![1];

/** The rider type from the shape of their bests; null with fewer than 4 of the radar's durations. */
export function phenotype(bests: Bests, gender: Gender): Phenotype | null {
  // Log ratio to the median, so +10 % and −10 % weigh the same either side.
  const rel = AXES.map(({ secs }) => (bests.wkg[secs] ? Math.log(bests.wkg[secs] / median(gender, 'wkg', secs)) : null));
  const have = AXES.map((a, k) => ({ ...a, r: rel[k] })).filter((x): x is typeof x & { r: number } => x.r !== null);
  if (have.length < 4) return null;
  const avg = have.reduce((s, x) => s + x.r, 0) / have.length;
  const pct = (r: number) => (Math.exp(r - avg) - 1) * 100;
  const best = have.reduce((a, b) => (b.r > a.r ? b : a));
  const groups = GROUPS.map((g) => ({ type: g.type, r: Math.max(...have.filter((x) => g.secs.includes(x.secs)).map((x) => x.r)) }))
    .filter((g) => Number.isFinite(g.r))
    .sort((a, b) => b.r - a.r);
  // Strong at 20 min and lighter than the median rider at that W/kg (higher against the median per
  // kg than in watts): a climber.
  const kg = bests.w[1200] && bests.wkg[1200] ? bests.w[1200] / bests.wkg[1200] : null;
  const climber = kg !== null && kg < median(gender, 'w', 1200) / median(gender, 'wkg', 1200);
  const name = (t: RiderType): RiderType => (t === 'Time trialist' && climber ? 'Climber' : t);
  const type: RiderType = pct(best.r) <= ALL_ROUNDER_MARGIN ? 'All-rounder' : name(groups[0].type);
  const runner = type === 'All-rounder' ? null : groups[1];
  return {
    type,
    best: { label: best.label, abovePct: pct(best.r) },
    runnerUp: runner ? { type: name(runner.type), behind: pct(groups[0].r) - pct(runner.r) } : null,
    shape: rel.map((r) => (r === null ? null : pct(r))),
  };
}

function clamp(p: number): number {
  return Math.max(0, Math.min(100, p));
}

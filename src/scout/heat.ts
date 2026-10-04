import { CURVE_BINS, type RaceDigest } from './digest';

// A team's races at a glance, start to finish by share of distance: where its riders make their
// moves, whether they act (attack, launch the sprint) or react (follow, close a gap, hang on to the
// pace, chase after being dropped), how hard their
// hearts work (% of that race's average HR) and how much W′ they have left. Averaged over every
// scouted rider-race, so a rider with more races counts more; the HR and W′ ranges are across riders.

/** Gaussian smoothing of the moves, in bins (one bin is 1/CURVE_BINS of the race). */
const HEAT_SIGMA = 1.5;
/** Moving average for the HR and W′ curves, bins either side. */
const CURVE_HALF = 1;
/** Phases: stretches where the smoothed moves stay above this share of the busiest bin. */
const PHASE_ON = 0.25;
/** Two busy peaks become separate phases when the dip between them falls below this share of the smaller. */
const PHASE_SPLIT = 0.6;
/** Quiet stretches shorter than this many bins aren't shown as a phase of their own. */
const QUIET_MIN_BINS = 5;
/** Busy phases narrower than this many bins join the busy phase next to them. */
const BUSY_MIN_BINS = 4;

export type MoveKind = 'attack' | 'sprint' | 'follow' | 'close' | 'hold' | 'chase';
/** Acting: taking the initiative. Reacting: answering someone else's move, or the pace. */
export const ACTING: MoveKind[] = ['attack', 'sprint'];
export const REACTING: MoveKind[] = ['follow', 'close', 'hold', 'chase'];

export type Where = 'early' | 'middle' | 'late' | 'finale';

export interface Phase {
  from: number; // bin, inclusive
  to: number; // bin, exclusive
  where: Where;
  /** Moves in it over all rider-races, by kind of initiative; quiet phases have (next to) none. */
  acts: number;
  reacts: number;
  quiet: boolean;
}

export interface Band { mean: (number | null)[]; lo: (number | null)[]; hi: (number | null)[]; riders: number }

export interface TeamHeat {
  /** Rider-races it rests on, and riders. */
  n: number;
  riders: number;
  /** Moves per rider-race in each bin, smoothed: all, acting, reacting. */
  heat: number[];
  act: number[];
  react: number[];
  /** Unsmoothed counts per kind over all rider-races. */
  counts: Record<MoveKind, number[]>;
  phases: Phase[];
  /** HR as % of the rider's average in that race (100 = race average); W′ balance in %. Mean over
   *  rider-races, and the lowest and highest rider (each rider's own races averaged first). */
  hr: Band;
  wbal: Band;
}

export function teamHeat(digests: RaceDigest[]): TeamHeat {
  const bin = (frac: number) => Math.min(CURVE_BINS - 1, Math.max(0, Math.floor(frac * CURVE_BINS)));
  const zeros = () => new Array<number>(CURVE_BINS).fill(0);
  const counts: Record<MoveKind, number[]> = { attack: zeros(), sprint: zeros(), follow: zeros(), close: zeros(), hold: zeros(), chase: zeros() };
  for (const d of digests) {
    for (const a of d.attacks) counts.attack[bin(a.frac)]++;
    for (const f of d.follows) counts.follow[bin(f.frac)]++;
    for (const c of d.closes) counts.close[bin(c.frac)]++;
    for (const x of d.holds) counts.hold[bin(x.frac)]++;
    for (const x of d.chases) counts.chase[bin(x.frac)]++;
    if (d.sprint?.toLineM != null && d.distanceM > 0) counts.sprint[bin(1 - d.sprint.toLineM / d.distanceM)]++;
  }
  const n = digests.length;
  const per = (kinds: MoveKind[]) => zeros().map((_, k) => (n ? kinds.reduce((s, m) => s + counts[m][k], 0) / n : 0));
  const act = gaussian(per(ACTING), HEAT_SIGMA), react = gaussian(per(REACTING), HEAT_SIGMA);
  const heat = act.map((v, k) => v + react[k]);

  // HR as % of the rider's average in that race, so the curve shows where races get hard, not how
  // high anyone's HR runs.
  const hrOf = (d: RaceDigest) => d.curve.hr.map((v) => (v !== null && d.avgHr ? (v / d.avgHr) * 100 : null));
  const riders = new Set(digests.map((d) => d.rider)).size;
  return {
    n, riders, heat, act, react, counts,
    phases: phases(heat, counts),
    hr: band(digests, hrOf),
    wbal: band(digests, (d) => d.curve.wbalPct),
  };
}

/** Mean over the rider-races, and the range over the riders' own means; all smoothed. */
function band(digests: RaceDigest[], curve: (d: RaceDigest) => (number | null)[]): Band {
  const byRider = new Map<number, (number | null)[][]>();
  for (const d of digests) byRider.set(d.rider, [...(byRider.get(d.rider) ?? []), curve(d)]);
  const riderMeans = [...byRider.values()].map(meanCurve);
  const lo: (number | null)[] = [], hi: (number | null)[] = [];
  for (let k = 0; k < CURVE_BINS; k++) {
    const vs = riderMeans.map((c) => c[k]).filter((v): v is number => v !== null);
    lo.push(vs.length >= 2 ? Math.min(...vs) : null);
    hi.push(vs.length >= 2 ? Math.max(...vs) : null);
  }
  const s = (xs: (number | null)[]) => movingAverage(xs, CURVE_HALF);
  return { mean: s(meanCurve(digests.map(curve))), lo: s(lo), hi: s(hi), riders: riderMeans.length };
}

/** The race cut into phases: busy stretches (split at deep dips between peaks) and the quiet ones between. */
export function phases(heat: number[], counts: Record<MoveKind, number[]>): Phase[] {
  const peak = Math.max(...heat, 0);
  if (peak <= 0) return [];
  const on = heat.map((v) => v >= PHASE_ON * peak);
  const cuts: [number, number, boolean][] = []; // from, to, busy
  for (let k = 0; k < heat.length;) {
    let j = k;
    while (j < heat.length && on[j] === on[k]) j++;
    if (on[k]) cuts.push(...splitAtDips(heat, k, j).map(([a, b]) => [a, b, true] as [number, number, boolean]));
    else cuts.push([k, j, false]);
    k = j;
  }
  const sum = (kinds: MoveKind[], a: number, b: number) => kinds.reduce((s, m) => s + counts[m].slice(a, b).reduce((x, y) => x + y, 0), 0);
  return cuts
    .filter(([a, b, busy]) => busy || b - a >= QUIET_MIN_BINS)
    .map(([from, to, busy]) => ({
      from, to,
      where: whereOf((from + to) / 2 / heat.length, to === heat.length),
      acts: sum(ACTING, from, to),
      reacts: sum(REACTING, from, to),
      quiet: !busy,
    }))
    // A busy stretch with no counted move in it (smoothing spill-over) says nothing.
    .filter((p) => p.quiet || p.acts + p.reacts > 0)
    .reduce<Phase[]>((out, p) => {
      // Busy phases next to each other (or across a short lull) that lean the same way, or a sliver
      // touching another, are one phase.
      const prev = out[out.length - 1];
      const lean = (q: Phase) => Math.sign(q.acts - q.reacts);
      const touching = prev && prev.to === p.from;
      if (prev && !prev.quiet && !p.quiet &&
        (lean(prev) === lean(p) || (touching && (p.to - p.from < BUSY_MIN_BINS || prev.to - prev.from < BUSY_MIN_BINS)))) {
        const to = p.to;
        out[out.length - 1] = { ...prev, to, acts: prev.acts + p.acts, reacts: prev.reacts + p.reacts, where: whereOf((prev.from + to) / 2 / heat.length, to === heat.length) };
      } else out.push(p);
      return out;
    }, []);
}

/** A busy run [a, b) split at each local minimum that dips well below both neighbouring peaks. */
function splitAtDips(h: number[], a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  let start = a;
  for (let k = a + 1; k < b - 1; k++) {
    if (!(h[k] < h[k - 1] && h[k] <= h[k + 1])) continue;
    const before = Math.max(...h.slice(start, k)), after = Math.max(...h.slice(k + 1, b));
    if (h[k] < PHASE_SPLIT * Math.min(before, after)) { out.push([start, k]); start = k; }
  }
  out.push([start, b]);
  return out;
}

function whereOf(mid: number, atFinish: boolean): Where {
  return atFinish && mid >= 0.8 ? 'finale' : mid < 0.25 ? 'early' : mid < 0.65 ? 'middle' : 'late';
}

/** Per bin, the mean of the curves that have a value there. */
function meanCurve(curves: (number | null)[][]): (number | null)[] {
  return Array.from({ length: CURVE_BINS }, (_, k) => {
    let s = 0, c = 0;
    for (const v of curves) if (v[k] !== null && Number.isFinite(v[k]!)) { s += v[k]!; c++; }
    return c ? s / c : null;
  });
}

/** Gaussian smoothing; at the ends the weights are renormalised, so the start and the line aren't pulled down. */
export function gaussian(xs: number[], sigma: number): number[] {
  const r = Math.ceil(sigma * 3);
  const w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  return xs.map((_, k) => {
    let s = 0, ws = 0;
    for (let j = -r; j <= r; j++) {
      const i = k + j;
      if (i < 0 || i >= xs.length) continue;
      s += xs[i] * w[j + r];
      ws += w[j + r];
    }
    return ws ? s / ws : 0;
  });
}

function movingAverage(xs: (number | null)[], half: number): (number | null)[] {
  return xs.map((_, k) => {
    let s = 0, c = 0;
    for (let i = k - half; i <= k + half; i++) if (xs[i] != null) { s += xs[i]!; c++; }
    return xs[k] === null ? null : s / c;
  });
}

const WHERE_TEXT: Record<Where, string> = { early: 'early', middle: 'in the middle', late: 'late in the race', finale: 'in the finale' };

/** One sentence on where the team acts and where it reacts, from the busy phases. */
export function initiativeSentence(team: string, ps: Phase[]): string {
  const busy = ps.filter((p) => !p.quiet && p.acts + p.reacts > 0);
  const places = (f: (p: Phase) => boolean) => [...new Set(busy.filter(f).map((p) => p.where))].map((w) => WHERE_TEXT[w]);
  const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const acts = places((p) => p.acts > p.reacts), reacts = places((p) => p.reacts > p.acts);
  if (!busy.length) return `${team} makes hardly any moves in the scouted races.`;
  if (acts.length && reacts.length) return `${team} takes the initiative ${list(acts)}, but reacts ${list(reacts)}.`;
  if (acts.length) return `${team} takes the initiative wherever it moves: ${list(acts)}.`;
  if (reacts.length) return `${team} mostly reacts: ${list(reacts)}.`;
  return `${team} acts and reacts about equally.`;
}

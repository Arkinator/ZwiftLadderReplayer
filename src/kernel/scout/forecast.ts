// The expected ladder score of a fixture from the riders' vELO ratings. The ladder gives a rider
// 11 − place points (10 for the win, 1 for 10th, none for a DNF); the team score is the sum. Each
// race is simulated as an Elo order: a rider beats another with 1 / (1 + 10^(−Δ/400)), Δ their
// rating gap (a rating plus Gumbel noise gives exactly that, and a whole finish order at once).

export interface ForecastRider {
  id: number;
  side: 0 | 1;
  /** vELO now; null: the team's average stands in. */
  rating: number | null;
}

export interface Forecast {
  /** Expected ladder points of team a and b. */
  a: number;
  b: number;
  /** Chance team a wins, draws, loses. */
  win: number;
  draw: number;
  loss: number;
  /** Per rider: expected place and points, and whether the rating was a stand-in. */
  riders: { id: number; side: 0 | 1; place: number; points: number; guessed: boolean }[];
}

const SCALE = 400;
const RUNS = 4000;

export const pointsFor = (place: number) => Math.max(0, 11 - place);

/** A small seeded random, so the forecast is the same on every render. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The forecast, or null when a team has no rider or no rating at all. */
export function forecast(riders: ForecastRider[]): Forecast | null {
  const avg = [0, 1].map((s) => {
    const rs = riders.filter((r) => r.side === s && r.rating !== null).map((r) => r.rating!);
    return rs.length ? rs.reduce((x, y) => x + y, 0) / rs.length : null;
  });
  if (avg[0] === null || avg[1] === null) return null;
  const rated = riders.map((r) => ({ ...r, r: r.rating ?? avg[r.side]!, guessed: r.rating === null }));
  const n = rated.length, k = Math.LN10 / SCALE;
  const rnd = mulberry32(n * 7919 + Math.round(rated.reduce((s, r) => s + r.r, 0)));
  const placeSum = new Float64Array(n), pointSum = new Float64Array(n), perf = new Float64Array(n), order = Array.from({ length: n }, (_, i) => i);
  let win = 0, draw = 0, sa = 0, sb = 0;
  for (let run = 0; run < RUNS; run++) {
    for (let i = 0; i < n; i++) perf[i] = rated[i].r * k - Math.log(-Math.log(rnd() || 1e-12));
    order.sort((x, y) => perf[y] - perf[x]);
    let pa = 0, pb = 0;
    order.forEach((i, at) => {
      placeSum[i] += at + 1;
      pointSum[i] += pointsFor(at + 1);
      if (rated[i].side) pb += pointsFor(at + 1); else pa += pointsFor(at + 1);
    });
    sa += pa; sb += pb;
    if (pa > pb) win++; else if (pa === pb) draw++;
  }
  return {
    a: sa / RUNS,
    b: sb / RUNS,
    win: win / RUNS,
    draw: draw / RUNS,
    loss: 1 - (win + draw) / RUNS,
    riders: rated.map((r, i) => ({ id: r.id, side: r.side, place: placeSum[i] / RUNS, points: pointSum[i] / RUNS, guessed: r.guessed })),
  };
}

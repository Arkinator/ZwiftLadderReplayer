// A rider's power-duration curve (TASK-47): Morton's 3-parameter critical power model,
// P(t) = CP + W′ / (t + k), k = W′ / (Pmax − CP). CP and W′ are the 2-parameter fit's (W′ held to the
// 1-min best): the long end, which predicts real 20 and 40 min efforts as well as any curve tried. Pmax
// is fitted on the whole bests curve, 5 s to 20 min, with CP and W′ held: the short end, which real
// 15 s–2 min efforts follow far better than CP + W′ / t. Its W′ balance is Morton's: W′ drains by P − CP above CP and comes back below it
// (Skiba's recovery), and the most a rider can put out falls with it, CP + (Pmax − CP) × W′ left / W′.
// From full, power P then lasts W′ / (P − CP) − k: the curve. With `bal` J left, P lasts until
// CP + bal / (t + k) — the curve's short end is out of reach before W′ is spent.

export interface PdModel {
  cp: number;
  wPrime: number;
  /** The power at t → 0, W. */
  pmax: number;
}

/** k = W′ / (Pmax − CP), s. */
const kOf = (m: PdModel) => m.wPrime / (m.pmax - m.cp);

/** Power held for s seconds with `bal` J of W′ left (default full), W. */
export const holdFor = (m: PdModel, s: number, bal = m.wPrime) => m.cp + Math.max(0, bal) / (s + kOf(m));

/** The most a rider can put out with `bal` J of W′ left, W. */
export const ceiling = (m: PdModel, bal: number) => m.cp + ((m.pmax - m.cp) * Math.max(0, bal)) / m.wPrime;

/** How long power p lasts from full, s (Infinity at or below CP). */
export const lasts = (m: PdModel, p: number) => (p > m.cp ? Math.max(0, m.wPrime / (p - m.cp) - kOf(m)) : Infinity);

/**
 * Pmax for a CP and W′ held, least squares on ln P over bests (t, p) from 5 s to 20 min; null with
 * fewer than three or none of 30 s or under (nothing to say about the short end).
 */
export function fitPmax(cp: number, wPrime: number, pts: { t: number; p: number }[]): number | null {
  pts = pts.filter((q) => q.t >= 5 && q.t <= 1200 && q.p > 0);
  if (pts.length < 3 || !pts.some((q) => q.t <= 30) || !(cp > 0 && wPrime > 0)) return null;
  const top = Math.max(...pts.map((q) => q.p));
  const cost = (la: number) => {
    const k = wPrime / Math.exp(la);
    let e = 0;
    for (const q of pts) { const d = Math.log(cp + wPrime / (q.t + k)) - Math.log(q.p); e += d * d; }
    return e;
  };
  // Golden section on ln(Pmax − CP), from 0.2 CP to 4 × the top best.
  let lo = Math.log(0.2 * cp), hi = Math.log(Math.max(0.21 * cp, 4 * top + 1 - cp));
  const g = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - g * (hi - lo), x2 = lo + g * (hi - lo), f1 = cost(x1), f2 = cost(x2);
  for (let k = 0; k < 60; k++) {
    if (f1 < f2) { hi = x2; x2 = x1; f2 = f1; x1 = hi - g * (hi - lo); f1 = cost(x1); }
    else { lo = x1; x1 = x2; f1 = f2; x2 = lo + g * (hi - lo); f2 = cost(x2); }
  }
  return cp + Math.exp((lo + hi) / 2);
}

/** The model through a CP, W′ and a 5 s best: Pmax so that P(5 s) is that best (riders without a curve to fit). */
export function mortonThrough(cp: number, wPrime: number, p5: number): PdModel {
  const k = p5 > cp ? wPrime / (p5 - cp) - 5 : 0;
  return { cp, wPrime, pmax: cp + wPrime / Math.max(2, k) };
}

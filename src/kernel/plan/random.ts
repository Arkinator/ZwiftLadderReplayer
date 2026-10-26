// Seeded random numbers: the same seed gives the same runs, so a plan and its baseline can share
// a draw, and a result doesn't change between renders.

export type Random = () => number;

/** A small seeded random in [0, 1). */
export function mulberry32(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A standard normal draw (Box–Muller). */
export function gaussian(rnd: Random): number {
  const u = rnd() || 1e-12, v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

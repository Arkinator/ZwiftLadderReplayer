// Zwift's draft, as Zwift Ladder Buddy fitted it on its live logs (5 races, 454k samples at 5 Hz,
// Zwift's own draft watts; races left out): a share of the air drag, so the watts saved grow with
// v³. It depends on how many riders are within DRAFT_AHEAD_M ahead, the gap to the nearest of them
// and how far to the side of them the rider is. The rider ahead holding a burrito or ghost cuts it
// to 0.46×, but replays don't say who holds which power-up, so that is left out.
//
// Ridden forward from their real power on ladder replays (test/plan-replay.test.ts), riders keep
// closer to where they really were with this than with a single wheel's 33 % or a flat 12 %.

/** Share of the air drag saved, by riders within DRAFT_AHEAD_M ahead: 1, 2, 3 or more. */
const SHARE = [0, 0.164, 0.343, 0.439];
/** Riders this close ahead count, m. */
export const DRAFT_AHEAD_M = 20;
/** Full draft up to this gap to the nearest rider ahead, m; beyond it, it falls off over DRAFT_FALL_M. */
const FULL_M = 6.3, FALL_M = 5.93;
/** Sideways offset to the rider ahead that takes the draft to 1/e, m. */
const SIDE_M = 2.24;
/** The side factor on a wheel on average, for when positions aren't known. */
const SIDE_MEAN = 0.9;

/**
 * Share of the air drag saved: `ahead` riders within DRAFT_AHEAD_M ahead, `gap` m to the nearest,
 * `side` m sideways from them (unknown: the average on a wheel).
 */
export function draftShare(ahead: number, gap: number, side: number | null = null): number {
  if (ahead <= 0 || !(gap > 0)) return 0;
  const fall = gap <= FULL_M ? 1 : Math.exp(-(gap - FULL_M) / FALL_M);
  return SHARE[Math.min(3, ahead)] * fall * (side === null ? SIDE_MEAN : Math.exp(-((side / SIDE_M) ** 2)));
}

/**
 * Share of the air drag saved by place in a group of 5 or more, 1st to 8th (further back: the
 * last). Measured on Ladder Buddy's logs; the mean over a group's first n places matches its
 * groups of n.
 */
const PLACE_SHARE = [0.03, 0.16, 0.24, 0.28, 0.32, 0.34, 0.36, 0.37];

/** The share of the air drag a group of n saves on average, front rider included. */
export function groupShare(n: number): number {
  if (n <= 1) return 0;
  let sum = 0;
  for (let k = 0; k < n; k++) sum += PLACE_SHARE[Math.min(k, PLACE_SHARE.length - 1)];
  return sum / n;
}

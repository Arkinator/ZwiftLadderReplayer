import type { Era } from './era';

// Zwift's draft, as Zwift Ladder Buddy fitted it on its live logs (5 races, 454k samples at 5 Hz,
// Zwift's own draft watts; races left out): a share of the air drag, so the watts saved grow with
// v³. It depends on how many riders are within DRAFT_AHEAD_M ahead, the gap to the nearest of them
// and how far to the side of them the rider is. The rider ahead holding a burrito or ghost cuts it
// to 0.46×, but replays don't say who holds which power-up, so that is left out.
//
// Less of it shows in the riders' speed than Zwift's draft watts say (Zwift sits riders up in the
// draft, which costs some of it back): ridden forward from their real power for 30 s on 140 crawled
// ladder replays, riders in the draft drift no more than riders alone with about half of it on the
// flat and descending, two thirds climbing (DRAFT_NET). The eras barely differ.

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
 * The part of draftShare that shows in the speed, by era, descending (−2 % and steeper), on the flat
 * (±1.2 %) and climbing (2.5 % and up); in between, in proportion. Fitted per era on 60 old, 20
 * transition and 60 current ladder races (test/plan-replay.test.ts rides old and current races, each in its own era).
 */
const DRAFT_NET: Record<Era, { down: number; flat: number; up: number }> = {
  old: { down: 0.47, flat: 0.48, up: 0.64 },
  transition: { down: 0.4, flat: 0.44, up: 0.75 },
  current: { down: 0.38, flat: 0.47, up: 0.66 },
};

/** The part of Zwift's draft that shows in the speed on a grade, % (DRAFT_NET). */
export function draftNet(era: Era, grade: number): number {
  const n = DRAFT_NET[era];
  if (grade <= -2) return n.down;
  if (grade < -1.2) return n.down + ((n.flat - n.down) * (grade + 2)) / 0.8;
  if (grade <= 1.2) return n.flat;
  if (grade < 2.5) return n.flat + ((n.up - n.flat) * (grade - 1.2)) / 1.3;
  return n.up;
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

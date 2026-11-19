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
 * With the riders' clocks on the race's one clock (TASK-92) riders in the draft ride further than it gave
 * (the current era −1.0 m in 30 s against riders alone, 400 training races): refitted ×1.06 (old era),
 * ×1.14 (current), both training folds alike (TASK-93); the transition week (5 races) between, ×1.1.
 */
const DRAFT_NET: Record<Era, { down: number; flat: number; up: number }> = {
  old: { down: 0.5, flat: 0.51, up: 0.68 },
  transition: { down: 0.44, flat: 0.48, up: 0.83 },
  current: { down: 0.43, flat: 0.54, up: 0.75 },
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

// The sim's draft (TASK-64, doc-6): the air share a rider in a group pays against riding alone, measured
// on real streams through the sim's own physics (plan/engine.ts: gravity, rolling resistance, the rider's
// CdA, their own speed and acceleration) on 2,000 training races, and checked on 2,000 others:
// implied air share = (power − the non-air part) ÷ the full air at their speed, as ratios of sums.
// - The front of a group pays a little less than a rider alone (the riders behind push it), more so in
//   bigger groups.
// - A wheel's air against the front's depends on how hard the front rides (its power ÷ CP) and the place
//   behind it, not on the group's size: at an easy pace riders ride side by side and the draft is small;
//   ridden hard the group lines out and the wheels save 10–25 %. Real moves fall on the same curve: behind
//   an attacker at 1.25–1.29 × CP the 1st / 2nd / 3rd+ wheel pay 0.91 / 0.85 / 0.79 of the attacker's air.
// - Grade and speed add nothing beyond the intensity (on climbs of 2–5 % the wheels save 2–4 points less;
//   the air is a small part of the power there).
// - The draft reaches back past the group: a lone rider up to 20 m behind another saves what a wheel does
//   (5 % behind an easy front, 10 % behind a hard one), 25–40 m back about 60 % of that, 40–80 m back a
//   quarter (GAP_FULL_M, GAP_FADE_M).

/** The front's air share against riding alone in a group of 2, 3, 4–5, 6–8, 9+ (grade-matched). */
const FRONT_AIR = [0.971, 0.947, 0.933, 0.92, 0.918];
/** The front's intensity (power ÷ CP, its 5 s mean) at which WHEEL_AIR's rows were measured. */
const WHEEL_I = [0.5, 0.7, 0.9, 1.1, 1.3, 1.55];
/**
 * A wheel's air share against the front's, by the front's intensity (rows, WHEEL_I) and place: 2nd, 3rd,
 * 4–5th, 6–8th, 9th+ (columns). At the easiest pace the 2nd wheel paid 1.02 (side by side): held at 1.
 */
const WHEEL_AIR = [
  [1, 1, 0.979, 0.956, 0.941],
  [0.984, 0.965, 0.945, 0.924, 0.909],
  [0.93, 0.905, 0.882, 0.861, 0.849],
  [0.89, 0.854, 0.827, 0.804, 0.789],
  [0.89, 0.852, 0.817, 0.787, 0.77],
  [0.894, 0.841, 0.801, 0.769, 0.749],
];

/** The air share at the front of a group of n against riding alone (1 alone). */
export function frontAir(n: number): number {
  return n <= 1 ? 1 : FRONT_AIR[n === 2 ? 0 : n === 3 ? 1 : n <= 5 ? 2 : n <= 8 ? 3 : 4];
}

/** The air share at a place in a group (1: the front) against the front's, with the front at `intensity` (power ÷ CP). */
export function wheelAir(place: number, intensity: number): number {
  if (place <= 1) return 1;
  const c = place === 2 ? 0 : place === 3 ? 1 : place <= 5 ? 2 : place <= 8 ? 3 : 4;
  const x = Math.min(WHEEL_I[WHEEL_I.length - 1], Math.max(WHEEL_I[0], intensity));
  let k = 1;
  while (k < WHEEL_I.length - 1 && x > WHEEL_I[k]) k++;
  const f = (x - WHEEL_I[k - 1]) / (WHEEL_I[k] - WHEEL_I[k - 1]);
  return WHEEL_AIR[k - 1][c] + f * (WHEEL_AIR[k][c] - WHEEL_AIR[k - 1][c]);
}

/** The air share at a place (1: the front) in a group of n against riding alone, the front at `intensity`. */
export const placeAir = (place: number, n: number, intensity: number) => frontAir(n) * wheelAir(place, intensity);

/** The draft from the group ahead is a wheel's up to this gap, m, and fades by e every GAP_FADE_M beyond it. */
const GAP_FULL_M = 20, GAP_FADE_M = 25;

/** The air share of a rider gapM behind the group ahead against riding alone, at `intensity` (power ÷ CP). */
export function gapAir(gapM: number, intensity: number): number {
  if (!(gapM >= 0)) return 1;
  const save = 1 - placeAir(2, 2, intensity);
  return 1 - save * (gapM <= GAP_FULL_M ? 1 : Math.exp(-(gapM - GAP_FULL_M) / GAP_FADE_M));
}

/** The air share a group of n pays on average over its places, against riding alone, ridden at `intensity` (power ÷ CP). */
export function groupAir(n: number, intensity: number): number {
  if (n <= 1) return 1;
  let sum = 0;
  for (let k = 1; k <= n; k++) sum += wheelAir(k, intensity);
  return (frontAir(n) * sum) / n;
}

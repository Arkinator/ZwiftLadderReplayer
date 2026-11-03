// The effort battery's population constants ("Bst", 3 Nov 2026): the fitted fast tank of the Ladder
// HUD repo's battery B (c1, kf) on the rider's scouted CP / W′, scaled by the training races' median
// ratios of B's per-rider CP / W′ to the scouted ones. From zwiftLadderBuddy docs/experiments.md,
// "A battery that reaches 0 at a blow-up (battery2…)", step 4 (battery/B-scouted.json "transfer").
// Exploratory, not pre-registered: hence opt-in behind the switch (battery.ts). Population numbers only.

export interface BatteryConstants {
  /** CP the tank runs on, × scouted CP. */
  cpScale: number;
  /** Tank size, × scouted W′. */
  wpScale: number;
  /** Drain threshold, × that CP. */
  c1: number;
  /** Refill rate multiplier (Skiba's refill has 1). */
  kf: number;
  /** Soft-min width of B's display (its slow tank, held full). */
  tau: number;
}

export const B_ST: BatteryConstants = {
  cpScale: 1.1080828420371658,
  wpScale: 1.1485633559701558,
  c1: 1.009372443293868,
  kf: 6.14136067903347,
  tau: 0.05,
};

---
id: TASK-61
title: Ride listed climbs by each rider's ability, not one group pace
status: Done
assignee: []
created_date: '2026-11-11 10:00'
updated_date: '2026-11-12 03:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-65
  - TASK-60
type: feature
ordinal: 61000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-59: adding split events (a surge over the top, moves at climb feet/tops, moveTiming) gets the real top-split mix (lone fronts 0.21 -> 0.42, real 0.40) but adds splits instead of replacing the sim's own (1.65 top splits per race, real 1.36), and every such layer lost on the 2,785. Instead, ride listed climbs by each rider's ability rather than one shared group pace, so splits form from the front with no extra events. Fit the pace spread within a group on real climb streams (training races), then gate on the top-split mix, 1.36 top splits per race, TASK-57 comeback curves and the 2,785. After it: retry the distance-left comebacks (TASK-59 layer 2, at 1 km marks too), moveTiming and TASK-51's A.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Within-group pace spread on listed climbs measured from real streams and built into the engine
- [x] #2 Top-split mix and count, TASK-57 comebacks, TASK-54 late-climb table, TASK-49 block rows, TASK-38 rows, Innsbruckring 4 Nov per rider
- [x] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, TASK-52's third sample; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Base re-checked: the head bundle reproduces TASK-65's landed run (t65/gbig/L15) on all 2,785 held races as counted. The shown chance differs only by the refitted temperature. The yardsticks and Innsbruckring reproduce too.

Who leaves the front block on a listed climb (real streams, training folds A / B, 24k rider-climbs each; within-group AUC for being dropped):
- Best for the climb's duration against the block's: 0.73 / 0.76 (3 min+ 0.78 / 0.80).
- 5 min best 0.72, 60 s 0.69, CP 0.66, W′/kg 0.62, 15 s 0.61.
- Place at the foot 0.59 (climbs under a minute 0.70 / 0.71).
- W′ left at the foot 0.57. Teammates in the block: none (0.50).
- A logistic on these, cross-validated by race: 0.766 / 0.778.
- The pace: set by the bunch on short climbs (the median rider's best), from the front on long ones (the strongest's). Front blocks ride short climbs at 1.29 × CP (sim 1.10). The dropped ride on at 0.85 of their best (0.87 of the block's pace). Real gaps open gradually; the sim's at once.

The sim's drops through the same code (head, 10 runs, fold A):
- Its P(out | in at the foot) ranks the real drops at 0.620.
- Its drop chance alone ranks them at 0.710.
- Half its losses come without a draw (moves, the debt release), and those don't follow ability.

Built: climbAbility (no drop draw, no glue on listed climbs). Each rider's own pace up the climb; the fastest or the average sets the speed. Each holds it to a limit: lam × e^(σz) × what they can hold to the top (Morton on W′, or bests). Past it they ride on at it. T1 by being behind foot-mates at the top. Variants: finM (finale climbs keep the draw) and minS / maxS.

Screens (training fold A, 100 + 70 runs, CRN):
- Every variant is worse: +0.0045 * to +0.0003.
- Finale climbs by ability cost the most (+0.0024).
- Hilly is significantly worse in every variant.
- Temperature refitted: still worse. Riders' places worse (Spearman −0.0066 *).
- More selection on top is about neutral.
- Its drops rank the real ones at 0.63–0.65 (head 0.60 on the same races). Long climbs drop the real rate.

Best candidate I2 (finale draw kept, eased table pace, averaged speed, limit from bests): fold A +0.0007 (hilly +0.0043 *), fold B +0.0010.

Gated on the 2,785 held races:
- Mean +0.0005 [−0.0001, +0.0011] as shown, +0.0002 as counted.
- hilly / uphill +0.0023 *, mountain / flat +0.0056 *, crit −0.0008 n.s.
- courseBench +0.0002, 307 +0.0004 (mountain +0.017 *, 9 races), c3 +0.0003.
- Yardsticks worse: block 1 km out 4.04 → 4.21, per-rider Brier 0.2124 → 0.2214, move table 0.0598 → 0.0716, lone fronts at tops 0.20 → 0.16, late-climb losses lower.
- Innsbruckring: the winner 3.77 → 3.90 W/kg on lap 2 (real 5.09), still 9th.

Not landed; code removed (t61/code.patch). Doc-6 'TASK-61'.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed; no engine change.

On real climb streams, who is dropped from the front block is decided mostly by the rider's best for the climb's duration (within-group AUC 0.73–0.76). The 5 min and 60 s bests, CP, the place at the foot (on climbs under a minute) and W′ left come next; the team doesn't matter. A logistic of these reaches 0.77–0.78. The sim ranks the real drops at only 0.62. Its drop chance would rank them at 0.71, but half its losses come from moves on climbs, and those don't follow ability.

Riding listed climbs by ability (no draw, no glue: each holds the pace to their own limit) makes the sim drop the right riders more often (0.60 → 0.65) and long climbs drop the real number. But the forecast is worse in every variant: the finale climbs most, then hilly courses. The temperature refitted doesn't save it, and riders' places get worse. The best candidate ties on the 2,785 held races (+0.0005 n.s.), but hilly / uphill and mountain / flat are significantly worse. The yardsticks get worse too (block 1 km out 4.21, lone fronts 0.16).

Next (doc-6):
1. Make the moves on climbs drop by ability while keeping the draw.
2. Rank the draw with the real features (place at the foot, the 60 s and 5 min bests).
3. Fix the short climbs' pace and W′ through the race (the sim is 0.15–0.20 fresher) before any more selection. TASK-62 first.
<!-- SECTION:FINAL_SUMMARY:END -->

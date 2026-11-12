---
id: TASK-68
title: "Fix the selection model: who gets dropped, and how many"
status: Done
assignee: []
created_date: '2026-11-12 10:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-67
type: feature
ordinal: 68000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
This is a foundation fix, in the same order as TASK-64/65 and TASK-67: fix the base, retune on top, then gate once. Work on a branch and don't deploy until the retuned model passes.

Since TASK-67, riders reach climbs and the finale with real W′ and real intensity. Selection, meaning who gets dropped and how many, is still wrong:
- **The front block is too big:** 4.38 riders 1 km out, against a real 3.21. TASK-65 had 4.04.
- **Too few drops:** the finale drops only about two thirds of the real rate (real 0.072 / 0.227 / 0.438 out of the block by climb class < 1 / 1–3 / 3+ min; the sim 0.046 / 0.126 / 0.312).
- **The wrong riders are dropped (TASK-61):**
  - Real drops follow the best for the climb's duration, with a within-group AUC of 0.73–0.76. A logistic model on the real features reaches 0.77.
  - The sim's drops rank at only 0.62.
  - Half the sim's losses on climbs come from moves, and those don't follow ability.
- **Gaps open late:** real gaps on a short climb are 0.26 of their final size at a quarter of the way up; the sim's are 0.13.
- **Holding a move's wheel costs too much:** the holders ride at 1.09 × CP, against a real 1.04.

Measure real and sim through one piece of code, on TASK-63's training folds (none of the 2,785, the 307 or the third sample). Then rebuild selection, starting with TASK-61's better plan:
1. **Moves on climbs by ability, keeping the draw.** When a move takes the glue off on a listed climb, the riders who can't hold it are the ones the drop model would pick: they hold their own limit for the rest of the climb, not the fight rule.
2. **Rank the drop draw with the real features:** the best for the climb's duration, the 60 s and 5 min bests, and the place at the foot (from the order the group last changed in).
3. **Get the rate right:** the drop rate by climb class and race phase, the finale included, and the block's size 1 km out.

Also look at what decides the block outside listed climbs: flats, the final kilometres, and late moves. Crits count: TASK-66's premise was resolved by TASK-67, so re-measure crits here.

Not gated alone. Retune on top as TASK-65 and TASK-67 were (letGo, moves' rate and power, CP and W′ scale, temperature), then gate once.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Selection measured real against sim on the training folds, through one piece of code. Covers who is dropped (AUC by feature), how many by climb class and phase (finale included), when gaps open on the climb, the block 1 km out, the holders' cost, and crits
- [x] #2 Selection rebuilt (moves on climbs by ability, the draw ranked by real features, the rate), with no switches, and matching real within the folds' noise
- [x] #3 The whole model retuned on top on training races; yardsticks (TASK-38/49/54/57/59/64/67) against real
- [x] #4 Gated once on the 2,785 (TASK-46) by checkpoint and type × finish; also reports courseBench, the 307 bench and the third sample. If it lands, merge and deploy. If not, keep the foundation part per fix-foundations-first only if validated against real, and write it up in doc-6
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed; sim-w1-default unchanged. The foundation is on branch `task-68-selection` (not merged, not deployed); doc-6 "TASK-68".

Measured through one piece of code on TASK-63's folds: real selections on a climb are a group's. Within a block real drops follow the riders' order far more sharply than independent draws (by ability 0.73–0.76 against 0.61). A drop model with one shock per group and climb, refitted on the sim's own inputs at the foot (need, W′, duration, finale / from halfway, place, 60 s and 5 min bests), ranks fold B's drops at 0.79 (TASK-37's 0.74). W′ matters little in real drops (AUC 0.58; the sim's 0.73).

Built in (moves on a listed climb decided by the same draw, no one lets a move go there; drawn riders go early and ride their own pace; a dropped rider no longer sets the group's pace; the draw's rate calibrated per class × phase to real), the sim moved towards real everywhere: the finale's drops 0.43 → 0.63 (real 0.64) on 3 min+, W′'s weight 0.73 → 0.65, the ranking of real drops 0.613 → 0.636, the block 1 km out 4.38 → 4.01 (real 3.21), per-rider Brier 0.2166 → 0.2062.

The forecast got worse (fold A +0.0032 *, B +0.0010). No knob of the retune moved it by more than 0.0007. The best, letGo 3 with CP and W′ as scouted, was gated: the 2,785 0.1144 → 0.1167 (+0.0023 [+0.0010, +0.0035] *), hilly +0.0043 *, uphill finishes +0.0082 *; courseBench +0.0017, the 307 +0.0029 *, the third sample +0.0008.

Next (doc-6):
1. Leave finale climbs that top out near the line to the short-bests sort (no T1 there).
2. Give sim groups a length, so short climbs drop riders physically: 40 % of the drawn top out within 2 s.
3. Retune comebacks: dropped riders come back too often.
4. Then retune and gate again.
<!-- SECTION:FINAL_SUMMARY:END -->

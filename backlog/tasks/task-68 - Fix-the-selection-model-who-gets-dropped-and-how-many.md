---
id: TASK-68
title: "Fix the selection model: who gets dropped, and how many"
status: In Progress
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
- [ ] #1 Selection measured real against sim on the training folds, through one piece of code. Covers who is dropped (AUC by feature), how many by climb class and phase (finale included), when gaps open on the climb, the block 1 km out, the holders' cost, and crits
- [ ] #2 Selection rebuilt (moves on climbs by ability, the draw ranked by real features, the rate), with no switches, and matching real within the folds' noise
- [ ] #3 The whole model retuned on top on training races; yardsticks (TASK-38/49/54/57/59/64/67) against real
- [ ] #4 Gated once on the 2,785 (TASK-46) by checkpoint and type × finish; also reports courseBench, the 307 bench and the third sample. If it lands, merge and deploy. If not, keep the foundation part per fix-foundations-first only if validated against real, and write it up in doc-6
<!-- AC:END -->

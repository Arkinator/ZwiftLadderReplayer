---
id: TASK-69
title: "One selection in the last kilometre"
status: Done
assignee: []
created_date: '2026-11-12 20:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-68
  - TASK-62
type: feature
ordinal: 69000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-62 found that the realistic changes lose on races whose last listed climb tops out inside the last km (TASK-68 +0.0065 * there, +0.0002 elsewhere). TASK-50's learned sprint order was fitted on real groups 1 km out against their real line order, so it already holds the finale climb's selection. T1 then lets the sim's own drops on that climb keep their gaps on top of it, so the selection is counted twice.

Make the last kilometre select once. Two candidates, measured against each other:
- **A:** within the sprint's reach, the learned order decides alone. No drop draw on climbs topping out after 1 km out and no T1 there; dropped riders rejoin the block's order.
- **B:** refit TASK-50's sprint model on groups at the foot of the finale climb, so the draw decides only what the labels don't.

Measure on folds A/B, last-km races first: the riders' order at the line (place Spearman, in the front group AUC, the order within it), the win Brier as a diagnostic, and the finale yardsticks. The head's draw on finale climbs took back 0.0011 * on fold A (TASK-62's T62_FIN_HEAD, tmp/t62/code-68f.patch).

Foundation step on branch `task-68-selection`, measured against real data on TASK-63's training folds (A/B) only. Not gated alone (fix-foundations-first): it stays on the branch if it moves the sim towards real, and the whole branch is retuned and gated once in TASK-73.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The double count measured on last-km training races, A and B compared
- [x] #2 The better one built on the branch, no switches; the riders' order at the line against real
- [x] #3 Tests and tsc pass; doc-6 'TASK-69'
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Built on branch `task-68-selection` (1383fd8, on the merge 3d74e60 of sim-w1-default); not merged, not deployed, not gated (TASK-73). doc-6 "TASK-69".

**The double count:** on fold A's last-km races a fifth of the sim's sprint block (19.9 % of riders, 36 % of blocks) was placed behind by T1 in the finale draw's order, while the sprint model, fitted on real groups 1 km out (39 % of whose riders finish outside the lead chain on such races), already orders them.

**Five ways of selecting once** (training folds A / B, 100 + 70 runs, Δ against the branch's foundation): T1 off only (A2) −0.0009 * / −0.0002; the ticket's A (no draw after 1 km out) −0.0015 * / −0.0011; the ticket's B (sprint read at the finale climb's foot, model refitted there, no draw) −0.0016 * / −0.0014; **C (B's foot and model, the draw kept for the gaps, T1 off) −0.0016 * / −0.0008**, last-km races −0.0040 * / −0.0019. Between candidates nothing is significant. A and B ride the finale climb without a selection: the last climb's out rate 0.23 → 0.07 (real 0.32), the block 1 km out 3.91 → 4.43 (real 3.19), the line's front 3.0 → 3.6 (real 2.4). C leaves every physical yardstick as it was and moves the order: within the real front group at the line from 90 % +0.07 * on both folds (0.28 → 0.36), place Spearman at 90 % +0.009 * on fold A. Its one per-rider loss: in-front AUC at 1.5 km on fold B −0.009 * (A and B −0.012 *).

**Built:** `w2.ts` `sprintFrom` (the foot of a last climb topping out inside the last km, foot before 1 km out and within 3 km), `w2Finish` without T1 (every block rider takes the block's times by score), the sprint model refitted on 8,330 training races (no third sample) with the foot's groups (CV at the foot: Spearman 0.273 → 0.292, log loss 1.011 → 1.003; 1 km out unchanged), SHORT_FINALE 1.26 / 0.09; the harness writes each live checkpoint's expected places and front. Tests and tsc pass.

**For TASK-70:** the draw's finale is still short (out 0.23 v 0.32, line front 3.0 v 2.4) and now free to be made real (groups with a length); live starts on a finale climb (fold B's late AUC); finale climbs starting 3 km+ out are still read 1 km out.
<!-- SECTION:FINAL_SUMMARY:END -->

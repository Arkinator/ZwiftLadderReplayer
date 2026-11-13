---
id: TASK-73
title: "Retune the selection branch and gate it once"
status: Done
assignee: []
created_date: '2026-11-12 20:00'
updated_date: '2026-11-13 08:40'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-72
type: feature
ordinal: 73000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Retune the whole model on `task-68-selection` (TASK-68 to 72) on training races, as TASK-65 and TASK-67 did: letGo, moves' rate and power, follow rate, CP and W′ scale, the vELO weight, and the temperature. Then check the yardsticks against real (TASK-38/49/54/57/59/64/67/68).

Gate once under the revised rule (TASK-62, adopted 12 Nov):
- The 2,785 mean over six checkpoints decides: Δ ≤ 0 as shown, not significantly worse as counted.
- A course type vetoes only when it is significantly worse after Holm over the five types.
- Finish and type × finish cells are reported, not vetoes.
- Also report the last-km split and the riders' order, courseBench, the 307 bench, the third sample and Innsbruckring (4 Nov).

If it lands, merge into sim-w1-default and deploy. If not, write it up with a better plan and don't deploy.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Retuned on training races; yardsticks against real
- [x] #2 Gated once under the revised rule, with all reports
- [x] #3 Landed: merged and deployed; or written up in doc-6 with a better plan
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Landed (doc-6 "TASK-73"). Retuned `task-68-selection` on TASK-63's training folds (A to search, B to check, common random numbers): moves' rate and power, MOVE_SHIFT, the regroup's reach, the sit-up, CP and W′ scale, the vELO weight (letGo and the follow rate no longer act since TASK-72). The surface is flat; only CP and W′ × 1.065 was better on both folds (A −0.0010 \*, B −0.0002) and on the yardsticks (holders 1.06 → 1.04 × CP, real 1.04; W′ under 0.1 at climbs' feet 6.6 → 6.0 %, real 4.5 %; the climbs' error 17.0 → 14.8). Temperature refitted on the 3,200 training races: 1.06 / 1.13 / 1.12.

Gate (revised rule), 2,785 held races against sim-w1-default (t67/gbig/F, reproduced exactly): mean 0.11439 → 0.11435 (−0.00005 [−0.0010, +0.0008]) as shown, −0.0002 [−0.0012, +0.0006] as counted; no type worse after Holm (flat +0.0015, p 0.079). Last-km split +0.0009 / rest −0.0005 (n.s.). Riders' order: in-front AUC better at every checkpoint (+0.003 to +0.009 \*), order within the front worse early (−0.03 \* to halfway), place Spearman flat. courseBench −0.0006, 307 +0.0004, third sample +0.0006 (all n.s.). Innsbruckring: home win 7.0 → 6.5 %, the winner last again.

Merged into sim-w1-default (a5d3dc2, merge ba8e929), 364 tests and tsc pass, deployed. Still off: move picks staying out (0.73 vs 0.60) with 5–15 s comebacks too many, the block at the last climb's foot on last-km races (4.1 vs 6.0) and 1 km out (3.72 vs 3.21), climbs' moves dropping half the real rate, the order within the front early.
<!-- SECTION:FINAL_SUMMARY:END -->

---
id: TASK-43
title: >-
  T1: at the line only riders dropped on a finale climb stay split; the rest of
  the group sprints by the model
status: Done
assignee: []
created_date: '2026-11-10 06:39'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-41
  - TASK-42
type: feature
ordinal: 43000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-41's T1 (the line's sprint split, `together`, keeps only the gaps made by drops on a finale climb; everyone else in the group finishes by the fitted sprint model). Dropped in TASK-41 (307 bench +0.0001); on top of TASK-42 it passes both benches: courseBench 0.1174 (−0.0012 vs landed W3, mountain −0.0078*), 307 bench 0.1210 (−0.0001). Land it on top of 0de141a, re-score to confirm, deploy.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 T1 in W3 on top of TASK-42, no switch for the old behaviour in W3
- [x] #2 Re-scored on courseBench and the 307 bench: neither worse than 0de141a
- [x] #3 tsc and vitest pass; deployed; doc-6 notes it
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Built on 0de141a (w2Finish: only riders dropped on a climb topping out in the last km keep their gap;
`together` gone; unit test), tsc and vitest passed. Re-scored: courseBench 0.1174 (0de141a 0.1185,
−0.0011 [−0.0025, +0.0002]), 307 bench 0.1210 (0de141a 0.1208, +0.0003 [−0.0022, +0.0026]; the loss
at 75 %: 0.1089 → 0.1112). The 0.1210 is better than W3 before TASK-42 (0.1211) but worse than
0de141a, so by the gate it did not land; the code was reverted before any commit. AC #1 and #3 were
met in the build; nothing deployed for it. doc-6 "TASK-43".
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed. T1 on top of TASK-42 reproduces the measured scores (courseBench 0.1174, 307 bench
0.1210), but the 307 bench is worse than 0de141a's 0.1208 (+0.0003, n.s., all at the 75 %
checkpoint), so under the rule the code was removed. Deciding T1 needs a larger bench (2,785 held
races) or a look at the 75 % live starts.
<!-- SECTION:FINAL_SUMMARY:END -->

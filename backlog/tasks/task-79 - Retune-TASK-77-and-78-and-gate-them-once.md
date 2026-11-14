---
id: TASK-79
title: "Retune TASK-77 and 78, and gate them once"
status: Done
assignee: []
created_date: '2026-11-14 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-78
type: task
ordinal: 79000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Retune TASK-77 and 78's branch on the training folds (both folds, CRN), refit the win temperature, then gate once under TASK-62's rule: the 2,785 held races decide; course types veto only after Holm; report finish and type × finish cells, the last-km split, the riders' order and the block 1 km out, courseBench, the 307 bench, the third sample and Innsbruckring. Landed: merge into sim-w1-default, pin X5's build in doc-1, deploy. Lost: remove the losing code, write it up and bring a better plan.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Retuned on the training folds, temperature refit
- [x] #2 Gated once; doc-6 section with the full report
- [x] #3 Landed and deployed, or removed and written up
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Landed (doc-6 "TASK-79"). Retuned on TASK-63's training folds (CRN): only the roll-offs' rate held on both folds (MOVERS.roll × 1.5, 0.165 / 0.084 / 0.084 per km: fold A −0.0004 *, B −0.0002; flat lone leaders 0.25 → 0.33 per race-run, real 0.44). The move rate, REGROUP_74, SIT_UP, EASE and moves by the whole group with CLIMB_MOVE.shift / DROP_SHIFT recalibrated (fold B +0.0008) split the folds: kept / not built. Temperature refitted 1.10 / 1.15 / 1.14 → 1.26 / 1.24 / 1.19.

Gate (TASK-62's rule, against sim-w1-default at 989aca1): the 2,785 held races 0.11428 → 0.11385 as shown (−0.00043 [−0.0013, +0.0004]), −0.00027 as counted; no course type worse after Holm (crit +0.0018, p 0.055). Order within the real front from the start +0.058 *, place Spearman +0.009 *; in the front group −0.006 *. courseBench −0.0003 (crit +0.0045 * after Holm, reported), 307 bench +0.0007, third sample −0.0015 (n.s.). Block 1 km out 3.16 → 3.09 (real 3.21). Merged task-77-breaks, task-78-movers and task-79-retune into sim-w1-default; deployed. Next: the crits, the field in pieces in the last third, moves on long climbs.
<!-- SECTION:FINAL_SUMMARY:END -->

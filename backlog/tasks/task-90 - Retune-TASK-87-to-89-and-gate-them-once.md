---
id: TASK-90
title: "Retune TASK-87 to 89, and gate them once"
status: Done
assignee: []
created_date: '2026-11-15 20:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-89
type: task
ordinal: 90000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Retune TASK-87 to 89's branch (which carries TASK-83's LATE and front pairs from task-86-retune) on the training folds (both folds, CRN), refit the win temperature, then gate once under TASK-62's rule against X5 at 251183c: the 2,785 held races decide; course types veto only after Holm; report finish and type × finish cells, the last-km split, the riders' order and the block 1 km out, courseBench (crits split out), the 307 bench, the third sample and Innsbruckring. Landed: merge into sim-w1-default, pin X5's build in doc-1, deploy. Lost: remove the losing code, write it up and bring a better plan.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Retuned on the training folds, temperature refit
- [x] #2 Gated once; doc-6 section with the full report
- [x] #3 Landed and deployed, or removed and written up
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed (doc-6 "TASK-90"). Retuned on the training folds (CRN, both folds must agree): MOVE_SIZE k 1.3 → 1.4 (−0.0000 / −0.0005; moves per race-run 9.54 → 10.14, real 10.31), OUT_FIGHT's last shift recalibrated 1.8 → 1.0 (share out 30 s on 0.133, real 0.132), front pairs 0.1 → 0.05 per km (−0.0002 \* / −0.0001); roll-offs × 2, MOVE_SIZE e 0.3, OUT_FIGHT d 20 and REGROUP_82 p 0.8 lose or tie on both; k 1.6 ties k 1.4 on fold B. The retuned build against sim-w1-default on the folds +0.0008 / +0.0008 (from +0.0010 / +0.0014). Temperature refitted to 1.13 / 1.17 / 1.14. Gate on the 2,785 against X5 at 251183c: +0.0007 [+0.0001, +0.0014] \* as shown, +0.0007 \* as counted (start +0.0017 \*), no type worse after Holm (flat +0.0013, p 0.034), last-km races +0.0011, the rest +0.0005; courseBench +0.0009, the 307 −0.0017, the third sample +0.0008. Under TASK-62's rule it fails: not merged, not deployed. On `task-90-retune` the gated build is bb9cfe0; the pair rate then went back to 0.1 (a forecast knob); TASK-83 to 89's foundations stay with MOVE_SIZE k 1.4 and the recalibrated shift. Next: the heal of a rider just off the back (real ones hold 3–4 s back and a third come back; the sim's drift away), then sheds by the pace on it, then a selection by punch on the approach to a finale climb.
<!-- SECTION:FINAL_SUMMARY:END -->

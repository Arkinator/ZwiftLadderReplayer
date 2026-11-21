---
id: TASK-86
title: "Retune TASK-83 to 85, and gate them once"
status: Done
assignee: []
created_date: '2026-11-15 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-85
type: task
ordinal: 86000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Retune TASK-83 to 85's branch on the training folds (both folds, CRN), refit the win temperature, then gate once under TASK-62's rule against X5 at 251183c: the 2,785 held races decide; course types veto only after Holm; report finish and type × finish cells, the last-km split, the riders' order and the block 1 km out, courseBench (crits split out), the 307 bench, the third sample and Innsbruckring. Landed: merge into sim-w1-default, pin X5's build in doc-1, deploy. Lost: remove the losing code, write it up and bring a better plan.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Retuned on the training folds, temperature refit
- [x] #2 Gated once; doc-6 section with the full report
- [x] #3 Landed and deployed, or removed and written up
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed (doc-6 "TASK-86"). Retuned on the training folds (CRN, both folds must agree): only the front pair's rate agreed (0.2 → 0.1 per km, −0.0001 / −0.0001); LATE's chase row, RIDE_UP_84's intercept and cadence, REGROUP_84's reach, the roll-offs and the move rate are flat (× 1.5 and 0.09 per km hold). TASK-85's sprint scale S1 loses fold A by +0.0012 \* with or without the retune (B ±0): deferred until the selection is fixed. Temperature refitted to 1.15 / 1.17 / 1.13. Gate on the 2,785 against X5 at 251183c: +0.00012 [−0.0003, +0.0005] as shown, +0.00008 as counted, no type worse after Holm, last-km races +0.0008 \* (the rest −0.0002); courseBench +0.0001, the 307 +0.0011, the third sample +0.0002. Under TASK-62's rule (Δ ≤ 0 as shown) it fails: not merged, not deployed. On `task-86-retune` the gated build is b5d7dd4; TASK-84's ride-up by state was then removed (unfitted, no effect on comebacks); LATE and the front pair's split stay there as foundational fixes. Next: refit the finale's one selection given the run-in (TASK-62's double count on last-km races), then the selection's riders (TASK-85), then the cost of splits made by draws.
<!-- SECTION:FINAL_SUMMARY:END -->

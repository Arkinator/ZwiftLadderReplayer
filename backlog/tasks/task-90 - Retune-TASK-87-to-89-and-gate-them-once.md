---
id: TASK-90
title: "Retune TASK-87 to 89, and gate them once"
status: To Do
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
- [ ] #1 Retuned on the training folds, temperature refit
- [ ] #2 Gated once; doc-6 section with the full report
- [ ] #3 Landed and deployed, or removed and written up
<!-- AC:END -->

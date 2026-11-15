---
id: TASK-85
title: "The order within bigger fronts"
status: To Do
assignee: []
created_date: '2026-11-15 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-84
type: feature
ordinal: 85000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-82's gate: the order within the real front from the start −0.023 * (−0.026 * at 25 %, −0.017 * at 50 %), after TASK-79 had raised it 0.123 → 0.181. Within a block the sprint model decides the order.

Read the sprint model's order within the front group by group size on the training folds, real against sim (within-group AUC / Spearman; which bests sort real finishes — finales sort by all-time short bests, never cap their power). Fix what's off on TASK-84's branch.

A foundation step: don't gate it alone or deploy it (TASK-86).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Order within fronts by group size, real against sim, on the training folds
- [ ] #2 Built on TASK-84's branch; order within the front against real
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

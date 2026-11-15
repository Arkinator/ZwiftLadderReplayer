---
id: TASK-83
title: "Late splits of the front"
status: To Do
assignee: []
created_date: '2026-11-15 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-82
type: feature
ordinal: 83000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After TASK-82 (doc-6) the sim's finales stay too much together: one rider alone at the line 0.25–0.30 of races (real ~0.45–0.5); real fronts split 0.21 times per flat km against the sim's 0.17; lone riders 1.5 km out 0.29 (real 0.39); the front at the line crits / rest 3.60 / 3.10 (real 3.22 / 2.68); the block 1 km out 3.34 (real 3.21).

Read the last 3 km of real races on the training folds (TASK-75's lc): late attacks and who launches them, the share of moves in the last 10 %, splits of the front and whether they stick, the riders' power and W′ left. Compare with the sim before touching any knob, then build what's missing on a branch from sim-w1-default.

A foundation step: don't gate it alone or deploy it (TASK-86).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Real last 3 km read on the training folds against the sim
- [ ] #2 Built on a branch; lone riders at the line and 1.5 km out, the front at the line and late splits against real
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

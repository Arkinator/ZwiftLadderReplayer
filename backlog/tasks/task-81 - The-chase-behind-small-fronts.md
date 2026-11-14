---
id: TASK-81
title: "The chase behind small fronts"
status: To Do
assignee: []
created_date: '2026-11-14 18:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-80
type: feature
ordinal: 81000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After TASK-79 the field is in too many pieces in the last third: a block of 6+ at 0.239 of the marks (real 0.311), the block 1 km out 3.09 (real 3.21), fronts of 2–5 riders 0.24 + 0.17 (real 0.22 + 0.14). A small front's lead grows +3.5 s/km from 2–5 s (real +1.6); after a climb's selection the chase behind a lone leader is in pieces (0.31 of those behind in the first chain, real 0.42). Who makes the front group lost a little at the gate (AUC −0.006 *). Every knob adding lone leaders split the front further; the regroup chances didn't help.

Measure on the training folds the chase behind small fronts: its size, power against the front's (× CP), how it forms after a split and on climbs, and how the gap evolves. Build the chase's power and cohesion on TASK-80's branch. Check the block of 6+, fronts by size, the gap growth, the block 1 km out and comebacks against real.

A foundation step: don't gate it alone or deploy it (TASK-82).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Real chases behind small fronts measured on the training folds
- [ ] #2 Built on TASK-80's branch; fronts by size, gap growth, block of 6+ and block 1 km out against real
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

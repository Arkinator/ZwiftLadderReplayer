---
id: TASK-78
title: "Who attacks, and where, by ability and course"
status: To Do
assignee: []
created_date: '2026-11-14 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-77
type: feature
ordinal: 78000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-76's gate made the start checkpoint significantly worse (+0.0011 *); the riders' order from the start fell (Spearman 0.530 → 0.526 *, order within the front −0.017 *). Moves are placed at random by rate. Moves on long climbs are half the real count, and short moves on climbs drop too many riders.

Measure on the training folds who launches real moves (ability, rank in the field, W′ and short bests, team) and where (course position, climbs by class, distance to go). Draw the sim's movers and their places from that fit, on TASK-77's branch. Check the order from the start, the moves per race and on climbs, and the climbs' drops against real.

A foundation step: don't gate it alone or deploy it (TASK-79).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Real movers and move places fitted on the training folds
- [ ] #2 Built on TASK-77's branch; order from the start, moves by place and climb drops against real
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

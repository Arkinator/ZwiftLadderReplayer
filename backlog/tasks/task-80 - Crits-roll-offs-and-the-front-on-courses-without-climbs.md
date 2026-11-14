---
id: TASK-80
title: "Crits: roll-offs and the front on courses without climbs"
status: To Do
assignee: []
created_date: '2026-11-14 18:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-79
type: feature
ordinal: 80000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-79's gate (doc-6 "TASK-79"): crits +0.0018 on the 2,785 held races (p 0.055, Holm needs 0.01), +0.0045 * on courseBench (worse after Holm, reported only); crit/uphill +0.0051 (10 races). Crits have no listed climbs, so the roll-offs (MOVERS.roll, ×1.5 in TASK-79) and EASE act there all race.

Measure on the training folds, split by course type: real lone leaders, roll-offs per km of front chain, breaks caught, the front at the line and moves per race-run (TASK-77's br1.py / br2.py, TASK-75's lc). Compare with the sim's. Build what differs, a roll-off rate by course type being the first candidate, on a branch from sim-w1-default.

A foundation step: don't gate it alone or deploy it (TASK-82).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Real and sim lone leaders, roll-offs, catches and the front at the line read by course type on the training folds
- [ ] #2 Built on a branch; crits' yardsticks against real
- [ ] #3 Yardsticks and the training forecast (both folds, CRN; crits split out) reported; doc-6 section
<!-- AC:END -->

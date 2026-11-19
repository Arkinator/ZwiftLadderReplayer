---
id: TASK-95
title: Riders shed off the back by the group's pace
status: To Do
assignee: []
created_date: '2026-11-19 21:44'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-94
type: feature
ordinal: 95000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-89 tried SHED (riders shed by the group's pace) and removed it: it lost only because shed riders couldn't get back on. On TASK-94's riders off the back, shed riders by the pace of the group as real ones are (who sets the pace, who goes, when), replacing big groups' surplus late attacks. Measured against real on the training folds.

A foundation step: don't gate it alone or deploy it (TASK-97).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Shedding by the pace built on TASK-94, replacing big groups' surplus late attacks
- [ ] #2 Sim against real: shed per race by race tenth and course type, attacks per race, the block 1 km out
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

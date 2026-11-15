---
id: TASK-89
title: "The finale's selection given the run-in"
status: To Do
assignee: []
created_date: '2026-11-15 20:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-88
type: feature
ordinal: 89000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-86 lost the 2,785 held races by +0.00012, all of it on races whose last climb tops out inside the last km (+0.0008 *); elsewhere it gained. TASK-83's LATE changes how riders arrive at the finale, but TASK-50's sprint / finale selection was fitted on the old run-in.

On the training folds' last-km races, refit the finale's selection on real groups at the sim's sprint point given the new run-in, or confine LATE where a listed climb tops out inside the last km — whichever the data supports. Build on TASK-88's branch.

A foundation step: don't gate it alone or deploy it (TASK-90).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Last-km races' finale read against the run-in on the training folds
- [ ] #2 Built on TASK-88's branch; last-km races' forecast and front at the line against real
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

---
id: TASK-94
title: Riders just off the back hang on and get back on
status: To Do
assignee: []
created_date: '2026-11-19 21:44'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-93
type: feature
ordinal: 94000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-90 (doc-6, branch task-90-retune, not landed): riders who lose a group almost never get back on. Real: 1.23 riders shed off the back per race, 35 % back with the group 1 km on, 6.0 group merges per race; the gated build 0.54, 12 %, 4.4. Real shed riders hang 3–4 s back and a third get back on; the sim's drift off at their own pace, so every split lasts, which is likely why the start checkpoint lost.

Measure on the training folds (with TASK-91/92's corrected data) how a rider just off the back rides: the gap they hang at, their power against the group's, how long, who gets back on (W′ left, draft, gradient), and how groups merge; rebuild the sim's riders off the back to match. Build on task-90-retune's foundations (TASK-83's last 5 km, front pairs at 0.1 per km, TASK-87's fight to get back on, TASK-88's attacks by group size, the refitted temperature) rebased on TASK-93's result.

A foundation step: don't gate it alone or deploy it (TASK-97).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Real riders off the back measured on the training folds: the hang, power, who gets back on, merges
- [ ] #2 Sim against real: shed per race, back on 1 km on, merges per race, the hang's gap
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

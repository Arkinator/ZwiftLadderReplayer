---
id: TASK-56
title: Refit the win-chance temperature on the current engine
status: To Do
assignee: []
created_date: '2026-11-10 21:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-65
  - TASK-53
  - TASK-54
  - TASK-55
type: task
ordinal: 56000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-48's temperature (k 1.05 / 1.11 / 1.10 / 1 by race share) was fitted on 739281d; TASK-49 found it now partly double-counts the early gain. After TASK-50, 51, 53, 54 and 55, refit k on the 3,200 training races (tmp/t48) on the then-current engine with the same 5-fold CV, no intercept (TASK-52: no home or epoch term). Keep in mind TASK-52's finding that the held 2,785's current epoch leans home by about +0.9 team points against training; check the result on TASK-52's third sample (tmp/t52/races-c3.txt) as well.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 k refitted on training races on the current engine (5-fold CV), calibration slopes per checkpoint before and after
- [ ] #2 Checked on the 2,785 held races, courseBench, 307 bench and TASK-52's third sample
- [ ] #3 Lands under TASK-46's rule; doc-6
<!-- AC:END -->

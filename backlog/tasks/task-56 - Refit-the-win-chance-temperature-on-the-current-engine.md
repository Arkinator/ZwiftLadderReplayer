---
id: TASK-56
title: Refit the win-chance temperature on the current engine
status: Done
assignee: []
created_date: '2026-11-10 21:00'
updated_date: '2026-11-11 21:00'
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
- [x] #1 k refitted on training races on the current engine (5-fold CV), calibration slopes per checkpoint before and after
- [x] #2 Checked on the 2,785 held races, courseBench, 307 bench and TASK-52's third sample
- [x] #3 Lands under TASK-46's rule; doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Refitted with TASK-65 on its engine (letGo 1.5): the 3,200 training races (tmp/t48/train.txt), 300 + 200 runs.
- TASK-48's form: k by the leader's share, 1 from 75 % on, no intercept.
- k 1.05 / 1.11 / 1.10 → 1.2 / 1.2 / 1.16. The 5-fold CV fits are 1.15–1.28; against the shipped k the CV ties (+0.00002 [−0.0002, +0.0002]).
- Calibration slopes, start / 25 / 50 %:
  - training: 1.14 / 1.01 / 0.96 → 1.00 / 0.94 / 0.92;
  - held: 1.11 / 1.03 / 0.98 → 0.97 / 0.96 / 0.94.
- The 2,785: −0.00009 [−0.0003, +0.0001]. courseBench, the 307 and the third sample are in TASK-65's gate (doc-6 "TASK-65").
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
TASK-48's temperature was refitted on the 3,200 training races on TASK-65's engine: 1.2 / 1.2 / 1.16, then 1 from 75 %. It ties in CV and on the held races (−0.0001), and the start's calibration slope comes to about 1. It landed with TASK-65 (W3_WIN_SCALE; doc-6 "TASK-65").
<!-- SECTION:FINAL_SUMMARY:END -->

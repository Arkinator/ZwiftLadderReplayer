---
id: TASK-95
title: Riders shed off the back by the group's pace
status: Done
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
- [x] #1 Shedding by the pace built on TASK-94, replacing big groups' surplus late attacks
- [x] #2 Sim against real: shed per race by race tenth and course type, attacks per race, the block 1 km out
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On branch `task-94-offback`; doc-6 "TASK-95". Not gated alone (TASK-97).

- Built: SHED_95 (TASK-89's SHED on the hang: the pace × (1 + 0.065 · y) in groups of 3+ off the climbs, each holding the wheel to (1 + 0.22 + 0.3 × W′) × their share of the smooth pace), REGROUP_95 (again within 5 s), MOVE_SIZE's exponent 0.75 from halfway in place of big groups' surplus late moves.
- Fold A (B): sheds without a move 1.22 (1.20) a race-run, back 1 km on 0.27 (0.26) against real 1.12 / 1.19 and 0.32 / 0.28; merges 5.2 (real 5.4); 9+ chains' moves from halfway 0.49 per chain-km (real 0.47).
- Forecast against TASK-94: +0.0004 / −0.0000 (n.s.).
- Test: plan-behaviour "TASK-95 (shed)".
- **Gated in TASK-97 (21 Nov): not landed** (+0.0009 [−0.0001, +0.0019] on the 2,785, mountain Holm worse; TASK-94 to 96 on the foundations +0.0003). The code is removed from the branch (no switches); doc-6 "TASK-97".
<!-- SECTION:FINAL_SUMMARY:END -->

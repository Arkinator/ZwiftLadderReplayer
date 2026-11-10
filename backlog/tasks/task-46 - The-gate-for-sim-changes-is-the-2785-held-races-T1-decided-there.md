---
id: TASK-46
title: 'The gate for sim changes is the 2,785 held races; T1 decided there'
status: Done
assignee: []
created_date: '2026-11-10 12:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-43
type: chore
ordinal: 46000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The 307-race bench can't tell ±0.0003 apart. The user's decision: the deciding gate for sim changes is the full win-chance harness on the 2,785 held races (md5 mod 5, every epoch; six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests), not worse paired and no course type significantly worse; courseBench for the per-type breakdown, the 307 bench only as a check against the HUD. Then decide T1 there against 0de141a.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The gating rule written in doc-6 and in scripts/coursebench.py's docstring
- [x] #2 T1 scored against 0de141a on the 2,785: mean with paired CI, by checkpoint, by course type
- [x] #3 Landed if it wins and no type is significantly worse (tsc, vitest, deploy), else written up
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Gate rule in doc-6 "TASK-46" and coursebench.py. T1 on the 2,785 held races: mean Brier 0.1191 → 0.1189 (−0.0002 [−0.0010, +0.0006]); no course type significantly worse (crit +0.0013 n.s., mountain −0.0024, uphill finishes −0.0046); mountain / uphill +0.0024 * on 9 races. Landed in w2Finish for every option set (`together` gone); tsc and vitest pass; deployed.
<!-- SECTION:FINAL_SUMMARY:END -->

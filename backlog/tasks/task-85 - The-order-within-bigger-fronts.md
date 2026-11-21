---
id: TASK-85
title: "The order within bigger fronts"
status: Done
assignee:
  - '@claude'
created_date: '2026-11-15 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-84
type: feature
ordinal: 85000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-82's gate: the order within the real front from the start −0.023 * (−0.026 * at 25 %, −0.017 * at 50 %), after TASK-79 had raised it 0.123 → 0.181. Within a block the sprint model decides the order.

Read the sprint model's order within the front group by group size on the training folds, real against sim (within-group AUC / Spearman; which bests sort real finishes — finales sort by all-time short bests, never cap their power). Fix what's off on TASK-84's branch.

A foundation step: don't gate it alone or deploy it (TASK-86).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Order within fronts by group size, real against sim, on the training folds
- [x] #2 Built on TASK-84's branch; order within the front against real
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Read on TASK-63's training folds (A fit, B check), real groups at the sim's sprint point (TASK-69's rows) against the sim's sprint blocks on TASK-84's head (doc-6 "TASK-85").

- The sprint model is too sharp for small groups: its Plackett-Luce scale on the real line order, as the sim sees the score (no place in the group), is 0.36 / 0.58 / 0.69-0.72 / 0.76-0.86 for groups of 2 / 3 / 4-6 / 7-12 (both folds). The sim's front pairs follow the 15 s best at 0.31 / 0.21 (A / B), real 0.15 / 0.21. Real fronts sort by 15-30 s bests (90-day as good as 365-day), the place in the group just before, not CP/kg, W' left or teammates.
- The order within the real front is mostly the selection's: real front pairs were together at the sprint point 98 % of the time; in the sim 35 %. Inside a block the sim orders them right 0.555-0.560, across blocks 0.517-0.528.
- Tried and removed: the sprint at its real sharpness by block size (S1 0.121 + 0.356 ln n; S2 front-fitted 0.339 + 0.247 ln n). It brings the blocks' order to real and loses on fold A (+0.0012 * / +0.0009 *, also after recalibration; B +0.0000), because the sharp sprint makes up for the selection's misses. No sim change on the branch: it is TASK-84's head (+0.0002 / +0.0002 against sim-w1-default).
- TASK-86 retunes TASK-83/84's knobs (LATE, MOVERS.roll.pair, RIDE_UP_84 / REGROUP_84, X5_WIN_SCALE); TASK-85 adds none. Whether S1 returns as a foundation is the user's call.
<!-- SECTION:FINAL_SUMMARY:END -->

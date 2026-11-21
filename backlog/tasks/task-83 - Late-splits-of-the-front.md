---
id: TASK-83
title: "Late splits of the front"
status: Done
assignee: []
created_date: '2026-11-15 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-82
type: feature
ordinal: 83000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After TASK-82 (doc-6) the sim's finales stay too much together: one rider alone at the line 0.25–0.30 of races (real ~0.45–0.5); real fronts split 0.21 times per flat km against the sim's 0.17; lone riders 1.5 km out 0.29 (real 0.39); the front at the line crits / rest 3.60 / 3.10 (real 3.22 / 2.68); the block 1 km out 3.34 (real 3.21).

Read the last 3 km of real races on the training folds (TASK-75's lc): late attacks and who launches them, the share of moves in the last 10 %, splits of the front and whether they stick, the riders' power and W′ left. Compare with the sim before touching any knob, then build what's missing on a branch from sim-w1-default.

A foundation step: don't gate it alone or deploy it (TASK-86).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real last 3 km read on the training folds against the sim
- [x] #2 Built on a branch; lone riders at the line and 1.5 km out, the front at the line and late splits against real
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Read the last kilometres real against the sim on the training folds (TASK-75's `lc`, 250 m marks; doc-6 "TASK-83") before any knob.
The finale is decided on the way to the last km, and two things were missing: (1) the run-in: real riders ride by the line ahead (a
lone front 0.91 → 0.96 × CP from 5 to 1 km out, holding its lead; the chase 0.80 → 0.87; the front group 0.80 → 0.90), the sim's
were flat (lone 0.89 → 0.85, reeled in); (2) a front pair comes apart without a move (real 0.092 per km off the climbs, the sim 0.011).
Late moves were not the gap (the last-10 % share real: 0.069 against 0.070). Built on `task-83-late`: LATE (racing.ts, the pace by
role × km to the line, fitted to real power on fold A, B the same) and MOVERS.roll.pair (0.2 per km, 1.05 × CP). One rider 1.5 km out
0.285 → 0.349 (real 0.388), at the line crits / rest 0.25 / 0.30 → 0.29 / 0.35 (real 0.43 / 0.49), the front at the line 3.60 / 3.10 →
3.57 / 3.02 (real 3.22 / 2.68), the block 1 km out 3.34 → 3.30 (real 3.21; per rider 0.1979 → 0.1993). Roll-offs into the last 1.5 km
moved nothing (not built); a pair rate of 0.3 overshot (not built). Training forecast against the head (CRN): fold A −0.0000 [−0.0005,
+0.0005], fold B +0.0003 [−0.0002, +0.0008]: a tie. Not gated (TASK-86). Tests and tsc pass.
<!-- SECTION:FINAL_SUMMARY:END -->

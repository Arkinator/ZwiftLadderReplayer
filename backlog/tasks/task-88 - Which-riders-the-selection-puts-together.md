---
id: TASK-88
title: "Which riders the selection puts together"
status: Done
assignee: []
created_date: '2026-11-15 20:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-87
type: feature
ordinal: 88000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-85: real front pairs at the line were together at the sim's sprint point 98 % of the time; in the sim's runs only 35 % share a sprint block. Inside a block the sim orders them right 0.560, across blocks 0.517; together as often as real it would be 0.559. The order within the front lost −0.011 * at TASK-86's gate. The sprint at its real sharpness (S1, doc-6 TASK-85/86) is right against real data but loses because the sharp sprint makes up for the wrong riders being together; it comes back with this fix.

Measure on the training folds which riders real races keep together through the run-in and how the sim splits them (pp.py), then fix the selection on TASK-87's branch and try S1 on top.

A foundation step: don't gate it alone or deploy it (TASK-90).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real and sim co-membership of front pairs read on the training folds
- [x] #2 Built on TASK-87's branch; pp.py, the order within the front and S1 against real
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Read who rides together pair by pair on TASK-63's training folds (lc 2 s chains at the sim's sprint point, TASK-85's sp.ts/pp.py blocks), real against TASK-87's head (fd9a794) and sim-w1-default. The sim's field comes apart too early: any two riders together at halfway 0.47 (real 0.60), at the sprint point 0.274 (real 0.346); real groups of 9+ hold through the run-in (0.76–0.79 of pairs together from 5 km out, the sim 0.56–0.59). By ability the sim's co-membership has real's slope; what differs is how long groups last: real chains lose as many riders but off the back by the pace and off the front, fewer by moves, and heal (merges 6.0 a race against 4.3). The sim's moves grow with group size (each rider passes their own attack places): 0.57–0.82 moves per chain-km from chains of 9+, real 0.44–0.52.

Built MOVE_SIZE (options.ts moveSize in X5, racing.ts): attack places × 1.3, a place passed in a group of n launches with chance min(1, (3/n)^0.5); moves by size to real's on both folds. Pairs together at the sprint point 0.274 → 0.300 (B 0.276 → 0.295), the real front's pairs in one sim block (pp.py) 0.312 → 0.347 (B 0.315 → 0.347), the field at halfway nearer real; it costs the front at the line (3.11, real 2.68) and the block 1 km out (3.36, real 3.21). Training forecast against the head: A +0.0009 [−0.0004, +0.0022], B +0.0006 [−0.0007, +0.0020] (n.s.); a foundation fix kept for TASK-90's retune. S1 on top still loses fold A (+0.0015*) and roll-offs out of every group fragmented without healing: both removed. doc-6 "TASK-88", doc-1 updated. 376 tests and tsc pass. Not gated, not merged, not deployed.
<!-- SECTION:FINAL_SUMMARY:END -->

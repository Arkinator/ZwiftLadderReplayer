---
id: TASK-74
title: "Who comes back: by why the gap opened and how big it is"
status: Done
assignee: []
created_date: '2026-11-13 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-73
type: feature
ordinal: 74000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-73's yardsticks (doc-6 "TASK-73") show the regroup treats every gap alike by its size, and real riders don't:
- Riders who let a move go stay out too long: still out 2 min after the move 0.73, real 0.60.
- Riders 5–15 s behind a group at a % mark come back too often: 0.19, real 0.135.

The regroup's reach (REGROUP_5) moves both the same way, so this is a model question, not a knob.

Measure on real races (training folds, every rider's stream; TASK-71's `cu.ts` split by cause) who comes back, by why the gap opened and how big it is:
- Causes: let a move go, dropped on a climb, lost the wheel on the flat (legs), and sat up / eased.
- Also: the gap in seconds, the group sizes, grade, race share, the rider's and the group's ability and W′ left, and teammates on either side.

Then build the regroup on that: who closes a gap, and how fast, by cause and size. It replaces the reach-by-gap rule rather than adding to it. Refit SIT_UP and the regroup's constants with it, and check the yardsticks against real (TASK-72's suite: cu, fm, sel, ys49).

Work on a new branch from sim-w1-default (X5). It's a foundation step: don't gate it alone or deploy it. TASK-76 retunes and gates TASK-74 and 75 together.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real comebacks measured by cause and gap size on the training folds
- [x] #2 The regroup built on that, replacing the reach-by-gap rule, with its constants refitted
- [x] #3 Yardsticks against real (move picks out 2 min on, 5–15 s comebacks, tops, block 1 km out) and the training forecast reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On branch `task-74-comebacks`, not gated (doc-6 "TASK-74"). Real comebacks measured on TASK-63's folds (`cb.ts`, every rider's stream, 1 km marks and tops; why traced to the 250 m where the gap opened): back 1 km on from 2–5 s 0.44 / 0.46 / 0.40 / 0.35 for climb / move / eased / legs (fold A; B alike, n 940–2,097 per cell), from 5–15 s 0.13 / 0.12 / 0.12 / 0.09; flat in the gap's age (0.43 / 0.42 / 0.41). Covariates (logistic, both folds): the gap, the group sizes (front −, chasers +), relative ability +, race share −, teammates/opponents ahead +; grade n.s. The head's regroup brought old gaps back 0.74 (real 0.41): steady sim paces close opened gaps, the 5 s reach snapped them in.

Built: the regroup by why and how far replaces the reach-by-gap rule (racing.ts regroupOf, Race.why replaces Race.legs, REGROUP_74: bands 5 / 15 s, one decision on entering a band, p [1, 0.2] by why the first time, [0.25, 0] again, hold the gap otherwise); SIT_UP refitted (q 0.5, reach 8 s). Behind the block comebacks at 500 m–2 km match real on both folds; 5–15 s at % marks 0.199 → 0.174 (real 0.138); after tops 0.136 (0.139); the block 1 km out 3.72 → 3.34 (3.21), per rider 0.1993 → 0.1954, its share at tops to real. Worse: 2–5 s at % marks 0.371 (0.412), the last climb's foot on last-km races 3.66 (5.99), the climbs' error 14.8 → 16.5. The move's picks still out 2 min on 0.76 (head 0.74, real 0.61): not the regroup — by gap they come back as real, but end the move at 9.9 s against 5.1 (riding 0.85 × CP, real 1.02); letting them ride as hard cut the moves' outs to 0.10–0.13 (real 0.14–0.16) and was removed.

Forecast (training harness, CRN, vs sim-w1-default): fold A +0.0007 [−0.0001, +0.0016], fold B +0.0001 [−0.0007, +0.0009] (n.s.); the front group at the line from the start nearer real. Tests and tsc pass (baseline-races test timeout 60 → 120 s: ~60 s on the shared machine for sim-w1-default too).
<!-- SECTION:FINAL_SUMMARY:END -->

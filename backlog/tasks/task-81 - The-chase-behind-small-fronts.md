---
id: TASK-81
title: "The chase behind small fronts"
status: Done
assignee: []
created_date: '2026-11-14 18:00'
updated_date: '2026-11-14 23:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-80
type: feature
ordinal: 81000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After TASK-79 the field is in too many pieces in the last third: a block of 6+ at 0.239 of the marks (real 0.311), the block 1 km out 3.09 (real 3.21), fronts of 2–5 riders 0.24 + 0.17 (real 0.22 + 0.14). A small front's lead grows +3.5 s/km from 2–5 s (real +1.6); after a climb's selection the chase behind a lone leader is in pieces (0.31 of those behind in the first chain, real 0.42). Who makes the front group lost a little at the gate (AUC −0.006 *). Every knob adding lone leaders split the front further; the regroup chances didn't help.

Measure on the training folds the chase behind small fronts: its size, power against the front's (× CP), how it forms after a split and on climbs, and how the gap evolves. Build the chase's power and cohesion on TASK-80's branch. Check the block of 6+, fronts by size, the gap growth, the block 1 km out and comebacks against real.

A foundation step: don't gate it alone or deploy it (TASK-82).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real chases behind small fronts measured on the training folds
- [x] #2 Built on TASK-80's branch; fronts by size, gap growth, block of 6+ and block 1 km out against real
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On branch task-81-chase (from task-80-crits), not gated (doc-6 "TASK-81"; TASK-82 retunes and gates TASK-80 and 81). Read on TASK-63's training folds (lc, 250 m marks): real chases behind small fronts dangle — behind an established lone leader the chain rides 0.84–0.87 × CP and the gap grows +0.2–0.5 s a km (at the split +2.9–4.4), gaps behind any chain wander (sd 1.3–2.2 s per 250 m) and 2–5 s gaps close by the next mark a quarter of the time. The sim's chase was held: TASK-74's regroup held every group that didn't ride up at the speed of the group ahead, so chains 5–15 s back rode 0.73–0.79 × CP (real 0.85), gaps froze (10–15 s between later chains 3.4 marks a race-run, sd 1.0; real 1.3, sd 2.0) and a small front's lead kept growing +1.2–2.8 s a km after the split.

Built: no hold and no drawn ride-ups (REGROUP_81): the chase is the group's pace near the group ahead (NEAR); the roll-offs off the crits back at the real rate (MOVERS.roll.perKm 0.11 / 0.056 / 0.056). A small front's lead from 2–5 s +1.7 s a km (real +1.6, head +3.5), chains per rider in the last third 0.412 (real 0.414), the front apart 2–5 s 3.8 marks a race-run (real 4.2, head 2.3), block of 6+ 0.237 → 0.247 (real 0.311); away from real: fresh splits close half as often (0.20 against 0.46 within 1 km), fronts of 4–5 more (12.2, real 7.5), the block 1 km out 3.07 → 3.41 (real 3.21), the front at the line larger. Training forecast against TASK-80's head: fold A −0.0004 [−0.0016, +0.0008], fold B +0.0003 [−0.0009, +0.0015] (last-km races B +0.0022 *); against sim-w1-default −0.0005 / +0.0001; who is in the front group from the start +0.010 * (A). Not built (written up): NEAR for chasers with only opponents up the road (a bug; +0.0004 / +0.0006 *, refitted +0.0005 / +0.0012 *), a ride-up for fresh gaps (tie), no sitting in behind teammates (+0.0007 *), picks at CP (+0.0008 * B), small groups everywhere (tie). 371 tests and tsc pass.
<!-- SECTION:FINAL_SUMMARY:END -->

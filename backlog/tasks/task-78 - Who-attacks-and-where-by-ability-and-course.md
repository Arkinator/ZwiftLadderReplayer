---
id: TASK-78
title: "Who attacks, and where, by ability and course"
status: Done
assignee: []
created_date: '2026-11-14 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-77
type: feature
ordinal: 78000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-76's gate made the start checkpoint significantly worse (+0.0011 *); the riders' order from the start fell (Spearman 0.530 → 0.526 *, order within the front −0.017 *). Moves are placed at random by rate. Moves on long climbs are half the real count, and short moves on climbs drop too many riders.

Measure on the training folds who launches real moves (ability, rank in the field, W′ and short bests, team) and where (course position, climbs by class, distance to go). Draw the sim's movers and their places from that fit, on TASK-77's branch. Check the order from the start, the moves per race and on climbs, and the climbs' drops against real.

A foundation step: don't gate it alone or deploy it (TASK-79).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real movers and move places fitted on the training folds
- [x] #2 Built on TASK-77's branch; order from the start, moves by place and climb drops against real
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On branch `task-78-movers` (from `task-77-breaks`; not gated, not merged; TASK-79 retunes and gates). Doc-6 "TASK-78".

Measured on TASK-63's training folds (`lc` with the moves from pairs; new `mv1.py` / `mv3.py` / `ro1.py`): real movers are the punchy riders of their launch group, not the strong (conditional logit, fold A: ln 1-min best ÷ CP +0.71, ln 5-min best ÷ CP +1.33, ln CP/kg +0.28 n.s., by CP/kg alone −1.0), the fresh (W′ +0.40), those with fewer teammates around (−0.21) and those who have moved already (+0.62 a move; half the riders never move in a race). The sim drew movers by rate alone. Where: real moves come at the foot of short climbs and all the way up long ones (0.6 per chain-km, the sim 0.3), half as often from a pair as from 5+; a fault kept a plan's place passed while a rider was dropped and launched it past the top (0.54 per chain-km after long climbs, real 0.30). Real roll-offs are by the chain's stronger rider (+5.9 on A, +1.4 n.s. on B) where it rides hard.

Built: passed plan places are dropped; the plan's move is launched by the group's mover drawn by the fit (MOVERS, read as real on the same logit); the front lets a rider roll off at TASK-77's rate, drawn by CP/kg (MOVERS.roll). Lone leaders in the last third 0.24 → 0.32 (real 0.33), flat lone leaders 0.06 → 0.25 (0.44), the chase behind them one group (0.36 → 0.57, real 0.59), the block 1 km out 3.51 → 3.22 (3.21), the front at the line from the start 3.31 → 3.03 on the rest (2.67); away: a block of 6+ in the last third 0.28 → 0.25 (0.31), moves per race-run 10.50 → 9.87 (10.31), moves on long climbs still half the real.

Forecast against TASK-77's head: fold A +0.0005 [−0.0003, +0.0013], fold B −0.0002 [−0.0010, +0.0007]; against sim-w1-default −0.0002 / −0.0009 (the order within the front from the start +0.04 to +0.09, place Spearman from the start +0.01 \*). Tried and removed: moves launched by the group with a hazard by place and size (places and counts to real, +0.0006 / +0.0005, losing at 25–50 %), and the plans' places weighted to the real places (B last km +0.0015 \*).
<!-- SECTION:FINAL_SUMMARY:END -->

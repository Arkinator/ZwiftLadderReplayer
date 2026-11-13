---
id: TASK-75
title: "The front group around the last climb, and moves on listed climbs"
status: Done
assignee: []
created_date: '2026-11-13 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-74
type: feature
ordinal: 75000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On races with a climb in the last km the sim's front block is too small before the finale and too big after it (doc-6 "TASK-73"):
- At the last climb's foot: 4.1 riders, real 6.0.
- 1 km out: 3.72, real 3.21 (all races).
- Moves on listed climbs drop half the real rate: out 30 s on 0.10 / 0.16 (before / from halfway), real 0.20 / 0.25.
- Long climbs' dropped riders lose 34 s, real 29.5.

Measure on real races (training folds) what happens between the late race and the last climb's foot: the late moves, who is dropped before the foot and whether they come back. Then measure the moves on listed climbs: when they start, how hard and long they are, and who they drop. Build what's missing on TASK-74's branch, and check the yardsticks against real (TASK-72's suite).

A foundation step: don't gate it alone or deploy it (TASK-76).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real late moves before the last climb's foot and real moves on listed climbs measured
- [x] #2 Built on TASK-74's branch; the block at the foot, 1 km out and the climbs' move outs against real
- [x] #3 Yardsticks and the training forecast reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On branch `task-75-lastclimb` (from `task-74-comebacks`), not gated (doc-6 "TASK-75"). Measured on TASK-63's folds with a new reading (`lc.ts`: every rider's crossing time, power and W′ at 250 m marks, listed climbs, moves; 1,240 / 1,240 races with every rider's stream) and TASK-72's `fm` extended. The block at the last climb's foot "4.1 / 3.66 against 6.0" was conditioned on the real outcome (111 of 224 last-km races, those with 3+ there): over all of them real 3.64, the head 3.52. What is off is the shape: real races are a bunch with a break (a lone leader at 1 km marks 0.12 → 0.35 by fifth, formed in moves 0.58, on climbs 0.22, riding off the front on the flat 0.31 per race; they dangle 3–4 s and are caught within 1 km 0.24–0.38), the sim's a front without one (0.05 → 0.24; its lone leaders fly, 9–12 s) and a field in more pieces. Before the last foot real races launch 2.35 moves in the last 5 km (sim 1.88), dropping 0.21 (sim 0.20); the sim's block there is smaller because fewer come back. Moves on climbs: real ones are long (33 / 52 / 61 s by climb class, 52 s before a foot, 25 s off the climbs; the sim 34 s everywhere), take short climbs at the foot, and climbs drop where they're raced (with a move 0.15 / 0.26 / 0.48, without 0.07 / 0.11 / 0.32; the head 0.07 / 0.15 / 0.41 and 0.08 / 0.16 / 0.39). Picks off climbs hold the chain to 20–30 s into the move at the holders' power (0.89 / 1.01 × CP) and end it 3–6 s back.

Built: MOVE_LEN (moves' length by where they're launched), CLIMB_AT (where on a climb), CLIMB_MOVE (a climb's draw at the foot is the climb without a move; a move redraws the block at the foot's log-odds + the move's effect, +1.55 fitted on 47,554 real rider-climbs with DROP_68 as an offset, + the sim's own +2.95), w2Move rewritten; DROP_SHIFT and MOVE_SHIFT recalibrated. Nearer real: the climbs with and without a move, the climbs' error 16.4 → 11.6 (B 29.5 → 22.4), long climbs' final gap 35.6 → 33.2 s, holders 1.04 → 0.99 × CP (1.01), the picks a little (still out 2 min on 0.76 → 0.72, real 0.63). Away: the block before the last foot 3.52 → 3.28 (3.64) and 1 km out 3.34 → 3.12 (3.21; per rider 0.1951 → 0.1981), comebacks after tops 0.421 → 0.384 (0.437); short moves on climbs drop too many. Removed (worse on the forecast): the picks at 1.0 × CP out of the draft (+0.0009 / +0.0004), riding off the front (+0.0008 \* on fold A).

Forecast (training harness, CRN, vs TASK-74's head): fold A −0.0001 [−0.0009, +0.0006], fold B +0.0002 [−0.0006, +0.0011] (n.s.); place Spearman from the start −0.007 to −0.011. Tests and tsc pass.
<!-- SECTION:FINAL_SUMMARY:END -->

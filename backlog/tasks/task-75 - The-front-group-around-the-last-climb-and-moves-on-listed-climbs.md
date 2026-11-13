---
id: TASK-75
title: "The front group around the last climb, and moves on listed climbs"
status: To Do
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
- [ ] #1 Real late moves before the last climb's foot and real moves on listed climbs measured
- [ ] #2 Built on TASK-74's branch; the block at the foot, 1 km out and the climbs' move outs against real
- [ ] #3 Yardsticks and the training forecast reported; doc-6 section
<!-- AC:END -->

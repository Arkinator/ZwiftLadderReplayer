---
id: TASK-74
title: "Who comes back: by why the gap opened and how big it is"
status: To Do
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
- [ ] #1 Real comebacks measured by cause and gap size on the training folds
- [ ] #2 The regroup built on that, replacing the reach-by-gap rule, with its constants refitted
- [ ] #3 Yardsticks against real (move picks out 2 min on, 5–15 s comebacks, tops, block 1 km out) and the training forecast reported; doc-6 section
<!-- AC:END -->

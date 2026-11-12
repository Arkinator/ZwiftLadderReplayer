---
id: TASK-71
title: "Comebacks after drops on the new selection"
status: To Do
assignee: []
created_date: '2026-11-12 20:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-70
type: feature
ordinal: 71000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On TASK-68's base, dropped riders get back to the block too often: 0.51 of them are back 1 km out, against a real 0.41. Re-measure comebacks (TASK-57's yardstick, tmp/t57/cu) on the branch: by gap at the top, the terrain after, the group's size and W′, and whether the front sits up (TASK-57's SIT_UP). Fix the chase so comebacks match real by gap and terrain.

Foundation step on branch `task-68-selection`, measured against real data on TASK-63's training folds (A/B) only. Not gated alone (fix-foundations-first): it stays on the branch if it moves the sim towards real, and the whole branch is retuned and gated once in TASK-73.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Comebacks real vs the branch by gap, terrain, group and W′
- [ ] #2 The chase fixed on the branch; comebacks within the folds' noise of real
- [ ] #3 Tests and tsc pass; doc-6 'TASK-71'
<!-- AC:END -->

---
id: TASK-70
title: "Groups with a length"
status: To Do
assignee: []
created_date: '2026-11-12 20:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-69
type: feature
ordinal: 70000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-68: real bunches are strung out over a couple of seconds, but sim groups have no length. So 40 % of the riders the draw drops reach the top of a short climb within 2 s of the block and are still counted in it, and short climbs drop too few (finale < 1 min: real 0.22, the branch 0.12).

Give groups a length: each rider's place in the group is also a gap to its front, from the order the group last changed in, with real bunch lengths by size, speed and grade. Riders at the back start a climb behind, and a drop is a gap that opens from there. Measure the real lengths, the drop rates by climb class and phase, and the gap share at a quarter of the climb (real 0.12, the branch 0.05).

Foundation step on branch `task-68-selection`, measured against real data on TASK-63's training folds (A/B) only. Not gated alone (fix-foundations-first): it stays on the branch if it moves the sim towards real, and the whole branch is retuned and gated once in TASK-73.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Real bunch lengths measured by size, speed and grade
- [ ] #2 Groups with a length built on the branch; short climbs' drop rates and the gap share at ¼ against real
- [ ] #3 Tests and tsc pass; doc-6 'TASK-70'
<!-- AC:END -->

---
id: TASK-57
title: Why front groups stay together: the catch-up effect
status: To Do
assignee: []
created_date: '2026-11-10 23:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-51
type: feature
ordinal: 57000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-51 rode short climbs at real intensity (under 1 min 1.43 × CP, real 1.42; drops real) but the 2,785 got worse (0.1159 -> 0.1162 *): the extra splits stay split. After a climb's top the sim lets 0.35 / 0.06 back into the block from under 5 s / 5–15 s behind, real 0.46 / 0.13. So real front groups come back together where the sim's don't: regeneration and/or pacing over the top is wrong.

The user's hypothesis: there is a psychological / tactical element. Pushing on alone or in a small group with a long way to go is not smart racing and is intimidating, so the front eases and the chasers (bigger group, more draft) close. Measure a catch-up effect from real replays: the chance and speed of a gap closing after a climb's top (and after splits in general) as a function of gradient after the top, the front's size ("loneliness": 1, 2–3, 4+ riders vs the chasers' size), distance left, gap size, and the power of front vs chasers (who eases, who pushes; W′ state where we have it). Then model it in the engine (the front's pace and/or the chasers' effort as a function of those), on training races only.

Then combine it with TASK-51's A (short climbs at the levers' intensity; patch in tmp/t51/code-head.patch) and gate both alone and combined.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The catch-up effect measured from real replays on training races: gap closing by gradient, front size vs chasers, distance left, gap; front vs chaser power
- [ ] #2 The sim's same curves before and after the change; TASK-49 block and regroup rows, TASK-38 yardstick rows, Innsbruckring 4 Nov per rider
- [ ] #3 Gated alone and combined with TASK-51's A on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, TASK-52's third sample; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

---
id: TASK-61
title: Ride listed climbs by each rider's ability, not one group pace
status: To Do
assignee: []
created_date: '2026-11-11 10:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-65
  - TASK-60
type: feature
ordinal: 61000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-59: adding split events (a surge over the top, moves at climb feet/tops, moveTiming) gets the real top-split mix (lone fronts 0.21 -> 0.42, real 0.40) but adds splits instead of replacing the sim's own (1.65 top splits per race, real 1.36), and every such layer lost on the 2,785. Instead, ride listed climbs by each rider's ability rather than one shared group pace, so splits form from the front with no extra events. Fit the pace spread within a group on real climb streams (training races), then gate on the top-split mix, 1.36 top splits per race, TASK-57 comeback curves and the 2,785. After it: retry the distance-left comebacks (TASK-59 layer 2, at 1 km marks too), moveTiming and TASK-51's A.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Within-group pace spread on listed climbs measured from real streams and built into the engine
- [ ] #2 Top-split mix and count, TASK-57 comebacks, TASK-54 late-climb table, TASK-49 block rows, TASK-38 rows, Innsbruckring 4 Nov per rider
- [ ] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, TASK-52's third sample; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

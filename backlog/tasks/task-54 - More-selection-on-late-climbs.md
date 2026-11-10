---
id: TASK-54
title: More selection on climbs after halfway
status: To Do
assignee: []
created_date: '2026-11-10 21:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-53
type: feature
ordinal: 54000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-49: listed climbs after halfway lose 4.5 and 3.7 riders per rider-hour from the front block in the sim against a real 6.7 and 6.6, and riders leaving the block on climbs after halfway are 0.079 per segment against a real 0.179. Find why (pace on late climbs, W′ debt state, drop rule, group dynamics) on training races, fix it, and keep the early flats where TASK-49 put them. Regrouping after climb tops moved to TASK-57.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Late-climb losses by class (duration, grade, race share) sim vs real on training races, with the mechanism found
- [ ] #2 Fix with TASK-49 and TASK-38 yardstick rows vs base
- [ ] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

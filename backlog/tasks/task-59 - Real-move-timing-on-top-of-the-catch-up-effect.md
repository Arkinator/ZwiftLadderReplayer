---
id: TASK-59
title: Real move timing on top of the catch-up effect
status: To Do
assignee: []
created_date: '2026-11-11 01:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-57
  - TASK-58
type: feature
ordinal: 59000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-54 found the sim's moves dry up after halfway (1.26 per tenth of the race early, 0.51 in the last; real 0.9–1.3 throughout): TYPICAL's attackWhere comes from 8 races, attackPlan miscounts the part before the last 10 %, and the half-W′ attack gate blocks a third of real launches. `moveTiming` (tmp/t54/code.patch) brought late-climb losses close to real (4.5 -> 6.0 per rider-hour, real 6.7) but lost on the 2,785 (+0.0015 *): the new splits stay split, like TASK-51's A and TASK-53. Re-run it on top of TASK-57's catch-up (and TASK-58 if landed), with late launches leaning to the climbers and the W′ gate replaced by a launch chance fitted on real attempts. Skip parts TASK-57 already tested combined.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Move timing from training races, launches by climber, W′ launch chance fitted on real attempts, on the then-current W3
- [ ] #2 TASK-54 late-climb table, TASK-49 block and comeback rows, TASK-38 rows, Innsbruckring 4 Nov per rider
- [ ] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, TASK-52's third sample; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

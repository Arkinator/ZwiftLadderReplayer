---
id: TASK-51
title: Re-test TASK-45's A (short climbs at the levers' intensity) on Morton's model
status: To Do
assignee: []
created_date: '2026-11-10 16:17'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-47
  - TASK-49
type: task
ordinal: 51000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-45's part A rode each listed climb at the levers' L1 intensity (duration × grade × dominance × finale), with the drop intercept for climbs under 3 min re-set on training races (+0.5; 0.181 dropped against 0.179 real). It made the sim's intensity real (under 1 min 1.40 × CP against 1.42), but was removed: rolling courses +0.0009* on the 2,785 races, mean +0.0003. Since TASK-47 the engine runs Morton's 3-parameter model (the ceiling falls with W′ left; 40 s from full 1.84 × CP instead of 2.13), so riding short climbs harder may no longer cost on rolling courses. The pace table still sets 1.14 × CP on short decisive climbs (real 1.42).

Re-build A on top of the then-current W3 (after TASK-48/49 if they landed), re-set its drop intercept on training races, and run the gates. A from TASK-45's scratch: tmp/t45/combo (yard2.mjs, the L1 finale column embedded in w2.ts shortFinale; doc-6 TASK-44/45 sections).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A rebuilt on the current W3 with the <3 min drop intercept re-set on training races
- [ ] #2 Yardstick rows (intensity, drops, calibration by class, finale lever) vs base
- [ ] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type, courseBench, 307 bench; Innsbruckring per rider; lands only if it wins and no type is significantly worse; else removed and written up in doc-6
<!-- AC:END -->

---
id: TASK-60
title: "Followers' W′ in the sim: real riders on an empty W′ keep the wheel"
status: To Do
assignee: []
created_date: '2026-11-11 06:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-58
  - TASK-59
type: feature
ordinal: 60000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-58 found that real riders with an empty Skiba W′ still keep the wheel in a move (0.83 with the attacker at the move's end), while the sim's lose it (0.33–0.46). Every physics fit so far makes up for this with a negative W′ slope. Find out why on training races. Is the real W′ (CP and W′ from bests) understated? Does the draft in a move cost less than the engine charges? Is it TASK-42's climb debt? Or does the engine's W′ balance itself drain or recover wrongly? Fix it in the engine. Then retry TASK-58's weaker fight for the wheel (letGo 1.25 with the physics fit, V3c in tmp/t58/code.patch) on top, gated on crits and on the front block's membership 1 km out.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Holding the wheel by W′ left, real vs sim, with the cause found on training races
- [ ] #2 Fix with TASK-49 block/move rows, TASK-57 comeback rows, TASK-38 rows, Innsbruckring 4 Nov per rider; then V3c retried on top
- [ ] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, TASK-52's third sample; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

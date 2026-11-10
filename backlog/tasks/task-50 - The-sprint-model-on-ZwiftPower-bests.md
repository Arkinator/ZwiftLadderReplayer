---
id: TASK-50
title: The sprint model on ZwiftPower bests
status: To Do
assignee: []
created_date: '2026-11-10 12:50'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-49
type: feature
ordinal: 50000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-45 found the sprint model reads b90/b180/b365 bests at 5–1200 s from ladder races only, while the rest of the sim uses ZwiftPower + ladder (TASK-36). Feed it the merged bests (strictly before race day) and refit it on training races; check its weight on the finale's grade (0 today). Gate on the 2,785 held races, courseBench per type and finish, the finale order on uphill finishes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Sprint model inputs from ZwiftPower + ladder bests before race day, refitted on training races
- [ ] #2 Its held-race accuracy (sprint order) vs today's
- [ ] #3 Gated on the 2,785 held races and courseBench; lands only if it wins; doc-6
<!-- AC:END -->

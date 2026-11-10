---
id: TASK-49
title: >-
  The front block in the last km: the sim splits fields that stay together in
  real races
status: To Do
assignee: []
created_date: '2026-11-10 12:50'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-47
type: feature
ordinal: 49000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-45: on Innsbruckring 4 Nov the real field reached the Leg Snapper together; in the sim the winner is in the final block in only 9 % of runs (winning block 3 of 10 riders on average), so the 40 s finale term can't act. Across short-finale races the sim's front group at the line is about real size (2.4 vs 2.2), so measure where it differs: a yardstick of front-block membership and size at 1 km out (and at each climb's top), sim vs real, by course type and route, riders shuffled; per rider: P(in the front block) vs real. Then find and fix the mechanism that splits too early.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Yardstick: front-block size and membership at 1 km out, sim vs real, by type/route (held races), with per-rider calibration
- [ ] #2 The mechanism behind early splits named
- [ ] #3 A fix gated on the yardstick, the 2,785 held races (TASK-46), courseBench per type; Innsbruckring per rider; lands only if it wins; doc-6
<!-- AC:END -->

---
id: TASK-55
title: Leave out non-starters at the start checkpoint
status: To Do
assignee: []
created_date: '2026-11-10 21:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-52
type: feature
ordinal: 55000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-52: riders who never start (DNS) are still raced at the start checkpoint (from 25 % on they are already left out). 15.9 % of current races have one; it costs ±0.22–0.26 per affected race and 17 % of the start's Brier, symmetric between sides. In the harness and the replay's chance at the gun, race only the riders who start. The planner (before the race) stays as it is: it can't know who won't start.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Start checkpoint (harness and replay page) races only riders with data at the start; planner unchanged
- [ ] #2 Start Brier on the 2,785 held races by type, DNS races vs the rest; 307 bench
- [ ] #3 Gated under TASK-46's rule; lands only if not worse and no type significantly worse; doc-6
<!-- AC:END -->

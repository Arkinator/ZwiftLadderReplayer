---
id: TASK-65
title: Retune the whole model to the fixed following
status: To Do
assignee: []
created_date: '2026-11-11 15:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-64
type: feature
ordinal: 65000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Step 2 of 3. With TASK-64's following in place, every other parameter that was fitted while following was too expensive is stale. Retune them jointly on training races, on branch following-model:
- the pace table (PACE_37 and the TASK-37 flat-pace cut)
- the drop rule and its intercepts by class (TASK-42 climb debt)
- letGo and who lets a move go
- move rates, timing, length and power (TYPICAL)
- SIT_UP
- the sprint/finale weights if affected
- the CP scale (1.065)

Use common random numbers, measure the noise floor first, and search jointly with a second training fold against overfitting. The objective is the training-race win Brier, with the physical yardsticks as constraints: front-block membership 1 km out, top splits and their mix, comebacks, late-climb losses, intensity by climb class and the move table. Refit TASK-48's temperature last (TASK-56). TASK-63's parameterised build (tmp/t63/stopped-build.patch) has useful plumbing.

Then gate once on the 2,785 under TASK-46's rule against today's sim-w1-default. Only then merge and deploy. If it fails, report the gap and why. The following fix stays either way; it does not get dropped.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 All stale parameters retuned jointly on training races on the fixed following (common random numbers, noise floor, second fold)
- [ ] #2 Yardsticks vs real after the retune (block, top splits, comebacks, late climbs, intensity, moves); temperature refit
- [ ] #3 Gated on the 2,785 (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, third sample, Innsbruckring; merged and deployed if it passes; doc-6
<!-- AC:END -->

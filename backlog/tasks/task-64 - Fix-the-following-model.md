---
id: TASK-64
title: Fix the following model
status: To Do
assignee: []
created_date: '2026-11-11 15:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-60
type: feature
ordinal: 64000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Step 1 of 3 (the user, 11 Nov: fix the following, then tune the model, then look for improvements). Following is wrong everywhere, not just in moves or on climbs:
- TASK-53/58/60 measured it. Real riders holding a wheel ride at about CP (1.04 × CP, 0.79–0.82 of the leader's watts) and keep it on an empty W′ (0.83).
- The sim charged 1.34 × CP. There was no draft for followers in moves, the attack power was applied to W3's 1.065-scaled CP instead of the scouted one (about 6.5 % too hard), the jump to the wheel was taken from W′ with no watts, and in normal groups the air was 0.88 of full against a real ~0.78.

Fix the following model as a whole in every situation: moves, groups of any size, flats, climbs, descents, the wheel position, chasing back on, and the jump. Measure each part on real streams (training races only) and validate it against real data:
- the cost of following by position, grade, speed and group size
- holding the wheel by W′ left
- the power ratio of follower to leader
- the W′ balance through a race

This step is NOT gated on the 2,785. It is right when it matches real following. Work on branch following-model; don't deploy or merge to sim-w1-default until TASK-65 passes. Report the 2,785, the block rows and the comebacks for information only, as the starting point for TASK-65.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every part of following measured on real streams (training races) and built into the engine on branch following-model: draft by position, grade and group size, the jump, chasing on, and attack power on the right CP
- [ ] #2 Sim vs real following curves match within noise: cost by situation, holding the wheel by W′ left, follower/leader power, W′ through the race
- [ ] #3 The 2,785, the block rows, the comebacks, top splits and Innsbruckring reported for information; doc-6 section
<!-- AC:END -->

---
id: TASK-48
title: 'The win chance''s calibration per checkpoint: the start too cautious'
status: In Progress
assignee: []
created_date: '2026-11-10 12:50'
labels:
  - race-planner
  - sim
dependencies: []
type: feature
ordinal: 48000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-41/42: the sim's win chance at the start is too close to 50 %. Its calibration slope on the 1,081 current-epoch races is 1.24 (1 = right), sharpness 0.204 against W1's 0.242. By 1.5 km out it is calibrated. Rescale the shipped chance per checkpoint (e.g. logit × k(progress), k ≈ 1.2 at the start → 1 at the line, possibly together with the vELO weight), fitted on training races only (sim runs on races not in the 2,785 held set). It must apply where the replay page and live starts show the win chance, not just in the bench.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Calibration slope and intercept per checkpoint measured on training races, today's W3 (c952e71 or later)
- [ ] #2 A rescaling fitted on training races only, in the shipped win chance (replay page, live), no switch
- [ ] #3 Gated on the 2,785 held races (TASK-46 rule) by checkpoint and type, courseBench, 307 bench; lands only if it wins; doc-6 written up
<!-- AC:END -->

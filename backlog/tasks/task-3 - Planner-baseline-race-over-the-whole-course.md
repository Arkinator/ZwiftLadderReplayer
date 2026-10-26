---
id: TASK-3
title: 'Planner: baseline race over the whole course'
status: To Do
assignee: []
created_date: '2026-10-26 07:07'
labels:
  - race-planner
milestone: m-0
dependencies:
  - TASK-1
references:
  - src/kernel/scout/forecast.ts
documentation:
  - backlog/docs/race-planner/doc-1 - Race-Planner-overview.md
priority: high
ordinal: 3000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Steady pace for the whole race, sprint at the end. Places, points (11 − place), win/draw/loss. Must broadly agree with forecast() and real results on the route.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Per rider place distribution and expected points; team points and W/D/L
- [ ] #2 Sprint resolved from 5–15 s power, W′ left and noise
- [ ] #3 Compared with forecast() on a real fixture; differences explained
<!-- AC:END -->

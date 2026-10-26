---
id: TASK-5
title: 'Planner: plans, moves and paired runs'
status: To Do
assignee: []
created_date: '2026-10-26 07:07'
labels:
  - race-planner
milestone: m-0
dependencies:
  - TASK-4
references:
  - backlog/docs/race-planner/design/Main.dc.html
  - backlog/docs/race-planner/design/Compare.dc.html
documentation:
  - backlog/docs/race-planner/doc-1 - Race-Planner-overview.md
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plan = list of moves: Attack (riders, start km or before climb, W/kg or % threshold, steady/ramp, seconds or to the top), Team orders (protect / cover / chase X / sit in / free), Sprint (lead-out, sprinter, launch distance). Paired runs vs baseline on the same form draw. Event log feeding: groups after the move, group timeline per km, why it fails (where + cause), rivals' reactions, W′ at the top and at the finish, cost. Verdict rule.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 All three move types simulated
- [ ] #2 Aggregates for every panel in Main.dc.html
- [ ] #3 Verdict WORTH IT / NO PLAN rule defined and tested
<!-- AC:END -->

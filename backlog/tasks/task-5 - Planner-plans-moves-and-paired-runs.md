---
id: TASK-5
title: 'Planner: plans, moves and paired runs'
status: Done
assignee: []
created_date: '2026-10-26 07:07'
updated_date: '2026-10-26 14:06'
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
- [x] #1 All three move types simulated
- [x] #2 Aggregates for every panel in Main.dc.html
- [x] #3 Verdict WORTH IT / NO PLAN rule defined and tested
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
racing.ts: one race (baseline or plan) with recorder (crossing times at 100 checkpoints, key point times and W′, W′ at the sprint, followers, where W′ ran out, chase/sit seconds); plan and baseline share each run's draw (own seed per run). plan.ts: Move (attack / orders / sprint), compile, runPlan (paired), baseRuns (reuse baseline while editing), PlanResult aggregates for every panel in Main.dc.html (headline, groups after the move, sticks, why it fails, rivals' reactions, rider rows with places/points/W′/paid, group timeline plan and baseline), verdictOf (worth / marginal / dont). Tests: test/plan-moves.test.ts. Speed: 1000 plan runs 2.7 s with baseline cached, 4.8 s paired.
<!-- SECTION:NOTES:END -->

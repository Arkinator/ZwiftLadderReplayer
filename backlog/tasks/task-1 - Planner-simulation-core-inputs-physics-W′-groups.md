---
id: TASK-1
title: 'Planner: simulation core (inputs, physics, W′, groups)'
status: Done
assignee: []
created_date: '2026-10-26 07:07'
updated_date: '2026-10-26 07:14'
labels:
  - race-planner
milestone: m-0
dependencies: []
references:
  - src/kernel/model/wbal.ts
  - src/kernel/scout/course.ts
  - src/kernel/model/lineup.ts
  - src/kernel/scout/bests.ts
  - src/kernel/scout/forecast.ts
documentation:
  - backlog/docs/race-planner/doc-1 - Race-Planner-overview.md
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Pure TS engine in src/kernel/plan/, no UI, no AI yet. Rider model from LineupRider bests (CP/W′ via fitCriticalPower, sprint power from 5/15 s, weight), NO DATA fallback, course re-sampled from RaceCourse. 1 Hz step: power→speed (gravity, Crr, aero, draft), Skiba W′, groups that split and merge. Seeded random.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Rider model built from LineupRider: CP, W′, sprint W, weight; riders with no bests get a category fallback flagged noData
- [x] #2 Course grade lookup by metre from RaceCourse, with laps
- [x] #3 Step function: speed from power on a grade; draft saving inside a group; W′ drains above CP, refills below; at 0 W′ capped at CP
- [x] #4 Groups split when a rider can't hold the pace, merge within ~2 s
- [x] #5 Seeded and deterministic: same seed, same result
- [x] #6 Tests: equal riders stay together; on a climb at full effort the stronger W/kg rider gaps the weaker one; a solo rider is slower than a group on the flat
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
src/kernel/plan/: random.ts (mulberry32 moved from forecast.ts, gaussian), rider.ts (simRider from LineupRider bests, category fallback noData, onTheDay form), course.ts (grade every 25 m), engine.ts (groups, pace by the fastest member, drop when the pace costs more than hold/capacity, Skiba W′, merge within 5 m or when passed). Validated on replay1/replay3: CdA75 0.265, DRAFT 0.12 (test/plan-replay.test.ts). Speed ~28M rider-steps/s in Node: 1,000 paired 44 km races ≈ 4 s, to optimise in TASK-6. No pursuit yet: riders behind at the same pace never close a gap; that needs the AI (TASK-4) or a hard-test chase rule (TASK-2).
<!-- SECTION:NOTES:END -->

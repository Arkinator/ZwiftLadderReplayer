---
id: TASK-3
title: 'Planner: baseline race over the whole course'
status: Done
assignee: []
created_date: '2026-10-26 07:07'
updated_date: '2026-10-26 11:28'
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
- [x] #1 Per rider place distribution and expected points; team points and W/D/L
- [x] #2 Sprint resolved from 5–15 s power, W′ left and noise
- [x] #3 Compared with forecast() on a real fixture; differences explained
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Baseline in src/kernel/plan/baseline.ts: everyone at PACE (0.97) of CP on the flat, ×(1 + 10·grade) within 0.5–1.8 (extra above CP scaled by W′ left), groups off the climbs ride at the members' average power/CdA; sprint launched 150–350 m out at the 15 s power ±5 %, no wheel held, W′ left caps it. 300 runs ≈ 0.5 s. CdA now scales with height too (Du Bois, as Zwift): replays show short light riders with ~8 % less drag than weight alone gives.

Validation (test/plan-baseline.test.ts, Innsbruckring gist e92c29, riders as before the race): real 23–32, baseline 24.3–30.7 (away win 96 %), vELO 23.7–31.3. Right two riders on top. Rank ρ 0.27 vs vELO 0.53: Close raced at 86 % of his CP, Budenaers 9 % under his Zwift estimate; light riders (Lamers, Innerd) placed too low. With in-race power on 5 replays: rank ρ 0.73, but gaps 2–3× too wide (real riders ride in groups more, and pace by grade harder than modelled). Planner shows the baseline above the hard test, with vELO places for comparison.
<!-- SECTION:NOTES:END -->

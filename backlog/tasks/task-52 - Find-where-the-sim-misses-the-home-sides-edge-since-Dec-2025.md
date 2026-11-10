---
id: TASK-52
title: Find where the sim misses the home side's edge since Dec 2025
status: To Do
assignee: []
created_date: '2026-11-10 17:40'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-48
type: task
ordinal: 52000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-48 found the calibration intercept flips with the epoch: −0.03 to −0.08 before Dec 2025, +0.05 to +0.13 since, in both training and held races — home teams win about 10 points more than the sim says. The user's position: the home advantage should be explained entirely by the sim's model (riders, route, tactics), not by an intercept. This ticket is the diagnosis: where does the sim fail for the home side?

Candidate causes to test, each against real replays: route choice (home picks the route — does the home edge grow with route fit: climbs, finish type, length vs each side's power profile?); rider data (home riders' bests/CP stale or understated — e.g. home riders race more on their own route, ZwiftPower bests vs race power by side); lineup (late changes, who actually starts vs who the sim gets); rule or scoring change around Dec 2025 (Ladder rules, points, draw handling); pacing/tactics (home side rides the route better: where in the race does the home side gain on the sim — selections, climbs, finale?); selection bias in the sample (which races got crawled/replayed since Dec 2025).

Use the 3,200 training races (tmp/t48) for exploration; check on the 2,785 held races. Output: the residual by side broken down by epoch, route, course type, checkpoint, rider-data age and lineup, and a ranked list of causes with the evidence. No sim change in this ticket — the fix becomes its own ticket.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Home residual (real − sim win chance) measured by epoch, course type, checkpoint and route; the Dec 2025 change dated precisely
- [ ] #2 Each candidate cause tested against real replays with a number: route choice/fit, rider data by side, lineup, rules, pacing by segment, sample bias
- [ ] #3 Ranked causes with evidence written up in doc-6, and a proposed fix ticket
<!-- AC:END -->

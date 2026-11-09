---
id: TASK-36
title: >-
  Step 0: ZwiftPower bests everywhere (replay win chance, bench, yardsticks), W3
  re-baselined
status: Done
assignee: []
created_date: '2026-11-09 14:50'
updated_date: '2026-11-09 19:15'
labels:
  - sim
  - W3
dependencies: []
documentation:
  - backlog/docs/race-planner/doc-6 - Climb-selections.md
modified_files:
  - src/kernel/plan/live.ts
  - src/features/replay/Judge.tsx
  - src/features/replay/Replay.tsx
  - test/plan-live.test.ts
  - scripts/zp-histories.ts
  - scripts/shuffle-riders.ts
  - scripts/sim-yardstick.ts
  - scripts/group-yardstick.ts
  - scripts/attack-replay.ts
  - scripts/winchance-bench.py
  - backlog/docs/race-planner/doc-6 - Climb-selections.md
  - backlog/docs/race-planner/doc-3 - Win-chance-bench.md
priority: high
type: feature
ordinal: 36000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-6 "Step 0": every sim rider's bests came from their ladder races only. ZwiftPower histories fill them (99.8 % of rider-starts get a 1-min best). simOfRace takes each rider's ZwiftPower races (the replay's Judge panel passes the ones it fetched); the bench scripts read them from ZP_DIRS. W3 re-baselined on the win-chance bench and the group yardstick with ZP bests, its vELO weight refitted.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 simOfRace takes an optional map of ZwiftPower races; the replay's win chance uses them; works without
- [x] #2 sim-yardstick, group-yardstick and attack-replay read ZP_DIRS
- [x] #3 Bench: W3 with ZP bests (w3z) and the sim alone (w3z-all), held + train, against W3 as shipped
- [x] #4 vELO weight refitted on w3z-all; default only if it beats W3 as shipped (paired CI)
- [x] #5 Group yardstick with ZP bests
- [x] #6 Results in doc-6 and the final summary
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
ZwiftPower bests everywhere, W3 re-baselined (doc-6 "Step 0: done").

- simOfRace(race, zp?) passes each rider's ZwiftPower races to withBests (before the race day only). The replay's Judge panel uses the histories the page has read and rides again when they arrive; without them it is as before. Unit test in test/plan-live.test.ts.
- sim-yardstick, group-yardstick and attack-replay read ZP_DIRS (scripts/zp-histories.ts) and shuffle each race's riders with a per-race seed (scripts/shuffle-riders.ts; the shared files list riders in finishing order). The shuffle exposed a bench bug: sim-yardstick found checkpoints on the first rider's stream only (5 held / 45 training races lost them when shuffled); fixed. W3 itself doesn't copy the order (0.1211 unshuffled v 0.1222 shuffled, -0.0011 [-0.0032, +0.0009]).

Win-chance bench, 307 held races, riders shuffled, mean Brier v W3 as shipped (0.1222):
- W3 + ZwiftPower bests (w3zx): 0.1200, -0.0022 [-0.0050, +0.0004]
- + refitted vELO weight (w3zvx): 0.1208, -0.0014 [-0.0041, +0.0013]
- sim alone: 0.1309 -> 0.1253 with ZP, -0.0056 [-0.0100, -0.0014]; training races -0.0060 [-0.0078, -0.0044]
- Refitted weight 0.49/0.24/0.12/0.05/0.02/0.02 (was 0.61/0.36/0.20/0.08/0.02/0.02) is worse on held than the shipped weight with ZP bests (+0.0009 [-0.0004, +0.0020]), so W3_VELO_WEIGHT stays unchanged.

Group yardstick (2,458 training races, shuffled): line groups +0.27 -> +0.32 too few, mid-race bias -0.35 -> -0.31, front share bias -0.039 -> -0.046, regroup error 0.081 -> 0.082: the shape barely moves.
<!-- SECTION:FINAL_SUMMARY:END -->

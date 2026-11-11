---
id: TASK-65
title: Retune the whole model to the fixed following
status: Done
assignee: []
created_date: '2026-11-11 15:00'
updated_date: '2026-11-11 21:00'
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
- [x] #1 All stale parameters retuned jointly on training races on the fixed following (common random numbers, noise floor, second fold)
- [x] #2 Yardsticks vs real after the retune (block, top splits, comebacks, late climbs, intensity, moves); temperature refit
- [x] #3 Gated on the 2,785 (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, third sample, Innsbruckring; merged and deployed if it passes; doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- The harness: TASK-63's two training folds (1,400 + 1,400; none of the 2,785, the 307 or TASK-52's third sample), 100 + 70 runs, seed 1. Every variant rides the same draws.
- The noise floor:
  - Four seeds of the same build: sd 0.0009 of the mean Brier. Seed against seed reads "significant" because a seed's draws are shared by every race.
  - Under common random numbers: a null change (pace × 1.001) −0.00004 [−0.0003, +0.0002]; a one-parameter change ±0.0003–0.0009.
- Physical yardsticks, about 2 min a set, on 700 training races against real:
  - the front block and the move table (TASK-49);
  - late-climb losses (TASK-54);
  - top splits and comebacks (TASK-57/59);
  - the holders' cost and W′ through the race (TASK-64);
  - drops and intensity by class (TASK-37/38).
- The pace table: per-cell realised power ÷ CP is real (1.009 overall), so PACE_37 stays. The W′ gap is the smooth power's (chasers' surging), not the pace's.
- The drop intercepts fitted to the real drop table (P0) made the yardsticks better but the training Brier +0.0015 * (temperature refitted too). More selection costs the Brier in every form.
- The search ran 32 + 24 + 18 + 5 variants plus combinations, then fold B (paths in doc-6, scratch t65/search.log).
- Only letGo moved: 3 → 1.5. Brier fold A +0.0002, fold B −0.0003; block 1 km out 4.46 → 4.04 (real 3.21); holders 1.10 → 1.04 × CP (real 1.04); move RMSE 0.075 → 0.060.
- Harder attacks and a lower CP scale were rejected on TASK-64's measured attack and holder costs.
- Temperature (TASK-56), on the 3,200 training races: 1.2 / 1.2 / 1.16 / 1 / 1 (5-fold CV tie).
- Gate on the 2,785 against t57/big/SU:
  - as shown: −0.0010 *, crit +0.0020 [−0.00004, +0.0040];
  - as counted: −0.0007, crit +0.0023 *.
- Landed as R5 in options.ts; the tuning plumbing removed. 357 tests pass; tsc passes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The whole model was retuned jointly on training races to TASK-64's following (doc-6 "TASK-65"), with common random numbers, a measured noise floor and a second fold. The training win Brier is flat around today's values; only more selection moves it, and that makes it worse: matching the real drop table costs +0.0015 *. Only letGo moved (3 → 1.5). It ties on the Brier and makes the physics more real: the front block 1 km out 4.46 → 4.04 (real 3.21), per-rider Brier −0.007 *, the move table 0.075 → 0.060, comebacks 0.29 → 0.35 (real 0.36), and the holders at the real 1.04 × CP. The pace table was checked and is still right (realised power ÷ CP 1.009 of real). The temperature was refitted to 1.2 / 1.2 / 1.16 (TASK-56). On the 2,785 against sim-w1-default: 0.1158 → 0.1148 (−0.0010 *); courseBench −0.0013 *; third sample −0.0016; the 307 +0.0003. Crits are worse everywhere: +0.0020 on the 2,785 (n.s. as shown, * as counted and on the old temperature) and +0.0039 * on the 307. It landed under TASK-46's rule, and crits are the open gap. Merged into sim-w1-default and deployed.
<!-- SECTION:FINAL_SUMMARY:END -->

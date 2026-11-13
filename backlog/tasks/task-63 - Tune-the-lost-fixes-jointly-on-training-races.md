---
id: TASK-63
title: Tune the lost fixes jointly on training races
status: Done
assignee: []
created_date: '2026-11-11 11:30'
updated_date: '2026-11-13 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-65
  - TASK-59
type: feature
ordinal: 63000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user's view: combinations of the fixes will often improve quality a lot, and the parameters need more love.

So far each fix's parameters were fitted alone, to a physical yardstick (intensity, drops, comebacks, move table). None was tuned for the forecast, and none together with the others. The stacks we tried used those stand-alone values. TASK-59's four layers together scored +0.0017 *.

The fixes, with their patches:
- TASK-51's A: short-climb intensity calibration and drop intercept (tmp/t51, t57 rebased)
- TASK-53/58: the followers' draft, letGo and the let-go fit (tmp/t58/code.patch)
- TASK-54/59: moveTiming shares and the W′ launch chance (tmp/t54, t59)
- TASK-59: the surge over the top (chance, power, length) and the sit-up by km left (tmp/t59/code.patch, variants.sh)
- TASK-57's landed SIT_UP values (chance 0.3, ease 0.85, 10 s)

Put all of them in one worktree behind parameters. Tune them jointly on training races:
- Use common random numbers: the same seeds across variants, so small differences show.
- Screen on fewer runs, with a search over a small number of parameters (e.g. coordinate search or CMA-ES).
- The objective is the mean win Brier on training races, with the physical yardsticks as soft constraints (front-block membership, top splits per race, comebacks, late-climb losses).
- Use a second training fold to check for overfitting.

Then gate the best one to three combinations once on the 2,785 under TASK-46's rule. If TASK-60 lands meanwhile, rebase onto it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 All lost fixes in one parameterised build. The training-race harness uses common random numbers, and its noise floor is measured.
- [ ] #2 Joint search on training races, with a second fold for validation; parameter paths and the yardsticks reported.
- [ ] #3 The best combinations gated once on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, the 307 bench and TASK-52's third sample. Lands only if not worse and no type is significantly worse; otherwise the code is removed and written up in doc-6.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Closed without its own run (13 Nov). The fixes it listed were rebuilt or replaced by the selection series (TASK-64 to 72), and TASK-73 retuned them jointly on these training folds: the surface is flat, every parameter moved the Brier by less than the noise except CP and W′ × 1.065. What's left needs mechanisms (TASK-74, 75), not joint tuning.
<!-- SECTION:FINAL_SUMMARY:END -->

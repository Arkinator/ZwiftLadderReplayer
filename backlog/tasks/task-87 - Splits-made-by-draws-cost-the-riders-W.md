---
id: TASK-87
title: "Splits made by draws cost the riders W′"
status: Done
assignee: []
created_date: '2026-11-15 20:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-86
type: feature
ordinal: 87000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-84 and 86 (doc-6, branch task-86-retune): the sim's W′ by race tenth matches real, but who is spent doesn't. Real splits come from efforts that spend the riders; the sim's come from draws (moves' outs, roll-offs, front pairs) that cost nothing. W′ left in the run-in: lone front 0.56–0.58, its chase 0.62–0.66 (real 0.34–0.39 / 0.44–0.50); a late lone leader's lead 1 km out −0.28 s per 250 m (real +0.24); fresh splits caught 1 km on 0.27 (real 0.46); comebacks by gap age 0.31 / 0.49 / 0.60 (real flat 0.43 / 0.42 / 0.41).

Measure on the training folds what a real split costs the riders who make it and those who chase (power, W′ spent in the 30–120 s around it, by kind of split), and make the sim's drawn splits cost the same. Build on task-86-retune (LATE and front pairs kept there as foundation fixes).

A foundation step: don't gate it alone or deploy it (TASK-90).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real splits' cost to the riders measured on the training folds, by kind
- [x] #2 Built on task-86-retune; W′ in the run-in, fresh splits caught, comebacks by gap age and late lone leaders against real
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On branch `task-87-wcost` (from `task-86-retune` 95457e0); doc-6 "TASK-87". Not gated, merged or deployed (TASK-90).

- **Measured** (training folds, `lc` 250 m marks, `sc1.py`): every split of a 2 s chain by kind (move, roll-off, front pair, listed
  climb, tail), P/CP and W′ of those who made it and those left, ≈ 90 s each way. Real moves: made it spend 0.27 of W′, the left 0.05
  riding 0.90 / 0.94 / 0.92 × CP; real outs 0.89 × CP over the first 10 s, 1.01 after, a quarter back within 30 s. The sim's left rode
  their own pace and spent nothing. Real roll-offs and pairs come out of chains riding 0.91–0.94 × CP (rollers spend 0.13, mostly
  before); climbs: both sides spend about two thirds of real's in the sim.
- **Found:** the sim's W′ yardsticks compared the engine's balance (CP and W′ × 1.065, floored at 0) with real Skiba W′ on the scouted
  CP and W′ (unfloored). Read the same way (`wr`), the sim's lone fronts are real's (0.46 / 0.46 second half); what is left is the
  chase (0.57–0.59 against 0.44–0.50) and the run-in lone leader by 0.05–0.08.
- **Built:** OUT_FIGHT (a move's outs ride at least CP from 10 s after the launch to its end, and are in again once back in a group;
  MOVE_DROP's shift recalibrated to the real share out 30 s on). The move's split is real's: left 0.91 / 0.95 / 0.92 × CP spending 0.07,
  outs out 0.78 / 0.68 / 0.60 at 30 s / 1 / 2 min (real 0.76 / 0.69 / 0.61), apart 1 km on 0.48 (real 0.49), the block 1 km out 3.17
  (real 3.21, head 3.32), per-rider Brier 0.1989 → 0.1958; fresh flat splits caught 0.28 → 0.34 (real 0.46); comebacks by gap age
  0.33 / 0.43 / 0.56 (real 0.43 / 0.42 / 0.41); late lone leader 1 km out −0.25 s per 250 m (real +0.24).
- **Removed:** the roll-off's and pair's cost (rollers' jump, the left's floor, rates rescaled): short of real on its targets and worse
  on both folds alone (+0.0003 / +0.0003).
- **Forecast** (100 + 70 runs, CRN, against the head): A +0.0003 [−0.0006, +0.0012], B +0.0003 [−0.0005, +0.0011]; against
  sim-w1-default +0.0002 / +0.0006. Kept as a foundation fix (fit to real on both folds), judged after TASK-90.
- Tests (`plan-w2`: outs ride harder with OUT_FIGHT) and tsc pass (375 tests).
<!-- SECTION:FINAL_SUMMARY:END -->

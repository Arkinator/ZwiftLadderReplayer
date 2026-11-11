---
id: TASK-58
title: Who lets a move go, from fitness, with the followers' draft
status: Done
assignee: []
created_date: '2026-11-11 01:00'
updated_date: '2026-11-11 03:50'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-53
  - TASK-57
type: feature
ordinal: 58000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-53 measured the followers' draft in real moves (followers 0.82 of the attacker's watts; in the engine's physics their air is 0.70 of the front's) and built it, but crits got worse (+0.0027 * on the 2,785): with the draft, the sim's splits come from who lets a move go, a fixed 0.36 chance per rider, not from who can't follow. Keep the 0.70 draft and letGo 3, and fit who lets a move go on real moves from W′ left, CP against the attacker (and TASK-57's front/chaser state if it landed), instead of the fixed 0.36. Patch in tmp/t53/code.patch; measurement in tmp/t53 (fol.ts, fol.jsonl). Normal groups' draft (real ~0.78 against the engine's 0.88) only if TASK-57 didn't already take it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Who lets a move go fitted on real moves (training races) from fitness and W′ state; the 0.70 draft for followers
- [x] #2 TASK-49 move and block yardsticks (crits shown), TASK-38 rows, Innsbruckring 4 Nov per rider
- [x] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, TASK-52's third sample; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Rebased TASK-53's draft (moveDraft 0.70, attacker at the front's air) onto W3 with SIT_UP, kept letGo 3. Added `followFit` (logit of W′ left, CP ratio, the move's power and length, race share, teammate, front of the race; teammates included) in place of the follow coin. The head bundle reproduces TASK-57's sit-up run bit for bit (28 races), and the final V1 bundle reproduces the V1 gate run.
- Real moves (`fol2.ts`, 8,343 training races, 506,459 rider-moves): the follow reading is 0.257 for opponents and 0.235 for teammates. Riders with the attacker at the move's end: 0.83 for both. Direct fit (5-fold CV by race): log loss 0.5589 → 0.5267, AUC 0.669.
- With letGo 3 the decision barely matters. With the draft, riders who go are with the attacker at the end 0.92 and riders who let it go 0.86 (real 0.83). A fit through the sim's physics (p P1 + (1 − p) P0, damped iterations) only works with a weaker fight (letGo 0 / 1.25).
- Gate on the 2,785. V1 (the draft + the direct fit): −0.0008 \*. The draft alone: −0.0008 \*, crits +0.0016 \*. V1 against the draft alone: +0.00001. V1 fails on mountain / uphill (+0.0011 \*, n 9), courseBench crits (+0.0017 \*) and TASK-49's front block (1 km out 4.42 against real 3.22, per-rider Brier +0.018 \*). V3c (letGo 1.25 + the physics fit): +0.0001, crits +0.0023 \*.
- Not landed. The code is removed (kept as t58/code.patch).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed (doc-6 "TASK-58"). Who goes with a move was fitted on 506k real rider-moves (training races). With the followers' draft at 0.70 and letGo 3, the fit makes no difference to the forecast against the old 0.36 coin (+0.00001 on the 2,785). The fight for the wheel keeps riders on it whatever they decide. The draft itself improves the held mean (−0.0008 \*), but only by keeping the field together. The front block 1 km out grows to 4.42 riders (real 3.22), its membership is forecast much worse (+0.018 \*), and fewer riders come back after tops. Crits get worse (draft alone +0.0016 \*; courseBench +0.0017 \*), and mountain / uphill is \* (n 9). With a weaker fight (letGo 1.25) and the decision fitted through the sim's physics, the moves become the most realistic yet (move table RMSE 0.0524). That version ties overall (+0.0001), but crits are worse (+0.0023 \*). For Innsbruckring, the winner is in the block 1 km out more often (0.08 → 0.18), he ranks 9th instead of 10th, and the home win chance goes from 7.6 % to 9.3 %. The plan is to fix the sim's W′ for followers first: real riders with an empty Skiba W′ keep the wheel (0.83), the sim's lose it (0.33–0.46). After that, retry the draft with the weaker fight and the physics fit.
<!-- SECTION:FINAL_SUMMARY:END -->

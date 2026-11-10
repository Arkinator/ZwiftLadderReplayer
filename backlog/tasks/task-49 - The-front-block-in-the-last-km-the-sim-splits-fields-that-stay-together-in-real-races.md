---
id: TASK-49
title: >-
  The front block in the last km: the sim splits fields that stay together in
  real races
status: Done
assignee: []
created_date: '2026-11-10 12:50'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-47
type: feature
ordinal: 49000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-45: on Innsbruckring 4 Nov the real field reached the Leg Snapper together; in the sim the winner is in the final block in only 9 % of runs (winning block 3 of 10 riders on average), so the 40 s finale term can't act. Across short-finale races the sim's front group at the line is about real size (2.4 vs 2.2), so measure where it differs: a yardstick of front-block membership and size at 1 km out (and at each climb's top), sim vs real, by course type and route, riders shuffled; per rider: P(in the front block) vs real. Then find and fix the mechanism that splits too early.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Yardstick: front-block size and membership at 1 km out, sim vs real, by type/route (held races), with per-rider calibration
- [x] #2 The mechanism behind early splits named
- [x] #3 A fix gated on the yardstick, the 2,785 held races (TASK-46), courseBench per type; Innsbruckring per rider; lands only if it wins; doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Yardstick (scratch `t49/ys/ys49.ts` + `an.py`): the front block (2 s chain from the leader) at every listed climb's foot and top, 10/25/50/75 % and 1 km out, real streams against the sim alone from the start (60 runs), riders shuffled, ZwiftPower bests; sizes on riders with a stream; per rider P(in the block) against real 0/1. 2,785 held races. Before: 1 km out 3.14 against real 3.22 (flat races and no-climb races too small *, hilly too big *), per-rider Brier 0.2018, AUC 0.782, the real winner in the sim's block 0.471. Too many splits on early flats (in → out 0.158 against 0.090), too few on climbs after halfway (0.084 against 0.179).
- Mechanism: moves. Without moves the block 1 km out is 7.2 and flats never split; regroup reach 15 s gives comebacks 2 × real (rejected). Losses from the block per rider-hour (578 training races, `loss.ts`): real 3.6, sim 6.4, 89 % in a move, 2.5 × real on early flats. A real move's group is whole 30 s on in 79 % of moves, the sim's in 46 % (`moves.ts`, 700 training races). Cause: R3's fight is a share of the rider's own pace, 12 % lower on the flat since TASK-37; and every move was TYPICAL's 34 s at 1.36 × CP where real ones spread (sd ln length 0.84, ln power 0.148, ρ −0.40; 34,426 training-race moves).
- Tried (harness on 739281d): letGo 1.5 (move fit best without the spread; harness −0.0004 n.s. but block 4.32, Brier worse: fails the yardstick); + drop intercept 0 (mountain +0.0015 *: removed); TYPICAL refitted on 23,030 training rider-races (worse move fit at every letGo: kept TYPICAL); spread + letGo 2 (block 3.25, Brier 0.1967, harness −0.0001); spread + letGo 3, the training fit (block 3.49, Brier 0.1968, AUC 0.796, winner in block 0.536, losses 3.3 / h; harness −0.0002, crit −0.0028 *).
- Landed (spread + letGo 3) on c4cf610 (with TASK-48): the 2,785 0.1185 → 0.1185 (−0.0000 [−0.0006, +0.0006]), crit −0.0026 *, no type worse; courseBench 0.1170 → 0.1170, none worse; 307 bench 0.1208 → 0.1201; TASK-38 rows: levers and selection as before, calibration slopes n.s. lower (all 0.70 → 0.48), finale 0.52 → 0.80.
- Innsbruckring 4 Nov: ranks unchanged (the winner 10th), home 9.1 % → 7.4 %; the field holds together longer early (lap 1 foot 6.7 → 8.2 of 10), but the winner is in the block 1 km out in 8 % of runs (was 10 %). Across its 91 held races the sim's block is real in size (3.02 against 2.70).
- Code: options.ts `attackSpread`, `ATTACK_SPREAD`, `R4`, W3; racing.ts `naturalAttack` draws each move's length and power. Plan moves unchanged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The sim's front block 1 km out was the right size for the wrong reasons. Moves broke their group within seconds: riders letting a move go fought for its wheel as a share of a pace that TASK-37 had lowered 12 %, and every move lasted the same 34 s. So the field split on early flats at 2.5 × the real rate and selected too little on late climbs. Each move's length and power are now drawn from the real spread, and riders hold a move's wheel harder (letGo 3, fitted on training races' moves). Real groups' cohesion through moves and the real loss rate are reproduced. The front block 1 km out is forecast better: per-rider Brier 0.2018 → 0.1968, AUC 0.782 → 0.796, the real winner in the block 0.47 → 0.54. The block is now 0.3 rider too big. The 2,785 held races tie (0.1185), with crits better (−0.0026 *) and no type worse; courseBench ties and the 307 bench goes 0.1208 → 0.1201. The Innsbruckring race is not fixed: its winner, a weak-CP rider, still loses the wheel of stronger riders' moves and on the Leg Snapper. The next step is followers drafting the attacker. Details are in doc-6 "TASK-49".
<!-- SECTION:FINAL_SUMMARY:END -->

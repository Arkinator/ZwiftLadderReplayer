---
id: TASK-72
title: "Late moves select by ability"
status: Done
assignee: []
created_date: '2026-11-12 20:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-71
type: feature
ordinal: 72000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-54 and TASK-59 lost away from the finale too (+0.0011 * each), through moves whose drops don't follow ability. TASK-68 replaced moves' drops on listed climbs with the climb's own draw. Do the same for moves elsewhere (flats, the final kilometres, rollers): who can't hold a move is picked by the drop model at the move's need, not by the fight rule. Then re-try real move timing (TASK-54's moveTiming, TASK-59's layers) on this base. Measure who is dropped by moves (AUC by feature), move rate and timing, and the holders' cost (real 1.04 × CP; the branch 1.10, retuned 1.14).

Foundation step on branch `task-68-selection`, measured against real data on TASK-63's training folds (A/B) only. Not gated alone (fix-foundations-first): it stays on the branch if it moves the sim towards real, and the whole branch is retuned and gated once in TASK-73.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Moves' drops measured real vs the branch off listed climbs
- [x] #2 Moves select by ability on the branch; real move timing re-tried; holders' cost against real
- [x] #3 Tests and tsc pass; doc-6 'TASK-72'
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Built on branch `task-68-selection` (4128490, on the merge 9beebea of sim-w1-default); not merged, not deployed, not gated (TASK-73). doc-6 "TASK-72".

**Measured** (`fm`: every move from a launch group of 3+ to 1 km out, every rider of the group 30 s / 2 min on, real streams and sim runs through one reading; folds A / B): off the listed climbs the branch's moves dropped too many (out 30 s on 0.183 / 0.200 before / from halfway, real 0.130 / 0.143) and the wrong riders (by place in the group 0.54, real 0.72–0.74; by ability 0.60–0.62, real 0.62–0.66); real outs are the back of the group and the weaker for the move's length, hardly those with less W′, and stay out (0.12 → 0.13 two minutes on). Real outs on climbs ride below their block's kept riders (log power ÷ CP −0.22 / −0.115 / −0.054 by climb length) and are only a little weaker; real riders ride harder the nearer another group (0.72–0.82 × CP a minute behind, 0.88–0.94 within 15 s), the branch flat.

**Built:** a move's own draw picks who can't hold it (`w2.ts` MOVE_DROP / w2MoveOff, random-intercept logistic, one shock per move; fold B: ranks at 0.78, none 75 % / everyone 7.5 % against 77 / 7.8 %), everyone else glued, the picks may regroup once it's over (`Intent.move`); reaction refitted (LAG_S, REACT_S 6 → 12; holders 1.06 × CP / 0.80 of the attacker, real 1.04 / 0.76); MOVE_SHIFT −0.6 / −1.2 / −1.5 (outs by phase 0.138 / 0.165 / 0.153 against 0.139 / 0.161 / 0.166). Blocks strung out 2 s at a foot drawn as one (chainFrom). Racing near another group (`racing.ts` NEAR, grades under 2 %: the near cells' error 0.037 → 0.011, fold B 0.012). The climbs' dropped riders at the block's pace eased (OUT_EASE −0.21 / 0.09) and dropped by the climb's length (DROP_AT 2.66, e 1): the climbs' error against real 25.3 → 17.0 (fold B 36.8 → 26.8), gap share at ¼ 0.17 → 0.12 (real 0.11), alone at a 3+ min top 0.67 → 0.46 (0.39). Moves timed by the training shares, each part at its own length (PART_LEN, TYPICAL_67): moves per tenth now flat as real (were front-loaded), forecast-neutral (+0.0001 / −0.0002); TASK-59's launch chance (T2) less real, not built.

**Forecast (diagnostics, against TASK-71's head):** win Brier fold A −0.0004 [−0.0018, +0.0011], fold B −0.0016 [−0.0030, −0.0003] \* (as counted −0.0004 / −0.0015 \*); last km +0.0010 / −0.0020, rest −0.0011 / −0.0014. TASK-71's loss in the riders' order from the start recovered (place Spearman last km −0.001 / +0.003, rest +0.013 \* / +0.002; fold B 25 % −0.0034 where TASK-71 lost +0.0044); front at the line from the start 2.51 → 2.50 (real 2.43) last km, 3.45 → 3.39 (2.67) rest.

**Partial / still off:** move outs stay out more than real (0.74 against 0.60 two minutes on; marked as on their legs they stayed out 0.85 and the forecast was 0.001–0.002 worse); short moves drop too few, place ranks 0.63; comebacks from 5–15 s too many (0.20 against 0.135), back on the flat 0.079 (0.111); the block 1 km out 3.70 (real 3.21; TASK-71 3.56), at the last climb's foot on last-km races 4.0 (6.0); long climbs' dropped lose 35 s (29.5); W′ at climb feet low (6.6 % under 0.1, real 4.5 %); moves on listed climbs drop 0.10 / 0.15 (real 0.20 / 0.25); 9.7 moves per race-run (10.6). For TASK-73: attackPower / attackPerKm with MOVE_SHIFT, REGROUP_5 and SIT_UP, the win temperature. Tests and tsc pass.
<!-- SECTION:FINAL_SUMMARY:END -->

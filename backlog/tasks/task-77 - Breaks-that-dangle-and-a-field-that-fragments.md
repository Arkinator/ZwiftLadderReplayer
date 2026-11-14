---
id: TASK-77
title: "Breaks that dangle, and a field that fragments"
status: Done
assignee: []
created_date: '2026-11-14 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-76
type: feature
ordinal: 77000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-75 and 76 (doc-6) left the shape of the late race off:
- Real lone leaders dangle 3–4 s ahead and are caught within 1 km (0.24–0.38). The sim's go 9–12 s clear and stay away.
- Lone leaders at 1 km marks: 0.26 in the sim, real 0.33.
- The sim has too few groups of six or more in the last third; the field behind the front is in more pieces than real.
- Riding off the front on the flat (real 0.31 per race) was removed in TASK-75 as worse on the forecast when built alone.

Measure on the training folds (TASK-63, never the held races, the 307 bench or the third sample) how a lone leader's gap evolves once clear, how the chase behind rides (one group or pieces, its pace against the leader's), and when riders go off the front as a group decision. Build it on a branch from sim-w1-default: a lone attacker eases once clear, the chain behind rides as one group, and riding off the front becomes a group decision. Check TASK-72's yardsticks against real.

A foundation step: don't gate it alone or deploy it (TASK-79).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real lone leaders' gaps, the chase behind and going off the front measured on the training folds
- [x] #2 Built on a branch; lone leaders, their gaps and catches, and group counts in the last third against real
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On branch `task-77-breaks` (not gated, not merged; TASK-79 retunes and gates). Doc-6 "TASK-77".

Measured on TASK-63's training folds (`lc`, new `br1.py` / `br2.py`): real lone leaders after a move ride 1.28 × CP over the split, then 1.00 / 0.97 / 0.95 × CP, the chain behind 0.86–0.83 and one group (0.68 of the riders behind); from 2–5 s their lead grows 1.6 s a km, caught 0.48 within 1 km. Real flat roll-offs (0.032 per front-chain km) are the chain easing (0.84 → 0.76 × CP) with its head staying on at 0.95.

The sim's breaks flew because the attacker rode the whole move once alone (+5 s a km), and its field fragmented because a move's picks splintered into riders alone every second (38 drop events per race-run for 9 picks). Built: picks ride on as one group once only they are left; a lone attacker 3 s clear rides the rest of the move at ≤ 0.95 × CP (EASE). Field in the last third 0.49 → 0.43 chains per rider (real 0.41), block of 6+ 0.23 → 0.28 (0.31), chase at the split 0.57 → 0.71 of those behind (0.68), the move's picks still out 2 min on 0.71 → 0.63 (0.62); lone leaders at 1 km marks stay too few (0.24, real 0.33); the block 1 km out overshoots (3.16 → 3.51, real 3.21).

Forecast against sim-w1-default: fold A −0.0007 [−0.0019, +0.0006], fold B −0.0007 [−0.0020, +0.0007]; the order within the front from the start +0.05 \*. Riding off the front as a group decision (ROLL) put roll-offs at the real rate but lost (+0.0002 / +0.0001, the order within the front −0.02 to −0.03 \*): removed.
<!-- SECTION:FINAL_SUMMARY:END -->

---
id: TASK-71
title: "Comebacks after drops on the new selection"
status: Done
assignee: []
created_date: '2026-11-12 20:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-70
type: feature
ordinal: 71000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On TASK-68's base, dropped riders get back to the block too often: 0.51 of them are back 1 km out, against a real 0.41. Re-measure comebacks (TASK-57's yardstick, tmp/t57/cu) on the branch: by gap at the top, the terrain after, the group's size and W′, and whether the front sits up (TASK-57's SIT_UP). Fix the chase so comebacks match real by gap and terrain.

Foundation step on branch `task-68-selection`, measured against real data on TASK-63's training folds (A/B) only. Not gated alone (fix-foundations-first): it stays on the branch if it moves the sim towards real, and the whole branch is retuned and gated once in TASK-73.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Comebacks real vs the branch by gap, terrain, group and W′
- [x] #2 The chase fixed on the branch; comebacks within the folds' noise of real
- [x] #3 Tests and tsc pass; doc-6 'TASK-71'
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Built on branch `task-68-selection` (f958131, on the merge 2373dc1 of sim-w1-default); not merged, not deployed, not gated (TASK-73). doc-6 "TASK-71".

**Measured** (TASK-57's cu.ts extended: riders' own places, the gap to the block's last rider every 250 m to 2 km, the chasers' chain, the sit-up draw, the regroup's flags; folds A / B, every rider's stream): the branch brought riders back half again as often as real races, after tops and on the flat (2–5 s behind, back 1 km on: after a top 0.58 / 0.57 against 0.42 / 0.40; at 1 km marks 0.50 / 0.50 against 0.38 / 0.38; 5–15 s too). Every terrain, every W′; real comebacks are flat in W′. The excess was in riders who lost the wheel on their legs (the regroup closing on them: 2–5 s at 1 km marks 0.54 against 0.43 for splits from a move); without any regroup the sim's own catching gives real rates at 1 km marks, but the block falls apart on the flat (moves stay away).

**Built:** riders who lose the wheel on their legs (couldn't pay the pace, or dropped on a climb) don't regroup by themselves (`engine.ts` Race.legs, cleared when their group catches one; `racing.ts` paceOf); the regroup is for riders who let a move go; the sit-up's chase still brings the dropped back over a top, its reach refitted to the gap to the last rider (SIT_UP reachS 10 → 6); REGROUP_5's reach refitted under the change stays 5 s. Tests and tsc pass (the regroup test now holds a rider dropped on their legs out; Race.legs set and cleared).

**Against real (A / B):** after a top 2–5 s back 0.34 / 0.40 / 0.43 at 500 m / 1 km / 2 km (real 0.37 / 0.42 / 0.44), 5–10 s 0.05 / 0.10 / 0.19 (0.05 / 0.12 / 0.21); 1 km marks 2–5 s 0.36 / 0.40 / 0.42 (0.35 / 0.38 / 0.39); fold B alike; times to catch real (60 / 70 s against 58–62 / 71–74). Into the block foot → top 0.151 / 0.074 / 0.046 → 0.130 / 0.058 / 0.034 (real 0.124 / 0.046 / 0.028); block 1 km out 4.11 → 3.56 (3.21), per rider 0.2079 → 0.1994; block share at tops from 50 % within 0.01–0.03 of real (was +0.04–0.09). Away from real: leaving the block on the flat 0.181 → 0.205 (0.165), and on last-km races the last climb's foot holds 3.9 riders (head 4.6, real 6.0), its out share 0.27 → 0.23 (0.32): riders who crack following a move (six a race-run) stay out. Still off: 1 km marks 5–15 s at 2 km 0.24 against 0.19; lone chasers 0.09 against 0.17, chasing groups 0.36 against 0.27. Holders' cost and W′ unchanged; long climbs unchanged (dropped lose 36 s against 27–30, alone 0.67 against 0.39).

**Forecast (diagnostics):** win Brier fold A +0.0003 [−0.0005, +0.0012], fold B +0.0008 [−0.0000, +0.0016] (last km +0.0005 / +0.0014); place Spearman from the start −0.010 \* / −0.008 \* on last-km races, later checkpoints within ±0.001; front at the line from the start 2.80 → 2.51 (real 2.43) on last-km races, 3.92 → 3.45 (2.67) on the rest.

**Tried, not built:** the regroup's reach alone (trades the flat against the comebacks), not marking riders who crack behind a move's attacker (flat 0.186 but comebacks 0.43 at 1 km marks), dropped riders riding together (alone 0.54, gap 34 s, but outs fall: from halfway 3+ min 0.31 against 0.43, drawn kept 0.49), a front defending against a group behind (did not move the lone fronts' power).

**For TASK-72:** moves crack about six followers a race on the flat who now stay out (the block before the finale too small); lone fronts ahead of a group ride 0.91 × CP against a real 0.97, lone chasers 0.85 against 0.91 (the intensity of a rider near another group); the draw's picks too strong (drawn kept 0.63 on climbs under a minute, dropped riders at tops with W′ 0.32 against 0.20).
<!-- SECTION:FINAL_SUMMARY:END -->

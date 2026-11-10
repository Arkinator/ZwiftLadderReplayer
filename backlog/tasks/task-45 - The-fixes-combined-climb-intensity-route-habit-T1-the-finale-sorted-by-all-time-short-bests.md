---
id: TASK-45
title: >-
  The fixes combined: climb intensity + route habit + T1 + the finale sorted by
  all-time short bests
status: Done
assignee: []
created_date: '2026-11-10 08:26'
labels:
  - race-planner
  - sim
dependencies: []
type: feature
ordinal: 45000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Each fix was scored alone, against a sim that had other bugs at the time (glue, miscalibrated pace, free wheel-holding at W′ 0), and dropped one by one. Re-combine them on today's W3 (0de141a: calibrated pace, drops by required power, W′ debt on 3 min+ climbs) and score them as a factorial.

Parts:
A. Climb intensity from the levers' table (duration × grade × dominance × finale; TASK-35/44), with the drop intercept for <3 min re-set on training races so drops stay real (as TASK-42 did for 3 min+).
B. The route's habit per climb (levers.json `route`).
C. T1: at the line only riders dropped on a finale climb stay split; the rest sprint by the model.
D. Short-climb finales sorted by all-time short bests: on an uphill finish (or a decisive finale climb under ~90 s) riders go all out, often a PB, when the race was relaxed until then. The order should follow their all-time 30–60 s bests (e.g. 40 s), not their 90-day bests capped by W′. Check first on real races: rank correlation of the finale order with all-time vs 90-day 30 s / 40 s / 60 s bests, and the sim.

Worked example: Innsbruckring 4 Nov. On the Leg Snapper the real riders did 1.5–1.7 × CP on laps 1–2 (sim 1.13–1.33) and 2.0–2.4 × CP at the finish (sim 1.5–1.85); the winner did 7.7 W/kg for 42 s with a 90-day 1-min best of 5.7.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 D's premise measured on real uphill finishes: all-time vs 90-day short bests vs the sim, rank correlation with the finale order
- [x] #2 All 15 combinations of A–D (or a justified subset) scored on the 2,785 held races (the deciding gate), with courseBench per type, TASK-38's yardstick rows and Innsbruckring 4 Nov per rider
- [x] #3 The best combination lands if it beats 0de141a on the 2,785 with no course type significantly worse; losing parts are removed, not switched off; doc-6 written up
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- C (T1) landed meanwhile in b256eff (TASK-46). A, B and D were scored on top of it, against b256eff, in one scratch worktree (t45/combo/wt).
- D's premise (5,255 crawled races with the last climb topping out in the last 1.5 km; front group at its foot; bests from races strictly before race day): the finale order follows the **90-day** 40 s best better than the all-time one (uphill finishes ≤ 90 s: 0.403 against 0.357, Δ −0.046 [−0.078, −0.015]; held 0.347 against 0.294; the sim 0.166). It also holds in races ridden easy until the climb. 30/40 s beat 60 s; there is no 40 s point in the data (log-interpolated from 30 and 60 s).
- A: L1 intensity on climbs under 3 min (TASK-44's calibration), with the drop intercept +0.5 for them, set on 1,374 training decisive climbs (share dropped 0.181 against real 0.179).
- Screening (the sim alone, 2,785 held, 200 runs) and the full harness (2,785, 300 + 200 runs, shuffled, ZwiftPower bests): see doc-6 "TASK-45".
- D in place of the sprint score: worse (+0.0013 *); all-time worse still. D on top of the score at half the Plackett–Luce β (2.72 uphill / 1.78 within 1.5 km): 0.1189 → 0.1188 (−0.0001 [−0.0004, +0.0002]), no type significantly worse; courseBench 0.1174 → 0.1172; 307 bench 0.1210 → 0.1211.
- A: +0.0003, rolling significantly worse (+0.0009 *). B: +0.0000. Their combinations with D were no better than D alone. A and B were removed.
- Innsbruckring: unchanged (home 10.5 → 10.7 %, rank corr −0.43 → −0.42). The winner is in the sim's winning sprint block in only 9 % of runs: the sim splits the field before the finale, which the real race didn't.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Combined the dropped climb fixes on W3 (b256eff, T1 in). **Landed: D as "a short finale climb adds the 90-day 40 s best to the sprint score"** (w2.ts `shortFinale`, `SHORT_FINALE`; in `w2Finish`). It applies when the last climb tops out in the last 1.5 km and takes the field's median rider 90 s or less. β is 2.72 per ln(W/kg) on an uphill finish and 1.78 otherwise. On the 2,785 held races it ties (0.1189 → 0.1188), with no course type significantly worse, and the sim alone orders the finale's front group better (uphill finishes 0.162 → 0.202). The user's version, all-time bests, measured worse than 90-day bests on real races and worse in the sim. A (realistic short-climb intensity) and B (route habit) didn't improve the forecast (A significantly worse on rolling courses), so they were removed. Write-up: doc-6 "TASK-45".
<!-- SECTION:FINAL_SUMMARY:END -->


---
id: TASK-33
title: >-
  Effort habit: what each rider pays in a group against the sim's physics, from
  earlier races
status: Done
assignee: []
created_date: '2026-11-06 13:43'
updated_date: '2026-11-06 14:55'
labels:
  - sim
dependencies: []
ordinal: 33000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Real groups are never even: inside a group, the weaker riders by CP/kg ride +3.6 % above the group's effort (%CP), the stronger −3.1 %, and a rider's effort against their group repeats from race to race (habit from the last 10 races predicts the next one at R² 0.29; carry-over 0.56 with 3–4 races, 0.75 with 8–10). A better CP doesn't remove it for riders with power data (carry-over still 0.54–0.62). Drag, power-curve shape and wind share don't explain it either.

Digest: per race, the rider's power in groups of 3+ on the flat against the power the sim's physics says their speed costs them there (aeroShare for the group's size), relative to the race's riders. Sim: a switch (off) that multiplies what each rider pays to ride in a group by their offset, shrunk to 0 by a few races' worth.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Digest carries the race's effort offset
- [x] #2 Switch effortHabit in options.ts, off by default; the engine charges riders in a group by it
- [x] #3 Test for the offset and the charge
- [x] #4 Yardsticks with and without: start-of-race win chance (Brier), groups (line, late splits), attack cost
- [x] #5 Verdict written in doc-5
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Digest carries effortOffset (plan/effort.ts): power in groups of 3+ on the flat over the sim physics' cost, against the race's median; carry-over 0.61–0.87, R² 0.32–0.41 from earlier races. Switch effortHabit {k, solo?} (off): each rider pays the physics' cost × (1 + mean offset shrunk by k = 1.2 races). Sim alone: start Brier −0.0079 [−0.0115, −0.0045] on 2,458 training races, mean −0.0036; held −0.0021 (within noise). With vELO as shipped: no gain (0.1226 vs 0.1228). Groups unchanged (line +0.63, late splits 0.013); attack replay W′ after moves 0.326 vs 0.343 (real 0.423), cost +0.008 vs +0.007. Stays off. The yardsticks take HISTORY (riders' CP/effort from digests, behaviour as is). Verdict in doc-5.


Removed again on 6 Nov (reverted 181761e): the code is gone, the measurements are in doc-5.
<!-- SECTION:FINAL_SUMMARY:END -->

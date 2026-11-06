---
id: TASK-32
title: 'Riders with no power data: CP from their earlier races'' 20-minute power'
status: Done
assignee: []
created_date: '2026-11-06 13:43'
updated_date: '2026-11-06 14:55'
labels:
  - sim
dependencies: []
ordinal: 32000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Riders scouted without power data ('typical': the category's numbers) are off by about ±13 % (5–95 %: −28 … +34 %). Their effort against their group repeats from race to race almost fully (carry-over 0.95), and a CP from their earlier races' typical 20-minute race power removes it (0.07). For riders with power bests the scouted CP is already a fit of their earlier races' bests; nothing to gain there.

Digest: each race's best 20-minute power (10 minutes in a shorter race). Sim: a switch (off) that gives a 'typical' rider with 3+ earlier races the median of those, on the scouted scale (the median ratio of it to scouted CP over riders with bests).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Digest carries the race's 20 (or 10) minute best power
- [x] #2 Switch cpFromRaces in options.ts, off by default; typical riders with 3+ earlier races get the corrected CP
- [x] #3 Test for the correction
- [x] #4 Yardsticks with and without: start-of-race win chance (Brier), groups (line, late splits)
- [x] #5 Verdict written in doc-5
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Digest carries best20W (plan/effort.ts). Switch cpFromRaces (off): a rider with no power data and 3+ earlier races rides on the median of their best 20 minutes × 0.994 (its ratio to the fitted CP of riders with both). No effect on the bench (±0.0000 held and training): of 220 no-data rider-races, only 22 had 3 races with power in the 90 days before. Stays off. Verdict in doc-5 "Who works in a group".


Removed again on 6 Nov (reverted 181761e): the code is gone, the measurements are in doc-5.
<!-- SECTION:FINAL_SUMMARY:END -->

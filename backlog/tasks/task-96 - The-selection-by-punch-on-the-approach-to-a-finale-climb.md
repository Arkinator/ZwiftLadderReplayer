---
id: TASK-96
title: The selection by punch on the approach to a finale climb
status: Done
assignee: []
created_date: '2026-11-19 21:44'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-95
type: feature
ordinal: 96000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Races finishing on or after a short climb: real fields sort by the riders' short bests (all-time ~40 s, PBs expected) on the approach. Measure on the training folds who is in the front on the approach to a finale climb by punch (15 s–1 min bests, W′ left), and make the sim's selection there match.

A foundation step: don't gate it alone or deploy it (TASK-97).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real approach selections measured by punch on the training folds
- [x] #2 Sim against real on finale-climb races: who is in the front, the block 1 km out, the finish order
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On branch `task-94-offback`; doc-6 "TASK-96". Not gated alone (TASK-97).

- Measured: real fronts on last-km races go 3.99 → 3.44 riders from 3 km out to the climb's foot, 0.80 kept, punch (60 s best ÷ CP) +0.18 per sd; the sim's 3.88 → 3.77, 0.87, +0.07.
- Built: APPROACH_96 (racing.ts shedZone): from 2 km before the foot the front surges × (1 + 0.08 · y) and holds the wheel by W′ and punch (3 × ln(60 s ÷ CP) against the group's). 3.78 → 3.45, 0.80 kept, punch +0.21.
- Forecast against TASK-95: +0.0001 / −0.0005 * (fold B's last-km races −0.0014 *).
- Test: plan-behaviour "TASK-96 (approach)".
- **Gated in TASK-97 (21 Nov): not landed** (+0.0009 [−0.0001, +0.0019] on the 2,785, mountain Holm worse; TASK-94 to 96 on the foundations +0.0003). The code is removed from the branch (no switches); doc-6 "TASK-97".
<!-- SECTION:FINAL_SUMMARY:END -->

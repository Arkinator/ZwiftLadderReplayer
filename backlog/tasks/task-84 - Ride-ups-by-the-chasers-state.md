---
id: TASK-84
title: "Ride-ups by the chasers' state"
status: Done
assignee: []
created_date: '2026-11-15 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-83
type: feature
ordinal: 84000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-82's ride-up is a draw by gap age (a group first within 5 s rides up within 30 s at 0.6). Fresh splits are caught within 1 km 0.28 of the time (real 0.46) and 3+ min old 2–5 s gaps come back 0.58 (real 0.41); comebacks by gap age < 1 / 1–3 / 3+ min 0.31 / 0.48 / 0.58 against a flat real 0.43 / 0.42 / 0.41. TASK-81 found real riders who end up apart have 0.15–0.25 less W′ left than the sim's.

Measure on the training folds whether a chasing group rides up by its riders' state (W′ left, power against CP, effort before the split, group size, who is ahead) rather than the gap's age. Replace the drawn ride-up with that, on TASK-83's branch.

A foundation step: don't gate it alone or deploy it (TASK-86).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real ride-ups against the chasers' state measured on the training folds
- [x] #2 Built on TASK-83's branch; fresh splits caught, comebacks by gap age against real
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Measured on TASK-63's training folds (`lc`, every 2–15 s gap at every 250 m mark; doc-6 "TASK-84"): real chasers come back by the gap, the riders ahead and behind, their CP/kg, teammates and rivals up the road and the race share; not by their W′ (−0.08 per sd; the sim +0.40), hardly by the effort before the split, not by the gap's age (0.42 / 0.42 / 0.41), and mostly within 250 m. The sim's riders aren't too fresh overall (W′ by race tenth within 0.03 of real): its riders apart are fresh and its riders far back spent, a selection question, so no W′ foundation fix. The age profile isn't the draw's: fresh gaps are held apart by the move or climb that opened them, old ones close by the paces, and real gaps change 1.5× as much per 250 m.

Built on `task-84-rideup` (from `task-83-late`): REGROUP_84, a ride-up within 5 s decided every 20 s by the chasers' state (racing.ts `rideUp`, options.ts RIDE_UP_84), replacing REGROUP_82's draw on the gap's age. Comebacks by age unchanged (0.29 / 0.46 / 0.57, real 0.42 / 0.42 / 0.41), fresh flat lone fronts caught 0.33 (real 0.46), the block 1 km out 3.30 → 3.26 (real 3.21) and its members better (per rider 0.1993 → 0.1962). Training forecast against TASK-83's head: fold A +0.0002 [−0.0004, +0.0009], fold B −0.0001 [−0.0009, +0.0006]; against sim-w1-default +0.0002 / +0.0002 (ties). Removed: the group's speed surging with its head (lost, flat races +0.0021 * / +0.0028 *) and freeing a move's outs early (no effect). Not gated, merged or deployed (TASK-86).
<!-- SECTION:FINAL_SUMMARY:END -->

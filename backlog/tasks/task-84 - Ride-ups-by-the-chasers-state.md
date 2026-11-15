---
id: TASK-84
title: "Ride-ups by the chasers' state"
status: To Do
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
- [ ] #1 Real ride-ups against the chasers' state measured on the training folds
- [ ] #2 Built on TASK-83's branch; fresh splits caught, comebacks by gap age against real
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

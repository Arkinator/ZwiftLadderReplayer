---
id: TASK-94
title: Riders just off the back hang on and get back on
status: Done
assignee: []
created_date: '2026-11-19 21:44'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-93
type: feature
ordinal: 94000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-90 (doc-6, branch task-90-retune, not landed): riders who lose a group almost never get back on. Real: 1.23 riders shed off the back per race, 35 % back with the group 1 km on, 6.0 group merges per race; the gated build 0.54, 12 %, 4.4. Real shed riders hang 3–4 s back and a third get back on; the sim's drift off at their own pace, so every split lasts, which is likely why the start checkpoint lost.

Measure on the training folds (with TASK-91/92's corrected data) how a rider just off the back rides: the gap they hang at, their power against the group's, how long, who gets back on (W′ left, draft, gradient), and how groups merge; rebuild the sim's riders off the back to match. Build on task-90-retune's foundations (TASK-83's last 5 km, front pairs at 0.1 per km, TASK-87's fight to get back on, TASK-88's attacks by group size, the refitted temperature) rebased on TASK-93's result.

A foundation step: don't gate it alone or deploy it (TASK-97).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real riders off the back measured on the training folds: the hang, power, who gets back on, merges
- [x] #2 Sim against real: shed per race, back on 1 km on, merges per race, the hang's gap
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On branch `task-94-offback` (from sim-w1-default f926a82 with task-90-retune's foundations rebased); doc-6 "TASK-94". Not gated alone (TASK-97).

- Measured (training folds, new parser, `lc` 250 m marks): real riders 2–5 s behind a chain hold their gap (median change 0 per 250 m) and 0.28–0.45 are back 1 km on, whatever W′ they have; real sheds without a move hang 2.8 → 4.8 s and 0.32 / 0.28 are back 1 km on. The sim's sheds were no drop at all: groups already apart drifting off (2.7 → 6.0 s, back 0.11).
- Built: HANG_94 (racing.ts paceOf): a group of 1–3 within 6 s of the group ahead (off the listed climbs, not riding up, no move under way ahead) rides that group's speed × (1 + 0.03 · y); sheds back 0.11 → 0.22, merges 4.3 → 5.0 (real 5.4).
- Forecast against the head (both folds, CRN, the ladder's points): +0.0001 / +0.0000.
- Test: plan-behaviour "TASK-94 (hang)".
- **Gated in TASK-97 (21 Nov): not landed** (+0.0009 [−0.0001, +0.0019] on the 2,785, mountain Holm worse; TASK-94 to 96 on the foundations +0.0003). The code is removed from the branch (no switches); doc-6 "TASK-97".
<!-- SECTION:FINAL_SUMMARY:END -->

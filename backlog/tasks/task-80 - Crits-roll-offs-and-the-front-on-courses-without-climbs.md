---
id: TASK-80
title: "Crits: roll-offs and the front on courses without climbs"
status: Done
assignee: []
created_date: '2026-11-14 18:00'
updated_date: '2026-11-14 19:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-79
type: feature
ordinal: 80000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-79's gate (doc-6 "TASK-79"): crits +0.0018 on the 2,785 held races (p 0.055, Holm needs 0.01), +0.0045 * on courseBench (worse after Holm, reported only); crit/uphill +0.0051 (10 races). Crits have no listed climbs, so the roll-offs (MOVERS.roll, ×1.5 in TASK-79) and EASE act there all race.

Measure on the training folds, split by course type: real lone leaders, roll-offs per km of front chain, breaks caught, the front at the line and moves per race-run (TASK-77's br1.py / br2.py, TASK-75's lc). Compare with the sim's. Build what differs, a roll-off rate by course type being the first candidate, on a branch from sim-w1-default.

A foundation step: don't gate it alone or deploy it (TASK-82).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real and sim lone leaders, roll-offs, catches and the front at the line read by course type on the training folds
- [x] #2 Built on a branch; crits' yardsticks against real
- [x] #3 Yardsticks and the training forecast (both folds, CRN; crits split out) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On branch task-80-crits, not gated (doc-6 "TASK-80"; TASK-82 retunes and gates). Read by course type on TASK-63's training folds (A 232 crits, B 216): crits' solo roll-offs are at the real rate already (sim 0.041 per km of flat front chain, real 0.037; by size 0.074 / 0.038 / 0.024 against 0.078 / 0.040 / 0.019); the other types roll off 1.5 × too often (0.045 against 0.030). A lower crit rate is refuted; a rate by type loses on the forecast either way (spliced from TASK-79's runs: off-crit × 1 +0.0002 on both folds, crits × 2 ±0). What the sim lacks everywhere is small groups off the front (real 0.018–0.022 per km, sim 0.003); crits' real fronts also stay together more (block of 6+ last third 0.42 / 0.35, sim 0.30) and their breaks dangle (2–5 s leads +0.8 / +1.8 s a km, sim +3.9 / +3.6: TASK-81's chase).

Built: SimCourse.crit (courseBench's crit rule in simCourse) and MOVERS.roll.crit (perKm 0.185 / 0.094 / 0.094, small 0.35, third 0.3): on a crit the front lets 2–3 riders go together as well as riders alone, at the real rates (sim crits now solo 0.036, 2–3 riders 0.021; real 0.037 / 0.022); front at the line on crits 3.49 → 3.37 (real 3.22 / 2.91). Training forecast against the head (CRN): fold A −0.0001 [−0.0002, +0.0000], crits −0.0005 [−0.0013, +0.0003]; fold B −0.0002 [−0.0003, −0.0001] *, crits −0.0011 [−0.0019, −0.0004] *; off the crits ±0. Removed: a chain easing behind its roll-off (E1/E2: +0.0001 / +0.0002 on both folds), small groups on every type (fold B off-crit +0.0004 *). 370 tests and tsc pass.
<!-- SECTION:FINAL_SUMMARY:END -->

---
id: TASK-77
title: "Breaks that dangle, and a field that fragments"
status: To Do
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
- [ ] #1 Real lone leaders' gaps, the chase behind and going off the front measured on the training folds
- [ ] #2 Built on a branch; lone leaders, their gaps and catches, and group counts in the last third against real
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

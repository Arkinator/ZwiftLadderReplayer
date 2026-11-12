---
id: TASK-72
title: "Late moves select by ability"
status: To Do
assignee: []
created_date: '2026-11-12 20:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-71
type: feature
ordinal: 72000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-54 and TASK-59 lost away from the finale too (+0.0011 * each), through moves whose drops don't follow ability. TASK-68 replaced moves' drops on listed climbs with the climb's own draw. Do the same for moves elsewhere (flats, the final kilometres, rollers): who can't hold a move is picked by the drop model at the move's need, not by the fight rule. Then re-try real move timing (TASK-54's moveTiming, TASK-59's layers) on this base. Measure who is dropped by moves (AUC by feature), move rate and timing, and the holders' cost (real 1.04 × CP; the branch 1.10, retuned 1.14).

Foundation step on branch `task-68-selection`, measured against real data on TASK-63's training folds (A/B) only. Not gated alone (fix-foundations-first): it stays on the branch if it moves the sim towards real, and the whole branch is retuned and gated once in TASK-73.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Moves' drops measured real vs the branch off listed climbs
- [ ] #2 Moves select by ability on the branch; real move timing re-tried; holders' cost against real
- [ ] #3 Tests and tsc pass; doc-6 'TASK-72'
<!-- AC:END -->

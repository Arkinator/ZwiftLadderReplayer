---
id: TASK-58
title: Who lets a move go, from fitness, with the followers' draft
status: To Do
assignee: []
created_date: '2026-11-11 01:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-53
  - TASK-57
type: feature
ordinal: 58000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-53 measured the followers' draft in real moves (followers 0.82 of the attacker's watts; in the engine's physics their air is 0.70 of the front's) and built it, but crits got worse (+0.0027 * on the 2,785): with the draft, the sim's splits come from who lets a move go, a fixed 0.36 chance per rider, not from who can't follow. Keep the 0.70 draft and letGo 3, and fit who lets a move go on real moves from W′ left, CP against the attacker (and TASK-57's front/chaser state if it landed), instead of the fixed 0.36. Patch in tmp/t53/code.patch; measurement in tmp/t53 (fol.ts, fol.jsonl). Normal groups' draft (real ~0.78 against the engine's 0.88) only if TASK-57 didn't already take it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Who lets a move go fitted on real moves (training races) from fitness and W′ state; the 0.70 draft for followers
- [ ] #2 TASK-49 move and block yardsticks (crits shown), TASK-38 rows, Innsbruckring 4 Nov per rider
- [ ] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, TASK-52's third sample; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

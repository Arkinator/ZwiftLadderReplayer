---
id: TASK-26
title: >-
  Sim: what the riders' own attacks cost and win, real against sim (doc-5 step
  4)
status: In Progress
assignee: []
created_date: '2026-11-04 17:07'
labels:
  - sim
  - W3
  - planner
dependencies:
  - TASK-25
documentation:
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
type: task
ordinal: 26000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Step 4 of doc-5. If the sim's attackers pay more for their attacks than real ones, a plan that silences the team's own attacks gets free points (doc-4 hole 2, still true for the plan's attackers, sprinter and riders under orders).

For the real first moves of attack-replay, compare real and sim:
- the attacker's W′ left two minutes after the attack (real: from the power stream with the scouted CP and W′; sim: the run);
- the attacker's place at the line, real and sim with the move, each against the sim ridden from the same second without the move (paired draws): what the attack cost.

If the sim's attacker pays more, reduce the cost (the jump to the wheel `JUMP_S`, W′ recovery) or how often attacks happen (`attackPerKm`). Check: a do-nothing plan gains about 0 on the 8 fixtures; the yardsticks and bench are no worse.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 attack-replay records the attacker's W′ after the attack and place at the line, real, sim with the move and sim without
- [ ] #2 Report by kind of move (duration, intensity, phase), fit races and check races
- [ ] #3 If the sim's attacks cost too much: a fix behind a switch, fitted on training races, checked on check races, both yardsticks and the bench
- [ ] #4 Do-nothing and harmless-attack plans on the 8 fixtures gain about 0; results in doc-5
<!-- AC:END -->

---
id: TASK-25
title: 'Sim R2: rivals'' answer by how long the move has gone on (doc-5 step 3)'
status: In Progress
assignee: []
created_date: '2026-11-04 15:14'
labels:
  - sim
  - W3
  - planner
dependencies:
  - TASK-24
documentation:
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
  - backlog/docs/race-planner/doc-4 - Find-a-plan-and-R1.md
type: task
ordinal: 25000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Step 3 of doc-5, after TASK-24 (regroup).

With regroup on, very hard moves (>180 % of reference power) match real ones. What is still off on attack-replay:
- moves of 45 s or more stick too rarely (+60 s: 45–120 s real 0.13 against sim 0.07; 120 s+ real 0.23 against 0.04–0.06);
- all moves stick a bit too rarely (line: real 0.15 against 0.10–0.12).

R1's letGo (a group fighting for an attacker's wheel at up to 2× its pace) also drains W′ and over-splits the race (TASK-24).

R2 switches:
- `react.fightS`: the fight for the wheel fades with the move's age;
- `regroup.onMoveS`: how fast a group closes on a group with a move under way.

Both are fitted jointly on attack-replay (150 fit races) and the group yardstick (training races), then checked on the 250 check races, the held races and the win-chance bench.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 R2 switches in options.ts with unit tests
- [ ] #2 Joint fit on training races: attack-replay summed Brier and group yardstick reported per setting
- [ ] #3 Checked on the 250 attack-replay check races, held group yardstick and win-chance bench (with its own vELO weight)
- [ ] #4 Ships as the default only if both yardsticks improve and the bench is no worse than W3; results in doc-5
<!-- AC:END -->

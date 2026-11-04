---
id: TASK-25
title: 'Sim R2: rivals'' answer by how long the move has gone on (doc-5 step 3)'
status: Done
assignee: []
created_date: '2026-11-04 15:14'
updated_date: '2026-11-04 16:59'
labels:
  - sim
  - W3
  - planner
dependencies:
  - TASK-24
documentation:
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
  - backlog/docs/race-planner/doc-4 - Find-a-plan-and-R1.md
modified_files:
  - src/kernel/plan/options.ts
  - src/kernel/plan/racing.ts
  - src/features/plan/Search.tsx
  - scripts/attack-replay.ts
  - scripts/winchance-bench.py
  - test/plan-behaviour.test.ts
  - test/plan-moves.test.ts
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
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
- [x] #1 R2 switches in options.ts with unit tests
- [x] #2 Joint fit on training races: attack-replay summed Brier and group yardstick reported per setting
- [x] #3 Checked on the 250 attack-replay check races, held group yardstick and win-chance bench (with its own vELO weight)
- [x] #4 Ships as the default only if both yardsticks improve and the bench is no worse than W3; results in doc-5
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
W3 is now the default with R2 and regroup: `react` {letGo 1, fightS 30} and `regroup` {reachS 20, closeS 60, letMovesGo}. It has its own vELO share, 60 / 36 / 21 / 8 / 2 / 2 %. W3 as first shipped stays available as `W3_R1`.

**Two switches added**
- `react.fightS`: the fight for an attacker's wheel fades with the move's age.
- `regroup.letMovesGo`: no regrouping with a group that has a move under way. Regroup holds the attacker's speed, so it held every move. The first idea, `onMoveS` (slower closing), had no effect for that reason and was replaced.

**Checks on races not fitted on**

| | Before (`W3_R1`) | R2 |
|---|---|---|
| Attack-replay, 250 check races (summed Brier) | 0.195 | 0.171 |
| Long moves clear at +60 s (real 0.22) | 0.06 | 0.15 |
| Hard moves clear at +180 s (real 0.05) | 0.11 | 0.03 |
| Groups, held races: regroup error | 0.132 | 0.070 |
| Groups, held races: groups real − sim | −1.17 | −0.22 |
| Bench mean | 0.1233 | 0.1231 |

- Bench paired against `W3_R1`: −0.0002 [−0.0033, +0.0026]. Level, and level with W2.

**Find a plan on the 8 fixtures:** the best gains are 0 to +9.3 points (before: up to +12.5). The winner is still the early short attack with the team on the wheel.

**Still off**
- Long moves at +180 s (real 0.19, sim 0.07).
- The finale's splits are missing, so the front group is too big late. A fatigue effect is the likely next step.

`attack-replay.ts` now records leads (`realLead`, `simLead` at 2 / 5 / 10 s). Tests: R2's mechanism, and the older tests pinned to the mechanics they test.
<!-- SECTION:FINAL_SUMMARY:END -->

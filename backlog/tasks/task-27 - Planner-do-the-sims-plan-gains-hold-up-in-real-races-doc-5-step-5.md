---
id: TASK-27
title: 'Planner: do the sim''s plan gains hold up in real races? (doc-5 step 5)'
status: Done
assignee: []
created_date: '2026-11-05 10:53'
labels:
  - sim
  - W3
  - planner
dependencies:
  - TASK-26
documentation:
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
type: task
ordinal: 27000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Step 5 of doc-5. For real moves in the training races (attack-replay, a random draw of up to 6 per race), ride the race in the sim from the second the move started, with and without it (paired draws). That gives the sim's predicted gain for the attacker's team: share of the points and win chance. The real outcome against the sim without the move is what the move earned in reality, plus whatever made the rider attack (form on the day).

Calibration: bin moves by predicted gain; does a predicted +x show up as about +x in real races? By move type, as the search recommends them: early (first 15 %) hard attacks with teammates in the group, attacks on climbs, long moves, late moves; underdogs against favourites.

Output: one verdict per move type for the search window ("the sim's gains for moves like this have held up in real races: yes / partly / no").
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 attack-replay records the attacker's team, real and sim with and without the move (points share, win)
- [x] #2 Calibration of predicted against real gain, overall and by move type, race-clustered error bars, on training races
- [x] #3 Verdicts per move type shown in the plan search, with the numbers in doc-5
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
attack-replay records the attacker's team at the line (points share, win), real and sim with and without the move; run on the 2,458 training races (22,706 moves), scored by scripts/realcheck-calib.py with race-clustered ranges and split-half predictions. Moves the sim says gain earned +2.4 win points over the baseline in real races (predicted +1.7): gains hold up; the sim's predicted losses are about twice the real ones. Slope of real on predicted 0.47 [0.17, 0.76] (held races 0.91). By kind: climbs and mid-race held up, long moves and the last quarter partly, the first 15 % untested (the sim predicts almost nothing for real early moves, so the search's big early-attack gains have no real-race backing; real early hard attacks with teammates +0.8 [−2.0, +3.3]). The search window flags each contender's kinds of move with these verdicts (src/kernel/plan/realcheck.ts). Details in doc-5 step 5.
<!-- SECTION:FINAL_SUMMARY:END -->

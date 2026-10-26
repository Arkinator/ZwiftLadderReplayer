---
id: TASK-11
title: 'Planner: hard test, clearer results'
status: Done
assignee: []
created_date: '2026-10-26 10:49'
updated_date: '2026-10-26 10:55'
labels:
  - race-planner
milestone: m-0
dependencies:
  - TASK-2
priority: high
ordinal: 11000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
User feedback on the shipped hard test (TASK-2): the results are hard to read. The bars don't say what they show, 'Top %' reads like a place, W′ left is unexplained, the team averages ('0.9 vs 2.6 … 0.0 vs 1.6') aren't clear, and there is no points split. They want climb times, target watts and an ideal pacing per rider, behind a mouseover so the table stays uncluttered.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Columns in plain words: chance in the front group at the top and 2 km on, climb time, gap to the front group; no bars that repeat the numbers
- [x] #2 Per rider on hover, focus or tap: the watts (and W/kg) it takes to stay in the front group, their ideal solo pacing (steady watts and time to empty W′ at the top), W′ left with why
- [x] #3 Team line in plain words, plus expected points if the race finished 2 km after the top (11 − place)
- [x] #4 A one-line explanation of what the test simulates, above the table
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Table: Front, top / Front, +2 km / Climb / Behind / Pts; bars dropped. Hover, focus or tap a row: watts to hold the front group (steady, in its draft, at its median time), what they paid in it, best pacing alone (steady, empties W′ at the top, 5 s best at most), CP and W′, W′ left with why, points. Both pacings are ridden with the engine from the same speed at the foot, so they agree with the runs. Points: 11 − place at the line 2 km after the top. Innsbruckring replay (gist e92c29) added to the physics check: it passes; its climbs are under the climb finder's threshold and its riders have no profile data, so splits still unvalidated.
<!-- SECTION:NOTES:END -->

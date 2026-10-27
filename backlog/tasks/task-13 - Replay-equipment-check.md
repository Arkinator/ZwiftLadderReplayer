---
id: TASK-13
title: 'Replay: equipment check, every road bike on the same ride'
status: Done
assignee: []
created_date: '2026-10-27 12:00'
labels:
  - replay
dependencies: []
ordinal: 13000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
User request: a window per rider in a replay. The rider enters the frame they rode (with its upgrade stage) and their wheels; every frame and wheelset combination then rides the same race and the window shows the delta. Numbers from Zwift Insider's speed tests (seconds saved per hour, flat and Alpe, per upgrade stage), turned into drag area and weight; the rider's movement stays as raced (same speed, same draft), so the bike changes only the watts it took, and through W′ what was left at the hardest moment and into the sprint.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A Bike button on the rider card opens the equipment window for that rider (any rider can be picked)
- [x] #2 The rider picks frame, upgrade stage and wheels (or don't know); remembered in the browser
- [x] #3 Every road frame and wheelset ranked: watts by terrain (wind, draft, climb, descent), W′ at the hardest moment and into the sprint; frame only / wheels only; others fully upgraded or not
- [x] #4 Zwift Insider data refreshed by scripts/zwiftinsider.mjs, credited in the window
<!-- AC:END -->

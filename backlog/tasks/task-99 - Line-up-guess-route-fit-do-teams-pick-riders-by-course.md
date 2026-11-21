---
id: TASK-99
title: 'Line-up guess: route fit (do teams pick riders by course?)'
status: To Do
assignee: []
created_date: '2026-11-21 16:29'
updated_date: '2026-11-21 16:29'
labels:
  - scouting
  - lineup-guess
dependencies:
  - TASK-98
priority: medium
type: spike
ordinal: 99000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Test whether teams pick their line-up to suit the route, e.g. bringing climbers to hilly routes and punchers to short uphill finishes, using their past line-ups against the course features of the routes they rode. If the effect is real and beats line-up guess v1 in the backtest, add it as a feature. If it doesn't, write the result up and drop it (no switches for losers).

The route mode needs this, because the route we pick could change who they bring.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Measured the effect size, with CI, of course features on whether a rider is picked
- [ ] #2 Lands only if it improves the v1 backtest; otherwise written up and removed
<!-- AC:END -->

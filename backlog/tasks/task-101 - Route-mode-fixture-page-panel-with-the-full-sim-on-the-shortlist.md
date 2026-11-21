---
id: TASK-101
title: 'Route mode: fixture-page panel with the full sim on the shortlist'
status: To Do
assignee: []
created_date: '2026-11-21 16:29'
labels:
  - scouting
  - route-mode
  - ui
dependencies:
  - TASK-100
priority: medium
type: feature
ordinal: 101000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On the fixture page, while no route is set and we're the team that picks, show a "best route" panel. Run the full race sim on the shortlist from TASK-100 against the opponent's line-up samples (TASK-98) and show, per route: expected ladder points, win chance, how far the result could swing across their likely line-ups, and a plain-language reason (which riders gain or lose, and by how many points). Also list the routes to avoid. Rank by how robustly a route wins across their likely line-ups, not only against their single most likely one.

Validation (the routes not raced can't be observed): the route mode is only as good as the sim's accuracy for each course type on held races (from the gates). Also backtest the points forecast on the route actually raced, and check whether teams that rode routes the model favoured for them beat the forecast.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Panel appears on fixture pages with no route set; hidden or replaced once a route is set
- [ ] #2 Expected points, win chance, spread and reasons per route
- [ ] #3 Forecast on the actually raced route backtested on past fixtures
- [ ] #4 Sim runs off the main thread and the page stays responsive
- [ ] #5 Deployed
<!-- AC:END -->

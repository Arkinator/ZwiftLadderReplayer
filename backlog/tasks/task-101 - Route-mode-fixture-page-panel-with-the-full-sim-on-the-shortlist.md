---
id: TASK-101
title: 'Route mode: fixture-page panel with the full sim on the shortlist'
status: Done
assignee: []
created_date: '2026-11-21 16:29'
updated_date: '2026-11-21 21:43'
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
- [x] #1 Panel appears on fixture pages with no route set; hidden or replaced once a route is set
- [x] #2 Expected points, win chance, spread and reasons per route
- [x] #3 Forecast on the actually raced route backtested on past fixtures
- [x] #4 Sim runs off the main thread and the page stays responsive
- [x] #5 Deployed
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Panel (src/features/scout/RoutePanel.tsx, in ScoutView):** on fixture pages with no route (`!routeId && !route`, not a shared report); gone once the page has a route. Needs My team (Setup), else a prompt. Our line-up: riders signed up or ticked on our side, places left to our usual size guessed from our roster; theirs: 8 line-ups from their roster's chances (lineup.ts, per route with TASK-99's course), as big as ours.
- Per route of the screen's top 10: points ours – theirs, win chance (draw ½) and the win chance against their stronger half of line-ups (the rank), spread (SD of our margin over their line-ups), ≈ for routes within 2 SE (paired over line-ups) of the best, and why: riders' points vs an average ladder route (screen) and vs the other shortlisted routes (sim). Routes to avoid: the screen's bottom 5 with our riders who lose most.
- Runs: 400 per route (8 line-ups × 50, common random numbers), and near-equal routes shown as ties.

**Kernel (src/kernel/scout/routePanel.ts):** planPanel (screen → shortlist → sim jobs, ours as home), panelRoutes (aggregate, rank, ties), words. `oursOn` is the hook for TASK-102.

**Workers (src/features/scout/routePanelRun.ts):** a pool of min(8, cores−1) plain sim workers, one job (route × line-up, 50 runs) at a time each; typical behaviour. 4,000 runs in 2.6–4.2 s on a 14-core Mac; the page answered within 6–85 ms throughout. Screen + plan 40–80 ms on the main thread. The route pool now ships in the page (+270 KB).

**Backtest (scripts/route-panel-backtest.ts/.py), raced route, real margin home − away:**
- Size of their line-ups chosen on training fixtures (200): their usual size r 0.48 / Brier 0.235 vs as big as ours r 0.59 / 0.197.
- Held, scored once (400 fixtures Apr–Oct 2026; home as it rode, away guessed): panel r 0.588, RMSE 8.94, sign 73.6 %, Brier 0.174. The sim on the away side as it rode: r 0.658, Brier 0.161 (line-up guess costs Δr −0.070 [−0.123, −0.018]). With vELO (365): panel r 0.612 / Brier 0.167, actual-line-up sim 0.686 / 0.148, forecast.ts 0.660 / 0.159 (panel − vELO r −0.048 [−0.111, +0.011], Brier +0.008 [−0.007, +0.024]).
- Win chance calibrated: said 0.10 / 0.30 / 0.49 / 0.70 / 0.87, won 0.09 / 0.26 / 0.52 / 0.66 / 0.85.
- Home beating the forecast where the screen favoured the raced route for it: corr +0.045 [−0.047, +0.139], no evidence (who picked is unknown).
- The routes not raced can't be checked; per course type the sim's accuracy is the gates' (TASK-100: screen vs sim Spearman 0.56 held).

Handover: J/handover/task-101.md.

Deployed 21 Nov 2026 as build ec05cfb+ (full suite in the main checkout: 406 passed, 12 skipped).
<!-- SECTION:NOTES:END -->

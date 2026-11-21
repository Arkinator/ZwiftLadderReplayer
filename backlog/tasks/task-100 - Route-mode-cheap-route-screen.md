---
id: TASK-100
title: 'Route mode: cheap route screen'
status: Done
assignee: []
created_date: '2026-11-21 16:29'
updated_date: '2026-11-21 22:00'
labels:
  - scouting
  - route-mode
dependencies:
  - TASK-98
priority: medium
type: feature
ordinal: 100000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When we're the team that picks the route, rank every route in the ladder's pool quickly for one fixture: rate both teams' riders (our own expected riders, and the opponent's line-up samples from TASK-98) against each course's features (climbs, short uphill finish where the field sorts by all-time ~40 s bests, flat sprint, length). This is only a screen: the full sim then runs on the top 5–8 routes (next ticket).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Screen ranking checked against the full sim's ranking over many fixtures × routes: rank correlation, and how often the full sim's best route makes the shortlist
- [x] #2 Shortlist size chosen from that check
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Kernel: src/kernel/scout/routeScreen.ts.** Each rider's strength on a course is their traits · (A + B · course features).
- Traits: CP/kg, W′/kg, 15 s/kg, 5 s/CdA, CP/CdA, the 90-day and all-time ~40 s W/kg, vELO.
- Course features: hill and flat as TASK-99's `lineupCourse` reads them, the biggest climb, the last 500 m and 2 km, length.
- Finish order is Plackett–Luce, so expected points are 10 − Σ σ(s_j − s_i), exact for up to 10 riders.
- Our line-up(s) play their lineup.ts samples, drawn per route if wanted. `screenRoutes` ranks the pool in ~16 ms (178 routes × 8 line-ups).
- Weights are fitted by least squares on the full sim's per-rider mean points. Fitting on real results instead agreed less with the sim (Spearman 0.38 vs 0.45, CV) and was dropped.

**Route pool:** the bundled routePool.json (scripts/route-screen-bench.ts MODE=pool).
- It holds the 178 routes (Zwift route id from the result pages) raced 5+ times in the year to 2026-10-28, covering 98 % of that year's 6,336 fixtures.
- Each route has its usual distance and the profile of a replay at that distance.

**Check (scripts/route-screen-bench.ts MODE=sim, scripts/route-screen-fit.py).**
- Setup: per fixture, the home side as it rode against 8 sampled away line-ups. Every pool route is ridden by the full sim (as it ships), 25 runs per line-up = 200 per route, with common random numbers across routes.
- The sim itself is the limit. Our points move only 0.42 SD across routes, and a route's 200-run estimate has an SE of 0.24 pts.
  - The sim's two 100-run halves agree at Spearman 0.36: reliability 0.46, ceiling ≈ 0.62 for anyone's correlation with it.
  - Its argmax among 178 routes is mostly noise. Hence also "near-best": the top k hold a route within one SE of the sim's best.
- Training, 4-fold CV, 84 fixtures × 178 routes:
  - Spearman 0.45 [0.37, 0.53].
  - k=5: hit 0.24, near-best 0.57, points lost to the sim's best 0.23.
  - k=10: hit 0.35 [0.25, 0.45] (random 0.06), near-best 0.69, lost 0.17.
  - k=15: hit 0.48, near-best 0.77, lost 0.13. k=20: 0.50 / 0.80 / 0.11.
  - The screen catches the sim's best better than a 100-run half of the sim catches the other half's (k=10: 0.24 / 0.63).
- Chosen: SHORTLIST_K = 10. Its 0.17 pts lost is below the sim's own per-route noise, and further routes gain little.
- Held, scored once (84 fixtures, line-ups drawn per route with TASK-99's power and course): Spearman 0.56 [0.51, 0.62] (sim reliability 0.56, ceiling 0.73). k=10: hit 0.45 [0.35, 0.56] (random 0.06), near-best 0.76 [0.67, 0.85], lost 0.14 [0.10, 0.18] pts. k=5: hit 0.32, near-best 0.64, lost 0.21. k=15: hit 0.54, near-best 0.83, lost 0.10. A 100-run sim half vs the other half: k=10 hit 0.27, near-best 0.68.

**Raced routes (held fixtures with vELO, 1,284, Apr–Oct 2026), screen vs forecast.ts as it stands, on the real margin:**
- Screen: r 0.687, RMSE 8.00, sign 75.1 %. forecast.ts: r 0.659, RMSE 8.23, sign 74.0 %.
- Δr +0.028 [+0.009, +0.046]; ΔMSE −3.7 [−6.2, −1.2].
- All 3,979 held fixtures since 2024-06: screen r 0.567.

**For TASK-101:** full sim cost ~1.6 s per route per core at 200 runs. Handover: J/handover/task-100.md.
<!-- SECTION:NOTES:END -->

---
id: TASK-99
title: 'Line-up guess: route fit (do teams pick riders by course?)'
status: Done
assignee: []
created_date: '2026-11-21 16:29'
updated_date: '2026-11-21 21:00'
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
- [x] #1 Measured the effect size, with CI, of course features on whether a rider is picked
- [x] #2 Lands only if it improves the v1 backtest; otherwise written up and removed
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Yes, teams pick by course, a little, and it lands. Riders are picked more on hilly courses the stronger their 20-min W/kg and the lighter they are, and riders with a sprint (15 s against 20 min) are picked more on flat courses and crits. Riders' own past share of the team's races on the course type or route shows nothing, and neither does a punch (1 min against 20 min) on uphill finishes.

Data: TASK-98's harness (15,152 fixtures, the same held split: md5 mod 5 = 0, the 307 bench, races-c3; 4,265 held). Each fixture's course comes from courseBench's table (meta.jsonl by event id: 14,578 fixtures; 567 more by route name, the route's median). Course types follow scripts/coursebench.py. Riders' power comes from their profile's ladder races in the year before the fixture day (days strictly before): best W/kg at 15 s, 1 min and 20 min, and median kg (W/(W/kg) at 20 min). 5,553 of the riders have profiles; riders without power get `noPower`. Rider measures are log ratios against the candidates' mean. Course lean: hill = (log(1 + m up per km) − 2.172) / 0.403, and flat-or-crit minus 0.395 (the training fixtures' mean, SD and share).

Effect sizes: weights fitted on all 21,774 training sides, with 95 % CIs that are cluster-robust by fixture. The CIs exclude 0 for:
- hill × 20-min W/kg: +0.459 [+0.323, +0.594]
- hill × log kg: −0.398 [−0.476, −0.319]
- flat × sprint: +0.256 [+0.148, +0.364]

Rejected (CI includes 0):
- uphill finish × punch: −0.23 [−0.54, +0.07]
- course-type affinity (like the time-of-day lift): +0.002 [−0.029, +0.034]
- route affinity: +0.05 [−0.01, +0.12]

In plain terms, between the flattest and the hilliest courses (5th to 95th percentile, 3.3 SD of hill), the odds of a rider 10 % lighter than his team move ×1.14, and the same for one with 10 % more 20-min W/kg. The flat sprint effect is ×1.03 per 10 %.

Power alone, regardless of the course, matters more:
- 20-min W/kg: +1.53 [+1.38, +1.67]
- kg: +0.30
- punch: +0.44
- sprint: +0.12
- no power data: −0.21

These go in as the route terms' controls.

Out-of-time on training fixtures (8,976 fixtures; Δ paired, 95 % bootstrap CI):
- Course-type and route affinity against v1: Brier −0.0000 [−0.0000, +0.0000], hit +0.0003 [−0.0001, +0.0006]. Dropped.
- Route terms on top of v1 + power: Brier −0.0002 [−0.0002, −0.0001], hit +0.0009 [−0.0002, +0.0020], log-lik per side +0.0086 [+0.0068, +0.0105].
- Everything against v1: Brier 0.1322 → 0.1318, Δ −0.0004 [−0.0005, −0.0003]; hit 0.5205 → 0.5221, Δ +0.0017 [+0.0002, +0.0031]; log-lik +0.024 [+0.021, +0.027].

Held, scored once (3,801 fixtures, 7,531 sides; v1 reproduces 0.1285 / 0.5214):
- Brier 0.1285 → 0.1281, Δ −0.0004 [−0.0005, −0.0003]
- top-N hit 0.5214 → 0.5231, Δ +0.0017 [−0.0004, +0.0039]
- half declared: Brier Δ −0.0003 [−0.0004, −0.0002], hit Δ +0.0030 [−0.0003, +0.0062]
- log-lik per side +0.027 [+0.022, +0.032]

The gain is small next to v1's over turnout, and about half of it comes from power alone. Still, the guess now depends on the route, which is what the route mode needs.

API (src/kernel/scout/lineup.ts): LineupQuery has two new optional fields, `power?: Map<id, RiderPower>` (from `riderPower(profile, at)`) and `course?: LineupCourse` (from `lineupCourse(raceCourse)`). Without them the route terms are 0. Without `power`, every known rider takes the no-power weight (−0.21 against the new-rider slots), so the chance of someone new rises a little. Pass power when profiles are at hand, as the fit did. LINEUP_COEF was refitted. Harness: scripts/lineup-backtest.ts with COURSES, PROFILES, BASE (compare against a model rather than turnout, with log-lik) and SE=1 (CIs with FIT=1).
<!-- SECTION:NOTES:END -->


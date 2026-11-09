---
id: TASK-39
title: 'Each race''s own hardness: do riders or teams habitually drive climbs?'
status: Done
assignee: []
created_date: '2026-11-09 21:37'
labels:
  - sim
  - plan
  - analysis
dependencies: []
documentation:
  - backlog/docs/race-planner/doc-6 - Climb-selections.md
priority: high
type: spike
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Doc-6, Strategy step 3. On decisive climbs of 3 min+, how hard this race rides the climb is worth about 0.3 rank correlation (two-stage check). The sim's average pace can't hold it. Course context explains 73 % of a climb's intensity; composition by bests and location add almost nothing; a ±6 % race-to-race spread remains.

Question: is that spread driven by who is in the group? Do some riders or teams drive climbs harder than the course implies, persistently from race to race?
1. Real data only: per rider and per team, the residual intensity of the climbs they rode and whether they were at the front (pace-setting) on them. Their persistence: earlier races predicting later ones, out of sample.
2. If it persists and explains a useful share of the spread: specify a "driver" mechanic for the sim (a team chooses the climb's pace, its drivers pay for it at the front, drops by required power follow). Score its prediction on the two-stage check and the plan yardstick (TASK-38) before building it into the sim. If it doesn't persist, write that up: then the hardness is the day's luck, and only a plan sets it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Per-rider and per-team climb-driving habit measured from real power, with out-of-sample persistence
- [x] #2 Share of the race-to-race intensity spread it explains, by climb length
- [x] #3 Decision written up: driver mechanic specified and pre-scored, or the hardness is the day's luck
- [x] #4 Results in doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- 10 Nov: started. groups.ts extended (scratch t39/groups2.ts): per rider id, side, team id/name, and who sets the pace on each climb (distance ahead of the group's median rider, share of seconds at the front, ties split, never by file order). Crawl on 6 cores: 12,708 races, 60,351 groups (as the climb levers).
- Target: r = log(median power/CP / context table) − the route's habit from earlier days (sd 0.130; held 3 min+ 0.065). Habits online by date (earlier days only), shrunk (pseudo-count 10; 3 and 30 the same): rider hardness on the other riders' power, rider front share, hardness when driving; team hardness on the other team's power, team front share. Team = ladder team id.
- Who leads: one rider leads a median 71 % of the climb, at 1.032 × the group's median power, and is kept 97.5 % (others 86.3 %). Groups with one dominant leader ride no harder (−0.005 vs +0.012); the lead's own power doesn't correlate with r.
- Persistence, split halves by date: riders +0.29 (front share +0.31), teams +0.46; persistent part about 2 % of CP (1.2–1.4 % on 3 min+).
- Out-of-sample R² of r on 11,405 held groups: riders + teams 0.026 (under 1 min 0.025, 1–3 min 0.028, 3 min+ 0.053). Front-weighting ("driver") adds nothing over the plain mean. vELO/CP level and size explain more (0.039; 3 min+ 0.118); habits add 0.016 on top.
- Within a race the hardness carries over: front group on two climbs +0.19 (3 min+ +0.37). A live signal, not pre-race.
- Pre-score, two-stage check, 1,484 held races, same level for all variants: habit − usual −0.000 [−0.002, +0.002] (3 min+ +0.001). The oracle (real intensity) adds nothing either (3 min+ k 1.0: 0.390 vs usual 0.401). The Correction's 0.3 is the level k, not each race's own hardness.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
No driver mechanic. Riders' and teams' climb habits are real and persist (split halves +0.29 riders, +0.46 teams), but they explain 2.6 % of the race-to-race intensity spread out of sample (5.3 % on climbs of 3 min+, partly the group's level rather than a habit), and the rider at the front doesn't make the climb harder. On the two-stage check the habit's prediction scores −0.000 [−0.002, +0.002], and even the real intensity known exactly adds nothing: the Correction's 0.3 rank correlation is the level k shared by all races, not each race's own hardness. For the forecast, the hardness is the day's luck; only a plan sets it, scored on TASK-38's conditional yardstick. Kept for later: the hardness carries over within a race (+0.37 between climbs of 3 min+), a live signal. Analysis only; no sim code changed. Doc-6: "TASK-39" section.
<!-- SECTION:FINAL_SUMMARY:END -->

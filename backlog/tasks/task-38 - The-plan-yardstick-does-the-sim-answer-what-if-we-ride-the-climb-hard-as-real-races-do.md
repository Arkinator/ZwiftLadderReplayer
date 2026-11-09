---
id: TASK-38
title: >-
  The plan yardstick: does the sim answer "what if we ride the climb hard?" as
  real races do
status: Done
assignee: []
created_date: '2026-11-09 21:37'
labels:
  - sim
  - plan
  - yardstick
dependencies: []
documentation:
  - backlog/docs/race-planner/doc-6 - Climb-selections.md
priority: high
type: feature
ordinal: 38000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Doc-6, Strategy step 2. Real races ride the same climb at different intensities (R.G.V.'s Aqueduc: 1.17–1.34 × CP), and on long climbs that moves places. On climbs of 3 min+, a rider 10 % better uphill than their group gains 0.23 places more when the climb is ridden 0.1 × CP harder than its course implies (doc-6 "Climb levers"). That is a natural experiment for the plan move "drive the climb".

1. Real side: each race's decisive climb, how hard it was really ridden against its context (the levers' table, route habit), and the shift in places and team result between hard and easy races, against W3's pre-race expectation, by climb length and by which team is better uphill.
2. Sim side: a harness that restarts the sim at the foot of that climb from the race as it stood (live start, as attack-replay does), forces the intensity really ridden, and measures the sim's shift.
3. Score the sim's shift against the real shift (slope and calibration, by climb length). Run it on W3 as landed (TASK-37) and on W3_Q5 (before) to see what the landing changed.
4. A script in scripts/, documented in doc-6, so every later change to climbs, drops and W′ is scored on it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real hard-vs-easy effect per decisive climb measured, held races, riders shuffled
- [x] #2 Live-start harness forcing the climb's intensity, as a script in scripts/
- [x] #3 Sim shift vs real shift scored for W3 (landed) and W3_Q5, by climb length
- [x] #4 Results and how to run it in doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Real side (`scripts/plan-yardstick.py climbs`, from the climb levers' crawl `lv/groups.jsonl`, `lv/levers.json`, `cd/allzp.jsonl`): the decisive climb = the last ascent of the biggest climb; front group = first group at the foot with 3+ riders with power; I = its median power/CP; context = L1 table x route habit (training races), duration = the route's median front-group time in training races. 10,759 races, 2,000 held.
- Real effect: the place lever on the decisive climb's front group is smaller than doc-6's all-groups −0.23 (all races 3 min+ −0.044 n.s.; 1–3 min −0.063, finale −0.091, under 1 min −0.030; held alone nothing significant). The selection lever is clear on 3 min+: +0.074 [+0.038, +0.104] held, +0.051 all. Team results: no shift.
- Sim hook: `options.ts` `climbPace` (off by default): groups of 2+ ride f × CP on the climb (not eased as W′ falls, so realised follows f) and the drops by required power use f (`needChances` `set`). Unit test in `test/plan-w2.test.ts`. Default behaviour unchanged (same code path when the option is absent).
- Harness `scripts/plan-yardstick.ts`: live start 2 s before the front group's foot, 100 runs paired, the sim alone, riders shuffled, ZwiftPower bests; conditions ctx / real / ctx+0.1 / own. 2,000 held races each for W3 and W3_Q5 (~20 min each on 8 cores).
- Result: the sim's shift is right in direction, too small, on climbs under 3 min; backwards on 3 min+ (places +0.033 at real I, +0.068 for +0.1; selection −0.015 against real +0.074) and in the finale. Mechanism: harder, the sim drops evenly and drains the riders who stay (best fifth W′ at top 0.47 → 0.35) while the weakest lose nothing (dropped, or glued at W′ 0 for free). W3 v W3_Q5 calibration slope +0.58 v +0.22 (paired +0.36 [+0.08, +0.64]).
- Realism: the sim's own pace on short decisive climbs is 1.14 × CP against 1.42 real; long climbs over-drop (0.383 v 0.332).
- Scratch: `tmp/t38` (climbs.jsonl, w3.jsonl, q5.jsonl, score-*.txt, real-final.txt, pair.txt). Doc-6 "TASK-38".
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The plan yardstick exists and runs: `scripts/plan-yardstick.py` (real side and score) and `scripts/plan-yardstick.ts` (live start at the decisive climb's foot with the climb set to the context's, the real, the context + 0.1 intensity or the sim's own), on a minimal tested sim option `climbPace` (off by default). On 2,000 held races: real long decisive climbs sort the front group by climbing when ridden harder (kept +0.074 per 10 % x 0.1 CP); the sim does that in direction on climbs under 3 min but backwards on climbs of 3 min+ and in the finale, where its better climbers pay for the hard pace with W′ and lose places. W3 as landed answers better than W3_Q5 overall (calibration +0.58 against +0.22). A plan's "drive the climb" should not be shown as a number on long climbs until a later ticket fixes the long-climb selection (suspects: the glue that lets an empty rider hold any pace for free, the dropped rider's eased pace, the W′ cost of holding the wheel). Doc-6 "TASK-38" has the tables and how to run it.
<!-- SECTION:FINAL_SUMMARY:END -->

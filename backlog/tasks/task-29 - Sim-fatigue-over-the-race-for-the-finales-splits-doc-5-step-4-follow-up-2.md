---
id: TASK-29
title: 'Sim: fatigue over the race, for the finale''s splits (doc-5 step 4 follow-up 2)'
status: Done
assignee: []
created_date: '2026-11-05 12:39'
labels:
  - sim
  - W3
dependencies:
  - TASK-28
documentation:
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
type: task
ordinal: 29000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The sim's finale has too few splits: pairs of riders splitting between 65 % and 85 % of the race real 0.046 / 0.032, sim 0.028 / 0.013; groups at the line real − sim +0.63 (too few in the sim). Riders fade with the work already done (durability): the more W′ a rider has burnt, the lower their CP late in the race. A switch: CP (and W′'s recovery) falls with the W′ spent so far, fitted on the group yardstick's splits and line groups (training races). Then try TASK-28's paceOnScouted on top, which needed more splits.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Fatigue switch in the engine, off by default, with a test
- [x] #2 Fitted on the group yardstick (training races): late splits and line groups closer to real
- [x] #3 Checked on attack-replay, the bench, and with paceOnScouted; shipped as default only if no yardstick gets worse
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fatigue switch (options.ts `fatigue: {k, floor}`, engine.ts `cpNow`): CP falls with the W′ spent so far; live starts count the real work above CP. Tested (test/fatigue.test.ts). On the group yardstick it fixes the groups at the line (+0.63 → −0.08 with k 0.02; −0.12 with the scouted-CP pace and k 0.04) and adds late splits, but splits the field too much at 40 % and raises the regroup error. Attack-replay gets worse (check races 0.1613 → 0.1624 / 0.1647), the bench mixed with vELO is level, and fatigue 0.02 makes the sim alone worse at the start. No yardstick may get worse, so it stays off. Details in doc-5 step 4, follow-up 2.
<!-- SECTION:FINAL_SUMMARY:END -->

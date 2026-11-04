---
id: TASK-24
title: 'Sim W3: group-structure yardstick, real against sim (doc-5 step 2)'
status: Done
assignee: []
created_date: '2026-11-04 13:44'
updated_date: '2026-11-04 15:41'
labels:
  - sim
  - W3
  - planner
dependencies:
  - TASK-23
documentation:
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
modified_files:
  - scripts/group-yardstick.ts
  - src/kernel/plan/racing.ts
  - src/kernel/plan/options.ts
  - test/plan-behaviour.test.ts
  - scripts/winchance-bench.py
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
type: task
ordinal: 24000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Step 2 of doc-5. Does the sim break races up as real races do? Real against sim, from the start, on held races (any fitting on training races):
- the number of groups at 25 / 50 / 75 / 90 % and at the line;
- the size of the front group;
- the gap from the front group to the next;
- how often a group split by 10 s or more comes back together.

Motivation from TASK-23: W3 alone ranks teams less well at the start (AUC 0.79 against W2's 0.83), and its calibration slope is 0.61. The search's main lever (an underdog's early move) works by reshuffling groups. If the sim's groups are off, fix it in how groups catch each other (MERGE_M, a chasing group's pace) or with a `regroup` switch.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Yardstick script reads real groups from the replays and sim groups from the same races at the same race shares
- [x] #2 Report real against sim for each measure, W2 and W3, on held races
- [x] #3 If the sim is off: a fix behind a switch, fitted on training races, checked on held races and the win-chance bench
- [x] #4 Results in doc-5; a fix ships only if the group yardstick improves and the bench is no worse
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
**The yardstick: `scripts/group-yardstick.ts`.** It reads real and sim groups the same way (2 s at the group's speed) at every 5 % of the race, without the vELO runs. Per mark it reports:
- the number of groups;
- the front group's share of riders;
- the gap from the front group to the next;
- split and regroup rates of rider pairs, 5 % on and at the line;
- regrouping by gap size.

**Findings (training races, W3)**
- The sim breaks up too early: 4.2 groups at halfway against a real 2.5.
- It almost never regroups. Gaps of 5–10 s close 5 % on in 4 % of cases, against a real 24 %.
- It hardly breaks up in the finale.
- The cause is the riders' own attacks together with R1's letGo: the whole group fights for an attacker's wheel, which drains W′, so riders are dropped later and can't come back.

**The switch: `regroup: {reachS, closeS}`, off by default.** A group within reach of the one ahead rides at the speed that closes the gap, as far as its W′ lets it. A unit test is in `test/plan-behaviour.test.ts`.

**Fit and check**
- Fitted jointly with R1. The best setting, E (regroup 20 s / 60 s, letGo 0.3, no bridge), gives:
  - attack-replay 0.177 → 0.159;
  - regroup error 0.122 → 0.066;
  - bench mean 0.1236 → 0.1215 (W2: 0.1224), with a vELO share at the start of 51 %.
- Not shipped. The front group is now too big late and the line has too few groups, and R2 (TASK-25) refits the same parameters. E is TASK-25's starting point.

The R2 switches (`react.fightS`, `regroup.onMoveS`) are in the same commit and off by default.
<!-- SECTION:FINAL_SUMMARY:END -->

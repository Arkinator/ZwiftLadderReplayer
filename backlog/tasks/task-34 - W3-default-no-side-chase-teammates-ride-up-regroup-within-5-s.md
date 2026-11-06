---
id: TASK-34
title: 'W3 default: no side chase, teammates ride up, regroup within 5 s'
status: Done
assignee: []
created_date: '2026-11-06 17:19'
updated_date: '2026-11-06 17:34'
labels:
  - sim
dependencies: []
ordinal: 34000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-5 "Teammate up the road": real groups don't chase harder for having only rivals up the road; W3 does (113 % of CP behind a one-team break, caught 29 % against 8 %). Fitted on real races: react.chase 0, regroup.reachS 5 s with regroup.sitters (riders with only teammates up the road ride up too). Chases, groups at the line, moves and the bench come nearer the real ones (bench with vELO 0.1228 → 0.1207 on the held races). Make it the default, keep the old one as a named option, refit vELO's weight for it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 W3 default has react.chase 0, regroup reachS 5 with sitters; the previous default kept as a named option
- [x] #2 vELO weight refitted on the training races for the new default
- [x] #3 Full yardsticks: bench (held + training), group yardstick (training), attack replay (check races)
- [x] #4 Tests pass; tests pinned to old values updated or pinned
- [x] #5 doc-5 and options.ts comments updated; deployed
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
W3 = W3_CP + R3 (react.chase 0) + REGROUP_5 (reachS 5, sitters), vELO weight refitted (0.61/0.36/0.20/0.08/0.02/0.02); previous default kept as W3_CP. Team reaction level now scales regroup's reach (passive ×0.5, aggressive ×1.5). Bench as shipped on held races: mean Brier 0.1234 → 0.1213 (best Wattson; W2 0.1224), start 0.157 unchanged. Group yardstick (2,458 training races): line +0.63 → +0.27, front bias −0.100 → −0.039, mid-race groups −0.17 → −0.35, regroup error 0.073 → 0.081. Attack replay: W′ 0.343 → 0.401 (real 0.423), cost +0.007 → −0.001, long@60 0.07 → 0.11, clear@180 0.031 → 0.052. Do-nothing plan −0.5 points. Test for R3/REGROUP_5 added. doc-5 updated.
<!-- SECTION:FINAL_SUMMARY:END -->

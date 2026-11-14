---
id: TASK-76
title: "Retune TASK-74 and 75 and gate them once"
status: Done
assignee: []
created_date: '2026-11-13 09:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-75
type: feature
ordinal: 76000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
As TASK-73: retune the branch on TASK-63's training folds (common random numbers) and check the yardsticks against real.

Then gate it once under the revised rule (TASK-62), against sim-w1-default (X5):
- The 2,785 mean over six checkpoints decides.
- A course type vetoes only when it is significantly worse after Holm over the five types.
- Also report the last-km split, the riders' order, courseBench, the 307 bench, the third sample and Innsbruckring (4 Nov).

If it lands, merge it as the new X5 build and deploy. If not, write it up with a better plan.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Retuned on training races; yardsticks against real
- [x] #2 Gated once under the revised rule, with all reports
- [x] #3 Landed: merged and deployed; or written up in doc-6 with a better plan
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Landed (doc-6 "TASK-76"). TASK-74 and 75 retuned on TASK-63's folds (common random numbers): the surface is flat (13 variants on fold A within −0.0006 / +0.0009); the regroup set R10 is the one better on both folds (−0.0001 / −0.0001) and nearer real: SIT_UP q 0.5 → 0.9, REGROUP_74's 5–15 s band 0.2 → 0.15, again 0.25 → 0.4 (comebacks after tops from < 5 s 0.384 → 0.429, real 0.437; TASK-74's comebacks score 9.7 → 7.1, fold B 10.7 → 8.2; the block 1 km out 3.12 → 3.16, real 3.21). More moves (0.09–0.10 per km, TASK-75's advice) split the front further (block 1 km out 2.8–3.0) and didn't hold on fold B; the shifts barely move their targets; CP and W′, the moves' power and the vELO weight stay. Temperature refitted on the 3,200 training races (1.10 / 1.15 / 1.14).

Gate (revised rule, against sim-w1-default = ba8e929, base `t73/gbig/G` verified to reproduce): the 2,785 held races 0.11435 → 0.11428 as shown (−0.00006 [−0.0006, +0.0004]), −0.00001 as counted; no course type worse after Holm (flat p 0.071). Last-km races −0.0012 *, the rest +0.0005; the start +0.0011 * (place Spearman −0.004 *, the order within the front −0.017 *), in-front AUC better from 75 %; the front at the line from the start to real (last-km 2.55 → 2.23, real 2.20). courseBench −0.0002, 307 bench −0.0009, third sample +0.0007 (n.s.); Innsbruckring ranks unchanged. Merged into sim-w1-default as the new X5 build and deployed.

Next: moves drawn by ability and where the race is hard (the start's order), breaks that dangle and fields that stay one bunch, comebacks from the sim's own paces.
<!-- SECTION:FINAL_SUMMARY:END -->

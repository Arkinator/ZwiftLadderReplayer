---
id: TASK-82
title: "Retune TASK-80 and 81, and gate them once"
status: Done
assignee: []
created_date: '2026-11-14 18:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-81
type: task
ordinal: 82000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Retune TASK-80 and 81's branch on the training folds (both folds, CRN), refit the win temperature, then gate once under TASK-62's rule against X5 at 7e51fdf: the 2,785 held races decide; course types veto only after Holm; report finish and type × finish cells, the last-km split, the riders' order and the block 1 km out, courseBench (crits split out), the 307 bench, the third sample and Innsbruckring. Landed: merge into sim-w1-default, pin X5's build in doc-1, deploy. Lost: remove the losing code, write it up and bring a better plan.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Retuned on the training folds, temperature refit
- [x] #2 Gated once; doc-6 section with the full report
- [x] #3 Landed and deployed, or removed and written up
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Landed (doc-6 "TASK-82"). Foundation fix first: R3's chase 0 had put the bare pace in place of pace × NEAR for chasers with only rivals up the road; fixed, NEAR as refitted with it (TASK-81's near3b; on the retuned sim a further step moves no cell more than 0.014). With TASK-81's ride-up for fresh gaps the field came back too often (block 1 km out 3.78, real 3.21; +0.0009 on both folds). Retuned on TASK-63's training folds (CRN): SIT_UP removed (q 0 best), the fresh gap's ride-up (within 5 s, first time) at 0.6 (REGROUP_82), roll-offs × 1.5 (0.165 / 0.084 / 0.084), moves 0.09 per km: block 1 km out 3.34, against B2 −0.0005 (A) / −0.0010 (B), against sim-w1-default −0.0000 / +0.0000. Sprint luck / launch spread and finale DROP_SHIFT move nothing that matters; MOVERS.roll.crit × 0.5–1.5 flat, kept. Temperature refitted 1.26 / 1.24 / 1.19 → 1.15 / 1.19 / 1.15.

Gate (TASK-62's rule, against X5 at 7e51fdf, TASK-79's runs reproduced): the 2,785 held races 0.11385 → 0.11378 as shown (−0.00006 [−0.0008, +0.0007]), 0.11424 → 0.11402 as counted (−0.00022); no course type worse after Holm (crit −0.0012). Last-km races +0.0009, the rest −0.0005 (n.s.). In the front group from the start +0.004 *, order within it −0.023 *. courseBench +0.0002 (crit −0.0010), 307 bench −0.0014, third sample −0.0011 (n.s.). Merged task-80-crits, task-81-chase and task-82-retune into sim-w1-default; deployed. Next: late splits of the front (one rider alone at the line a quarter to a third of the time, real half), the order within bigger fronts, fresh splits and old gaps by the chasers' state.
<!-- SECTION:FINAL_SUMMARY:END -->

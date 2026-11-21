---
id: TASK-97
title: 'Retune TASK-94 to 96, and gate them once'
status: Done
assignee: []
created_date: '2026-11-19 21:44'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-96
type: task
ordinal: 97000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Retune TASK-94 to 96's branch on the training folds (both folds, CRN), refit the win temperature, then gate once under TASK-62's rule against the live sim (X5 at 251183c, or TASK-93's build if it landed): the 2,785 held races decide; course types veto only after Holm; report finish and type × finish cells, the last-km split, the riders' order and the block 1 km out, courseBench (crits split out), the 307 bench, the third sample and Innsbruckring. Landed: merge into sim-w1-default, pin the build in doc-1, deploy. Lost: remove the losing code, write it up and bring a better plan.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Retuned on the training folds, temperature refit
- [x] #2 Gated once; doc-6 section with the full report
- [x] #3 Landed and deployed, or removed and written up
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Gated once against X5 at 257b535 on the ladder's points (21 Nov, on power and awake, 46 min): **not landed**; doc-6 "TASK-97".

- Retune (training folds, CRN): K4 kept (REGROUP_95's again 0.2: the block 1 km out 3.25, real 3.20); temperature 1.20 / 1.15 / 1.10.
- The 2,785 held: +0.0009 [−0.0001, +0.0019] as shown (+0.0008 counted); start +0.0012, 50 % +0.0013, 1.5 km +0.0012 (none \*);
  **mountain +0.0033 \* Holm worse**; uphill finishes +0.0021; last km +0.0005, rest +0.0011.
- Decomposition: task-90-retune's foundations alone against X5 +0.0006 [−0.0001, +0.0013] (uphill finishes +0.0028 \*, hilly Holm
  worse as counted); TASK-94 to 96 on them +0.0003 [−0.0005, +0.0011] (mountain \*).
- courseBench +0.0009 [−0.0006, +0.0024] (crit −0.0014); the 307 −0.0015 [−0.0041, +0.0011] (crit −0.0086 \*); the third sample
  +0.0001 [−0.0021, +0.0022]; Innsbruckring block 1 km out 3.25 → 2.96 (real 8), home win 7.0 % → 8.8 %.
- HANG_94, SHED_95, REGROUP_95, MOVE_SIZE's late exponent, APPROACH_96 and their tests removed from task-94-offback (no switches);
  the temperature back at 1.21 / 1.17 / 1.08. The branch keeps task-90-retune's foundations on 257b535 and the write-up. Nothing
  merged or deployed.
- Next (foundations first): take task-90-retune's pieces apart on the training folds against X5, uphill finishes and the early
  checkpoints split out; rebuild the riders off the back only on a foundation that ties or beats X5.
<!-- SECTION:FINAL_SUMMARY:END -->

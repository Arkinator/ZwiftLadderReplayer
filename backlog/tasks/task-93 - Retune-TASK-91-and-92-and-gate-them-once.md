---
id: TASK-93
title: 'Retune TASK-91 and 92, and gate them once'
status: To Do
assignee: []
created_date: '2026-11-19 21:43'
labels:
  - race-planner
  - sim
  - data
dependencies:
  - TASK-92
type: task
ordinal: 93000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The real line times and positions change (TASK-91, 92): rebuild the digests and real yardsticks they feed, retune on the training folds (both folds, CRN), refit the win temperature, then gate once under TASK-62's rule against X5 at 251183c: the 2,785 held races decide; course types veto only after Holm; report finish and type × finish cells, the last-km split, the riders' order and the block 1 km out, courseBench (crits split out), the 307 bench, the third sample and Innsbruckring. Built on sim-w1-default (X5). Landed: merge, pin X5's successor in doc-1, deploy. Lost: the replay fix still lands for the replay page if it is right on the data (fix-foundations-first); write up what the sim needs instead. Then TASK-94..97 build on the result.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Digests and yardsticks rebuilt; retuned on the training folds, temperature refit
- [ ] #2 Gated once; doc-6 section with the full report
- [ ] #3 Landed and deployed, or the sim side written up (the replay fix deployed either way)
<!-- AC:END -->

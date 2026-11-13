---
id: TASK-76
title: "Retune TASK-74 and 75 and gate them once"
status: To Do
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
- [ ] #1 Retuned on training races; yardsticks against real
- [ ] #2 Gated once under the revised rule, with all reports
- [ ] #3 Landed: merged and deployed; or written up in doc-6 with a better plan
<!-- AC:END -->

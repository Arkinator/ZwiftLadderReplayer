---
id: TASK-87
title: "Splits made by draws cost the riders W′"
status: To Do
assignee: []
created_date: '2026-11-15 20:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-86
type: feature
ordinal: 87000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-84 and 86 (doc-6, branch task-86-retune): the sim's W′ by race tenth matches real, but who is spent doesn't. Real splits come from efforts that spend the riders; the sim's come from draws (moves' outs, roll-offs, front pairs) that cost nothing. W′ left in the run-in: lone front 0.56–0.58, its chase 0.62–0.66 (real 0.34–0.39 / 0.44–0.50); a late lone leader's lead 1 km out −0.28 s per 250 m (real +0.24); fresh splits caught 1 km on 0.27 (real 0.46); comebacks by gap age 0.31 / 0.49 / 0.60 (real flat 0.43 / 0.42 / 0.41).

Measure on the training folds what a real split costs the riders who make it and those who chase (power, W′ spent in the 30–120 s around it, by kind of split), and make the sim's drawn splits cost the same. Build on task-86-retune (LATE and front pairs kept there as foundation fixes).

A foundation step: don't gate it alone or deploy it (TASK-90).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Real splits' cost to the riders measured on the training folds, by kind
- [ ] #2 Built on task-86-retune; W′ in the run-in, fresh splits caught, comebacks by gap age and late lone leaders against real
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

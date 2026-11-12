---
id: TASK-62
title: "Audit the gate: does the 2,785 Brier punish realism?"
status: In Progress
assignee: []
created_date: '2026-11-11 11:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-65
  - TASK-60
  - TASK-61
  - TASK-68
type: task
ordinal: 62000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Due now: TASK-60, TASK-61 and TASK-68 lost as well. TASK-68 is the clearest case. Its rebuilt selection moves the sim's drops towards real (finale drop rates, the block 1 km out 4.38 -> 4.01, its per-rider Brier 0.2166 -> 0.2062), yet the 2,785 gets significantly worse (+0.0023 *: hilly +0.0043 *, uphill finishes +0.0082 *). The question is whether the foundation is still wrong or the gate punishes realism.

Since TASK-50/55, six changes that made the race more realistic have lost on the 2,785 or tied with a check failing:
- TASK-51: short climbs at real intensity
- TASK-53/58: the followers' draft
- TASK-54/59: real move timing
- TASK-59: the surge over the top and the sit-up by km left
- TASK-61: listed climbs ridden by ability
- TASK-68: selection as a group draw, ranked by ability (branch task-68-selection, commit 71894e8; gate runs in tmp/t68)

There are two possibilities. Either the sim has one basic error that every one of these runs into, or the gate (win Brier by checkpoint on the 2,785) rewards errors that cancel out.

Audit the gate itself:
- For each lost change (patches in tmp/t51, t53, t54, t58, t59, t61; TASK-68 on its branch and its gate runs in tmp/t68/gbig), decompose where its Brier loss comes from: which races, which checkpoints, sharper or flatter chances, and which side.
- Check whether the per-rider yardsticks (TASK-49 block membership, TASK-38 rows, TASK-57 comebacks) and the team score agree with the win Brier.
- Test what a "more real" sim would score. A sim fed each race's real splits at a checkpoint is an oracle upper bound. Compare it with the head and with TASK-68, to see whether realism pays at all under this scoring.
- Check the power of the gate: the smallest real effect it can see per type.

Propose a revised gate if warranted, for example a composite with the per-rider yardsticks. No sim change in this ticket.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Brier loss of each lost change decomposed (races, checkpoints, sharpness, side), and per-rider yardsticks vs win Brier compared
- [ ] #2 Oracle check: what real splits at a checkpoint score under the gate vs the head
- [ ] #3 Gate power per type and a recommendation (keep or revise TASK-46's rule) written up in doc-6
<!-- AC:END -->

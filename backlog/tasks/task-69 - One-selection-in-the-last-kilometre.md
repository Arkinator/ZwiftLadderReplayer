---
id: TASK-69
title: "One selection in the last kilometre"
status: To Do
assignee: []
created_date: '2026-11-12 20:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-68
  - TASK-62
type: feature
ordinal: 69000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-62 found that the realistic changes lose on races whose last listed climb tops out inside the last km (TASK-68 +0.0065 * there, +0.0002 elsewhere). TASK-50's learned sprint order was fitted on real groups 1 km out against their real line order, so it already holds the finale climb's selection. T1 then lets the sim's own drops on that climb keep their gaps on top of it, so the selection is counted twice.

Make the last kilometre select once. Two candidates, measured against each other:
- **A:** within the sprint's reach, the learned order decides alone. No drop draw on climbs topping out after 1 km out and no T1 there; dropped riders rejoin the block's order.
- **B:** refit TASK-50's sprint model on groups at the foot of the finale climb, so the draw decides only what the labels don't.

Measure on folds A/B, last-km races first: the riders' order at the line (place Spearman, in the front group AUC, the order within it), the win Brier as a diagnostic, and the finale yardsticks. The head's draw on finale climbs took back 0.0011 * on fold A (TASK-62's T62_FIN_HEAD, tmp/t62/code-68f.patch).

Foundation step on branch `task-68-selection`, measured against real data on TASK-63's training folds (A/B) only. Not gated alone (fix-foundations-first): it stays on the branch if it moves the sim towards real, and the whole branch is retuned and gated once in TASK-73.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The double count measured on last-km training races, A and B compared
- [ ] #2 The better one built on the branch, no switches; the riders' order at the line against real
- [ ] #3 Tests and tsc pass; doc-6 'TASK-69'
<!-- AC:END -->

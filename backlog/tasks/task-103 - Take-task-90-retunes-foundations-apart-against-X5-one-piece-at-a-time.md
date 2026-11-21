---
id: TASK-103
title: 'Take task-90-retune''s foundations apart against X5, one piece at a time'
status: To Do
assignee: []
created_date: '2026-11-21 18:46'
labels:
  - sim
  - foundations
dependencies: []
priority: medium
type: task
ordinal: 103000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-97's gate: the full build was +0.0009 [−0.0001, +0.0019] on the 2,785 held races. Most of that came from task-90-retune's foundations alone, +0.0006, with uphill finishes clearly worse at +0.0028 [+0.0010, +0.0047]. TASK-94..96 on top added only +0.0003. The foundations are on branch task-94-offback (3dbb6af).

Plan:
- Measure each piece separately against X5 (257b535) on the training folds, with common random numbers. Report uphill finishes and the early checkpoints separately. The pieces:
  - TASK-83: LATE and front pairs
  - TASK-87: OUT_FIGHT
  - TASK-88: MOVE_SIZE
  - TASK-89: LATE.lk
- The run-in pieces are the likeliest cause of the uphill-finish cost.
- Keep only the pieces that tie or beat X5. Remove the rest and write them up.
- Rebuild the off-the-back riders (TASK-94/95) only once the foundations tie or beat X5.

Scratch outputs from the TASK-97 gate are in J/t97 (gate-*.txt, gbig/, inno/).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each piece's Δ against X5 on the training folds, with CI, for uphill and flat finishes and by checkpoint
- [ ] #2 Losing pieces removed and written up in doc-6
- [ ] #3 Gated once on the held races, scored on the ladder's points
<!-- AC:END -->

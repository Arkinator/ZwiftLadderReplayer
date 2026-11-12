---
id: TASK-73
title: "Retune the selection branch and gate it once"
status: To Do
assignee: []
created_date: '2026-11-12 20:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-72
type: feature
ordinal: 73000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Retune the whole model on `task-68-selection` (TASK-68 to 72) on training races, as TASK-65 and TASK-67 did: letGo, moves' rate and power, follow rate, CP and W′ scale, the vELO weight, and the temperature. Then check the yardsticks against real (TASK-38/49/54/57/59/64/67/68).

Gate once under the revised rule (TASK-62, adopted 12 Nov):
- The 2,785 mean over six checkpoints decides: Δ ≤ 0 as shown, not significantly worse as counted.
- A course type vetoes only when it is significantly worse after Holm over the five types.
- Finish and type × finish cells are reported, not vetoes.
- Also report the last-km split and the riders' order, courseBench, the 307 bench, the third sample and Innsbruckring (4 Nov).

If it lands, merge into sim-w1-default and deploy. If not, write it up with a better plan and don't deploy.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Retuned on training races; yardsticks against real
- [ ] #2 Gated once under the revised rule, with all reports
- [ ] #3 Landed: merged and deployed; or written up in doc-6 with a better plan
<!-- AC:END -->

---
id: TASK-66
title: Why the new following hurts crits
status: Done
assignee: []
created_date: '2026-11-11 23:15'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-61
  - TASK-67
type: feature
ordinal: 66000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-64/65 landed the fixed following and the retune. The 2,785 improved overall (0.1158 -> 0.1148 *), but crits got worse on every sample:
- 2,785: +0.0020 as shown (just n.s.), +0.0023 * as counted
- 307: +0.0039 *
- third sample: +0.0016
- against TASK-64 alone, letGo 1.5 costs crits a further +0.0012 *

Crits were also the type that broke TASK-53's, TASK-58's and TASK-60's draft variants. Every draft that made following cheaper cost crits.

On training crits, find out why, by comparing real and sim through the same code:
- moves and counters (rate, length, who follows)
- the field's size and splits by lap
- the sprint and the finale on short circuits
- corners and accelerations (the engine has no cornering surges)
- the draft at crit speeds and group sizes
- W′ use over the race

Locate the checkpoints and the riders where the Brier is lost. Fix the cause on top of the then-current W3. Don't undo the following model; it stays.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Crit Brier loss located (checkpoints, riders, sides), and crit racing measured real vs sim (moves, splits by lap, finale, accelerations, draft, W′)
- [ ] #2 The cause fixed and fitted on training crits; yardsticks vs real
- [ ] #3 Gated on the 2,785 (TASK-46) by checkpoint and type × finish (crits shown), courseBench, the 307 bench and the third sample; lands only if not worse and no type is significantly worse, otherwise removed and written up in doc-6
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Closed without work: TASK-67 resolved the premise. On the 2,785 the effort model's retune moved crits by −0.0026 \* (crit / flat −0.0025 \*, crit / uphill −0.0065 \*), the 307's crits by −0.0045 \* and the third sample's by −0.0036. TASK-65's crit cost (+0.0020) has turned into a gain. The missing piece was second-to-second accelerations, and TASK-67 added them. Crits will be re-measured as part of the selection fix (TASK-68).
<!-- SECTION:FINAL_SUMMARY:END -->

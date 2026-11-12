---
id: TASK-62
title: "Audit the gate: does the 2,785 Brier punish realism?"
status: Done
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
- [x] #1 Brier loss of each lost change decomposed (races, checkpoints, sharpness, side), and per-rider yardsticks vs win Brier compared
- [x] #2 Oracle check: what real splits at a checkpoint score under the gate vs the head
- [x] #3 Gate power per type and a recommendation (keep or revise TASK-46's rule) written up in doc-6
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
No sim change; sim-w1-default unchanged. doc-6 "TASK-62".

**Verdict: the gate doesn't punish realism; the foundation is wrong in one place, the last kilometre, and the gate is right about it.**

Nineteen gated pairs re-read from their own 2,785 runs (twelve realistic changes that lost or tied, four that won the mean and didn't land, three landed controls):
- Every Δ is discrimination, not calibration: free per-checkpoint recalibration leaves each Δ as it was (gap ≤ 0.0003), ΔAUC tracks Δ Brier at ρ = −0.99.
- The win Brier agrees with the riders' finishing order on the same races (ρ = −0.93, 16 of 19 the same verdict) and disagrees with structural realism: TASK-49's block membership 1 km out (ρ = −0.83, opposite sign in 10 of 12), the front at the line moving towards real (ρ = −0.93).
- The losses sit on the 936 races whose last listed climb tops out inside the last km: TASK-68 +0.0065 * there, +0.0002 on the other 1,849; TASK-51 +0.0010 * / +0.0001. There the sim orders groups by TASK-50's sprint model, fitted on real groups 1 km out against their real line order (the finale's selection is in its labels), and T1 keeps the gaps of the sim's own finale drops on top: the selection is counted twice.

Oracle: five of the gate's six checkpoints already start from the real splits; TASK-68 loses there too (75 % +0.0017 *, 90 % +0.0020 *). Conditional oracle (1,000 runs): the real front size is worth nothing (0.1592 → 0.1592), the real front riders a lot (0.1458 → 0.1287); given them TASK-68 ties the head (−0.0006); away from the last km it is better with no oracle (−0.0013, n.s.); inside it it loses even given the real riders (+0.0026). Inputs on the day (the race's own power in the bests): +0.0002 n.s. for the head and for TASK-68, whose loss stays +0.0023 * (not the common error). Handing the finale's climbs back to the head's draw takes back 0.0011 * of TASK-68's 0.0025 on fold A.

Power: the mean's MDE 0.0004–0.0017 (median 0.0009); types 0.0011 (hilly) to 0.0021 (crit, flat); the type check as practised fails a change of no effect in 23 % of gates.

Recommended gate (proposed, for the user to decide): keep the 2,785 mean (six checkpoints, equal weights); a type vetoes only when worse after Holm over the five types (cells for information); report the last-km split and the riders' order with every gate; block membership 1 km out is a realism yardstick, not a veto; no composite.

Next: resume `task-68-selection` with one selection in the last km (no draw and no T1 inside the sprint's reach, or the sprint model refitted from the finale climb's foot), then its steps 2–3, late moves by the draw, retune, gate once.
<!-- SECTION:FINAL_SUMMARY:END -->

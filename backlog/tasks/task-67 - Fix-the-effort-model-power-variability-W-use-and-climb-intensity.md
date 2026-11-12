---
id: TASK-67
title: "Fix the effort model: power variability, W′ use and climb intensity"
status: Done
assignee: []
created_date: '2026-11-12 08:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-65
type: feature
ordinal: 67000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
This is a foundation fix, the same order as TASK-64/65: fix the base, retune, then improve.

Three tickets point at how hard and how unevenly the sim's riders ride:
- **TASK-64:** the field ends the race too fresh. W′ at 25/50/75 % is 0.80/0.77/0.82 in the sim against 0.58/0.61/0.67 real. Chasers spend 0.18 of W′ above CP on flats; real chasers spend 0.44. The cause is the engine's smooth power, not the pace level.
- **TASK-65:** the pace table matches real per cell overall.
- **TASK-61:**
  - Real front blocks ride short climbs at 1.29 × CP; the sim rides them at 1.10.
  - The sim's riders reach climbs 0.15–0.20 of W′ fresher.
  - Real gaps open gradually from a climb's first quarter.
  - On Innsbruckring the whole field climbs 20–30 % under real. The winner rides lap 2's Leg Snapper at 3.9 W/kg against a real 5.1.

TASK-51's A (short climbs at real intensity) lost while the base was wrong. Crits (TASK-66) likely need the same thing: accelerations out of corners are second-to-second variability.

Measure on real streams (training races) and build into the engine:
- second-to-second power variability by terrain, position and group size: surges, accelerations, corners, the cost of riding in a bunch above steady state;
- W′ use through the race;
- climb intensity by climb class, from the front block down the group.

Validate against real through the same code: W′ through the race, intensity by climb class, the W/kg of the Innsbruckring climbs, and the variability index.

This step is not gated alone. Retune on top (as TASK-65 did), then gate once on the 2,785. The fix stays either way. Work on a branch and don't deploy until the retuned model passes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Power variability, W′ use and climb intensity measured on real streams (training races) and built into the engine on a branch
- [x] #2 Sim vs real within noise: W′ through the race, intensity by climb class, variability index, Innsbruckring climb W/kg; then retuned on training races (common random numbers, second fold)
- [x] #3 Gated once on the 2,785 (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, third sample; merged and deployed if it passes; doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Measured on TASK-63's training folds (1,400 + 1,400; none of the 2,785, the 307 or the third sample), real and sim read through one code (`t67/ef/ef.ts`).
- Built (no switches): engine NOISE (1 Hz variability, two AR(1) processes, amp by terrain × group/alone; drains W′, read by the models; speed stays the smooth power's), WORK 0.9 (the stronger do more of a group's work), effort.ts CLIMB_K (listed climbs by duration class, whatever W′), the pace above CP no longer eased by W′, DROP_EASE 1.05 of the group's cost, PACE_67 (recalibrated, an early share edge and front/behind), watch order in 5 % W′ steps.
- Fold B, real / head / effort model: 1 Hz cv 0.355 / 0.229 / 0.361; W′ 25/50/75 % 0.59/0.61/0.67 / 0.80/0.78/0.82 / 0.64/0.63/0.67; front block P/CP < 1 / 1–3 / 3+ min 1.30/1.13/1.04 / 1.12/1.10/1.04 / 1.31/1.13/1.04.
- Not gated alone: +0.0016 / +0.0017 on the folds (field together). Retuned: moves' W′ gates 0 (measured: attackers launch with the group's W′), letGo 2, typical 0.08 attacks/km at 1.45, CP and W′ × 1.03, temperature 1.25/1.24/1.19.
- Gate (2,785 vs sim-w1-default): −0.0004 [−0.0013, +0.0003], crits −0.0026 *, no type worse. courseBench −0.0005, 307 +0.0009, third sample −0.0007 (all n.s.).
- Left: block 1 km out 4.38 (real 3.21; head 4.04), holders 1.09 × CP, W′ at 25 % high, finale drops low.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The effort model is measured on real streams and rebuilt: second-to-second power variability, the stronger riders doing more of a group's work, listed climbs ridden by their duration whatever W′ is left, dropped riders at a share of the group's cost, and the pace table recalibrated with an early race-share edge and front/behind. The sim now matches real on variability (cv 0.36), climb intensity by class and W′ from halfway; W′ at 25 % stays a little high. Retuned on top (moves' W′ gates gone, letGo 2, harder typical moves, CP/W′ × 1.03, temperature refitted), it ties the 2,785 held races (−0.0004 n.s.) with crits significantly better (−0.0026 *) and no type worse: landed. doc-6 "TASK-67".
<!-- SECTION:FINAL_SUMMARY:END -->

---
id: TASK-67
title: "Fix the effort model: power variability, W′ use and climb intensity"
status: To Do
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
- [ ] #1 Power variability, W′ use and climb intensity measured on real streams (training races) and built into the engine on a branch
- [ ] #2 Sim vs real within noise: W′ through the race, intensity by climb class, variability index, Innsbruckring climb W/kg; then retuned on training races (common random numbers, second fold)
- [ ] #3 Gated once on the 2,785 (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, third sample; merged and deployed if it passes; doc-6
<!-- AC:END -->

---
id: TASK-89
title: "The finale's selection given the run-in"
status: Done
assignee: []
created_date: '2026-11-15 20:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-88
type: feature
ordinal: 89000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-86 lost the 2,785 held races by +0.00012, all of it on races whose last climb tops out inside the last km (+0.0008 *); elsewhere it gained. TASK-83's LATE changes how riders arrive at the finale, but TASK-50's sprint / finale selection was fitted on the old run-in.

On the training folds' last-km races, refit the finale's selection on real groups at the sim's sprint point given the new run-in, or confine LATE where a listed climb tops out inside the last km — whichever the data supports. Build on TASK-88's branch.

A foundation step: don't gate it alone or deploy it (TASK-90).

Scope widened by the user on TASK-88's evidence (16 Nov): first the remaining foundation TASK-88 found, riders shed off the back of a group by its pace (real chains shed 0.54 riders a race off the back out of chains at 0.98–1.03 × CP, picked by the pace, place and W′; the sim's groups glued), after measuring who sets a real group's pace; then the ticket's last-km finale.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Last-km races' finale read against the run-in on the training folds
- [x] #2 Built on TASK-88's branch; last-km races' forecast and front at the line against real
- [x] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Scope widened (the user, on TASK-88's evidence): first sheds off the back by a group's pace, then the last-km finale; all on TASK-63's training folds through lc (now with kg and CdA; W′ real-style), real against TASK-88's head (3a95c17) and sim-w1-default.

Who sets a real group's pace: no power mean of its members' CP/CdA explains a steady flat chain's intensity; its head does (+0.18 / +0.28 per ln unit, the sim's +0.02), heads change (same head 250 m on 0.72, sim 0.99), and the chain moves as one (members' P/CP spread 0.21, sim 0.35; the chain's 250 m changes sd 0.151, sim 0.112; over CP 6 % of the time, sim 2.5 %). Real sheds without a move: 1.23 / 1.31 a race-run (sim 0.57 / 0.54) from chains at 1.01 × CP whose kept ride 1.04 (sim 0.90 / 0.94), the shed's W′ as the kept's, 0.35 / 0.31 back 1 km on (sim 0.12 / 0.09), their gap holding at 3.5–4 s (the sim's drifts out).

Built and removed: SHED (a group's pace surging with its head's slow variation; off the climbs riders hold the wheel only up to a margin by W′; 13 variants): sheds' count, the chain's pace variation and who goes came to real, but not where (chains at 0.92 × CP) nor the heal (back 0.13–0.20), so the field fragmented further from real (apart 1 km on 2.47 → 3.21, real 1.73); fold A +0.0013 [−0.0001, +0.0027] (flat +0.0036 *), B +0.0004. Removed, no switch (`t89/shed-code.patch`).

The finale on last-km races: real fronts select on the way to the climb's foot (3.97 → 3.48 from 3 km out, by punch +0.19 per sd), the sim's barely (3.75 → 3.65, punch +0.04); from the foot to the line the sim's selection is real's (kept 0.78 against 0.77). LATE rode those run-ins too hard (front 2+ 2–1 km out 0.88 × CP, real 0.82). Built LATE.lk (racing.ts: the front / chase rows refitted on fold A's last-km races; B within 0.02). Forecast against the head: A −0.0001 [−0.0004, +0.0002] (last km −0.0002), B +0.0001 [−0.0002, +0.0004] (last km +0.0003): a tie, kept as foundational. Against sim-w1-default +0.0010 / +0.0014 (B last km +0.0029 *), as the head. The sprint model at the foot was not refitted: the miss is who reaches the foot.

doc-6 "TASK-89", doc-1; 377 tests and tsc pass; the committed code reproduces the forecast runs. Not gated, not merged, not deployed (TASK-90).
<!-- SECTION:FINAL_SUMMARY:END -->

---
id: TASK-57
title: Why front groups stay together: the catch-up effect
status: Done
assignee: []
created_date: '2026-11-10 23:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-51
type: feature
ordinal: 57000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-51 rode short climbs at real intensity (under 1 min 1.43 × CP, real 1.42; drops real) but the 2,785 got worse (0.1159 -> 0.1162 *): the extra splits stay split. After a climb's top the sim lets 0.35 / 0.06 back into the block from under 5 s / 5–15 s behind, real 0.46 / 0.13. So real front groups come back together where the sim's don't: regeneration and/or pacing over the top is wrong.

The user's hypothesis: there is a psychological / tactical element. Pushing on alone or in a small group with a long way to go is not smart racing and is intimidating, so the front eases and the chasers (bigger group, more draft) close. Measure a catch-up effect from real replays: the chance and speed of a gap closing after a climb's top (and after splits in general) as a function of gradient after the top, the front's size ("loneliness": 1, 2–3, 4+ riders vs the chasers' size), distance left, gap size, and the power of front vs chasers (who eases, who pushes; W′ state where we have it). Then model it in the engine (the front's pace and/or the chasers' effort as a function of those), on training races only.

Then combine it with TASK-51's A (short climbs at the levers' intensity; patch in tmp/t51/code-head.patch) and gate both alone and combined.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The catch-up effect measured from real replays on training races: gap closing by gradient, front size vs chasers, distance left, gap; front vs chaser power
- [x] #2 The sim's same curves before and after the change; TASK-49 block and regroup rows, TASK-38 yardstick rows, Innsbruckring 4 Nov per rider
- [x] #3 Gated alone and combined with TASK-51's A on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, TASK-52's third sample; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Measured on 7,484 training races with every rider's stream (TASK-48's training lists minus the 307 and
  TASK-52's third sample). At every listed climb's top and every 1 km mark: the front block and the group
  behind it (2–30 s), back in the block 500 m / 1 km / 2 km on; power ÷ CP and W′ of front and chasers;
  the same code on the sim (W3 alone, 20 runs). Scratch: t57/cu.
- After a top, real 2–5 s comebacks at 500 m 0.365 (W3 0.207), 5–15 s at 2 km 0.141 (0.084). At 1 km
  marks the sim is real. The miss is fronts of both teams over a top: real ones sit up (front −12 %,
  chasers +12 % over the first 15 s where they come back).
- Hypothesis: loneliness and distance left matter in real races (lone 0.30 against 4+ 0.14; more race
  left, more comebacks), but the sim already catches lone fronts about as often, and lone fronts don't
  ease. W′ and the draft are ruled out (catch rate flat in W′; more draft lowers the sim's comebacks).
- Tried on 2,000 training races: a regroup over every top (deterministic, too many from 5–15 s), dropped
  riders riding together (no change), more draft (worse), sit-up of any front, sit-up of fronts of both
  teams. The last one fits best (rel. err 0.255 → 0.093): SIT_UP { q 0.3, reachS 10, closeS 30, afterM
  500, ease 0.85 }.
- Gate (2,785 held): sit-up 0.1159 → 0.1158 (−0.00001, n.s.), no type worse; courseBench, 307 and third
  sample n.s. A + sit-up +0.00046 \* (crit, mountain, uphill finishes \*), +0.00006 against A. Also with
  TASK-54's moveTiming: + sit-up +0.0015 \* (= moveTiming alone).
- TASK-49 rows: back after a top 0.367 → 0.399 (< 5 s) and 0.085 → 0.107 (5–15 s), real 0.460 / 0.130.
  Block 1 km out 3.49 → 3.53. The plan yardstick's climb rows are unchanged. Innsbruckring is unchanged
  (the winner loses the wheel on the climbs, not over the tops).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Real front groups come back together over a climb's top when the front holds both teams. Nobody wants to
tow the other team, so the front sits up, and the chasers a few seconds back come straight back. The sim
had no such thing. The sit-up (SIT_UP in W3: per run and climb with chance 0.3, to 500 m past the top, a
front of both teams eases to 0.85 and a group within 10 s rides up in 30 s) was fitted on training
races. It moves the comebacks after tops towards real (0.367 → 0.399 from under 5 s, real 0.460) and ties
on the 2,785 held races (0.1159 → 0.1158, no type worse). It landed. TASK-51's A still loses with it
(+0.00046 \*), and so does TASK-54's moveTiming (+0.0015 \*). A is not landed. Next: real top splits are
a few riders surging over the top (41 % lone fronts, the sim 20 %); make that mix real, then the
distance-left effect, then A / moveTiming again. Doc-6 "TASK-57".
<!-- SECTION:FINAL_SUMMARY:END -->

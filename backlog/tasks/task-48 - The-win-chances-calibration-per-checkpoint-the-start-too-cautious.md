---
id: TASK-48
title: 'The win chance''s calibration per checkpoint: the start too cautious'
status: Done
assignee: []
created_date: '2026-11-10 12:50'
labels:
  - race-planner
  - sim
dependencies: []
type: feature
ordinal: 48000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-41/42: the sim's win chance at the start is too close to 50 %. Its calibration slope on the 1,081 current-epoch races is 1.24 (1 = right), sharpness 0.204 against W1's 0.242. By 1.5 km out it is calibrated. Rescale the shipped chance per checkpoint (e.g. logit × k(progress), k ≈ 1.2 at the start → 1 at the line, possibly together with the vELO weight), fitted on training races only (sim runs on races not in the 2,785 held set). It must apply where the replay page and live starts show the win chance, not just in the bench.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Calibration slope and intercept per checkpoint measured on training races, today's W3 (c952e71 or later)
- [x] #2 A rescaling fitted on training races only, in the shipped win chance (replay page, live), no switch
- [x] #3 Gated on the 2,785 held races (TASK-46 rule) by checkpoint and type, courseBench, 307 bench; lands only if it wins; doc-6 written up
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Training: 3,200 random crawled races outside the 2,785 held (and md5 mod 5 == 0) and the 307 bench's held list; the full harness (300 + 200 runs, shuffled, ZwiftPower bests) on c952e71, then again on 739281d after TASK-47 landed. Every choice was made on training races (5-fold CV for the form); nothing tuned on held races.
- Calibration slope at the start, training: 1.08 on c952e71, 1.03 on 739281d (TASK-47 sharpened the start); 25 % 1.08 → 1.05, 50 % 1.02 → 1.00; late 0.82–0.90 (tails at 0 / 1, not a temperature's). TASK-41's 1.22 was mostly the current-epoch held sample (current-epoch training races: 1.07).
- Form by CV: k alone, piecewise linear in the leader's share, 1 from 75 % on. An intercept doesn't pay (it changes sign between epochs). Refitting the vELO weight (runs at weight 0 and 1, mixed) adds nothing alone or with k, so the temperature goes on top of the shipped blend.
- Shipped W3_WIN_SCALE (739281d refit): 1.05 / 1.11 / 1.10 at 0 / 25 / 50 %, 1 from 75 %.
- Gate, 2,785 held (one run, counted v shown): 0.1187 → 0.1185, −0.0001 [−0.0003, +0.0000]; start −0.0002 *, 25 % −0.0004; no type worse (mountain better *). courseBench 0.1173 → 0.1170 *. 307 bench 0.1211 → 0.1208.
- Code: options.ts winScale / W3_WIN_SCALE / winChance / winShown; live.ts chanceOf(share) + jobShare; racing.ts shareOf; Judge.tsx (replay curve and moves); baseline.ts, plan.ts (planner, at the start); Search.tsx levels; sim-yardstick.ts (pWin as shown, raw and share). Unit test in plan-live.test.ts.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The shipped win chance was a little timid up to halfway. A temperature by the leader's share (σ(k · logit p), k 1.05 / 1.11 / 1.10 at 0 / 25 / 50 %, 1 from 75 %), fitted on 3,200 training races on the TASK-47 engine, now applies wherever the chance is shown: the replay, the planner, the search and the harness. The 2,785 held races go from 0.1187 to 0.1185 (−0.0001 [−0.0003, +0.0000]), with no course type worse. courseBench improves (−0.0003 *) and so does the 307 bench (−0.0003). A joint refit with the vELO weight adds nothing. TASK-47 had already taken half of the start's timidity, so the gain is small. Details are in doc-6 "TASK-48".
<!-- SECTION:FINAL_SUMMARY:END -->

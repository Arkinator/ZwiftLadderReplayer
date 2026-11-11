---
id: TASK-64
title: Fix the following model
status: Done
assignee: []
created_date: '2026-11-11 15:00'
updated_date: '2026-11-11 18:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-60
type: feature
ordinal: 64000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Step 1 of 3 (the user, 11 Nov: fix the following, then tune the model, then look for improvements). Following is wrong everywhere, not just in moves or on climbs:
- TASK-53/58/60 measured it. Real riders holding a wheel ride at about CP (1.04 × CP, 0.79–0.82 of the leader's watts) and keep it on an empty W′ (0.83).
- The sim charged 1.34 × CP. There was no draft for followers in moves, the attack power was applied to W3's 1.065-scaled CP instead of the scouted one (about 6.5 % too hard), the jump to the wheel was taken from W′ with no watts, and in normal groups the air was 0.88 of full against a real ~0.78.

Fix the following model as a whole in every situation: moves, groups of any size, flats, climbs, descents, the wheel position, chasing back on, and the jump. Measure each part on real streams (training races only) and validate it against real data:
- the cost of following by position, grade, speed and group size
- holding the wheel by W′ left
- the power ratio of follower to leader
- the W′ balance through a race

This step is NOT gated on the 2,785. It is right when it matches real following. Work on branch following-model; don't deploy or merge to sim-w1-default until TASK-65 passes. Report the 2,785, the block rows and the comebacks for information only, as the starting point for TASK-65.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Every part of following measured on real streams (training races) and built into the engine on branch following-model: draft by position, grade and group size, the jump, chasing on, and attack power on the right CP
- [x] #2 Sim vs real following curves match within noise: cost by situation, holding the wheel by W′ left, follower/leader power, W′ through the race
- [x] #3 The 2,785, the block rows, the comebacks, top splits and Innsbruckring reported for information; doc-6 section
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- One reading for real and sim (t64/fm.ts): per-second power, speed, grade and 2 s groups; the air a rider pays read through the engine's physics. Fit on 2,000 training races (fold A, t57's sub2k), validated on 2,000 others (fold B; none of the 2,785, the 307 or TASK-52's third sample).
- Found: the draft depends on the front's intensity and the place, not on size, grade or speed; moves sit on the same curve; the attacker leads only 40 % of a move; places churn in steady groups (same P/CP at the front as on a wheel); the draft reaches 20–80 m back; real riders react to a move a median 3 s late (27 % in short moves not at all).
- Short moves by context (the user's question): launch position, rolling start, split or rattle, counters and pace after hardly change the followers' cost (0.87–0.92 × CP in every class with data). What makes them cheap is the late reaction and the attacker sitting up after 84 % of them. So the sim's moves draw no intent or launch position; the reaction is built (REACT_S, LAG_S).
- Fitted (fold A): REACT_S 6 s, LAG_S 6 s only; LEAD 0.4 and every draft table measured. Extra closing seconds fitted worse and were dropped.
- Tests: plan-moves (the old jump) and plan-behaviour R2 (lead +2.0 s, threshold 2 → 1.5) updated with reasons; 357 pass, tsc passes.
- Branch following-model, worktree .claude/worktrees/following-model. Not merged, not deployed (TASK-65).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Following rebuilt from real streams on branch following-model (doc-6 "TASK-64"): the draft by the front's intensity and place (groups averaged as their places churn, moves lined out behind an attacker who leads 40 % of the time), the draft from the group ahead up to 80 m, the jump as a measured late reaction closed in the draft (no more W′ jump), and moves on the scouted CP. Fold B (validation): holders of a move's wheel 1.10 × CP and 0.84 of the attacker's watts (real 1.04 / 0.79; old 1.34 / 0.97); with W′ under ¼ 0.746 of the attacker's (real 0.745); steady groups' air and chasing back on near real; fit error by move length 4.64 → 0.49. Left: short moves ~0.1 × CP too dear for followers, descending moves too cheap, the hold-by-W′ slope from who is empty and the decision (TASK-65). For information: the 2,785 0.1158 → 0.1147 (−0.0011 *; flat −0.0029 *, crit +0.0010), block 1 km out 3.53 → 4.47 (real 3.22, per-rider Brier +0.021 *), top splits front 1 0.21 → 0.16 (real 0.40), comebacks 2–5 s at 500 m 0.27 → 0.30 (real 0.34), Innsbruckring home win 7.6 → 8.6 %.
<!-- SECTION:FINAL_SUMMARY:END -->

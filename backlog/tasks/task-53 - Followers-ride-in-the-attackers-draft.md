---
id: TASK-53
title: Followers ride in the attacker's draft
status: Done
assignee: []
created_date: '2026-11-10 21:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-50
  - TASK-51
type: feature
ordinal: 53000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-49 found the engine charges the attacker the group's draft, so following a move costs as much as making it, and weak riders are dropped by strong riders' moves. Likely the Innsbruckring miss: the 4 Nov winner (CP 3.03 W/kg, home) loses the wheel between lap 1's top and lap 2's foot and on each Leg Snapper, and is in the block 1 km out in 8 % of runs. Give the rider on the attacker's wheel the draft saving real followers get (measure it from real replays: power of the attacker vs the riders who close on the wheel), keep the attacker paying full. Check TASK-49's move yardstick (group still whole 30 s after a move: real 79 %) and the block at 1 km (sim 3.49, real 3.22).
<!-- SECTION:DESCRIPTION:END -->
<!-- SECTION:NOTES:BEGIN -->
- Measured on 1,945 training races (fol.ts): riders holding the wheel of an attacker at the front of their group put out 0.82 of the attacker's watts (flat 0.77, 2–5 % 0.89, 5 %+ 0.93), 1.19 against 1.42 × CP. Closing on the wheel: 0.90 of the attacker's watts, median 7 s.
- In the engine's physics that is the followers' air at 0.70 [0.69, 0.71] of the front's (moveDraft). The engine today gives 0.99 of the attacker's watts.
- Built: Intent.front for a move's attacker. When they set the pace they pay the front's air and the rest pay 0.70 of it. Alone (letGo 3), moves never got clear and the block 1 km out grew to 4.44. letGo was refitted on the training moves (1.25: RMSE 0.056 → 0.045).
- Front block, held: size 3.49 → 3.50 (real 3.22), comebacks after a top < 5 s 0.37 → 0.40 (real 0.46), but per-rider Brier 0.1973 → 0.1992 *, AUC 0.796 → 0.786. Worse on training too.
- 2,785 held: 0.1159 → 0.1157 (−0.0002, n.s.), flat −0.0021 *, crit +0.0027 * (start +0.0077). As counted: +0.0000, crit +0.0029 *. courseBench −0.0005, the 307 +0.0004, third sample −0.0006, all n.s.
- Innsbruckring winner in the block 1 km out 0.08 → 0.16, home 8.1 % → 10.0 %, still ranked 10th.
- Not landed: code removed. Write-up and next plan in doc-6 "TASK-53".
<!-- SECTION:NOTES:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Follower vs attacker power in real moves measured from replays, and the engine's draft for followers set from it
- [x] #2 TASK-49 move and block yardsticks, TASK-38 yardstick rows, Innsbruckring 4 Nov per rider
- [x] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed. Real followers on a move's wheel pay 0.82 of the attacker's watts, which is 0.70 of the front's air in the engine's physics. With that draft and letGo refitted to 1.25 on training moves, the move table and the regrouping after tops get closer to real. But who is in the block 1 km out is forecast worse, and on the 2,785 held races crits are significantly worse (+0.0027 *) while the mean ties (−0.0002). The code was removed. Doc-6 "TASK-53" has the measurement, the gate and the next plan: keep the draft, take the follow decision from the legs instead of a coin, and the draft in normal groups.
<!-- SECTION:FINAL_SUMMARY:END -->

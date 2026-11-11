---
id: TASK-59
title: Real move timing on top of the catch-up effect
status: Done
assignee: []
created_date: '2026-11-11 01:30'
updated_date: '2026-11-11 06:46'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-57
  - TASK-58
type: feature
ordinal: 59000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-54 found the sim's moves dry up after halfway (1.26 per tenth of the race early, 0.51 in the last; real 0.9–1.3 throughout): TYPICAL's attackWhere comes from 8 races, attackPlan miscounts the part before the last 10 %, and the half-W′ attack gate blocks a third of real launches. `moveTiming` (tmp/t54/code.patch) brought late-climb losses close to real (4.5 -> 6.0 per rider-hour, real 6.7) but lost on the 2,785 (+0.0015 *): the new splits stay split, like TASK-51's A and TASK-53. Re-run it on top of TASK-57's catch-up (and TASK-58 if landed), with late launches leaning to the climbers and the W′ gate replaced by a launch chance fitted on real attempts. TASK-57 landed the sit-up (SIT_UP) but moveTiming + sit-up still lost (+0.0015 *). TASK-57 found real top splits are 41 % lone fronts (sim 20 %), riders surging over the top, which come back; so include moves timed to a climb's end (making the mix of top splits real), and the sit-up chance rising with distance left (fronts of 2–3: 0.15 under 3 km left, 0.30 at 15–25 km), fitted on training races; then retry moveTiming and TASK-51's A on top.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Move timing from training races, launches by climber, W′ launch chance fitted on real attempts, on the then-current W3
- [x] #2 TASK-54 late-climb table, TASK-49 block and comeback rows, TASK-38 rows, Innsbruckring 4 Nov per rider
- [x] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench, TASK-52's third sample; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Base re-checked: the head bundle reproduces TASK-57's sit-up run (t57/big/SU) bit for bit on 28 races; with A it reproduces TASK-57's A + sit-up (ASU).

Real moves vs climbs (2,000 training races): real launches pile up at the foot (1.63/km in the first quarter vs 0.71 sim) and over the top (0.47/km in the 300 m past it vs 0.21). The ones over the top are short (15 s) and come on a half-empty W′. Spreading the sim's moves this way left the mix unchanged (lone fronts 0.21 -> 0.22). A surge over the top (topSurge) made the mix real (0.42 / 0.29 / 0.30, real 0.40 / 0.24 / 0.36) but added a fifth more top splits, and it lost on the 2,785 (+0.0005 *).

The sit-up's chance rising with km left (0.15 + 0.02/km, ease 0.9) ties on the 2,785 (+0.00001) with no type worse. But front-block membership 1 km out is +0.00028 [+0.00001, +0.00055] *, and courseBench's uphill finishes are +0.0003 *. Not landed. Variant 0.3 + 0.015/km: rolling/flat * and courseBench * worse.

Who launches (conditional logit, 25,175 real launches): W′ +0.4 to +0.9 (the head's gate gives +2.6 to +3.9); ln CP ratio -1.3 late. Real late launchers are weaker than their group, not the climbers. moveTiming + launch chance (W′ + climber lean) on top of the sit-up by km left: +0.0007 * (rolling, mountain *). A on top: +0.0005 *. All four stacked: +0.0017 *.

All code removed (scratch t59/code.patch). Doc-6 'TASK-59'.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed; no engine change. Four layers were built on TASK-57's sit-up and gated on the 2,785 held races, alone and stacked:
1. Surge over the top: makes the real top-split mix, +0.0005 *.
2. Sit-up chance rising with km left: ties, but front-block membership is +0.0003 * and courseBench uphill finishes +0.0003 *.
3. moveTiming with a fitted W′ launch chance and the climbers' lean: +0.0007 *.
4. TASK-51's A: +0.0005 *.
Stacked: +0.0005 to +0.0017 *.
Moves only spread to real climb positions leave the mix unchanged. Real late launchers are weaker than their group, not the climbers. The 307 bench and TASK-52's third sample tie for layer 2. Innsbruckring is unmoved by every layer.
Next: ride climbs by ability so splits form from the front without extra events; do TASK-60 first. Details in doc-6 "TASK-59".
<!-- SECTION:FINAL_SUMMARY:END -->

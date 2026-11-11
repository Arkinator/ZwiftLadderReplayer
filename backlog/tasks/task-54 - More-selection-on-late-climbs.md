---
id: TASK-54
title: More selection on climbs after halfway
status: Done
assignee: []
created_date: '2026-11-10 21:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-53
type: feature
ordinal: 54000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-49: listed climbs after halfway lose 4.5 and 3.7 riders per rider-hour from the front block in the sim against a real 6.7 and 6.6, and riders leaving the block on climbs after halfway are 0.079 per segment against a real 0.179. Find why (pace on late climbs, W′ debt state, drop rule, group dynamics) on training races, fix it, and keep the early flats where TASK-49 put them. Regrouping after climb tops moved to TASK-57.
<!-- SECTION:DESCRIPTION:END -->
<!-- SECTION:NOTES:BEGIN -->
- Late-climb table on TASK-49's 700 training races (lc.ts): block riders out at a listed climb's top, real / sim, before halfway 0.166 / 0.147, 50–90 % 0.201 / 0.133, 90 %+ 0.194 / 0.121. By duration, grade and phase in doc-6.
- Not the drop draw: the sim's drop chance is level along the race (0.073 / 0.074), and so is the drop model on real inputs (0.096 / 0.101). The W′ debt state is real (W′ at the foot 0.77 → 0.68 real, 0.73 → 0.66 sim). The sim's fall is all in losses without a draw (moves).
- Mechanism: the sim's moves dry up after halfway. Real moves per tenth of the race 0.9–1.3, flat; sim 1.26 → 0.51. Block riders with a move on a climb after halfway: real 0.53, sim 0.32. Three causes: TYPICAL attackWhere from 8 races (0.32/0.38/0.22/0.08; training 0.286/0.345/0.268/0.101); attackPlan takes the part before the last 10 % as 0.3 long (it is 0.23); and the W′ gate at ½ (real attackers launch a third of their moves under ½ W′, a tenth under ¼).
- Smaller second cause: decide's need comes from the pace table, which falls with group size (late needM 0.59 against a ridden 0.73, real 0.77).
- Built moveTiming (training shares, parts at their own lengths, no W′ gate). Training: losses per rider-hour on climbs 50–90 % 4.5 → 6.0 (real 6.7), early flats 3.09 → 2.87 (real 3.09); move table RMSE 0.056 → 0.067; a higher letGo doesn't help.
- 2,785 held: 0.1159 → 0.1173, +0.0015 [+0.0009, +0.0021] *; rolling, flat, hilly and mountain significantly worse. Timing alone with the gate kept: +0.0002 n.s., rolling and flat +0.0007 *. courseBench +0.0010 *, the 307 +0.0008 n.s., third sample +0.0012 *.
- Front block, held: late climbs 0.079 → 0.096 (real 0.179), the run-in 0.078 → 0.118 (real 0.162), block 1 km out 3.49 → 3.08 (real 3.22), per-rider Brier 0.1973 → 0.1963 n.s., comebacks after a top 0.37 → 0.34 (real 0.46). Plan yardstick: 3 min+ dropped 0.338 → 0.415 (real 0.332), selection lever +0.009 → +0.002 (real +0.077).
- Innsbruckring: home 8.1 % → 7.4 %, the winner in the block 1 km out 0.08 → 0.07, rank 10 → 10.
- Not landed: code removed. Next: TASK-57's regrouping, then moveTiming again on top; who launches late (climbers), and the W′ gate as a fitted chance.
<!-- SECTION:NOTES:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Late-climb losses by class (duration, grade, race share) sim vs real on training races, with the mechanism found
- [x] #2 Fix with TASK-49 and TASK-38 yardstick rows vs base
- [x] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type × finish, courseBench, 307 bench; lands only if not worse and no type significantly worse; else removed and written up in doc-6
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed. On training races the sim's riders leave the front block on listed climbs after halfway at two thirds of the real rate. The drop draw is not the cause: it stays level along the race in both the sim and the drop model on real inputs. The sim's moves dry up late (1.26 per tenth early down to 0.51 late, real 0.9–1.3 throughout). That comes from TYPICAL's move shares (from 8 races), attackPlan giving the part before the last 10 % 22 % too little, and the half-W′ gate, which real attackers don't have. Moves timed as real ones bring late-climb losses most of the way to real and keep the early flats. But on the 2,785 held races the forecast is worse (+0.0015 *, rolling, flat, hilly and mountain significantly worse; the timing alone +0.0002 with rolling and flat worse). The code was removed. Doc-6 "TASK-54" has the late-climb table, the moves' timing, the gate and the plan: TASK-57's regrouping first, then the timing again on top of it, with who launches late taken from climbing ability.
<!-- SECTION:FINAL_SUMMARY:END -->

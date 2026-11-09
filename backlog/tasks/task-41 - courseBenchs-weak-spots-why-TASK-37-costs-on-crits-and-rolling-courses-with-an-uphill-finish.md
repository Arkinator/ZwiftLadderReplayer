---
id: TASK-41
title: >-
  courseBench's weak spots: why TASK-37 costs on crits and rolling courses with
  an uphill finish
status: Done
assignee: []
created_date: '2026-11-09 22:21'
updated_date: '2026-11-09 23:15'
labels:
  - race-planner
  - sim
dependencies: []
type: spike
ordinal: 41000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On courseBench (TASK-40) the landed W3 (TASK-37: calibrated pace table, drops by required power, the line's groups sprint apart) is neutral overall but costs on crits (+0.0042 [−0.0009, +0.0093], n 165) and rolling courses with an uphill finish (+0.0243 [+0.0085, +0.0419], n 15), against W3 + ZwiftPower before it. Find which of the three parts costs there, by checkpoint and on the sim's own outputs (place order, groups at the line, the sprint), against the real races. A fix lands only if it beats both runs on courseBench overall and does not lose the gains (mountain, Power Punches, Innsbruckring); otherwise write up the cause and drop it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The cost is split by checkpoint and by TASK-37's three parts on the crit and rolling/uphill races
- [x] #2 The cause is named against the real races (sprint, groups at the line, drops on short kickers)
- [x] #3 A fix is scored on courseBench (all types) and lands only if it wins; else the code is dropped and the outcome written in doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ablations of the landed W3 in a scratch worktree (env switches, never in the main tree), first on the 180 crit + rolling/uphill races, then the promising ones on all 1,081; riders shuffled, ZwiftPower bests, 300 + 200 runs. The landed code reproduces courseBench's `landed` run exactly.

Split (180 races, landed − zp +0.0059): W1's pace table back +0.0035 (W1's flat cells alone +0.0032, its climb cells alone +0.0061), the sprint split off +0.0046, the HUD's drop model back +0.0066 (worse than landed), all three back +0.0025. Crits: the flat pace, at the start (+0.0082 → +0.0013). Rolling/uphill (15): mostly `together` (+0.0243 → +0.0110), the rest the pace.

Against real races: the front group's size at the line is closer to real under TASK-37 (crits solo 52 % real, 32 % landed, 22 % zp), so that's not it. The start's chance is too timid: calibration slope 0.95 → 1.22 on all 1,081 (crits 1.35), sharpness 0.242 → 0.204. W′ 1 km out on crits: real 1 Hz 0.62, real 30 s 0.75, landed 0.86.

Tried: surge W′ cost (σ 0.3, fitted on 600 training races) −0.0003 on all; the moves' hold on W1's pace +0.0004 (180); real climb intensities (L1) −0.0004 (180); no sprint split −0.0013 on all but loses uphill mountain finishes; T1 (only finale-climb drops stay split) −0.0010 [−0.0022, +0.0002] on all, gains kept, but the 307 bench 0.1213 against 0.1211. Nothing lands; the worktree is removed. Write-up: doc-6 "TASK-41".
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The cost has two causes, one per niche. Crits: the calibrated flat pace leaves the pre-race sim too timid (calibration slope 1.22 overall, 1.35 on crits, against zp's 0.95). W1's too-hard flats had drained the weaker riders, and that made the start bold enough. Rolling courses with an uphill finish: mostly the line's sprint split (`together`). The sim's own gaps at the line override the fitted sprint model's order. Drops by required power cost nothing. Fixes tried: surge W′ cost, the moves' hold, real climb intensities, no split, and T1 (only riders dropped on a finale climb stay split). The best, T1, is −0.0010 [−0.0022, +0.0002] on courseBench and keeps the gains (mountain, Power Punches, Innsbruckring), but the 307-race bench is 0.1213 against 0.1211, so nothing lands. The sim is unchanged. Next: a per-checkpoint temperature on the sim's chance fitted on training races, then T1 with it (doc-6 "TASK-41").
<!-- SECTION:FINAL_SUMMARY:END -->

---
id: TASK-51
title: Re-test TASK-45's A (short climbs at the levers' intensity) on Morton's model
status: Done
assignee: []
created_date: '2026-11-10 16:17'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-47
  - TASK-49
type: task
ordinal: 51000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-45's part A rode each listed climb at the levers' L1 intensity (duration × grade × dominance × finale), with the drop intercept for climbs under 3 min re-set on training races (+0.5; 0.181 dropped against 0.179 real). It made the sim's intensity real (under 1 min 1.40 × CP against 1.42), but was removed: rolling courses +0.0009* on the 2,785 races, mean +0.0003. Since TASK-47 the engine runs Morton's 3-parameter model (the ceiling falls with W′ left; 40 s from full 1.84 × CP instead of 2.13), so riding short climbs harder may no longer cost on rolling courses. The pace table still sets 1.14 × CP on short decisive climbs (real 1.42).

Re-build A on top of the then-current W3 (after TASK-48/49 if they landed), re-set its drop intercept on training races, and run the gates. A from TASK-45's scratch: tmp/t45/combo (yard2.mjs, the L1 finale column embedded in w2.ts shortFinale; doc-6 TASK-44/45 sections).
<!-- SECTION:DESCRIPTION:END -->
<!-- SECTION:NOTES:BEGIN -->
- Rebuilt from TASK-45's bundle (`t45/combo/yard2.mjs`): `shortClimbs` option, w2.ts `shortPace` (L1 f and the median rider's time, iterated; set = f × cal under 3 min), racing.ts `setPace` rides it as climbPace (groups of 2+, × CP, not eased), drops at L1's own f, needDrop intercept +shift under 3 min. Scratch worktree off 426509b, then rebased onto f680961 (TASK-50, TASK-55) and re-gated.
- Training calibration (TASK-45's 1,374 training decisive climbs < 3 min, sim's own pace, 40 runs): cal < 45 s 1.148 / 0.983 (finale), 45–90 s 1.138 / 1.029, 90–180 s 0.990 / 0.945; shift +0.25 (TASK-45: +0.5). Intensity real in every bin (< 45 s 1.417 against 1.413), share dropped 0.180 against 0.179 (W3 0.162).
- Gate, 2,785 held, as shown: 426509b 0.1185 → 0.1188 (+0.0003 [−0.0000, +0.0006]), rolling / uphill +0.0032 *, crit / uphill +0.0044 *; f680961 0.1159 → 0.1162 (+0.0004 [+0.0001, +0.0007] *), mountain +0.0009 *, uphill finish +0.0010 *, flat finish +0.0003 *, mountain / flat +0.0010 *. As counted the same deltas (+0.0003 *, +0.0004 *); the temperature now costs 0.0001 on both heads. No type better.
- courseBench 0.1170 → 0.1173 (+0.0002 n.s.; crit / uphill +0.0047 *), on f680961 0.1130 → 0.1134 (mountain +0.0011 *). 307 bench 0.1201 → 0.1207 (+0.0005 n.s.).
- Plan yardstick (held 2,000): own I < 1 min 1.139 → 1.431 (real 1.422), 1–3 min 1.109 → 1.160 (1.163); dropped 0.047 → 0.068 (0.069), 0.195 → 0.212 (0.207); calibration slopes all 0.48 → 0.39, < 1 min 0.32 → −0.00, 1–3 0.38 → 0.10, 3+ 0.46 → 0.57, finale 0.80 → 0.85 (paired n.s.); order gain from the real I under 1 min +0.002 → −0.020 (paired +0.022 *); corr(real I, own I) under 1 min 0.28 → 0.08; levers and selection unchanged.
- TASK-49 front block: 1 km out 3.49 → 3.35 (real 3.22), per-rider Brier tie, P(winner in) 0.536 → 0.527; climb foot→top losses late 0.079 → 0.094 (real 0.179); comebacks after a top < 5 s 0.367 → 0.347, 5–15 s 0.085 → 0.064 (real 0.460 / 0.130).
- Innsbruckring per rider: median W/kg ÷ CP on the three Leg Snappers real 1.53 / 1.52 / 1.85, W3 1.23 / 1.19 / 1.56, A 1.50 / 1.30 / 1.59; ranks unchanged (−0.42), home 7.4 → 7.9 %.
- Code removed (no switch). Next: regrouping after climb tops (with TASK-54), then A varying with the race; see doc-6 "TASK-51".
<!-- SECTION:NOTES:END -->


## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A rebuilt on the current W3 with the <3 min drop intercept re-set on training races
- [x] #2 Yardstick rows (intensity, drops, calibration by class, finale lever) vs base
- [x] #3 Gated on the 2,785 held races (TASK-46) by checkpoint and type, courseBench, 307 bench; Innsbruckring per rider; lands only if it wins and no type is significantly worse; else removed and written up in doc-6
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
TASK-45's A was rebuilt on today's W3 (Morton's model, TASK-49's moves), with its calibration and the drop intercept for climbs under 3 min re-set on training races (+0.25). It makes short climbs real: under 1 min 1.14 → 1.43 × CP (real 1.42), 1–3 min 1.11 → 1.16 (1.16), drops as real. But the win chance is worse, as in TASK-45: on the 2,785 held races 0.1185 → 0.1188 (+0.0003, rolling / uphill and crit / uphill significantly worse) on TASK-49's head, and 0.1159 → 0.1162 (+0.0004 *, mountain and uphill finishes significantly worse) on today's head with TASK-50 and TASK-55. With or without TASK-48's temperature, the deltas are the same. courseBench and the 307 bench lean worse too. The plan yardstick's order gain from the real intensity turns negative under 1 min. The sim's riders dropped at a top come back less often than real ones (0.35 against 0.46), so A's extra splits carry to the line. Not landed; the code is removed. Next: regrouping after climb tops (with TASK-54), then A as a variation on the race's own pace. Details in doc-6 "TASK-51".
<!-- SECTION:FINAL_SUMMARY:END -->

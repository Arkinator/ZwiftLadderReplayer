---
id: TASK-42
title: >-
  Who gets dropped on long climbs and in the finale: a harder pace must drop the
  weaker climbers first
status: Done
assignee: []
created_date: '2026-11-09 23:16'
updated_date: '2026-11-10 02:40'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-38
  - TASK-41
type: feature
ordinal: 42000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-38's plan yardstick: on decisive climbs of 3 min+ and in the finale the sim's answer to "ride it harder" is backwards. Real: a rider 10 % better uphill is kept with the front group +0.074 more often per 0.1 × CP harder (3 min+, held), and gains places in the finale (−0.091 per 0.1 × CP). Sim (W3): selection lever +0.001 / −0.015, place lever 3 min+ +0.033 / +0.068, finale +0.005 / +0.029. A harder pace drops 3–6 points more riders in every fifth of the field alike; the best fifth's W′ at the top falls 0.47 → 0.35, the weakest lose nothing (dropped and on their own pace, or held by the glue at W′ 0 at no further cost). Suspects: the glue, the dropped rider's eased pace and regrouping after the top, the W′ cost of holding the wheel uphill. Also: short decisive climbs ridden at 1.14 × CP against 1.42 real (the pace table doesn't know a climb's length); long climbs over-drop at the sim's own pace (0.383 vs 0.332).

Worked example: Innsbruckring, Pampilho vs SRT Gold Diggers, 4 Nov (finish on a ~475 m climb): home won 30:25, the sim gives home 12 % and ranks the field −0.39 against the real order (winner Danilo Silva, CP 3.03 W/kg and 5.7 W/kg 1-min, ranked 10th; Aidan Bailey, the field's best CP, last, ranked 2nd).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The mechanism that inverts the selection is named, with the sim's per-fifth drops and W′ against the real ones
- [ ] #2 A fix makes the sim's selection and place levers on 3 min+ climbs and the finale match the real ones in sign, calibration slope toward 1 on TASK-38's yardstick
- [x] #3 It is gated on courseBench (all 1,081 and per type) and the 307-race bench; lands only if neither gets worse, else the code is removed and the outcome written in doc-6
- [x] #4 Innsbruckring 4 Nov reported old vs new per rider
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
doc-6 "TASK-42" has the tables. Mechanism (yardstick, 3 min+, by fifths of relT): the drop draw rises
evenly (+8–9 points per fifth at +0.1 × CP); riders lost without a drop draw are the weak ones (17 %
in the weakest fifth, 5 % in the best) and a harder pace saves them (17 → 11 %): moves on the climb
take the glue off and the weakest, at W′ 0 from holding the wheel for free, can't hold, and a harder
pace drains W′ below the 50 % an attack needs. W′ at the top: best fifth 0.47 → 0.34, weakest 0.34 →
0.33 (at 0 already, glued at no cost: 84 → 113 s). The drop model alone gives a selection lever of
+0.012 on the real climbs (real +0.074): it can't carry the lever.

Tried in a scratch worktree (removed): W′ debt for glued riders; the drop model refitted with the
need slope by duration (D1); release at −0.5 / −1 / −2 W′ of debt on every climb or on 3 min+ only;
D1 combinations; the intercept for 3 min+ set on training races. Landed: `climbDebt` in W3 (debt to
−1 W′ while glued; let go in full debt on climbs of 3 min+; drop intercept −0.9 there).

Yardstick (held), landed → new, 3 min+: place lever +0.068 → −0.039, selection −0.015 → +0.011,
calibration slope 0.35 → 0.59, own drops 0.383 → 0.318 (real 0.332). Finale: place +0.029 → +0.010
(still the wrong sign), selection +0.001 → +0.006, slope 0.72 → 0.84. Under 1 min / 1–3 min levers
unchanged (slope 1.00 → 0.61 n.s., 0.57 → 0.65).

Benches: courseBench 0.1185 → 0.1185 (−0.00004 [−0.0005, +0.0004]), no type significantly worse
(mountain −0.0037); the 307 races 0.1211 → 0.1208. With TASK-41's T1 on top: courseBench 0.1174,
307 0.1210, both better than landed (not landed here). Innsbruckring 4 Nov unchanged (its climbs are
under 3 min): home 10.8 → 10.5 % shuffled (12 → 11 % in file order), ranks −0.36 → −0.36.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
On long climbs the sim's selection was inverted by a free glue (riders at W′ 0 held any pace at no
cost) and by moves doing the sorting that a harder pace then silenced. W3 now runs a glued rider's W′
into a debt, lets a rider in full debt go on climbs of 3 min+ and lowers the drop chance there to
keep real drop rates. The 3 min+ levers have the real sign and the calibration slope rose 0.35 →
0.59; the finale's place lever shrank but keeps the wrong sign (AC #2 met on 3 min+, not in the finale). courseBench ties (0.1185), the 307
bench improves (0.1211 → 0.1208). Next: T1 on top (passes both benches now), the short and finale
climbs' intensity by duration.
<!-- SECTION:FINAL_SUMMARY:END -->

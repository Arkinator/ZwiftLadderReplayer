---
id: TASK-70
title: "Groups with a length"
status: Done
assignee: []
created_date: '2026-11-12 20:00'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-69
type: feature
ordinal: 70000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-68: real bunches are strung out over a couple of seconds, but sim groups have no length. So 40 % of the riders the draw drops reach the top of a short climb within 2 s of the block and are still counted in it, and short climbs drop too few (finale < 1 min: real 0.22, the branch 0.12).

Give groups a length: each rider's place in the group is also a gap to its front, from the order the group last changed in, with real bunch lengths by size, speed and grade. Riders at the back start a climb behind, and a drop is a gap that opens from there. Measure the real lengths, the drop rates by climb class and phase, and the gap share at a quarter of the climb (real 0.12, the branch 0.05).

Foundation step on branch `task-68-selection`, measured against real data on TASK-63's training folds (A/B) only. Not gated alone (fix-foundations-first): it stays on the branch if it moves the sim towards real, and the whole branch is retuned and gated once in TASK-73.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Real bunch lengths measured by size, speed and grade
- [x] #2 Groups with a length built on the branch; short climbs' drop rates and the gap share at ¼ against real
- [x] #3 Tests and tsc pass; doc-6 'TASK-70'
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Built on branch `task-68-selection` (b938713, on the merge 4502924 of sim-w1-default); not merged, not deployed, not gated (TASK-73). doc-6 "TASK-70".

**Real bunch lengths** (fold A, 3.2 million gaps in 710,000 2 s chains; checked on fold B): 0.66 s in a pair, 1.13 at 3, 1.51 at 4–5, 1.92 at 6–8, 2.16 at 9+ (6.7–23 m); per place 0.44 s behind the head, 0.45 in front of the last rider, 0.25 between; longest in seconds at the lowest speeds, a little longer up a grade at a speed. Fitted log-linear by place class × ln n, ln/ln² speed, grade (fold B's cells within 0.02 s). Membership follows the chain: real riders 1.5–2 s behind the one ahead are still in the chain 30 s later 84 % of the time (flat; 75 % on climbs), so a sim group's members are all its riders at the real spacing.

**Built:** a group's place is its head's, each rider behind it by the spacing of their place in the order the group last changed in (`engine.ts` BUNCH, spacingS, layOut, riderPos, tailOf); drops leave from the rider's own place; the draft from the group ahead and catching it are to its last rider; crossing times, finishes, the climbs' drop points use the riders' places; live starts at the head; watch.ts draws the engine's places. Tests and tsc pass (plan-baseline's eight-race racing-order guard 0.03 → 0.05).

**Against real (folds A / B):** finale climbs under a minute 0.12 / 0.10 → 0.18 / 0.17 (real 0.19 / 0.22); the last climb of last-km races 0.23 → 0.27 of its foot's block out (real 0.32); front at the line on last-km races 3.0 → 2.8 (real 2.4 / 2.2); place at the foot ordering drops 0.56 → 0.62 (real 0.58–0.59); late climbs leaving the block 0.124 → 0.155 (real 0.183). Short climbs before the finale barely move (0.05 → 0.06, real 0.09–0.10); the gap share at ¼ overshoots (0.05 → 0.17, real 0.11–0.12; the sim's blocks at a short climb's foot are 2.1 s long against 1.8). 60 % of the drawn riders on climbs under a minute still top out in the block: they ride their own pace at 0.99 of the block's W/kg, where real outs are weaker riders at the kept riders' intensity (0.80 of their W/kg). Three ways of capping a dropped rider's pace were screened and removed: none reached real short-climb rates, all overshot long climbs (gaps to 50 s, real 27). Win Brier fold A −0.0002, fold B −0.0002 (n.s.); riders' order unchanged; holders' cost and W′ unchanged.

**For TASK-71:** comebacks rise (into the block foot → top 0.132 → 0.151 early, real 0.124) and the block 1 km out over all races 4.01 → 4.11 (real 3.21): a group within 2 s of a block's tail now counts in its chain (catching at the head instead changes nothing); long-climb dropped riders lose 37 s against a real 27–30 (they ride alone where real ones regroup). For the draw: short-climb drops by ability 0.69 against 0.73–0.76.
<!-- SECTION:FINAL_SUMMARY:END -->

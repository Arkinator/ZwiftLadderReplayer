---
id: TASK-55
title: Leave out non-starters at the start checkpoint
status: Done
assignee: []
created_date: '2026-11-10 21:00'
updated_date: '2026-11-10 19:44'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-52
type: feature
ordinal: 55000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-52: riders who never start (DNS) are still raced at the start checkpoint (from 25 % on they are already left out). 15.9 % of current races have one; it costs ±0.22–0.26 per affected race and 17 % of the start's Brier, symmetric between sides. In the harness and the replay's chance at the gun, race only the riders who start. The planner (before the race) stays as it is: it can't know who won't start.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Start checkpoint (harness and replay page) races only riders with data at the start; planner unchanged
- [x] #2 Start Brier on the 2,785 held races by type, DNS races vs the rest; 307 bench
- [x] #3 Gated under TASK-46's rule; lands only if not worse and no type significantly worse; doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
`live.ts` `gunStart(race, riders, course)`: the race at the gun with only the riders who have data, in the one group at the line. A rider with no data is in no group and scores nothing. Null when all have data or none do, and then the start is ridden from scratch as before. `sim-yardstick.ts` rides its start from it, and test/plan-live.test.ts tests it.

The replay page was already right. Its chance at the gun is the curve's first moment, `startAt(t = 0)`, which never put a rider without data in a group. Checked on race 5716902 (one away DNS): t = 0 gives 0.483, gunStart 0.490, scratch with the DNS rider 0.113. The check used the kernel's simOfRace / livePlan, not a browser. Only the harness, and everything scored on it, carried the error.

Gate (the 2,785 held, on TASK-50's head dab4120): start 0.1677 → 0.1607 (−0.0070 *); the DNS races (337) 0.1906 → 0.1328 *; the other 2,448 bit-identical; mean 0.1170 → 0.1159 (−0.0012 *); no type or finish worse. courseBench 0.1151 → 0.1130 *. Third sample start 0.1780 → 0.1624 *. 307 bench (19 DNS) start +0.0023, mean +0.0004 (both n.s.). The f1be07c gate before the rebase gave the same. Method: the new start was run start-only, and the live checkpoints were spliced from the head's full run. The splice is verified exact.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Landed. The harness's start checkpoint now races only the riders who start (`live.ts` `gunStart`), as `startAt` already did from 25 % on. The planner is unchanged. The replay page's chance at the gun (`startAt(t = 0)`) already left non-starters out, so it needed no change. On the 2,785 held races the start's Brier went 0.1677 → 0.1607 * (DNS races 0.191 → 0.133) and the mean over the checkpoints 0.1170 → 0.1159 *, with no type worse. courseBench went −0.0021 * and the third sample −0.0156 * at the start. The 307 bench moved by a non-significant +0.0023 at the start, from its 19 DNS races. TASK-56's temperature refit should use training runs on this head. See doc-6, "TASK-55".
<!-- SECTION:FINAL_SUMMARY:END -->

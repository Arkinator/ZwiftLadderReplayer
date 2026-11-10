---
id: TASK-44
title: >-
  Short and finale climbs ridden as hard as real ones: climb intensity by
  duration
status: Done
assignee: []
created_date: '2026-11-10 06:39'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-43
type: feature
ordinal: 44000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-38: short decisive climbs are ridden at 1.14 × CP in the sim against 1.42 real; the pace table doesn't know a climb's length. The finale place lever is still backwards after TASK-42 (+0.010 vs real −0.07). Worked example: Innsbruckring 4 Nov (finish on a short climb; the sim ranks the 1-min riders last, home 11 %, rank corr −0.36). Make the climb's intensity depend on its duration (and the finale), fitted on real groups' power on training races; gate on TASK-38's yardstick (under-1-min, 1–3 min and finale rows), courseBench and the 307 bench.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Sim intensity on decisive climbs by duration class matches real (under 1 min, 1–3 min, 3 min+, finale)
- [ ] #2 Yardstick: finale place lever right in sign; <3 min rows not worse
- [x] #3 courseBench and 307 bench not worse than the landed W3 (with T1); else code removed and outcome written in doc-6
- [x] #4 Innsbruckring 4 Nov per rider old vs new
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
doc-6 "TASK-44". Built in a scratch worktree (removed): each listed climb ridden at the levers' L1
intensity (duration × grade × dominance × finale), calibrated per duration bin × finale on 2,500
training races so the sim realises the real intensity, drops on the uncorrected (real) intensity,
with and without T1.

Own intensity on decisive climbs (held), real / W3 / new: under 1 min 1.422 / 1.142 / 1.474, 1–3 min
1.163 / 1.101 / 1.161, 3 min+ 1.020 / 1.025 / 1.020, finale 1.081 / 1.089 / 1.099 (AC #1 met).
Finale place lever: W3 +0.010, intensity alone +0.008, T1 alone −0.004, both −0.005: the line turns
it, not the pace. 1–3 min calibration slope 0.65 → 0.29 (paired −0.36 [−0.75, −0.03]): worse.

Benches against W3 (0de141a): intensity alone courseBench 0.1185 (+0.0001, mountain +0.0026 *), 307
0.1202; with T1 courseBench 0.1173 (−0.0012), 307 0.1206, mountain / uphill +0.031 * (n 8).
Innsbruckring 4 Nov: rank correlation −0.36 → −0.52, home 10.5 % → 10.5 %.

Not landed: the yardstick's 1–3 min row is worse and a course type is significantly worse.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Not landed. Realistic climb intensity by duration makes the sim ride decisive climbs as hard as real
races (under 1 min 1.47 against 1.42 real, was 1.14), and with T1 both benches beat W3, but the
yardstick's 1–3 min calibration gets significantly worse, mountain uphill finishes significantly
worse, and the finale lever turns only through T1 (the line), not through the pace. Plan: decide T1
on the 2,785 held races; then intensity only for climbs under 3 min with the drop intercept re-set for
them; then the sprint model on uphill finishes (Innsbruckring).
<!-- SECTION:FINAL_SUMMARY:END -->

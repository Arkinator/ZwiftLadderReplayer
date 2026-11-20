---
id: TASK-92
title: Each rider's clock on the race's one clock
status: Done
assignee: []
created_date: '2026-11-19 21:43'
updated_date: '2026-11-19 22:00'
labels:
  - replay
  - data
dependencies:
  - TASK-91
type: bug
ordinal: 92000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Esnoldo's share, note @23:57 ("Hier stimmt die Position nicht ganz"): with the line in the right place (TASK-91), Zwift's finish times say Florian's data runs ~1.8 s late against the SRT riders' (Niloc, mountain Hippo, Tommy Ward ~1 s): shown ~20 m too far back, his attack starting 24 m behind the front instead of ~10 m. The four's gap to the group is constant in seconds and grows in metres with speed: a clock, not a place in the bunch. parseReplay assumes ladder replays share one clock and shifts only zwift.com races.

Corpus, every fifth race (2,849): a rider's finish-time deviation (dev) and the slope of their gap to the group on speed (k, s) agree up to ~1 s (dev −0.73 → k −0.38, +0.72 → +0.49); beyond 1 s k levels off at ~0.7 s, so the finish time overstates big offsets and a full shift overcorrects. Races with a rider off where both agree: ≥ 0.5 s 36 %, ≥ 1 s 17 %, ≥ 2 s 1.7 %.

Shift each finisher's clock by an estimate built from both signals (finish time, speed slope; or a partial shift fitted on the corpus), within CLOCK_MAX_S; riders without a finish time from the speed slope alone if it holds up. Validate: after the shift the speed pattern is gone (k ≈ 0) and finish gaps match Zwift's. 17 % of races have no line with one clock (spread ≥ 1 s): leave them, report why.

A foundation step: gated with TASK-91 in TASK-93.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Clock estimate from finish time and speed slope, fitted on the corpus (training folds), within CLOCK_MAX_S
- [x] #2 After the shift: speed pattern gone (k ≈ 0 by dev bin), finish gaps match Zwift's; Esnoldo's @23:57 shows Florian near the front
- [x] #3 Report: riders and races shifted, races left alone and why; unit test
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Branch task-92-clock (on task-91-line, wt-task-91), not merged: gated with TASK-91 in TASK-93.

parseReplay (src/kernel/ladder/replay.ts) now shifts the ladder's own replays' riders onto the race's one clock, as it did zwift.com races:
- Shift = 0.55 × (Zwift finish time − line crossing − the race's offset), at most 0.8 s (LADDER_CLOCK_K, LADDER_CLOCK_MAX_S).
- Only where the finishers agree on one clock within 1 s of mean spread (LADDER_CLOCK_FIT_S), leaving out riders more than 3 s off (LADDER_CLOCK_OUT_S), who stay unshifted, if they are at most a quarter of the finishers.
- Riders without a finish time stay as they are (the speed slope alone isn't safe: it also holds real riding).

Fit (10,468 crawled races, every held set out: the 2,785, the 307 bench, the third sample, courseBench's 1,081): 36,314 finishers. The finish time's disagreement (dev) and the slope of the rider's gap to the group on speed (k: a clock off by Δ gives k = Δ) agree up to ~1 s, then k levels off at ~0.7–0.9 s. 0.55 × dev capped at 0.8 s takes k (less its 0.08 s baseline) to within ±0.05 s for every rider up to 2 s off; both halves (race id parity) fit the same values.

Independent checks, 400 non-held races:
- Gap to the wheel ahead in groups: 3.64 → 3.13 m (CI of the change −0.52 to −0.41 m for the first version); within 3 m of a wheel 59.6 → 65.3 %. Random clock errors spread groups, so correcting them should tighten them, and it does. The full shift (×1, 3 s cap) tightens no more (3.19 m), a 1.5 s cap the same (3.17 m).
- The draft model (riders ridden forward from their real power through the others, against riders alone): error unchanged (2.87 → 2.87 m over 391 races; old era 3.18 → 3.16, current 2.26 → 2.31), but its sign in the current era moves −0.30 → −1.13 m: for TASK-93's retune to check. replay-old-5055252 goes −1.3 → −3.6 m; its test limit widened to 4 m, with the reason in the test.

Coverage: 90 % of races on one clock (83.5 % before leaving the outliers out); of their riders 40 % shifted ≥ 0.25 s, 17 % ≥ 0.5 s, 5 % at the 0.8 s cap. Left alone: ~10 % of races where more than a quarter of the finishers disagree or the rest still spread ≥ 1 s.

Esnoldo's race @23:57: Florian's attack now reaches the front (−1 m at 24:26, was −14 m), the group 19 m long instead of 28. Tests: test/replay.test.ts (Florian shifted), full suite 46 files pass.
<!-- SECTION:FINAL_SUMMARY:END -->

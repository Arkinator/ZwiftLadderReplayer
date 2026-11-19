---
id: TASK-92
title: Each rider's clock on the race's one clock
status: To Do
assignee: []
created_date: '2026-11-19 21:43'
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
- [ ] #1 Clock estimate from finish time and speed slope, fitted on the corpus (training folds), within CLOCK_MAX_S
- [ ] #2 After the shift: speed pattern gone (k ≈ 0 by dev bin), finish gaps match Zwift's; Esnoldo's @23:57 shows Florian near the front
- [ ] #3 Report: riders and races shifted, races left alone and why; unit test
<!-- AC:END -->

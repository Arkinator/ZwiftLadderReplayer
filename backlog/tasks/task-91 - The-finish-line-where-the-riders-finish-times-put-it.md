---
id: TASK-91
title: The finish line where the riders' finish times put it
status: Done
assignee: []
created_date: '2026-11-19 21:43'
updated_date: '2026-11-19 21:51'
labels:
  - replay
  - data
dependencies: []
type: bug
ordinal: 91000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Esnoldo's share (gist f80ac90a…, SRT Plonkers vs SNOW Limit, Downtown Eruption, 19 Nov): the line sits at the stated 19,939 m, but every rider stops pedalling at about 19,840 m and their Zwift finish times agree on one clock only with the line at about 19,830 m (mean |dev| 0.53 s there, 1.98 s at the stated line). parseReplay's finishLine only searches when a finisher stops more than SHORT_M short of the stated line, and only 200 m back; here everyone rolls on past it, so line times are taken after 110 m of coasting (Florian's winning margin 3.7 s instead of Zwift's 6.8 s).

Corpus (shares-crawled, 14,244 ladder races): 1,834 (12.9 %) have a line that fits clearly better (≥ 0.5 s less spread) at least 20 m before the stated one; about 1,570 of them are never searched today; most 50–150 m out, some 300–400 m.

Search for the line also when the finishers roll past the stated length, and further back (to ~600 m), moving it only when the finish times clearly agree better (threshold set on the corpus so races whose stated line is right keep it). Validate on real replays: where riders stop pedalling, and the finish gaps against Zwift's.

A foundation step: gated with TASK-92 in TASK-93.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Line search also when finishers roll past the stated length, to ~600 m back, with a threshold set on the corpus
- [x] #2 Esnoldo's race: line at ~19,830 m, finish gaps match Zwift's
- [x] #3 Corpus report: races whose line moves, by how far; races whose stated line was right keep it; unit test
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Branch task-91-line (wt-task-91), not merged: gated with TASK-92 in TASK-93.

finishLine (src/kernel/ladder/replay.ts) now always searches for the line where Zwift's finish times agree on one clock, to LINE_SEARCH_M = 400 m before the stated length (was 200 m, and only when a finisher stopped short):
- Finishers roll past the stated length: the line moves only if the mean spread drops by LINE_MOVE_S = 0.2 s or more.
- A line further back than 200 m counts only if the spread there is under LINE_FIT_S = 1 s; otherwise races with short finishers keep the old 200 m search, the rest keep the stated line.
- The many candidates use a bisection crossing (crossingAt).

Threshold set on the corpus against an independent signal, where the finishers stop pedalling: with ≥ 0.2 s better agreement and ≥ 20 m back, riders stop at the moved line in 72 % of races, at the stated one in 19 %; below 0.2 s the two lines are ~15 m apart.

Corpus (shares-crawled, 14,596 races parsed, against the parser before):
- Line moved ≥ 20 m: 2,486 races (17.0 %); never later.
- 20–100 m: 1,467 races, spread 0.92 → 0.39 s, riders stop within 30 m of the new line in 80 %.
- 100–200 m: 890, 1.69 → 0.37 s, 74 %.
- 200–400 m: 119, 2.15 → 0.40 s, 48 %.
- Lines found beyond 400 m (10 races) didn't match where riders stop: hence the cap.
- 82.8 % of races agree on one clock within 1 s; the rest keep a line that doesn't (late joiners, odd finish times: TASK-92's report).

Esnoldo's race (replay-gist-f80ac9.zra, local fixture): line 19,939 → ~19,830 m, spread 1.98 → ~0.5 s; Florian's remaining ~1.5 s is his clock (TASK-92). New test in test/replay.test.ts; full suite 46 files pass.
<!-- SECTION:FINAL_SUMMARY:END -->

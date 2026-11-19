---
id: TASK-91
title: The finish line where the riders' finish times put it
status: To Do
assignee: []
created_date: '2026-11-19 21:43'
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
- [ ] #1 Line search also when finishers roll past the stated length, to ~600 m back, with a threshold set on the corpus
- [ ] #2 Esnoldo's race: line at ~19,830 m, finish gaps match Zwift's
- [ ] #3 Corpus report: races whose line moves, by how far; races whose stated line was right keep it; unit test
<!-- AC:END -->

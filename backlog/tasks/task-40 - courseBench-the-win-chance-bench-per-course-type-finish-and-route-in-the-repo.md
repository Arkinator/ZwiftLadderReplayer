---
id: TASK-40
title: >-
  courseBench: the win-chance bench per course type, finish and route, in the
  repo
status: Done
assignee: []
created_date: '2026-11-09 22:21'
labels:
  - race-planner
  - bench
dependencies: []
type: task
ordinal: 40000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The 307-race bench is too small for niche work (10 mountain races). courseBench scores every candidate on the current epoch's md5-held races (1,081; race id md5 mod 5 == 0, dated ≥ 2025-12-01), riders shuffled, ZwiftPower bests, mean Brier over the six checkpoints, by course type (flat / rolling / hilly / mountain / crit), finish (uphill: a climb of 25 m+ ending within 300 m of the line) and route (15+ races). One type and finish per route (majority). Paired race bootstrap of the last two runs.

First table (9 Nov, see doc-6): ZwiftPower bests help every type (all 0.125 → 0.118); TASK-37 neutral overall (+0.000), its weak spots crit (+0.004) and rolling / uphill finish (+0.024*, n 15), its gains mountain and Power Punches (−0.025*).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 scripts/coursebench-meta.ts writes each crawled race's course (route, date, laps, climbs) to a jsonl outside git
- [x] #2 scripts/coursebench.py prep writes the race list; score prints the tables by type, finish, type × finish and route
- [x] #3 Outputs stay out of git (race ids and chances only, in the job tmp or an OUTDIR)
- [x] #4 Doc-6 holds the first table and how to run it
<!-- AC:END -->

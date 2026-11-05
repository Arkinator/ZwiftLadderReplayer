---
id: TASK-31
title: 'Planner: faster search, a light run record (doc-5 step 7)'
status: Done
assignee: []
created_date: '2026-11-05 14:55'
labels:
  - planner
  - performance
dependencies:
  - TASK-30
documentation:
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
type: task
ordinal: 31000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Step 7 of doc-5. The search (search.ts scoreRange) rides thousands of runs and uses only who won; each run still records every checkpoint for every rider and allocates as the planner's full runs do. A light record (finish times and what the score needs) and fewer allocations per run should give 20–30 % more runs per second: more generations, or a deeper search in the same time. Same results on the same seeds.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Benchmark: runs per second of scoreRange on the fixtures, before and after
- [x] #2 Light record for the search's runs, identical scores on the same seeds (test)
- [x] #3 Deployed if faster; numbers in doc-5
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The search scores 21 % more runs per second (214 → 260 on the 8 fixtures, scripts/search-bench.ts), with every run's result unchanged (same checksum). The checkpoint record was a small part; the gains came from profiling: W2's tracker unrolled, the pace table looked up once per group and second, the "move under way in the group" check per group (reset when a move starts or ends), light runs for the search (no checkpoints; a test checks they finish as full runs), and "who's up the road" without allocations. Details in doc-5 step 7.
<!-- SECTION:FINAL_SUMMARY:END -->

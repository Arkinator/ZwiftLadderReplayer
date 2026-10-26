---
id: TASK-6
title: 'Planner: Web Worker runner'
status: Done
assignee: []
created_date: '2026-10-26 07:07'
updated_date: '2026-10-26 14:20'
labels:
  - race-planner
milestone: m-0
dependencies:
  - TASK-1
references:
  - vite.config.ts
documentation:
  - backlog/docs/race-planner/doc-1 - Race-Planner-overview.md
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Run the sim in a Web Worker inlined into the single-file build (bookmarklet). Progressive progress (n / 1,000), cancel and restart on edit. Measure speed; WebAssembly only if too slow.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Worker works in the deployed single-file build
- [x] #2 Progress messages and cancel
- [x] #3 1,000 paired runs of a typical fixture under ~3 s on a laptop, or a WASM decision recorded
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Worker: features/plan/sim.worker.ts (?worker&inline), SimClient (features/plan/simClient.ts), serve() in kernel/plan/runner.ts; on-thread fallback. Steps of 20 runs with progress; newer request/cancel stops the running one. Baseline runs kept per context (4 entries). Chrome, Issendorf fixture: 1,000 paired runs 3.1 s cold, 1.7 s per edit with the baseline kept: no WASM. Checked in the built fixture.html (vite preview): baseline through the worker, progress n / 300, reaction switch mid-run.
<!-- SECTION:NOTES:END -->

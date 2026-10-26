---
id: TASK-6
title: 'Planner: Web Worker runner'
status: To Do
assignee: []
created_date: '2026-10-26 07:07'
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
- [ ] #1 Worker works in the deployed single-file build
- [ ] #2 Progress messages and cancel
- [ ] #3 1,000 paired runs of a typical fixture under ~3 s on a laptop, or a WASM decision recorded
<!-- AC:END -->

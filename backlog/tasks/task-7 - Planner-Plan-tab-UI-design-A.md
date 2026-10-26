---
id: TASK-7
title: 'Planner: Plan tab UI (design A)'
status: To Do
assignee: []
created_date: '2026-10-26 07:07'
labels:
  - race-planner
milestone: m-0
dependencies:
  - TASK-5
  - TASK-6
references:
  - 'https://claude.ai/artifact/JACAKikaDTdx5KGitMhx9r'
  - backlog/docs/race-planner/design/Main.dc.html
  - backlog/docs/race-planner/design/PlanMobile.dc.html
  - backlog/docs/race-planner/design/States.dc.html
documentation:
  - backlog/docs/race-planner/doc-1 - Race-Planner-overview.md
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Full dashboard per Main.dc.html and PlanMobile.dc.html: plans list, profile control (climb or km range, move markers, group timeline, hover card), move editor, opponent assumptions, headline, groups after the move, why it fails, rivals, riders table, footer. Light/dark, phone width.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 All panels of Main.dc.html wired to real results
- [ ] #2 States: no plan, running (dimmed), GUESSED / NO DATA, no profile
- [ ] #3 Works at 390 px without sideways scroll; light and dark
<!-- AC:END -->

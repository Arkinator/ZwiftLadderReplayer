---
id: TASK-7
title: 'Planner: Plan tab UI (design A)'
status: Done
assignee: []
created_date: '2026-10-26 07:07'
updated_date: '2026-10-26 14:40'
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
- [x] #1 All panels of Main.dc.html wired to real results
- [x] #2 States: no plan, running (dimmed), GUESSED / NO DATA, no profile
- [x] #3 Works at 390 px without sideways scroll; light and dark
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Built per design A: plans bar, course panel (climb/range/finish picking, move pins and spans, group and gap timelines vs baseline, hover readout), builder (attack/orders/sprint/hard test editors, bunch climbing pace next to the attack intensity, opponent assumptions), headline, groups after the move + Sankey, why it fails, rivals, riders table, footer. Auto re-run 250 ms after edits via SimClient.plan, 1,000 runs with progress. No-move plans reuse baseline runs (no second ride). States: no plan, running (dimmed), Guessed/No data, no profile (flat at fixture or route distance). Light/dark toggle; phone tabs; no sideways scroll at 390 px (checked in Chrome on the Issendorf fixture). Rivals have no plan of their own: they race per behaviour.
<!-- SECTION:NOTES:END -->

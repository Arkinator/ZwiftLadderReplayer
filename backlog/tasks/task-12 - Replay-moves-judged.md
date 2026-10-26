---
id: TASK-12
title: 'Replay: every attack judged against the win chance'
status: Done
assignee: []
created_date: '2026-10-26 19:55'
labels:
  - race-planner
milestone: m-0
dependencies:
  - TASK-6
documentation:
  - backlog/docs/race-planner/doc-1 - Race-Planner-overview.md
ordinal: 12000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
User request: in a replay we know the time and how every rider performed; judge each attack with a button that shows what the move did to the winning chances. The race as it stood at any second is ridden on to the line many times by the planner's model: a win-chance curve through the race, and per attack the chance before and after it, and what it was worth (with and without it on the same draws).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A Moves button in a ladder replay opens the judged moves
- [x] #2 Win-chance curve through the race, with the attacks marked
- [x] #3 Per attack: win chance and team points before → after, and what it was worth; a row jumps to the moment
<!-- AC:END -->

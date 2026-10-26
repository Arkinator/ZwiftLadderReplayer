---
id: TASK-4
title: 'Planner: rider AI from digests'
status: To Do
assignee: []
created_date: '2026-10-26 07:07'
labels:
  - race-planner
milestone: m-0
dependencies:
  - TASK-3
references:
  - src/kernel/scout/digest.ts
  - src/kernel/scout/phenotype.ts
documentation:
  - backlog/docs/race-planner/doc-1 - Race-Planner-overview.md
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Per-rider behaviour parameters from RaceDigest: attack rate and where, follow rate (oppAttacksFollowed/Seen) and latency, closes, sprint toLineM. Rules: follow/let go by W′ and threat, sit in when a teammate is away, chase, sprint. Rival reaction level passive/realistic/aggressive. GUESSED flag for <10 races.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Behaviour parameters derived per rider with sensible defaults
- [ ] #2 Reaction level setting changes follow/chase rates
- [ ] #3 GUESSED flag for riders with fewer than 10 races
<!-- AC:END -->

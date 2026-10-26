---
id: TASK-4
title: 'Planner: rider AI from digests'
status: Done
assignee: []
created_date: '2026-10-26 07:07'
updated_date: '2026-10-26 12:47'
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
- [x] #1 Behaviour parameters derived per rider with sensible defaults
- [x] #2 Reaction level setting changes follow/chase rates
- [x] #3 GUESSED flag for riders with fewer than 10 races
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
behaviour.ts: per-rider racing from digests (attack rate/where/climb/duration/power, follow rate and latency, chase readiness from closes, sprint launch), shrunk to the field's typical (8 shared races, 77 riders); GUESSED under 10 races; reaction passive/realistic/aggressive scales rivals' follow and chase (0.5/1/1.5). Baseline takes optional behaviour: attacks, follow or let go, sit in behind teammates, chase opponents, group cohesion on climbs, sprint from the rider's launch. Planner: digests and the user's team passed from Scout; reaction buttons; Guessed flags; how they race in the tip. 8 races: winner 7/8, off by 3.1 (unchanged), rho 0.41 from 0.37. Latency is derived but not raced yet. Front group at the line still too small in races that stay together (doc).
<!-- SECTION:NOTES:END -->

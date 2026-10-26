---
id: TASK-2
title: 'Planner: hard test on a climb (first shippable)'
status: To Do
assignee: []
created_date: '2026-10-26 07:07'
labels:
  - race-planner
milestone: m-0
dependencies:
  - TASK-1
references:
  - 'https://claude.ai/artifact/JACAKikaDTdx5KGitMhx9r'
  - backlog/docs/race-planner/design/States.dc.html
  - backlog/docs/race-planner/design/Main.dc.html
  - src/features/scout/ScoutView.tsx
documentation:
  - backlog/docs/race-planner/doc-1 - Race-Planner-overview.md
priority: high
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Everyone starts a chosen climb fresh, rides it flat out, then on to ~2 km past the top. Many runs with form noise. Minimal Plan tab with clickable climbs and the hard-test result card (States artboard). Calibrate draft/W′ against past replays on the same route.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Per rider: share of runs in the front group at the top and 2 km later
- [ ] #2 Distribution of front group size (2–3 / 4–6 / 7+), average riders per team in front
- [ ] #3 Plan tab next to Replay/Scout shows the profile, climbs selectable, result card in the design's style
- [ ] #4 Checked against at least one real replay on the route; parameters noted
<!-- AC:END -->

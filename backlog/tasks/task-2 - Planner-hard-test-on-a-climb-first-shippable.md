---
id: TASK-2
title: 'Planner: hard test on a climb (first shippable)'
status: Done
assignee: []
created_date: '2026-10-26 07:07'
updated_date: '2026-10-26 10:34'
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
- [x] #1 Per rider: share of runs in the front group at the top and 2 km later
- [x] #2 Distribution of front group size (2–3 / 4–6 / 7+), average riders per team in front
- [x] #3 Plan tab next to Replay/Scout shows the profile, climbs selectable, result card in the design's style
- [x] #4 Checked against at least one real replay on the route; parameters noted
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Kernel: src/kernel/plan/hardtest.ts (fresh at the foot, flat out to the top pacing CP + W′/time left, holding the wheel; then CP for 2 km; 500 runs, form ±3%; front group = riders crossing <2 s apart). UI: src/features/plan/Planner.tsx, opened by the Plan button in Scout's header (fixtures with a route profile), over Scout like a replay; Esc/Scouting go back. Checked in Chrome at 1300 and 390 px.

Validation (replays from the user's gists, saved as replay-gist-*.html, git-ignored): physics holds on all four new races (drag ×0.96–1.02, draft 8–15%). The splits can't be checked yet: the routes are near-flat (climbs of ~15 m) and nobody rode them flat out; the groups together at the foot stayed together. Learned: W′ fitted from 2–20 min only overrates the reserve on short climbs; the fit now includes the 60 s best. Still wanted: a replay with a real climb ridden hard (Alpe, Innsbruck KOM, Epic KOM), or attack segments from the digests (TASK-4).
<!-- SECTION:NOTES:END -->

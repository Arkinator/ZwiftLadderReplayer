---
id: TASK-16
title: 'Physics eras: replays from before Zwift''s drafting update of Nov 2025'
status: To Do
assignee: []
created_date: '2026-10-31 07:30'
labels:
  - physics
dependencies:
  - TASK-15
ordinal: 16000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Zwift changed its draft physics with game 1.102: the drafting update announced 2025-11-24 made the draft slope-aware, slightly stronger on climbs and much stronger on descents. Zwift says flats are unchanged ([forum](https://forums.zwift.com/t/drafting-update-november-2025/659439/1), [Zwift Insider](https://zwiftinsider.com/drafting-update/)). Wattson analyses replays from both sides of the change with one physics, and TASK-15's numbers are fitted on races from after it (live logs of Oct 2026).

## The evidence
Zwift Ladder Buddy (T-71) fitted air drag and the course's height scale from power against speed on 9,030 crawled ladder replays (ml/replay_physics.py, ml/era.py). It used the current draft model and profile weights. Ladder replays give altitude in metres, so the height scale should come out at about 1. Where the energy doesn't balance, the scale hits the bottom of its range (×0.8). Share of races at the bottom:

| Races from | Races | At ×0.8 |
|---|---|---|
| 2025-04 to 05 | 581 | 50–56 % |
| 2025-06 to 08 | 1,218 | 30–43 % |
| 2025-09 to 11-23 | ~1,400 | 20–29 % |
| 2025-11-24 to 30 | 128 | mixed, 0–100 % per day (riders updating) |
| 2025-12-01 onwards | 5,643 | 0–8 % per day, 2 % per month from Feb 2026 |

The edge races climb no differently from the rest (median 8.9 m per km in both), so a flat course doesn't explain it. The step on 1 December matches the update. The gradual fall before it is unexplained; one candidate is that the rider weights come from today's profiles, which drift further from the truth the older a race is.

## What to do
- Give every replay a physics era from its race date:
  - before 2025-11-24: old;
  - 2025-11-24 to 30: transition;
  - from 2025-12-01: current.
- The planner, the power correction, the gear check and the draft estimate use the current physics (TASK-15) for current races. For old races, use the draft without slope dependence, with flat numbers as in TASK-15; Zwift says flats didn't change. Fit the old slope behaviour on old replays if it matters.
- Show the era in the replay. Results from old and transition races that depend on physics should say so.
- Live use needs none of this: every live race is current.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Era from the race date (old / transition / current, cutovers 2025-11-24 and 2025-12-01) in one place in the kernel
- [ ] #2 Planner, correction, gear check and draft estimate pick their draft model by era
- [ ] #3 A fixture from before Nov 2025 and one from after; the physics test checks each against its own era
- [ ] #4 The replay shows the era; physics-based results from old or transition races are marked
- [ ] #5 analysis.md documents the eras; ANALYSIS_VERSION bumped if an analysis output changes
<!-- AC:END -->

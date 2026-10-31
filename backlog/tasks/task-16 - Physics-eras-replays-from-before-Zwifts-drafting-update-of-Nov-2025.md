---
id: TASK-16
title: 'Physics eras: replays from before Zwift''s drafting update of Nov 2025'
status: Done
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
- [x] #1 Era from the race date (old / transition / current, cutovers 2025-11-24 and 2025-12-01) in one place in the kernel
- [x] #2 Planner, correction, gear check and draft estimate pick their draft model by era
- [x] #3 A fixture from before Nov 2025 and one from after; the physics test checks each against its own era
- [x] #4 The replay shows the era; physics-based results from old or transition races are marked
- [x] #5 analysis.md documents the eras; ANALYSIS_VERSION bumped if an analysis output changes
<!-- AC:END -->

## Implementation Notes
<!-- SECTION:NOTES:BEGIN -->
model/era.ts: physicsEra(date) (old / transition / current; no date: current) and eraNote. model/draft.ts: DRAFT_NET per era, by grade (descending ≤ −2 %, flat ±1.2 %, climbing ≥ 2.5 %, in proportion between).

Measured on 140 crawled ladder replays from Ladder Buddy (60 old, Apr–Nov 2025; 20 transition; 60 current), every rider ridden forward from their real power for 30 s with Zwift's draft (TASK-15) scaled by k; k where riders in the draft drift as little as riders alone:
| Era | Descending | Flat | Climbing |
|---|---|---|---|
| old | 0.47 | 0.48 | 0.64 |
| transition | 0.40 | 0.44 | 0.75 |
| current | 0.38 | 0.47 | 0.66 |
Solo drag against the model: ×1.025 old, ×1.025 transition, ×1.021 current (medians per race). So on ladder replays the draft barely differs by era; if anything the old one is a little stronger descending, not weaker. What breaks Ladder Buddy's energy balance on old races isn't the draft, and it isn't solo drag either.

- Correction and bike check: draftField uses the race's era. The planner uses the current era. The draft estimate (analysis/draft.ts) fits CdA on the rider's solo riding and needs no draft model, so no era; no analysis output changed (ANALYSIS_VERSION stays).
- Fixtures: replay-old-5179055.html (2025-11-07) and replay-old-5055252.html (2025-07-21), copied from Ladder Buddy's crawl (gitignored). test/plan-replay.test.ts rides each in its own era: drafted riders within 2.5 m of riders alone after 30 s (−1.3 to +1.8 m), against 4–11 m behind without the draft.
- UI: "old physics" / "physics update week" in the replay header with the explanation on hover; a note at the top of the power correction and equipment windows. On the phone only the windows show it.
<!-- SECTION:NOTES:END -->

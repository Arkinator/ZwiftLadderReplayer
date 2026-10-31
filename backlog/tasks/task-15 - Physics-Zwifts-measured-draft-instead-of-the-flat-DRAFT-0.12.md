---
id: TASK-15
title: 'Physics: Zwift''s measured draft instead of the flat DRAFT = 0.12'
status: Done
assignee: []
created_date: '2026-10-31 07:01'
labels:
  - physics
dependencies: []
ordinal: 15000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Wattson's draft is too weak, and it's modelled three different ways. Zwift Ladder Buddy (T-71) fitted Zwift's own draft on its live logs: 5 races, 454k samples at 5 Hz, every race rider's position (x/y and event distance), speed, power and Zwift's `draft` field (watts saved). The numbers are below. Method and sources: ../zwiftLadderBuddy/ml/draft_fit.py, ml/physics_fit.py, docs/zwift-physics-research.md.

## Where Wattson models the draft today
- plan/engine.ts: `DRAFT = 0.12`, group average `aeroShare(n) = 1 − 0.12·(n−1)/n`, `BIKE_KG = 8`, `CRR = 0.004`, `RHO = 1.225`. Checked in test/plan-replay.test.ts against replays by the median power ratio on a wheel against alone (± 0.06).
- model/correction.ts: a single wheel, 33 % (`DRAFT_FACTOR` 0.67) to 2.5 m, linear fade to 12 m, no pack effect.
- gear/race.ts and model/correction.ts: `IN_DRAFT = 0.9` (in the draft below 90 % of the air drag).
- analysis draft.ts: saving estimated from a CdA fitted on solo riding (independent of Zwift's model).

## The measured draft
The draft is a share of air drag, so the watts saved grow with v³. ½ρCdA ≈ 0.20 W/(m/s)³ (ρCdA 0.34–0.43 per rider, median 0.40; fit ρ·CdA as one number).

Per rider, when positions are known:
```
share = S(n) · F(gap) · exp(−(side / 2.24 m)²) · K
  n    riders within 20 m ahead: S = 0.164 (1), 0.343 (2), 0.439 (3+)
  gap  to the nearest rider ahead: F = 1 up to 6.3 m, then exp(−(gap − 6.3) / 5.93 m)
  side sideways offset to that rider; without positions use × 0.90 (the mean on the wheel)
  K    0.46 when the rider ahead holds burrito or ghost (flags2 & 0xF = 4 / 6), else 1
air drag = ½ρCdA · v³ · (1 − share)
```
Caveat: S was fitted against a fixed ½ρCdA of 0.186. Against each rider's own fitted value (median 0.20) the shares come out about 7 % lower; the group table below already uses each rider's own value. Ladder Buddy will refit S that way. Fitted with leave one race out. The parameters barely change from fold to fold (s1 0.15–0.18, s2 0.30–0.37, s3 0.43–0.45, g0 5.8–7.0 m, L 5.3–6.2 m).

Error in draft watts per sample, races left out:
| Model | Mean error | Bias |
|---|---|---|
| flat 12 % within 2 s | 50 W | −39 W |
| Zwift Insider table 24 / 32 / 39 % | 31 W | −4 W |
| the formula above | 30 W | +1 W |

About 15 % of samples read 0 W even right on the wheel. That's unexplained, and it's the floor on the error.

Group average, where only group size is known (the planner). This is the mean share over all riders in the group, front rider included:
| n | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|
| measured | 0.11 | 0.17 | 0.16 | 0.19 | 0.24 | 0.23 | 0.25 | 0.27 | 0.30 |
| today 0.12·(n−1)/n | 0.06 | 0.08 | 0.09 | 0.10 | 0.10 | 0.10 | 0.11 | 0.11 | 0.11 |

By place in a group of 5 or more: 0.03, 0.16, 0.24, 0.28, 0.32, 0.34, 0.36, 0.37 (1st to 8th). The mean over the first n places matches the table above, so the planner could use `aeroShare(n) = 1 − mean(PLACE_SHARE[0..n−1])`.

What this does in a simulation: Ladder Buddy integrated each rider forward from the real power, then compared the distance ridden (median error, metres):
| | 30 s | 60 s | 300 s |
|---|---|---|---|
| Zwift's logged draft | 5 | 8 | 22 |
| the formula above | 6 | 9 | 18 |
| flat 12 % | 8 | 16 | 61 |

Other physics found on the way:
- **Mass:** profile weight plus 0–2 kg fits better than plus 8 kg.
- **Crr per surface:** see the research doc §3 (brick 0.0055, wood and cobbles 0.0065, road wheels on dirt 0.016).
- **Height scale:** ladder replays' altitude is in metres (scale 1.05); raw Zwift z is not (×1.5 to ×2.05 per course).
- **No slope effect** seen from −3 % to +3 % grade. Zwift says the draft is slope-aware since Nov 2025, so recheck with descents.
- **Big fields:** the 57-rider field fits worst (54 W). Pack depth beyond 3 riders ahead isn't modelled.

Why the replay test passes with 12 %: a median power ratio on a wheel against alone measures the share of *total* power, which includes gravity, rolling, surges and power-ups. That's smaller than the share of air drag.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 plan/engine.ts: DRAFT and aeroShare replaced by the place table (group mode); BIKE_KG from the fit
- [x] #2 model/correction.ts: the per-rider formula (riders within 20 m, gap, side offset, burrito/ghost) instead of the single 33 % wheel
- [x] #3 gear/race.ts and correction.ts: IN_DRAFT rechecked against the new shares
- [x] #4 test/plan-replay.test.ts measures the share of air drag, not of total power, and checks the new numbers
- [x] #5 analysis.md Draft section and the planner docs updated; ANALYSIS_VERSION bumped if an analysis output changes
- [x] #6 Before/after on the replay fixtures: the planner's finishing gaps and the correction's track against the real ones
<!-- AC:END -->

## Implementation Notes
<!-- SECTION:NOTES:BEGIN -->
2026-10-31: model/draft.ts holds the formula (draftShare) and the place table (groupShare). The correction (and with it the bike comparison) uses it: riders within 20 m ahead, gap, sideways offset from x/y against the course line (Positions.side). Burrito/ghost is left out: replays don't say who holds which power-up.

Checked by riding every rider forward from their real power for 30/60/300 s on 8 ladder replays (median distance off, m, +8 kg bike):
| | 30 s | 60 s | 300 s |
|---|---|---|---|
| no draft | 5.2 | 13.4 | 82 |
| single wheel 33 % (before) | 5.2 | 9.3 | 25 |
| flat 12 % | 4.7 | 11.0 | 46 |
| formula | 5.1 | 8.8 | 19 |
Scaling the formula by 0.85 or 1.15 changes little (22 / 17 m), so it stays as fitted. Bike +1 kg drifts more than +8 kg (22 against 19 m at 300 s), so BIKE_KG stays 8.

Static fits disagree: a median power ratio, or 5 s energy windows, on ladder replays read only 5–12 % in a pack. On Ladder Buddy's own logs the energy windows read about 0.6 × Zwift's draft field (Zwift says riders sit up in the draft, PD4.1). Riding forward is what the correction does, and there the formula wins.

IN_DRAFT 0.9 stays: it is a single wheel up to about 9 m back with both models.

**Not done (#1):** with groupShare in plan/engine.ts the planner gets worse: finishing gaps on ten shared races off by 65 s instead of 58 s, winners 6 % too fast instead of 3 %, front group still 1.4 riders against 3.1 real, and plan-behaviour's late-attack test fails. The planner's pace was tuned around 12 %. Switching waits on recalibrating it.

2026-10-31, with TASK-16: the forward rides above were 300 s long, and over minutes a draft too strong corrects itself (a rider who gets ahead of the wheel loses it), so it looked best. Over 30 s, against the drift of riders alone, the formula at full strength is about twice too strong: on 140 crawled replays riders in the draft drift no more than alone with 0.47 of it on the flat, 0.66 climbing, 0.38 descending (model/draft.ts DRAFT_NET; Zwift sits riders up in the draft, which costs some of it back). The correction uses that now, IN_DRAFT is 0.95 (a single wheel up to about 8 m), and the planner uses the place table times it (#1): about 12 % in a group of eight on the flat, so its finishing gaps are as before (58.0 s off against 58.1 s), now on the measured model.
<!-- SECTION:NOTES:END -->

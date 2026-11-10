---
id: TASK-47
title: >-
  A power-duration model in the engine: each rider's full curve (OmPD or Pinot &
  Grappé log-linear) instead of CP + W′ alone
status: To Do
assignee: []
created_date: '2026-11-10 08:45'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-45
references:
  - src/kernel/plan/rider.ts
  - src/kernel/model/wbal.ts
  - src/kernel/plan/w2.ts
  - backlog/docs/race-planner/doc-6 - Climb-selections.md
type: feature
ordinal: 47000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The engine runs every rider on the 2-parameter critical power model, P = CP + W′/t. CP and W′ are a straight-line fit of the 60 s–20 min bests (rider.ts, model/wbal.ts fitCriticalPower), W′ is capped by the 1-min best, and Skiba's W′ balance runs during the race. Sprint powers (p5, p15) are separate. Since TASK-37 each rider also carries their bests curve (5 s–20 min, log-interpolated; w2.ts bestFor), but only the drop model and the sprint model read it.

The 2-parameter model is wrong at both ends:
- Under ~2 min, the whole effort hangs on one W′ number, and the curve's shape is thrown away. A 40 s all-out finishing climb is capped by W′. On the Leg Snapper, 4 Nov, the real riders did 2.0–2.4 × CP for 42–46 s, and the sim did 1.5–1.85 × CP. TASK-45 measured that the finale's order follows the riders' 30–40 s bests (rank corr ~0.40), while the sim gets 0.17.
- Over ~20–30 min, it overstates sustainable power: no fatigue or endurance slope.

Fit a power-duration model on each rider's full bests curve and run the engine on it:
- Candidates: OmPD (Puchowicz et al. 2020), Morton's 3-parameter CP, and a Pinot & Grappé record-power-profile log-linear fit (P vs log t, with the slope as endurance index) for the aerobic part. A hybrid (OmPD-style short end + log-linear long end) is fine if the data says so.
- The engine's W′ balance must follow it: the power a rider can hold for t seconds from full, and how fast it comes back.
- Fit and check on real efforts: in-race best efforts at 15 s–20 min against the model's prediction from bests dated before race day (ZwiftPower + ladder), training races only.

Comes after TASK-45 (its part D works around the short end at the finale only); build on whatever TASK-45 lands.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The candidate models fitted per rider from bests before race day; their error against real in-race efforts by duration (15 s, 30 s, 60 s, 2, 5, 20, 40 min) on held races, vs today's CP + W′
- [ ] #2 The engine runs on the best model (W′ balance consistent with it), no switch for the old one in W3
- [ ] #3 Realism: the sim's power on decisive climbs by duration and on short finales (× CP, and the finale order's rank corr) against real, TASK-38 yardstick rows
- [ ] #4 Gated on the 2,785 held races (TASK-46's rule) with courseBench per type; Innsbruckring 4 Nov per rider; lands only if it wins, else removed and written up in doc-6
<!-- AC:END -->

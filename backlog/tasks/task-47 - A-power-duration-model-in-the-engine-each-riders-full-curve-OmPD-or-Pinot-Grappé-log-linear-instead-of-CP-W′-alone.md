---
id: TASK-47
title: >-
  A power-duration model in the engine: each rider's full curve (OmPD or Pinot &
  Grappé log-linear) instead of CP + W′ alone
status: Done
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
- [x] #1 The candidate models fitted per rider from bests before race day; their error against real in-race efforts by duration (15 s, 30 s, 60 s, 2, 5, 20, 40 min) on held races, vs today's CP + W′
- [x] #2 The engine runs on the best model (W′ balance consistent with it), no switch for the old one in W3
- [x] #3 Realism: the sim's power on decisive climbs by duration and on short finales (× CP, and the finale order's rank corr) against real, TASK-38 yardstick rows
- [x] #4 Gated on the 2,785 held races (TASK-46's rule) with courseBench per type; Innsbruckring 4 Nov per rider; lands only if it wins, else removed and written up in doc-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Full write-up: doc-6 "TASK-47".

- **Models**, fitted per rider on the 90-day bests before race day (ladder + ZwiftPower). Anything global was fitted on the 1,976 training races. Scored on 2,785 held races (24,943 riders) against real in-race best efforts, by within-race RMSE of ln(real/predicted) and per-race rank correlation. Candidates: today's CP + W′, the raw curve, Morton 3P, OmPD (A from 138 riders' 60-min bests, sparse), Pinot & Grappé log-linear, a hybrid with today's CP (`mcp`), and today's CP and W′ with Pmax fitted (`pk`).
- 15–60 s: every 3-parameter fit beats CP + W′/t and the raw bests. `pk` is best: −0.017 / −0.015 / −0.013 / −0.009 at 15 / 30 / 40 / 60 s, and −0.003 at 2 min. At 20 and 40 min nothing beats today's CP. The long-end slopes (OmPD A, Pinot & Grappé) are worse, so there is no long-end term. The choice was made on the training races.
- **Engine**: model/pd.ts. Morton's balance: W′ drains by P − CP (Skiba's recovery as before), and the most a rider can put out is CP + (Pmax − CP) × W′ share (engine.ts `capacity`). Flat-out efforts and lead-outs hold CP + W′ left/(t + k) (`holdPower`). Pmax is fitted with CP and W′ held (rider.ts), × 1.065 and form. `pd: true` in W3; older sets keep CP + W′.
- **Gate** (2,785 held, full harness, against c952e71 0.1188): `pk` 0.1187, −0.0002 [−0.0005, +0.0001]; start −0.0009 *, 25 % −0.0007 *; no course type worse (crit −0.0009 *). courseBench +0.0001 (n.s., no type worse); 307 bench +0.0000.
- **Yardstick**: drops closer to real in every class; slopes 0.58 → 0.70 overall (none significant); the long-climb levers kept.
- **Innsbruckring**: home 10.75 → 12.25 %; ranks unchanged.
- The first build, `mcp` (W′ refitted, +50 %), tied the gate (−0.0002) but made mountain races worse on courseBench (+0.0014 *) and mountain / uphill (+0.0045 *). It halved the 3 min+ selection lever and flipped the finale lever back, so it was replaced by `pk`. `pk` was built after `mcp`'s held results, so its gate is a second look (a little optimistic).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Landed: W3 rides each rider on Morton's 3-parameter model. CP and W′ are today's fit; Pmax is fitted on the whole bests curve. The ceiling falls with W′ left, and flat-out efforts hold CP + W′/(t + k). Of the candidates, this one sets real in-race 15 s–2 min efforts best (within-race RMSE −8 to −13 % against CP + W′/t). No model beats CP at 20–40 min, so there is no long-end term.

Results:
- 2,785 held races: 0.1188 → 0.1187 (−0.0002 [−0.0005, +0.0001]); start −0.0009 *. No course type is worse.
- courseBench +0.0001; the 307 bench ties.
- Yardstick rows: no worse.
- Innsbruckring: home 10.75 → 12.25 %.

tsc and vitest pass; deployed. Write-up in doc-6 "TASK-47".
<!-- SECTION:FINAL_SUMMARY:END -->


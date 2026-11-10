---
id: TASK-52
title: Find where the sim misses the home side's edge since Dec 2025
status: Done
assignee: []
created_date: '2026-11-10 17:40'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-48
type: task
ordinal: 52000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-48 found the calibration intercept flips with the epoch: −0.03 to −0.08 before Dec 2025, +0.05 to +0.13 since, in both training and held races — home teams win about 10 points more than the sim says. The user's position: the home advantage should be explained entirely by the sim's model (riders, route, tactics), not by an intercept. This ticket is the diagnosis: where does the sim fail for the home side?

Candidate causes to test, each against real replays: route choice (home picks the route — does the home edge grow with route fit: climbs, finish type, length vs each side's power profile?); rider data (home riders' bests/CP stale or understated — e.g. home riders race more on their own route, ZwiftPower bests vs race power by side); lineup (late changes, who actually starts vs who the sim gets); rule or scoring change around Dec 2025 (Ladder rules, points, draw handling); pacing/tactics (home side rides the route better: where in the race does the home side gain on the sim — selections, climbs, finale?); selection bias in the sample (which races got crawled/replayed since Dec 2025).

Use the 3,200 training races (tmp/t48) for exploration; check on the 2,785 held races. Output: the residual by side broken down by epoch, route, course type, checkpoint, rider-data age and lineup, and a ranked list of causes with the evidence. No sim change in this ticket — the fix becomes its own ticket.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Home residual (real − sim win chance) measured by epoch, course type, checkpoint and route; the Dec 2025 change dated precisely
- [x] #2 Each candidate cause tested against real replays with a number: route choice/fit, rider data by side, lineup, rules, pacing by segment, sample bias
- [x] #3 Ranked causes with evidence written up in doc-6, and a proposed fix ticket
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Data: TASK-48's runs on 739281d as counted (3,200 training, 2,785 held). They were run again with a scratch copy of the harness that adds each rider's mean place from every checkpoint and the real group (chances identical, max |Δp| 0). A third, independent sample of 1,200 current-epoch races (seed 52) was run the same way. Per-rider data was extracted from every replay (DNS / DNF / DQ, official points, side source, CP / W′ / Pmax / weight as the sim has them, data age, route history, in-race bests, bests 30 days after against 90 before). No sim change; nothing in src/.
- TASK-48's +0.1 is a logit intercept, about +1.3 points of win share. Win residual since Dec 2025: training +0.010, held +0.016, third sample −0.012, all 3,492 +0.004 [−0.007, +0.015]. Team points: training −0.31, held +0.63 *, third −0.17, all +0.03 at the start. Held v training: +0.94 points, permutation p 0.006. Held is an unlucky draw; the third sample sits with training.
- Dating: no step at Dec 2025. The best month split is Jan 2026 (t 2.1, permutation p 0.28), with a gradual rise from Apr 2025. The one significant epoch effect is before June 2025: the sim overrated home at the start (−0.017 *, −0.39 team points *), gone by halfway.
- Causes, with what each carries: rider data (home ~0.2 % above modelled CP in race power and form trend; ≤ +0.6 points); vELO blend (since Apr 2026; moves −1.2 → 0); lineup (DNS ±0.22–0.26 per race, symmetric, net −0.2 points); route choice (real, corr +0.20, but the residual doesn't follow fit, route χ²/df ≤ 0.91); pacing by segment (no home gain at any checkpoint or rider class since Dec 2025); rules (points 11 − place throughout, home from the replay's list in 99 %, line v official result symmetric); sample bias (94–99 % crawl coverage in every block, no team concentration).
- Crits since Dec 2025 (+0.042 * on training + held) don't replicate on the third sample (−0.007).
- Scratch in tmp/t52 (none in git); the scratch worktree is removed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
There is no home edge since Dec 2025 for the sim to explain. TASK-48's intercept (+0.1, logit) is about +1.3 points of win share, and it reverses on a third independent sample of 1,200 current-epoch races (−1.2 points). Over all 3,492 current-epoch races the home residual is +0.004 [−0.007, +0.015] in wins and 0 ± 0.2 in team points at every checkpoint. No month split is significant (best Jan 2026, p 0.28). Each candidate cause was measured on the replays: rider data, vELO, lineup, route choice and fit, pacing by segment, rules and sample bias. None carries more than a fraction of a point. The only real epoch effect is older: before June 2025 the sim overrated home at the start (−1.7 points *). No home, date or route-fit term is warranted. Proposed ticket: the start checkpoint races only the riders who start (DNS riders are 15.9 % of current races and 17 % of the start's Brier, ±0.22–0.26 errors either way). Details are in doc-6 "TASK-52".
<!-- SECTION:FINAL_SUMMARY:END -->

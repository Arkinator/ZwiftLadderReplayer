---
id: TASK-35
title: >-
  Climb selections: duration-power drops on climbs, a fitted climb model, uphill
  finishes
status: Done
assignee: []
created_date: '2026-11-09 08:48'
updated_date: '2026-11-09 10:18'
labels:
  - sim
  - W3
dependencies: []
documentation:
  - backlog/docs/race-planner/doc-6 - Climb-selections.md
priority: high
type: feature
ordinal: 35000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Races with a dominating climb are decided there (Pampilho vs SRT Gold Diggers, Innsbruckring, 4 Nov: the sim gave home 8 %, home won 30:25; sorting by 1-min W/kg ranked better than the sim). Hindsight on 11,476 crawled races: 61 % have a clear selection (front group 10 s+ clear at the line). A third of those split in a 45–180 s surge, two thirds of these at a climb of 35–55 m gain. Who makes it is best predicted by the 2–5 min best (AUC 0.80), not the 1-min (0.73). The sim ranks well on short surges but falls behind the 5-min best on 90 s+ selections and on selections in the finale (W2 decides no climb in the last 1.5 km; the finale is a 15 s sprint).

Three steps, each behind a switch, scored before any becomes the default:
1. Climb as a selection: on a climb raced hard, riders hold the wheel only as far as their power for the climb's duration (from their real bests, not the CP/W′ fit) allows.
2. A climb drop model fitted on the crawled races (per climb, per group at its foot: who is dropped by the top), on duration-matched power against the group; compared with W2's drop model on held races; used by step 1. Written up so the Ladder HUD can take it over.
3. Uphill finishes: a finale on a climb is raced at the power for its duration, not a 15 s sprint from 250 m out.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Per-climb drop dataset built from the crawled races; held races (the bench's held list plus a fixed 20 % of the rest) never fitted on
- [x] #2 Climb drop model fitted and compared with W2's drop model on the held climbs (AUC, log loss)
- [ ] #3 Sim switches for steps 1–3, unit-tested
- [x] #4 Each switch scored on the win-chance bench (held races) and a climb yardstick (front-group AUC on selection races, by surge class)
- [x] #5 Doc-6 holds the hindsight results, the model (features, coefficients, how to compute them) and the scores, in a form the HUD can take over
- [x] #6 Default changed only where the bench and the yardstick both improve
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
AC #3 (switches) dropped: the variants lost on the bench, so the code was removed instead of being kept behind a switch.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Outcome: no change to the sim. The code was removed and the findings are written up in doc-6.

- Hindsight on 11,476 crawled races: 61 % have a clear selection. A third of those split in a 45–180 s surge, mostly on climbs of 35–55 m. The best that predicts who makes it is the 2–5 min one, not the 1-min.
- Climb drop model: built from 80,110 group-climbs (441,521 rider-climbs). It uses the rider's best power for the climb's duration against the group's, their W′, the climb, and W2's chance. On held climbs: within-group AUC 0.708 against W2's 0.680, pooled AUC 0.80 against 0.73, log loss 0.296 against 0.337. It is better on every climb class, finale climbs included. The full coefficients are in doc-6 for the HUD.
- In the sim: drop rates match real ones, the finale included. The climb yardstick on 1,475 held selection races showed no gain. The win-chance bench got worse: 0.1284 → 0.1343 for the sim alone, 0.1207 → 0.1238 with vELO.
- Why: sim riders reach climbs with far less W′ than real ones (dropped riders' median W′ share 0.37 in the sim against 0.76 in real races; 55 % of them run empty on the climb). A drop therefore costs about twice the real gap and is rarely undone (5–15 s down: 10–14 % come back, against 24 % in real races).
- Innsbruckring (Pampilho vs SRT): the race turned on rider strength. The winner had no bests at all.

Plan (doc-6): first a W′ yardstick and a fix for where the sim spends W′; then the climb model again; then riders whose numbers misjudge them.
<!-- SECTION:FINAL_SUMMARY:END -->

---
id: TASK-28
title: >-
  Sim: refit R2's fight for the wheel on the stronger riders (doc-5 step 4
  follow-up)
status: Done
assignee: []
created_date: '2026-11-05 11:27'
labels:
  - sim
  - W3
dependencies:
  - TASK-26
documentation:
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
type: task
ordinal: 28000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Since TASK-26 (CP and W′ × 1.065) the chasers are stronger and long moves are caught too often: 2 min+ moves clear at +60 s real 0.23, sim 0.06 (W3_R2 0.13); check races real 0.22, sim 0.07. Refit R2 (react.letGo, react.fightS) on the attack-replay fit races with the new strengths, then check on the check races, the group yardstick, the win-chance bench and the 8 fixtures.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Grid of letGo × fightS on the 150 fit races: summed Brier and long moves at +60 / +180 s
- [x] #2 Best candidate checked on the 250 check races, groups (training races) and the bench (with its own vELO weight), no worse than W3
- [ ] #3 If it ships: new default, doc-5 updated, fixtures re-run
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
No change to the default. Grid of letGo × fightS (and chase) on the stronger riders: whatever lets long moves go more also makes short ones stick, and attack-replay's Brier gets worse; part of the gap is selection (real moves last long because they got clear). The pace on the scouted CP (new switch paceOnScouted: the pace table was fitted on it) helps long moves (check races +60 s 0.07 → 0.10), the attack cost (+0.008 → +0.003) and the sim alone at the start (paired −0.0070 [−0.0121, −0.0021]), but too few groups reach the line apart (real − sim +0.63 → +1.25): off until the finale's splits are in. AC #3 doesn't apply (nothing shipped). Details in doc-5 step 4, follow-up.
<!-- SECTION:FINAL_SUMMARY:END -->

---
id: TASK-30
title: >-
  Planner: do sprint plans (launch distance, lead-out) change places in real
  races? (doc-5 step 6)
status: Done
assignee: []
created_date: '2026-11-05 13:39'
labels:
  - sim
  - planner
  - sprint
dependencies:
  - TASK-27
documentation:
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
type: task
ordinal: 30000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Step 6 of doc-5. The search tries sprint plans: a sprinter's launch distance (150–600 m) and lead-outs. W2's sprint order comes from the HUD's sprint logit, which knows neither. Real data (the riders' digests: sprint start, distance to the line, place in the group's sprint) can say whether launching earlier or later than a rider usually does, or having a teammate lead out, changes their place in their group's sprint, beyond how strong they are.

If it does: add it to the sprint order (launch distance against the rider's usual, lead-out) and check on held races. If not: the search stops proposing sprint plans by default, so their apparent gains (5728115's sprint plan +2.1 points) don't mislead.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 From real races: place in the group's sprint against launch distance relative to the rider's usual, and against a teammate leading out, controlling for strength (the sprint logit's own forecast)
- [x] #2 What the sim does with sprint plans now (how much a launch distance or lead-out moves the sim's places)
- [x] #3 Decision implemented (sprint model input, or sprint plans off by default in the search), checked, doc-5 updated
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Real sprints (12,245 by riders with 4+ other sprints, place in the group against their own average): launching earlier or later than usual changes nothing (+0.0001 of a place share per 100 m, [−0.0021, +0.0023]); being led out by a teammate is if anything slightly worse (+0.013). In the sim a sprint plan's launch and lead-out change nothing either (−0.3 to +0.3 points on the 8 fixtures with the riders' own attacks left on); its whole gain (−1.4 to +2.2) is its riders' silenced attacks. The search now leaves sprint plans out by default (SEARCH_DEFAULTS.sprint false, the chip says why), the builder's sprint editor states the finding, and contenders with a sprint plan get a "Sprint · no effect" flag. Details in doc-5 step 6.
<!-- SECTION:FINAL_SUMMARY:END -->

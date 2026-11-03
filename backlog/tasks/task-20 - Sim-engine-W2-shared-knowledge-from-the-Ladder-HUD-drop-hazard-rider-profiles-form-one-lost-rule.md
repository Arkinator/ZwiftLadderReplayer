---
id: TASK-20
title: >-
  Sim engine W2: shared knowledge from the Ladder HUD (drop hazard, rider
  profiles, form, one lost rule)
status: To Do
assignee: []
created_date: '2026-11-02 15:24'
labels: []
dependencies: []
ordinal: 20000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After W0 (harness on the Ladder HUD's 312 held races) and W1 (pace table, wheel-sitting, fitted form spread, CP/W' correction, behaviour priors from move labels, sub-second sprint step), done 2 Nov. W2 brings in the Ladder HUD's results (zwiftLadderBuddy docs/rider-model.md, 2-3 Nov): the cap8 drop hazard (lost30 AUC 0.945) or a logistic exhaustion hazard in place of 'W' empty = dropped'; rider profiles from the ZwiftPower profile encoder as priors (only if its P1 run passed); daily form in live mode (only if its form test passed); one shared lost rule (zwiftLadderBuddy src/fit/lost-rule.js) with a parity test. Each scored on the W0 harness. Mirror ticket in zwiftLadderBuddy.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Drop hazard in place of 'W' empty = dropped', scored on W0
- [ ] #2 Rider profiles as priors if the Ladder HUD's P1 passed, scored on W0
- [ ] #3 Daily form in live mode if the form test passed, scored on W0
- [ ] #4 Shared lost rule with a parity test against the Ladder HUD
<!-- AC:END -->

---
id: TASK-88
title: "Which riders the selection puts together"
status: To Do
assignee: []
created_date: '2026-11-15 20:30'
labels:
  - race-planner
  - sim
dependencies:
  - TASK-87
type: feature
ordinal: 88000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-85: real front pairs at the line were together at the sim's sprint point 98 % of the time; in the sim's runs only 35 % share a sprint block. Inside a block the sim orders them right 0.560, across blocks 0.517; together as often as real it would be 0.559. The order within the front lost −0.011 * at TASK-86's gate. The sprint at its real sharpness (S1, doc-6 TASK-85/86) is right against real data but loses because the sharp sprint makes up for the wrong riders being together; it comes back with this fix.

Measure on the training folds which riders real races keep together through the run-in and how the sim splits them (pp.py), then fix the selection on TASK-87's branch and try S1 on top.

A foundation step: don't gate it alone or deploy it (TASK-90).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Real and sim co-membership of front pairs read on the training folds
- [ ] #2 Built on TASK-87's branch; pp.py, the order within the front and S1 against real
- [ ] #3 Yardsticks and the training forecast (both folds, CRN) reported; doc-6 section
<!-- AC:END -->

---
id: TASK-18
title: >-
  Replay: the move model on the timeline and in the analysis, beside Wattson's
  readings
status: In Progress
assignee: []
created_date: '2026-10-31 11:06'
updated_date: '2026-10-31 13:40'
labels: []
dependencies:
  - TASK-17
ordinal: 18000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Show the learned move model (TASK-17) in the replay so it can be looked at against Wattson's own readings.

- A switch for what the timeline and map rings show: Wattson's readings, the move model, or both (two lanes per rider).
- Move model labels: tactic as the main colour, form as the shape/short tag, probability as the opacity; filter by layer and class.
- Disagreements marked: where the two read the same stretch differently, or one sees a move the other doesn't (a small diff marker, and a 'disagreements only' filter to step through them).
- The Analysis panel gets the move model's counts per rider next to Wattson's.
- Step through moves (as the timeline steps through actions today) with the segment, its features that mattered most and both readings in a card.
- The model version is always visible.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Switch: Wattson / move model / both, remembered per browser
- [x] #2 Move model moves on the timeline and map with tactic, form and probability
- [ ] #3 Disagreements marked and steppable
- [ ] #4 Per-rider counts in the Analysis panel for both
- [ ] #5 Move card: segment, both readings, top features, model version
<!-- AC:END -->

## Implementation Notes
<!-- SECTION:NOTES:BEGIN -->
First part (2026-10-31): M (or the Wattson | Model switch above the timeline) swaps everything that shows actions (timeline lanes, map rings and badges, the card, stepping, the phone's ticks) between Wattson's and the move model's, remembered per browser (zra-moves). Two modes for now, not 'both'. features/replay/moveActions.ts turns readMoves into actions: tactic as the type (escape, bridge, pull, joint added beside Wattson's counter, follow, hold, chase, sprint), form tag on the bar, opacity from the tactic's probability; 'none' left out. The model reads the race on first use (~0.3 s), and the version is on the switch. Clicking a model move opens the review (TASK-19), with both readings and the version.
Still open: 'both' (two lanes), filters by layer and class, disagreements marked and steppable (#3), counts in the Analysis panel (#4), top features in the card (#5).
<!-- SECTION:NOTES:END -->

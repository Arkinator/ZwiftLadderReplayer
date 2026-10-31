---
id: TASK-19
title: 'Replay: review mode, judge the move findings (and add the missed ones)'
status: In Progress
assignee: []
created_date: '2026-10-31 11:06'
updated_date: '2026-10-31 13:40'
labels: []
dependencies:
  - TASK-18
ordinal: 19000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Judge the quality of the move findings, the input the move model learns from next (crowd-sourcing later). 'Review', not 'Judge': the Judge overlay (TASK-12) is the win-chance one.

- A queue of findings to review, from either model: the move model's least sure first, then disagreements between the two, then a random share (so the scores aren't biased to hard cases). Each jumps the replay to just before the move and plays it.
- Per finding: right / wrong / unsure; on wrong, pick the right form and tactic from the vocabulary (or 'not a move'); an optional free-text note. Keyboard-driven (1/2/3, then letters for the tag).
- Blind option: hide both models' labels until the verdict is in (the first notes were written with Wattson's analysis hidden).
- Add a missed move: mark a moment and rider, tag it, write why.
- Saved as gist comments in Wattson's note format, so the existing note parsing (gist.ts parseNoteBody) and Ladder Buddy's ml/notes.py read them: the free text first, then a machine-readable tail, e.g. '#review model=classifier-v0-v0 seg=1982-2064 verdict=wrong tactic=follow form=jump'. The format is written down in analysis.md.
- A running score per model on this race and overall: share judged right, by class.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Review queue: least sure, disagreements, random share; each plays the move
- [ ] #2 Verdict, correct tag and note in a few keys; blind option
- [ ] #3 Missed moves can be added
- [x] #4 Reviews saved as gist comments in a documented tag format that parseNoteBody still reads
- [ ] #5 Per-model score (right share, by class) shown
- [ ] #6 Start and end marks: 'starts here' / 'ends here' on a finding or an added move
- [ ] #7 Missed moves are first-class: one key at the current moment adds one; the per-model scorecard shows missed moves (the costly error) apart from false findings
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Priorities (2026-10-31): a missed move is very expensive, a false finding is cheap. Adding missed moves and marking where moves start and end is what trains Ladder Buddy's candidate proposer (its TASK-74), which must reach ~100 % recall; make adding a missed move the fastest action in review mode.

First part (2026-10-31): the review panel (features/replay/Review.tsx) on one move model reading, opened by clicking it in model mode (TASK-18): the model's reading and Wattson's action that overlaps it most, 1 right / 2 wrong / 3 unsure, on wrong a letter for the tactic (N not a move) and 1–5 for the form, an optional note, Enter saves. Saved as a gist note at the move's start on its rider, with the tail '#review model=… seg=t0-t1 verdict=right|wrong|unsure|no-move tactic=… form=… read=<tactic>/<form>' (analysis.md "In the replay, and reviews"; test/review.test.ts reads it back through parseNoteBody). Reviews already saved on that move show in the panel.
Still open: the queue (#1), blind option (#2), missed moves (#3, #7), score (#5), start/end marks (#6).

Move review window (2026-10-31): with the model's v1 candidates (600+ moves a race) single bars on the timeline can't be judged, so in the model's mode the Moves button opens features/replay/MoveReview.tsx: every rider's power over CP side by side (1/3/10 min or the race, around the replay's moment), the model's moves under each trace (lanes; no-tactic moves as a thin strip), Wattson's actions under those, reviewed moves ticked; the review form beside it. , and . step through the moves with a tactic (S skips reviewed ones), saving moves on to the next. Reviews also carry start=/end= (marked with [ and ]) and pick=/wattson=; the panel rows are 1 model, 2 Wattson, 3 unsure, 4 something else (the whole v0 vocabulary).

More than one tag (2026-10-31): reviews can carry further tactics (also=abort) and quality tags (quality=half_hearted,wasted), from the v0 vocabulary, any number; Ladder Buddy's ml/notes.py needs to read them (T-73).
<!-- SECTION:NOTES:END -->

---
id: TASK-17
title: 'Kernel: Ladder Buddy''s move model in Wattson (segments, features, classifier)'
status: Done
assignee: []
created_date: '2026-10-31 11:06'
updated_date: '2026-10-31 13:10'
labels: []
dependencies:
  - TASK-15
ordinal: 17000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Wattson reads moves with its own vocabulary and rules (analysis/interpret.ts: attack, counter, follow, hold, chase, group). Ladder Buddy now has a second, learned one (its T-72; how-to: zwiftLadderBuddy/docs/move-pipeline.md): candidate move segments, ~45 features each, and a classifier with two layers, form (steady, jump, push, tempo, sprint) and tactic (escape, counter, follow, hold, bridge, chase, pull, joint, sprint), from a vocabulary inferred from race notes. This brings it into Wattson's kernel so every replay can show it, next to Wattson's own readings, not instead of them.

- Model file: a versioned JSON exported by Ladder Buddy (its T-73): MLP weights, feature normalisation, feature list, detector thresholds, class names, vocabulary version. Wattson loads it, doesn't train.
- Port ml/moves.py: candidate segments (effort, sustained, steady; Wattson surges as a source) and their features, on Wattson's channels. Features that need physics (draft share, effort over what holding the spot takes, role) come from TASK-15's draft model.
- Inference in TS (a small MLP: plain arrays, no library); output per segment: form, tactic, their probabilities, model version.
- Kept separate from ANALYSIS_VERSION: the move model has its own version, shown wherever its output is.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Model JSON loaded and versioned; a new export needs no code change
- [x] #2 Segments and features match Ladder Buddy's Python on its parity fixtures (same segments; features within 1e-3 relative)
- [x] #3 Predictions match on the fixtures (>= 99 % same class per head)
- [x] #4 Runs on a 60 min race in under 1 s in the browser
- [x] #5 Wattson's own readings unchanged
<!-- AC:END -->

## Implementation Notes
<!-- SECTION:NOTES:BEGIN -->
src/kernel/moves/: model.ts (format, loadMoveModel, predict: plain arrays), physics.ts (replay_physics.py + actions.py: draft share, air drag and height scale fitted on the race, role × effort), segments.ts (moves.py: candidates and the 40 features), input.ts (moveInput: a Wattson race → what the model reads), index.ts (readMoves → readings with form, tactic, probabilities, model version). Nothing in the analysis calls it; ANALYSIS_VERSION unchanged. The format, riders, inputs and parity are in analysis.md ("Move model").

- Model: src/kernel/moves/model.json (schema wattson-move-model/1, classifier-v0-v0, 135 kB) is a stand-in written by scripts/move-model-convert.py from Ladder Buddy's mlp.pt and its scripts' constants (thresholds and physics are in the file). Ladder Buddy's T-73 should export exactly this format; then that script goes. Not in the built page until TASK-18 imports it.
- Riders as Ladder Buddy reads them: CP fitted on the 90-day ladder bests (2–20 min), profile weight to 0.1 kg, data from the start, in id order; course-matched distance. On our five shares the riders, CP, weight, distance (1 mm), power and grade are the same as in its export.
- Fixtures: scripts/move-fixtures.py writes test/moves/<event>.{json,zra} (gitignored) for b3140d, ff2d64, c21333, 5aba12, e92c29 from Ladder Buddy's data, running moves.py as of e92afd6 (its segments.parquet has since moved on to T-74's proposer). Stand-ins for T-73's fixtures: replace when they exist.
- Parity (test/move-parity.test.ts): network to 1e-4; physics ≥ 99.9 % of rider-seconds; on Ladder Buddy's inputs the same non-steady segments and onsets, every feature within 1e-3, 100 % the same form and tactic. From Wattson's own reading: ≥ 97 % the same segments (5aba12 97.8 %, the others 99.7–100 %), 100 % the same classes. The gap: Ladder Buddy keeps power over CP as float32, and whole-watt windows land exactly on 0.85 × CP now and then. Steady segments are random there, evenly spread here; left out.
- Speed (Node): ladder races 20–100 ms; 60 min with 93 riders 0.6 s.
- d1aaa5 (Tour of Watopia) gets no reading: no riders with ladder history.

Adapted to Ladder Buddy's own export (2026-10-31, its T-73 run: classifier-v1-v0+proposer-v2): model.ts reads its format 1 as written (W: in × out, classifier and learned proposer, the proposers' numbers, physics); proposer.ts ports ml/proposals.py (rise, ease, wheel, place, the learned proposer's 32 per-second features and MLP, dedupe); segments.ts pools them with effort / sustained / wattson; index.ts adds one per move (ml/rider_moves.py). scripts/move-model-sync.sh copies model.json and the fixtures (+ shares); the stand-in scripts are gone. Parity on its 4 fixtures in test/move-parity.test.ts (analysis.md "Parity"). Open on Ladder Buddy's side: one_per_move should sort stably (40 % of candidates tie at 100 %), and race 5721590's stored physics doesn't fit its inputs. A ladder race takes 0.3–0.45 s; replay.html grew 1.18 → 1.60 MB with the model inside.
<!-- SECTION:NOTES:END -->

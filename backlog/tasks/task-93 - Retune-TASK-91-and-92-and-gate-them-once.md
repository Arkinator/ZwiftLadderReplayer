---
id: TASK-93
title: 'Retune TASK-91 and 92, and gate them once'
status: In Progress
assignee: []
created_date: '2026-11-19 21:43'
updated_date: '2026-11-20 02:30'
labels:
  - race-planner
  - sim
  - data
dependencies:
  - TASK-92
type: task
ordinal: 93000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The real line times and positions change (TASK-91, 92): rebuild the digests and real yardsticks they feed, retune on the training folds (both folds, CRN), refit the win temperature, then gate once under TASK-62's rule against X5 at 251183c: the 2,785 held races decide; course types veto only after Holm; report finish and type × finish cells, the last-km split, the riders' order and the block 1 km out, courseBench (crits split out), the 307 bench, the third sample and Innsbruckring. Built on sim-w1-default (X5). Landed: merge, pin X5's successor in doc-1, deploy. Lost: the replay fix still lands for the replay page if it is right on the data (fix-foundations-first); write up what the sim needs instead. Then TASK-94..97 build on the result.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Digests and yardsticks rebuilt; retuned on the training folds, temperature refit
- [x] #2 Gated once; doc-6 section with the full report
- [ ] #3 Landed and deployed, or the sim side written up (the replay fix deployed either way)
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Branch task-93-retune (wt-task-93, on task-92-clock): passed the gate, NOT landed. The merge into sim-w1-default was undone because the deploy's tests failed on the user's hand labels; nothing deployed. doc-6 "TASK-93" has the full report.

What changed on the branch:
- The replay's draft (DRAFT_NET) ×1.06 (old era) / ×1.14 (current) / ×1.1 (transition). With TASK-92's clocks the draft test was −1.0 m in 30 s in the current era; this scale zeroes it, folds A and B alike (400 training races).
- The sim's draft (FRONT_AIR, WHEEL_AIR) moved by what TASK-64's reading moves on folds A and B with the corrected clocks: the front pays 0.01–0.02 more, the wheels 0.01–0.035 less. A tie on the folds (−0.0000 / +0.0002), yardsticks a little nearer real.
- The temperature refitted: 1.15 / 1.19 / 1.15 → 1.21 / 1.17 / 1.08.
- No racing knob moved: the real yardsticks X5 was tuned to don't change with the new parser (front at the line 3.22 / 2.68 → 3.25 / 2.69, block 1 km out 3.21 → 3.20, comebacks the same). The digests were rebuilt too (attacks and follows unchanged); nothing in X5 is fitted to them.

Truth: the gate's old truth (outcome-races.csv, else each run's line points) is stream-based. It agrees with the ladder's own result (the riders' points in each replay) in only 92.5 % of the 2,785. Before any gate run, the truth was fixed to the ladder's points for both sides, and the riders' order to Zwift's finish times.

Gate (2,785 held, against X5 at 251183c):
- 0.11768 → 0.11642, −0.0013 [−0.0022, −0.0004] * as shown; −0.0012 * as counted.
- No course type worse after Holm (crits −0.0032 *).
- The riders' order better from 25 % on.
- courseBench −0.0009, the 307 +0.0016, the third sample +0.0000 (all n.s.). Innsbruckring unchanged.
- On the old truth: +0.0010 *.

Decomposition (diagnostic held runs after the gate):
- The sim's changes alone: −0.0000.
- Adding TASK-91's line: +0.0001 (uphill finishes +0.0013 *).
- Adding TASK-92's clocks: −0.0014 *. All of the gain comes from the clock-corrected start states, which are corrected using each rider's finish time.

Blocker: on FoudreComte (test/labels/foudre.json, local), TASK-92's shifts move 7575529 +0.43 s, 3416281 −0.62 s and 2378106 +0.67 s. Three labelled readings flip: 7575529's attack and 6413038's follow at 1:46–1:48 are read as group efforts, and 925935's chase at 6:38 as an attack. TASK-91 alone passes the labels. The user decides: relabel on the corrected replay, or change the shift. If TASK-92 stands, task-93-retune can land as gated.

Scratch: tmp/t93.
<!-- SECTION:FINAL_SUMMARY:END -->

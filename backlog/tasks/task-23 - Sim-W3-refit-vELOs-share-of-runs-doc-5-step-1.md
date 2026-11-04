---
id: TASK-23
title: 'Sim W3: refit vELO''s share of runs (doc-5 step 1)'
status: Done
assignee: []
created_date: '2026-11-04 11:18'
updated_date: '2026-11-04 12:14'
labels:
  - sim
  - W3
  - planner
dependencies: []
references:
  - src/kernel/plan/options.ts
  - scripts/winchance-bench.py
documentation:
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
  - backlog/docs/race-planner/doc-4 - Find-a-plan-and-R1.md
modified_files:
  - src/kernel/plan/options.ts
  - src/kernel/plan/w2.ts
  - src/kernel/plan/racing.ts
  - scripts/winchance-bench.py
  - scripts/sim-yardstick.ts
  - backlog/docs/race-planner/doc-5 - W3-improvement-plan.md
type: task
ordinal: 23000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Step 1 of doc-5 (W3 improvement plan). Some runs finish in vELO's order: 38 % at the start, falling to 2 % (`w2-models.json` `veloWeight`). That share was fitted on W2's runs. R1 (W3) changes how often the sim's own runs are right, so refit the share on the training races under W3. This is the likely fix for most of W3's worse start score: bench Brier 0.165 against W2's 0.155 on the held races.

Measure: bench Brier at 0 % and 25 % (and the mean) on the held races, W3 refit against W3 as shipped and against W2. Fit on the training races only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 veloWeight refit for W3 on the training races only, held races untouched
- [x] #2 Bench Brier on held races at start, 25 % and mean reported for W2, W3 as shipped and W3 refit
- [x] #3 Start Brier no worse than W2's (0.155) or the gap explained in doc-5
- [x] #4 If the refit helps: shipped as the default (W2 keeps its own weights) and deployed; npm test and tsc pass
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
W3 now has its own vELO weight, `W3_VELO_WEIGHT` in `options.ts`. As before, the weight is the share of runs that finish in vELO's order, set by how far into the race a run starts. W2 keeps its own weight (38 / 33 / 18 / 8 / 2 / 2 %).

**The fit**
- The fit is the same as the bench's `w2-velo-weight`, made on W3 alone (`w2Velo: false`, 2,458 training races).
- It gives 62 / 41 / 24 / 10 / 2 / 2 % at the start, 25 / 50 / 75 / 90 % and 1.5 km out.

**Held races (307), Brier**

| | Start | Mean |
|---|---|---|
| W3 as shipped | 0.165 | 0.1257 |
| W3, its own weight | 0.158 | 0.1236 |
| W2 | 0.155 | 0.1224 |

- Paired against W3 as shipped: start −0.007 [−0.013, 0.000], mean −0.002 [−0.003, −0.000].
- Against W2: start +0.004 [−0.002, +0.009]. Level within the noise.

**Why the weight is so high:** W3 alone ranks the teams less well at the start.
- AUC 0.79 against W2 alone's 0.83; vELO alone 0.81.
- Calibration slope 0.61 against 0.88.
- A wider form spread (0.09–0.16) fixes the slope but not the Brier, so the spread stays at 0.0695. Group structure is checked in doc-5 step 2.

**Side effect:** from the start, a plan's gain shows at about 0.6 of before. The search's ranking of plans is unchanged.

**Tooling**
- `winchance-bench.py` fits a vELO weight for every engine's sim-alone run.
- `sim-yardstick.ts` with `LIVE_RUNS=0` rides the start only.
<!-- SECTION:FINAL_SUMMARY:END -->

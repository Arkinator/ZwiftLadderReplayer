---
id: TASK-102
title: 'Route mode: pick route and own line-up together'
status: Done
assignee: []
created_date: '2026-11-21 16:29'
updated_date: '2026-11-22 12:30'
labels:
  - scouting
  - route-mode
dependencies:
  - TASK-101
priority: low
type: feature
ordinal: 102000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
For each candidate route, also suggest which of our available riders to bring (a search over our line-ups, limited by the roster and category rules), so the panel answers "this route, with these riders". Should our pick change who the opponent brings (TASK-99 found that it does), take that into account.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Per route: suggested line-up plus the points gained over our default line-up (built and measured, then dropped: the route adds nothing over one strongest-riders line-up)
- [ ] #2 Search stays within the panel's time budget (moot with the pick dropped; the panel keeps TASK-101's 10 routes and default line-up)
- [ ] #3 Deployed
- [x] #4 Measured on held fixtures and decided: pick dropped, common random numbers for the panel (panelSeed) kept
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Decision (2026-11-22): dropped.** The pick was built and measured (never merged), then taken out again: no switches for losing experiments. What landed is only `panelSeed`, the common random numbers for the panel's sim jobs.

**What was built:** per route, `pickOn` took our strongest riders on that course by the screen (routeScreen strengths with the route's trait weights), as many as our default line-up, from everyone available (signed up, ticked or on our roster, not those marked not racing). Within our side the pairwise chances add to one, so the screen's best line-up is simply our n strongest there. The panel shortlisted 7 routes with each route's pick, the sim rode the pick, and our default line-up rode 2 of their line-ups beside it on the same draws for the gain; a "Bring" column showed the riders and the gain.

**Validation (bench scripts/route-jointpick-bench.ts/.py, removed with the pick; they needed pickOn):** past fixtures on the raced route (from the pool), home = ours. Candidates: who rode for home in the year before and hadn't moved on, plus who rode. Their side as the panel guesses it (8 line-ups, nobody declared, as big as ours). 8 × 50 runs per line-up of ours, scoring seeds k+1, CRN. Lines: J the pick; D the default (nobody declared, guessed to the actual size); A home as it rode; G our n strongest on an average route (no route in the pick); S the best of J and the screen's next two by the sim on separate selecting seeds (k+1001).
- Train (200 fixtures, Apr–Oct 2026): S − J +0.06 pts [+0.03, +0.09] for 3× the runs; J − G −0.11 [−0.31, +0.09].
- **Held, scored once (400 fixtures, Apr–Oct 2026): J − D +2.36 pts [+2.24, +2.48], win +21.8 pp [+20.6, +22.9]** (levels 28.6 vs 26.3 pts, 69 % vs 47 %). J − A (as it rode) +2.29 [+2.14, +2.45]. **J − G −0.08 [−0.22, +0.08]**; where J ≠ G (271) −0.11 [−0.33, +0.11]. S − J +0.03 [+0.02, +0.04]. Under 0.5 pts gain in 13/400 fixtures; quartiles +1.5 / +2.2 / +3.0. As the panel showed it (2 of their line-ups): RMS 0.78 pts from the gain over all 8 (4 line-ups: 0.47).
- Real results (held): among home riders who rode, the pick's members scored +2.51 [+2.26, +2.74] ladder points per rider more than the others; riders the pick brings in vs those it leaves out of the default (both rode): +2.59 [+2.32, +2.85] per rider, 346 fixtures. Route-specific swaps (in J not G vs in G not J, both rode): +1.75 [−0.62, +4.12], only 8 fixtures.
- Time: picked line-ups race slower (4,000 runs 5.5 s vs 4.5 s for the default); the pick config rode 3,500 runs in 4.9 s.

**Why dropped:**
- The route adds nothing: the per-route pick scores −0.08 [−0.22, +0.08] against one route-agnostic "our strongest riders" line-up (G). The +2.36 pts over the default is "bring your strongest", not route mode, and needs no per-route search.
- Availability is unknown: the pick names riders from the roster who may not race (or no longer race for the team). The bench took availability from who rode for the team that year; the app has only the roster. Their line-up doesn't react to ours either (TASK-99: not modelled).

**What landed: `panelSeed(riders, seed)`** (src/kernel/scout/routePanel.ts, ridden in src/features/scout/routePanelRun.ts): baseline.ts' master draw mixes in the riders' ids, so line-up k on two routes (with different riders of theirs, drawn per route) met different luck. `panelSeed` cancels the ids: every panel job of line-up k draws as mulberry32((k+1)·104729), whoever rides. This makes TASK-101's route comparison exact common random numbers; the sim's model is unchanged. Test: test/routePanel.test.ts ("gives every line-up the same draws").

**Also in this branch (separate commit): profile names.** "NaN Tina Ahl": the ladder site writes "NaN" literally as some riders' firstName in the profile changes table, and profileFields kept the last row per field, which is the oldest (the table is newest first). Now the first (newest) row wins and "NaN"/"undefined"/"null" count as no value (title too). Profiles in zwiftLadderBuddy/data/ladder/profiles (5,554 parsed): names with NaN/undefined 150 → 0.

Ideas for later (not tickets): a "bring your strongest" hint independent of the route, weighted by lineup.ts' chance to race (TASK-104), if availability can be known.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Built and measured the joint route + own line-up pick (pickOn: per route our strongest by the screen; a "Bring" column with the gain over our default line-up). On 400 held fixtures it beat the default line-up by +2.36 pts [+2.24, +2.48] (win +21.8 pp), but the route added nothing: −0.08 [−0.22, +0.08] against one route-agnostic strongest-riders line-up, and the pick can't know who is available. Dropped: the panel stays as TASK-101 shipped it (10 routes, our default line-up). Kept: `panelSeed`, exact common random numbers for every panel job (the same draws for line-up k whoever rides), which makes the route comparison exact without touching the sim's model. The bench scripts went with the pick; the numbers are in the notes. Also fixed profile names ("NaN Tina Ahl"): profile fields now take the newest row of the changes table and treat "NaN" placeholders as missing (150 → 0 affected profiles).
<!-- SECTION:FINAL_SUMMARY:END -->

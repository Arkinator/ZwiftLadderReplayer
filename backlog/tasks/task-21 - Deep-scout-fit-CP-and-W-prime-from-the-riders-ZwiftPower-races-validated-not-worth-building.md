---
id: TASK-21
title: >-
  Deep scout: fit CP and W′ from the riders' ZwiftPower races (validated: not
  worth building)
status: To Do
assignee: []
created_date: '2026-11-03 14:15'
labels:
  - zwiftpower
  - battery
dependencies: []
references:
  - src/kernel/model/wbal.ts
  - src/features/replay/Card.tsx
  - src/features/replay/Replay.tsx
  - src/features/replay/zwiftpower.ts
  - src/kernel/zwiftpower/routes.ts
  - src/kernel/pages/pages.ts
  - src/kernel/share/gist.ts
ordinal: 21000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
**The idea.** The replay battery would use a per-rider CP/W′ fitted from the rider's own ZwiftPower races, in place of the scouted CP/W′ (`estimateEnergy` with its live CP raise). Wattson would fit it itself, from an opt-in "deep scout" crawl.

**Recommendation: do not build it.** The model was validated offline in the Ladder HUD repo (zwiftLadderBuddy, branch task-53-ml-experiments) and **failed its pre-registered test**. The test is `docs/rider-model.md`, section "cpfit3: ZP-only fit (Wattson-feasible)", and registry `cpfit3-*`. This ticket keeps the numbers and the design, so the question does not get reopened without new evidence.

**The model tested (F-zp).** A Bayesian grid posterior over CP 1.80–7.00 W/kg (0.05 steps) × W′ 60–400 J/kg (9 values).
- **Supervision.** Drop and hold events in the rider's earlier ZwiftPower races:
  - ZP-source analysis streams of the rider and of the crawled co-riders;
  - groups split at 2 s;
  - lost-v1 within 30 s;
  - an at-limit rule.
- **Link.** P(drop) = σ(a_z + b_z(1 − m)), where m is the minimum of W′bal / W′ over the next 30 s.
- **Weighting and prior.** Each race is weighted w_z · exp(−age / 120 d). The log-normal prior is centred on the scouted CP/W′ (s_c 0.13, s_w 0.30).
- **Estimate.** The posterior mean.
- **No ladder history** is used, so this is exactly what Wattson could run.

**Results** (T1 held benchmark, 310 races, HUD W′bal AUC; Δ v scouted CP, paired race bootstrap, 200 reps, 95 %):

| | drop30 (primary) | drop60 | climb foot pairs | finale pairs | drops under 10 % W′ (guard ≥ 0.25) |
|---|---|---|---|---|---|
| F-zp (ZP races only) | +0.0059 [+0.0004, +0.0115] | +0.0058 [+0.0004, +0.0117] | +0.043 [+0.014, +0.076] | +0.014 [−0.004, +0.028] | **0.237: fails** |
| F-lad (ladder history; for reference) | +0.0307 [+0.0165, +0.0431] | +0.0294 | +0.079 | +0.044 | 0.273 |
| Time-split replication (656 races, 1 Sep – 8 Oct), F-zp | **+0.0002 [−0.0045, +0.0047]** | +0.0004 | +0.003 | −0.005 | **0.238: fails** |

- **Riders with ≥ 1 earlier ZP race.** These are the only riders the fit changes. Held: +0.011 [+0.000, +0.021]. Slice: +0.004 [−0.003, +0.013].
- **Riders with ZP races but no ladder history.** +0.037 [−0.017, +0.086], on only 38 drops.
- **On the training races,** every (μ_c, w_z) setting explained the drops *worse* than the scouted CP did. The selection chose the smallest ZP weight on the grid (0.1).
- **Read-out.** ZP races carry little per-rider CP signal under this link. The rule needed the held guard and a slice primary clear of 0, and both failed.

**How much crawling** (held drop30 Δ v scouted):
- Last N races per rider (N 40 / 20 / 10 / 5): +0.0058 / +0.0059 / +0.0044 / +0.0040.
- K closest co-riders per race (K 5 / 2): +0.0054 / +0.0043.
- Only the full-depth fit's CI clears 0, and only just.
- "All co-riders" in that data is a median of 4 crawled riders per race. A real crawl could fetch more, which this data cannot test.

**Crawl cost** (measured on the Ladder crawl's data, 1,634 riders):
- **Race counts.** Riders have a median 80 current-era ZwiftPower races (26 in the last 120 d). The 10th race back is a median 32 d old.
- **Requests per rider** beyond the `_all.json` that scouting already fetches: N analysis streams + N event result lists + N·K co-rider streams, i.e. N(2 + K).
  - N 10, K 5: 70 requests per rider. That is 1.2 min at 1 req/s.
  - A 10-rider team side shares only about 10 % of its races, so the side needs 630–690 requests: 10–12 min.
  - N 40, K 5: 280 per rider; 2,485–2,750 per side, which is 41–46 min.
- **Real throughput.** The Ladder crawler's ZwiftPower lane, one request at a time, managed a median **0.40 req/s** over 46 h, with 23 back-offs on 429 per hour. Real wall time is therefore about 2.5 × the figures above: about 25–30 min per team side at N 10, K 5.
- 3.3 % of analysis requests return no data.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Not to be built unless a new offline test (pre-registered, as cpfit3) passes: a ZwiftPower-only fit beats scouted CP on the held drop30 W′bal AUC with a CI clear of 0, the calibration guard (≥ 0.25 of drops under 10 % W′) holds, and a time-split replication also clears 0
- [ ] #2 If built: opt-in only, with the request count and expected time shown before starting
- [ ] #3 If built: no per-rider data in dist/; the shipped constants JSON holds population numbers only
- [ ] #4 If built: the battery falls back to the scouted CP/W′ for every rider without a fit, and the card says which one it shows
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Design, kept for a future version (for example a better ZwiftPower supervision signal, or many more co-riders per race than the Ladder crawl had). It is based on a read of the current code.

**1. Opt-in "deep scout" flow.**
- A "Deep scout (fit CP/W′)" action sits next to the ZwiftPower button in the replay top bar, and on the scouting page.
- Before starting, it shows "N races × (2 + K) requests per rider ≈ R requests, about T min at ZwiftPower's pace". T is computed from the riders' cached `_all.json` race counts and what is already in the page cache.
- While running: per-rider progress in the ZwiftPower tab's status box (`zpStatus`), a cancel button, and partial results kept.
- The default scope is the riders in the race. The user can narrow it to one team.

**2. Endpoints.**
- New entries in `ZP_PATH` (`src/kernel/zwiftpower/routes.ts`):
  - `api3.php?do=analysis&zwift_id=<id>&zwift_event_id=<zid>`, the 1 Hz watts/km/alt the Ladder crawler used;
  - an event result list, to pick the K closest finishers. The Ladder crawler never fetched one, so the exact path must be checked first.
- The bookmarklet bakes in the regex, so users must reinstall it. `TabLink` already reports an old bookmark.

**3. Crawl queue.**
- Reuse `Pages` through the ZwiftPower `TabLink`, with `pace = { parallel: 1, gapMs: 1000 }`. ZwiftPower answers two requests at once with 429.
- Add the back-off that `Pages` lacks today, as the Ladder crawler does: on a 429, 5xx or timeout, wait for Retry-After or 5 s → 30 s → 2 min → 5 min, and double the gap (at most 10 s). After successes, ease the gap back by × 0.97 per request. Stop after the last back-off. A lost login stops the run (as now).
- Cache in the existing IndexedDB page cache (`zra-pages`, gzipped). Analysis streams of finished races never change, so they get a long TTL (90 d). Result lists get 7 d.
- Schedule the riders' own streams first and co-riders after them. Fetch each co-rider stream once even when several riders share a race; on a team side, only about 10 % of races are shared.

**4. Fit in a Web Worker.**
- Build a `fit.worker.ts?worker&inline`, following `src/features/plan/sim.worker.ts`.
- The worker has five steps:
  1. Build the rows of each race: groups at 2 s gap, lost-v1 within 30 s, the at-limit rule at 0.95 × the scouted CP, and the finale cut at 1.5 km.
  2. Compute, per row, the minimum of W′bal over the next 30 s for each of the 945 grid points. This is plain Skiba, as `wPrimeBalance` without the raise.
  3. Accumulate the log-likelihood with the shipped link.
  4. Add the prior.
  5. Return the posterior mean and sd of CP and W′.
- Cost: about 945 × race length per race, which is a few seconds per rider in JS.

**5. Shipped constants.**
- `src/kernel/model/cpfit-constants.json`: μ_c, s_c, s_w, w_z, τ, a_z, b_z, the grid and the rules' thresholds. These are population numbers from the Ladder repo, with no personal data.

**6. Storage.**
- Per-rider fits are `{cp, wPrime, cpSd, nRaces, fittedAt}`, kept in IndexedDB beside the page cache.
- They travel with a share as an optional `fits` field on `SharedRace` / `SharedScout` (`src/kernel/share/gist.ts`). `unpackScout` already tolerates new optional fields.
- They are never built into dist/.

**7. Battery.**
- `withEnergy` / `estimateEnergy` take an optional `Map<id, {cp, wPrime}>` override, passed down `readRace` / `withZp` the same way `zp` is today. It recomputes `balance = wPrimeBalance(stream, cp, wPrime, lineTime)`.
- Add a provenance field to `Energy` so the Card tooltip (Card.tsx, Energy cell) can say "fitted from N ZwiftPower races (deep scout)".
- Riders without a fit keep the scouted CP/W′ and the live raise.

**Evidence.**
- zwiftLadderBuddy `docs/rider-model.md`: sections "cpfit3" (this test), "cpfit2" and "Fitted CP from history".
- Script: `ml/exp_cpfit3.py`.
- Results: `data/ladder/ml/cpfit/cpfit3-*`.
<!-- SECTION:NOTES:END -->

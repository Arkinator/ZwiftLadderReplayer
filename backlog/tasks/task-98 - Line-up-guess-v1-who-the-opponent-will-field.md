---
id: TASK-98
title: 'Line-up guess v1: who the opponent will field'
status: Done
assignee: []
created_date: '2026-11-21 16:29'
updated_date: '2026-11-21 20:00'
labels:
  - scouting
  - lineup-guess
dependencies: []
priority: high
type: feature
ordinal: 98000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
For early scouting: guess the opposing team's line-up for a fixture before it is declared, and use declared riders whenever they are known (declaration timing varies hugely, early or right before the race).

Design (brainstorm 21 Nov 2026):
- Start from scout/turnout.ts: each rider's share of the team's recent races, weighted by recency.
- Add features: whether the fixture's time slot matches when the rider usually races; whether they have lately raced for other teams or rode the day before; the ladder's roster and category rules.
- Output: a probability per rider, and N complete line-ups drawn as joint samples (substitutes are correlated, not independent marginals).
- Declared riders are fixed and the remaining slots are sampled.
- Assumption (user): line-ups are not changed tactically at the last moment.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Backtest on past fixtures using only data before each fixture's date: Brier per rider and top-N hit rate, against turnout alone as the baseline
- [x] #2 Held data is never used for fitting
- [x] #3 A partly declared line-up is respected (known riders fixed, the rest sampled)
- [x] #4 Probabilities and sample line-ups are exposed from the kernel for the forecast and the route mode
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Kernel: src/kernel/scout/lineup.ts. `guessLineup({ team, at, candidates, declared, size, history })` gives a chance per candidate, the expected riders the history doesn't know (`pNew`), the features, and `samples(n, seed)`: whole line-ups drawn jointly. The model is a fixed-size set (conditional Poisson sampling): a line-up of exactly `size` riders has chance ∝ Π exp(score), so chances sum to the size and substitutes compete for slots. Declared riders are in with chance 1 and only the open slots are drawn (exact conditioning). Four anonymous "new rider" slots (ids −1…) stand for riders the history doesn't know. `historyFromProfiles(profiles, startsAt?)` builds the history from profile race lists. Score = Σ weight × feature, weights in LINEUP_COEF fitted on the training fixtures.

Data: the Ladder HUD's crawled result pages (15,152 fixtures, Feb 2024 – Nov 2026; who rode for which side, start time, Zwift event id). Candidates: everyone who rode for the team in the year before. Held fixtures (never fitted on): event ids with md5 mod 5 = 0 plus the 307 bench and races-c3: 4,265 fixtures. Strictly in time order: features from races before the start; weights refitted each quarter from training fixtures before it. Baseline: turnout.ts as is (pct / 100).

Held (3,801 fixtures, 7,531 sides, Sep 2024 – Nov 2026; 95 % bootstrap CI over fixtures, paired):
- Brier per rider: turnout 0.1400, model 0.1285, Δ −0.0115 [−0.0120, −0.0110]
- Top-N hit (N = riders who rode): turnout 0.5047, model 0.5214, Δ +0.0166 [+0.0138, +0.0196]
- Half the line-up declared, the rest guessed: Brier 0.1196 → 0.0988, Δ −0.0208 [−0.0214, −0.0201]; top-N hit 0.3866 → 0.4035, Δ +0.0169 [+0.0132, +0.0209]
Calibrated (bins 0.3–0.5: p 0.40 / rode 0.41; 0.5–0.7: 0.58 / 0.58); turnout overstates its regulars (0.9–1.0: 0.98 / 0.65). 5.8 % of held slots go to riders the history didn't know.

Features (out-of-time on the training fixtures, Δ against turnout): turnout refitted alone Brier −0.0085, hit +0.000 (the fixed-size calibration). Leaving one out of all (hit rate and Brier lost without it): moved to another team (last race for another team after the last for this one) −0.006 / +0.0014, raced the day before or the same day −0.007 / +0.0008, other teams' share −0.003 / +0.0003, year share −0.002 / +0.0003, newcomer rate −0.0004 / +0.0003, time of day −0.0006 / +0.0001. Dropped (no gain, no switch left): days since the last race for the team (removing it raised the hit rate by 0.003) and rode the team's previous race (±0.000).

Not backtestable: rosters and category rules at the time (no historical rosters); in the app the roster is the candidate list, which removes riders who left. The time-of-day feature needs start times, which profiles don't have (date only): pass them via `historyFromProfiles(…, startsAt)`; without them it is 0 (neutral). Rerun: scripts/lineup-backtest.ts (header). Handover for TASK-99..102: …/jobs/715dd293/tmp/handover/task-98.md.
<!-- SECTION:NOTES:END -->

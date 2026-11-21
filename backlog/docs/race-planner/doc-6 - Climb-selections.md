---
id: doc-6
title: Climb selections
type: specification
created_date: '2026-11-09 09:24'
---
# Climb selections (TASK-35, 9 Nov 2026)

Races with a dominating climb seem to be decided on it, and the sim seemed not to show it. The case
in point: Pampilho vs SRT Gold Diggers, Innsbruckring, 4 Nov. W3 gave home a 10 % win chance; home
won 30:25. Sorting the riders by 1-min W/kg looked better than the sim.

This doc holds what real races say about selections, a climb drop model fitted on them (written so
the Ladder HUD can take it over), what putting it in the sim did, and the plan that follows.

**Outcome.** The climb drop model is clearly better than W2's (the HUD's) at telling who is
dropped on a climb. In the sim it made the forecast worse on the win-chance bench, so the sim code
was removed again; nothing of it is in the codebase. The reason is upstream of the climb: sim riders
reach climbs with far less W′ than real ones, so every drop is too costly and too final.

Data: the 11,476 crawled ladder races (`../zwiftLadderBuddy/data/ladder/shares-crawled`). Held:
the bench's 307 held races plus every race whose md5(id) mod 5 is 0 (about 20 %). Nothing is
fitted on held races. Bests are the 90-day bests before the race day, as the scouting page shows
them.

## 1. Hindsight: which races have a clear selection

A **clear selection**: the front group crosses the line 10 s or more ahead of the next rider. The
split is the last second the front group's last rider and the best of the next three were within
2 s of each other, and it has to come after the first 5 % of the race. Front groups are small:
1.2–2.8 riders on average, often a solo winner.

**7,001 of 11,476 races (61 %) have one.** At the split, the front group's effort is measured: the
contiguous stretch around the split where their 30 s mean power is at least 1.15 × CP.

| Effort at the split | Races | Split on ≥3 % | Split ±200 m of a climb | That climb's median gain | Solo winner | Best pre-race predictor of who made it (AUC) | 1-min AUC |
|---|---|---|---|---|---|---|---|
| Surge < 45 s | 1,456 | 20 % | 48 % | 34 m | 51 % | 5–10 min best, 0.77 | 0.68 |
| Surge 45–90 s | 1,662 | 35 % | 63 % | 36 m | 57 % | 5 min, 0.80 (2 min 0.79) | 0.73 |
| Surge 90–180 s | 687 | 53 % | 73 % | 53 m | 67 % | 2 / 5 min, 0.80 | 0.74 |
| Surge 3 min+ | 205 | 34 % | 52 % | 86 m | 86 % | 5 min, 0.68 | |
| No surge (attrition) | 2,991 | 12 % | 34 % | 56 m | 43 % | 10–20 min, 0.78 | |

AUC: the chance that a front-group rider's best is higher than a dropped rider's (0.5 is chance).

- The climb selection is real, and it is a **1–3 minute effort**. A third of selections (2,349
  races) come in a 45–180 s surge, two thirds of those at a climb, typically gaining 35–55 m.
- **Duration-matched power predicts it best**: the 2–5 min best, not the 1-min. The 1-min best
  carries sprint noise.
- 43 % of selections come with no surge: a steady pace wears riders down, mostly away from climbs.
  The 10–20 min best predicts those.
- Of races with climbs, the split comes within 300 m of a climb in 56 %, and of the biggest climb
  in 27 %.

### Where W3 loses on them

Front-group AUC of W3's expected place against single bests, on the selection races (riders with
bests only, so both rank the same riders):

| Selection | Races | W3 | 1-min | 5-min |
|---|---|---|---|---|
| all, before the finale | 4,837 | **0.82** | 0.68 | 0.78 |
| all, in the last 1.5 km | 671 | **0.78** | 0.71 | 0.76 |
| 45–90 s surge | 1,270 | **0.82** | 0.72 | 0.80 |
| 90–180 s surge | 512 | 0.77 | 0.74 | **0.79** |
| 3 min+ surge | 178 | 0.64 | 0.57 | **0.66** |

W3 already beats single bests overall. It falls behind the 5-min best only on long surges (90 s+)
and loses ground in the finale. Riders without bests (typical numbers) pull W3's own number down
when they are included.

## 2. The climb drop model

### Dataset

Every climb of every crawled race (the scouting's climbs, laps unrolled, finale climbs included).
At the climb's foot, the riders crossing it within 2 s of each other form a group; groups of 2+
count. At the top, the group's riders are clustered again (2 s). The group at the top is the first
cluster with 2+ riders; a rider in it, or ahead of it, is **kept**, any later rider is **dropped**.

80,110 group-climbs, 441,521 rider-climbs, 12.0 % dropped. Train 350,931, held 90,590.

### Inputs (all known to the sim, or to the HUD live, at the climb's foot)

Climb:
- `lS`: log of the climb's duration, s. Real: the group leader's foot-to-top time. Sim: the
  group's median-CP rider at min(1.45, 1 + 10 · grade) × CP up its grade (sim/real median 1.01,
  p10–p90 0.86–1.31).
- `gain` in m, `grade` as a fraction, `frac` (the foot as a share of the race).
- `fin`: 1 if the climb's top is in the last 1.5 km.
- `hard`: how often the climb is raced hard on this route (W2's route table:
  (k + 2 · hardBase) / (n + 2)).
- `ln`: log of the group's size.

Rider against the group (each input is log(value / the group's median of it), 0 where missing):
- `pT`: the best for the climb's duration, log-interpolated between the bests at 5, 15, 30, 60,
  120, 300, 600 and 1200 s (flat beyond them).
- `pTm`: the same over the group's best instead of its median.
- `p15`, `p60`, `p300`, `p1200`: the 15 s, 1, 5 and 20 min bests.
- `cp`: CP/kg (the sim's fit).
- `nob`: 1 without a 5-min best.

Rider's state:
- `wb`: W′ left at the foot, as a share. Skiba's balance on the sim's CP and W′, from the real
  power in the data and the sim's own balance in the sim.
- `wbr`: `wb` minus the group's mean.
- `w2l`: logit of W2's drop chance for the rider (the HUD's drop model, as if raced hard). For a
  rider it doesn't know: the group's mean logit, or no contribution without any known rider.

Interactions: `pTxS` = pT · lS, `p60xS`, `p1200xS`, `pTxfin` = pT · fin,
`pTxgain` = pT · gain / 50.

### Model

Logistic regression on the standardised inputs (ridge 0.01). z = intercept + Σ coef · (x − mu) / sd,
then chance = 1 / (1 + e^−z). The chance is unconditional: it already holds how often the climb is
raced hard. The coefficients are below in full. A TS version (since removed) agreed with the
Python fit to 2e-14 on 400 real group-climbs.

| input | coef | mu | sd |
|---|---|---|---|
| lS | +0.644 | 4.213 | 0.871 |
| gain | +0.001 | 28.561 | 34.162 |
| grade | +0.293 | 0.034 | 0.011 |
| frac | +0.156 | 0.487 | 0.283 |
| fin | +0.198 | 0.095 | 0.293 |
| hard | +0.301 | 0.612 | 0.320 |
| ln | +0.052 | 1.846 | 0.488 |
| pT | −0.022 | −0.002 | 0.095 |
| pTm | −0.102 | −0.108 | 0.123 |
| nob | +0.081 | 0.144 | 0.351 |
| wb | −0.189 | 0.676 | 0.257 |
| wbr | +0.054 | 0.000 | 0.139 |
| p15 | −0.085 | −0.004 | 0.147 |
| p60 | +0.027 | −0.002 | 0.090 |
| p300 | −0.076 | 0.000 | 0.062 |
| p1200 | +0.674 | 0.000 | 0.065 |
| cp | −0.011 | −0.001 | 0.092 |
| pTxS | +0.035 | −0.008 | 0.369 |
| p60xS | −0.079 | −0.007 | 0.387 |
| p1200xS | −0.552 | −0.002 | 0.280 |
| pTxfin | −0.020 | 0.000 | 0.027 |
| pTxgain | −0.149 | −0.001 | 0.058 |
| w2l | +0.356 | −2.496 | 1.617 |
| intercept | −2.468 | | |

The 20-min terms work together. With `p1200` and `p1200xS` read jointly, a rider with a better
20-min best than the group is dropped *more* often on short climbs (under about 3 minutes) and less
often on long ones. In other words, for a given punch, a rider with a diesel profile loses on short
climbs.

### Scores on the held rider-climbs

"Within" is the mean AUC inside each group with at least one kept and one dropped rider: who of
the group is dropped. "AUC" is pooled over all groups: whether anyone is dropped, and who.

| Model | AUC | within | log loss |
|---|---|---|---|
| climb only | 0.767 | 0.500 | 0.316 |
| + 1-min best | 0.780 | 0.619 | 0.310 |
| + 5-min best | 0.779 | 0.623 | 0.309 |
| + CP | 0.771 | 0.582 | 0.315 |
| + P(T), the best for the climb's duration | 0.784 | 0.650 | 0.308 |
| + P(T) + W′ | 0.786 | 0.651 | 0.307 |
| all bests, without W2 | 0.790 | 0.659 | 0.303 |

On the held rows W2 knows (77,549 of them):

| Model | AUC | within | log loss |
|---|---|---|---|
| W2's drop model (recalibrated on train) | 0.729 | 0.680 | 0.337 |
| P(T) + W′ | 0.792 | 0.685 | 0.302 |
| all bests | 0.797 | 0.694 | 0.297 |
| **all bests + W2 (the model above)** | **0.802** | **0.708** | **0.296** |

By climb duration (held rows W2 knows):

| Climb | Rows | Dropped | W2 within | New within | W2 AUC | New AUC |
|---|---|---|---|---|---|---|
| < 45 s | 29,612 | 3.7 % | 0.590 | **0.654** | 0.640 | **0.672** |
| 45–90 s | 16,204 | 9.0 % | 0.660 | **0.703** | 0.687 | **0.743** |
| 90–180 s | 14,707 | 14.8 % | 0.712 | 0.715 | 0.678 | **0.696** |
| 180 s+ | 9,889 | 28.9 % | 0.745 | 0.752 | 0.722 | **0.747** |
| finale < 45 s | 2,882 | 9.5 % | 0.571 | **0.677** | 0.632 | **0.725** |
| finale 45–90 s | 1,206 | 21.1 % | 0.633 | **0.666** | 0.646 | **0.668** |
| finale 90–180 s | 1,307 | 30.0 % | 0.682 | **0.699** | 0.671 | **0.695** |
| finale 180 s+ | 1,742 | 41.2 % | 0.678 | **0.699** | 0.664 | **0.696** |

- The best for the climb's duration beats any single best at ranking a group (0.650 within against
  0.62 for the 1-min or 5-min alone).
- The gain over W2 is largest on short climbs (under 90 s) and in the finale, which W2 never saw.
- **For the HUD:** the model is a drop-in next to its drop model. It needs W2's chance as an input,
  the rider's bests curve and W′ share at the foot, and the route's hard share. In the finale it is
  new ground: the HUD's drop model stops 1.5 km out.

## 3. In the sim (tried, removed)

What was tried:
- At a climb's foot each rider of a group is dropped with the model's chance (one draw,
  shared by a plan and its baseline), raced hard or not. A dropped rider rides their own pace,
  eased, to the top, as with W2. Everyone else holds the wheel.
- The finale too: the climbs of the last 1.5 km count too. At the line, only riders still together
  (within 2 s) sprint for places in W2's sprint model. Before, a whole group at 1 km to go had its
  places shared out by score, which erased a split on a final climb.
- Easing a dropped rider less: 0.92 and 0.97 of their own pace to the top, against 0.85.

Each rider carried their best power curve (W, scaled like CP and by form on the day), read at the
climb's duration and falling back to CP + W′ / s without bests.

### Drops in the sim against real ones

The same extraction on the sim's runs: 378 held races, 3 runs each, the sim alone.

| Climb | Real dropped | W3 | + selection, finale | Real gap at the top (p50 / p90) | W3 | + selection, finale |
|---|---|---|---|---|---|---|
| < 45 s | 5.1 % | 3.5 % | 4.1 % | 3.6 / 7.5 s | 4.0 / 9.4 | 3.8 / 8.3 |
| 45–90 s | 12.0 % | 10.9 % | 11.0 % | 4.5 / 13.4 | 7.9 / 21.8 | 8.2 / 21.7 |
| 90–180 s | 16.6 % | 18.9 % | 21.3 % | 8.6 / 27.1 | 15.9 / 39.1 | 14.8 / 38.6 |
| 180 s+ | 33.1 % | 30.3 % | 35.4 % | 21.1 / 81.9 | 34.9 / 108.9 | 35.5 / 120.9 |
| finale < 45 s | 9.2 % | 8.8 % | 11.8 % | 4.1 / 13.4 | 4.2 / 9.1 | 4.4 / 9.8 |
| finale 45–90 s | 19.8 % | 15.6 % | **18.9 %** | 4.0 / 14.8 | 4.7 / 14.6 | 7.0 / 20.6 |
| finale 90–180 s | 26.9 % | 5.4 % | **20.3 %** | 11.2 / 26.6 | 8.2 / 34.8 | 14.4 / 30.1 |
| finale 180 s+ | 39.1 % | 19.3 % | **38.6 %** | 21.1 / 65.2 | 11.4 / 32.5 | 21.6 / 59.6 |

How often a rider dropped from the front group is back with it by the next climb:

| Gap at the top | Real | W3 | + selection, finale |
|---|---|---|---|
| < 5 s | 55 % | 53 % | 56 % |
| 5–15 s | **24 %** | 14 % | 10 % |
| 15 s+ | 6 % | 2 % | 2 % |

- With the finale climbs, **drop rates match real ones everywhere**, the finale included, where W3
  dropped a half to a fifth as many as real races.
- **Dropped riders lose about twice the real gap in the sim** (median 8 s against 4.5 s on 45–90 s
  climbs), and **fewer come back** from 5–15 s down (10–14 % against 24 %). Easing them less
  (`ease` 0.92 / 0.97) barely changes this (8 → 7 s), so the gap comes from elsewhere: **W′**. Real
  dropped riders reach the climb's foot as fresh as those kept (W′ share p25 / p50 / p75 0.53 /
  0.76 / 0.91 against 0.51 / 0.72 / 0.89). In the sim, dropped riders arrive with much less (0.13 /
  0.37 / 0.68, kept 0.37 / 0.63 / 0.85; 60 held races, W3), and 55 % of them run W′ empty on the
  climb. From then on they hold only CP. Being glued to the wheel (W2) costs W′ the real riders
  don't spend.
- Innsbruckring shows the effect: the sim has about 3 groups after the first climb and spreads the
  field 130–240 s at the line (median 182 s); the real race had the top 7 within 1 s at the second
  climb's top and spread 57 s.

### Climb yardstick: the sim's expected order against the real one

1,475 held races with a clear selection, 40 runs each, W3 with its vELO runs. Front-group AUC of
the expected place, rank correlation (Spearman) with the real order, Brier of the win chance:

| Races | n | AUC W3 | + selection | + finale | ρ W3 | + selection | + finale | Brier W3 | + selection | + finale |
|---|---|---|---|---|---|---|---|---|---|---|
| all | 1,475 | 0.769 | 0.766 | 0.768 | 0.437 | 0.435 | 0.430 | 0.190 | 0.190 | 0.192 |
| surge < 45 s | 288 | 0.791 | 0.787 | 0.784 | 0.442 | 0.439 | 0.430 | 0.196 | 0.193 | 0.197 |
| surge 45–90 s | 366 | 0.792 | 0.789 | 0.791 | 0.462 | 0.461 | 0.453 | 0.180 | 0.177 | **0.174** |
| surge 90–180 s | 147 | 0.711 | 0.705 | 0.698 | 0.408 | 0.397 | 0.386 | 0.237 | 0.237 | 0.246 |
| surge 3 min+ | 47 | 0.457 | 0.474 | 0.479 | 0.223 | 0.229 | 0.218 | 0.278 | 0.287 | 0.300 |
| no surge | 627 | 0.782 | 0.780 | 0.785 | 0.444 | 0.443 | 0.444 | 0.177 | 0.177 | 0.180 |
| split in the finale | 197 | 0.715 | 0.717 | 0.716 | 0.415 | 0.410 | 0.401 | 0.196 | 0.196 | 0.197 |
| biggest climb 20–60 m | 347 | 0.743 | 0.738 | 0.735 | 0.367 | 0.362 | 0.355 | 0.220 | 0.217 | 0.221 |
| biggest climb 60 m+ | 336 | 0.737 | 0.739 | 0.735 | 0.428 | 0.425 | 0.418 | 0.208 | 0.208 | 0.208 |

**No gain.** A better drop model and realistic finale drop rates leave the race-level forecast
where it was. The order gets a little worse with the finale climbs, and on the win-chance bench
(below) both are worse.

Why: a drop in the sim costs too much and is too final (above). A better pick of who is dropped
counts for little when every dropped rider is out of the race, while in reality a quarter of them
come back. The sim's ranking problems also lie upstream of the climb, in how strong each rider is
taken to be (below).

### The Innsbruckring race

Pampilho (home) vs SRT Gold Diggers, 400 runs, places expected by the sim, lower is better:

| Real | Gap | Team | Rider | 1-min W/kg | W3 | W3 + selection, finale |
|---|---|---|---|---|---|---|
| 1 | 0 | home | Danilo Silva | none | 7.48 | 7.59 |
| 2 | 2.0 | home | Rui Silva | 4.80 | 6.60 | 6.67 |
| 3 | 2.0 | away | Paul Millington | 5.81 | 4.17 | 4.27 |
| 4 | 2.9 | away | Lee Hopkins | 4.88 | 4.23 | 4.89 |
| 5 | 6.3 | away | SchleckLegDay | 5.59 | 4.86 | 4.49 |
| 6 | 7.0 | home | Pirata Zwifter | 4.65 | 7.95 | 7.45 |
| 7 | 12.9 | home | D. Cruz | 4.76 | 5.37 | 5.25 |
| 8 | 22.2 | away | Chris Akers | 5.12 | 4.47 | 4.27 |
| 9 | 29.8 | home | Mario Andrade | 5.95 | 5.89 | 5.86 |
| 10 | 56.8 | away | Aidan Bailey | 4.66 | 3.98 | 4.26 |

Home win chance: W3 9.8 %, with the climb model 10.3 % (the sim alone 8.0 → 11.3 %). Real: home
30:25. Rank correlation with the real order: W3 −0.33, with the climb model −0.52. The 1-min W/kg
order scores +0.12 on the 9 riders with bests (W3 −0.17 on the same 9).

This race isn't decided by the climb model. The winner has no bests at all (zFTP only), and the
runner-up's bests rate them below the field. Both home riders were stronger on the day than any
scouted number says, and nothing in the sim's climb handling can see that.

## Bench

Win-chance bench, 303 held races, Brier per checkpoint (lower is better). W3 is `w3q5-all` /
W3Q5 + vELO; "+ selection, finale" is the climb model with the finale climbs (`w3sf-all`):

| | 0 % | 25 % | 50 % | 75 % | 90 % | 1.5 km | mean |
|---|---|---|---|---|---|---|---|
| W3, the sim alone | 0.183 | 0.164 | 0.141 | 0.109 | 0.090 | 0.083 | **0.1284** |
| + selection, finale, the sim alone | 0.191 | 0.174 | 0.149 | 0.112 | 0.092 | 0.088 | 0.1343 |
| W3 with its vELO runs (fitted weight) | 0.158 | 0.151 | 0.136 | 0.107 | 0.089 | 0.083 | **0.1207** |
| + selection, finale, with vELO runs | 0.158 | 0.154 | 0.142 | 0.110 | 0.092 | 0.088 | 0.1238 |

**Worse at every checkpoint**, by 0.003 to 0.006 of mean Brier. The code was removed; W3 is
unchanged.

## The data was sparse: ZwiftPower fills it (9 Nov)

Everything above, and the bench, the yardsticks and the replay page's win chance, took a rider's
bests from their **ladder races only**: the profiles in the shared race. 14.5 % of rider-starts
had no 1-min best at all, so the sim ran them on zFTP or a category's typical numbers. Many more
had only a handful of ladder races behind their bests.

ZwiftPower has every race they rode. Ladder Buddy's ZwiftPower crawl had the histories of 3,702
riders. The other 3,098 riders of the crawled races were fetched on 9 Nov (one request each,
`cache3/profile/<id>_all.json`; 23 had nothing), into this job's tmp folder, not into Ladder Buddy.
A ZwiftPower race counts only if it is dated strictly before the race day (`withBests`, as the
scouting page already does when it fetches ZwiftPower).

**With ZwiftPower, 99.8 % of rider-starts have a 1-min best** (from 85.5 %).

The Innsbruckring race: the winner, Danilo Silva, had no ladder bests but 32 ZwiftPower races with
power in the 90 days before (1-min 5.7, 5-min 3.6 W/kg). The runner-up, Rui Silva, had a 1-min best
of 4.80 from 2 ladder races and 5.50 from ZwiftPower. Sorting by 1-min W/kg ranks the race at +0.43
with ZwiftPower bests (+0.12 without). W3 ranks it worse with them (−0.47, home win chance 9.8 →
6.8 %), so this race does show a real sim problem.

All 14,543 crawled races with 5+ finishers, W3 (40 runs), bests from ladder races only against
with ZwiftPower too. Rank correlation with the real order, team result right, Brier of the win
chance:

| Races | n | W3 ladder | W3 + ZP | 1-min ladder | 1-min + ZP | 5-min ladder | 5-min + ZP | 20-min + ZP |
|---|---|---|---|---|---|---|---|---|
| all | 14,543 | 0.397 / 69.1 % | **0.486 / 74.1 %** | 0.329 / 65.5 % | 0.404 / 69.9 % | 0.336 / 66.0 % | 0.420 / 70.1 % | 0.358 / 68.3 % |
| flat (no climb of 20 m+) | 4,210 | 0.332 / 66.7 % | **0.441 / 72.7 %** | 0.323 / 65.3 % | 0.400 / 69.8 % | 0.264 / 64.2 % | 0.347 / 67.7 % | 0.272 / 65.3 % |
| biggest climb 20–60 m | 3,947 | 0.351 / 67.4 % | **0.464 / 73.4 %** | 0.318 / 64.5 % | 0.411 / 70.7 % | 0.318 / 66.1 % | 0.418 / 71.0 % | 0.348 / 68.1 % |
| biggest climb 60 m+ | 3,268 | 0.419 / 69.2 % | **0.529 / 75.1 %** | 0.309 / 66.9 % | 0.383 / 70.0 % | 0.414 / 67.4 % | 0.523 / 73.5 % | 0.476 / 71.9 % |
| uphill finish | 2,700 | 0.381 / 66.8 % | **0.485 / 72.1 %** | 0.328 / 65.2 % | 0.406 / 69.9 % | 0.371 / 66.5 % | 0.475 / 72.5 % | 0.417 / 69.8 % |

W3's win chance, Brier: 0.212 → **0.177** with ZwiftPower (all races). By course: flat 0.221 →
0.183, 20–60 m 0.229 → 0.182, 60 m+ 0.213 → 0.172, uphill finish 0.227 → 0.187.

- **Complete data is worth more than anything tried on the sim lately**: +0.09 rank correlation,
  +5 points of team results right, −0.035 Brier. It is not fitted, so there is nothing to
  overfit.
- With complete data the sim stays ahead of every single best, on every kind of course. On climbs
  of 60 m+ the 5-min best comes close (0.523 against 0.529); on flat courses the 1-min one is next.
- Everything in this doc was measured on the sparse data. Its findings need checking again on
  complete data before anything is built on them: W′ at the climb's foot, the drop model's edge
  over W2, W3 against single bests.

## Climb levers: how hard a climb is ridden, and what it does (9 Nov)

The question: what decides how hard a climb is ridden? R.G.V.'s Aqueduc is neither steep nor long, but
real front groups ride it at 1.26 × CP (middle half of races 1.17–1.34). W3 rides it at 1.13 (1.09–1.15),
nearly the same every run.

How W3 decides: each rider rides a share of their CP from one table, by grade × race progress × group size,
averaged over all climbs. The table knows nothing of a climb's length, its role on the course, or the group
on it. W2's route history knows the Aqueduc is raced hard, but that only decides drops by coin, not the
power ridden.

Data: every group (3+ riders) on every climb of 20 s+ in 12,813 crawled races, 60,351 groups,
393,608 rider rows, bests with ZwiftPower. Intensity = the group's median power / CP on the climb.

### What sets the intensity (R² on held races, gradient boosting)

| Inputs | Group's intensity | Its drivers (90th pct) | Share dropped |
|---|---|---|---|
| course context (duration, grade, gain, dominance, flat elsewhere, finale, lap, race share) | **0.732** | 0.759 | 0.292 |
| composition (size, teams, uphill and sprint edges, W′ left) | 0.136 | 0.159 | 0.052 |
| location (rank on the road, gaps ahead and behind) | 0.003 | 0.006 | 0.002 |
| context + composition | 0.763 | 0.787 | 0.309 |
| all three | 0.766 | 0.787 | 0.311 |

- **Duration matters far more than grade:**

  | Grade | Under 1 min | 1–3 min | 3 min+ |
  |---|---|---|---|
  | 2–4 % | 1.26 × CP | 1.09 | 1.05 |
  | 4–6 % | 1.48 | 1.24 | 1.08 |
  | 6 %+ | 1.66 | 1.42 | 1.07 |

- **Context moves it a few percent.** Against a climb of the same grade and length, the dominant climb on
  a flat course is ridden +5 % harder, one of several climbs on a hilly course −4 %, a climb in the
  finale +6 %. The Aqueduc gets +8 % on top of its context from its route's habit.
- **Composition matters little.** Groups of one team ride 7 % easier and small groups slightly easier.
  The teams' edges uphill or in the sprint don't move the intensity.
- **Location makes no difference**, front group or chasers, whatever the gaps.
- **A ±6 % spread from race to race is left that nothing measured explains.**

### What riding harder does

Each rider's place against W3's pre-race expectation (ZwiftPower bests), in a 10-rider race. A rider
10 % better uphill than their group gains, per climb:

| Climb | At its usual pace | When ridden 0.1 × CP harder | The lever (95 % CI) |
|---|---|---|---|
| all | −0.25 places | −0.27 | −0.023 [−0.030, −0.014] |
| under 1 min | −0.28 | −0.29 | −0.015 |
| 1–3 min | −0.19 | −0.26 | −0.073 [−0.094, −0.052] |
| 3 min+ | −0.08 | −0.31 | **−0.234 [−0.284, −0.175]** |
| finale | −0.18 | −0.22 | −0.035 |

- **The lever is real, and it lives on long climbs.** On short climbs riding harder changes little; on
  climbs of 3 min+ it decides.
- **W3 underprices climbing.** Even at the usual pace, riders 10 % better uphill than their group finish
  0.25 places better than W3 expects.
- **Harder climbs sort better.** Drops follow the bests for the climb's duration at AUC 0.66 on the
  easiest third of climbs and 0.74 on the hardest; 8.7 % against 12–15 % dropped.
- **The required power predicts drops.** The group's pace up the climb divided by the rider's best for
  its duration gives AUC 0.80. Drop rates: 2 % below 0.7, 11 % at 0.8–0.9, 26 % at 0.9–1.0, 55 % at
  1.0–1.1, 80 % above 1.1, more with low W′.

### The levers in the sim (prototype, removed)

Built in a separate worktree:
- **Pace:** the climb's intensity from a table by duration × grade × dominance × lap/finale, fitted on
  the training races.
- **Route:** each route's climb habit (the Aqueduc ×1.08).
- **Spread:** a draw per run with the real spread.
- **Composition and location** factors.
- **Drops:** from the required power and W′, in place of W2's coin.

Scored on 2,785 held races, 40 runs, ZwiftPower bests, riders shuffled. The base is W3 with ZwiftPower
bests: rank correlation 0.483, team result right 75.7 %, win Brier 0.174.

| Variant | Δ rank corr | Δ team right | Δ win Brier |
|---|---|---|---|
| pace | +0.001 | −0.4 % | −0.0013 |
| pace + route | 0.000 | −0.2 % | −0.0006 |
| pace + route + spread | +0.002 | −0.6 % | −0.0008 |
| pace + composition | 0.000 | −0.3 % | −0.0002 |
| pace + location | 0.000 | **−0.8 %** | −0.0007 |
| drops | **−0.006** | **−1.2 %** | +0.0007 |
| pace + drops | **−0.007** | **−1.3 %** | +0.0003 |
| pace + route + spread + drops | **−0.006** | **−1.2 %** | +0.0011 |
| all | −0.003 | **−1.2 %** | −0.0002 |
| expert sort (the hurdle) | **−0.050** | **−5.5 %** | |

Bold: the 95 % CI leaves out 0. The drops did worst on climbs of 60 m+ (−0.018 rank correlation) and on
uphill finishes (−0.016). No variant improved anything, so the code was removed.

Two more findings from the scoring:
- **A leak, caught.** The shared races list their riders in real finishing order. A prototype that broke
  ties by rider index copied the result: +0.15 rank correlation in order, −0.09 shuffled. W3 itself
  checked clean (0.480 in order, 0.490 shuffled on 115 races). Every score here shuffles the riders,
  and the bench should too (passed on to Step 0).
- **W3 with ZwiftPower bests beats the expert sort on every course type**, shuffled: flat 0.446 against
  0.405, climbs of 20–60 m 0.464 against 0.398, 60 m+ 0.551 against 0.513, uphill finishes 0.506
  against 0.481.

**Correction: the hardness does carry information. The sim prototype couldn't see it.** In W3, riders on
climbs are glued to the wheel whatever it costs (W2), so a harder pace only drains W′ and drops no one.
The drops from required power do connect hardness to selection, but sim riders reach climbs with too
little W′, so they over-drop. Tested directly on the 2,092 held races with a decisive climb (its duration
from the route's training races):

- **The best for the decisive climb's duration, on top of W3:** rank correlation 0.488 → 0.522
  (+0.034 [+0.026, +0.042]); under 1 min +0.043, 1–3 min +0.034, 3 min+ +0.030. Team results not
  better (74.9 → 74.4 %, n.s.).
- **The hardness itself,** in a two-stage forecast: survive the climb with the drop chance from the
  required power at its usual intensity × k, then survivors by 15 s best ahead of the dropped (by W3).
  Rank correlation:

  | Decisive climb | k 0.7 | k 0.85 | k 1.0 | k 1.15 | k 1.3 |
  |---|---|---|---|---|---|
  | all | 0.286 | 0.302 | 0.357 | 0.428 | 0.472 |
  | under 1 min | 0.347 | 0.348 | 0.350 | 0.360 | 0.374 |
  | 1–3 min | 0.303 | 0.304 | 0.319 | 0.365 | 0.435 |
  | 3 min+ | 0.246 | 0.279 | 0.389 | 0.506 | 0.545 |

  On long climbs, getting the hardness right is worth 0.3 rank correlation, and the two stages alone
  then match W3 (0.525). Equal parts with W3: 0.488 → 0.513, 3 min+ 0.525 → 0.544. The best k is
  above 1 because one climb at its average intensity stands in for every lap's drops.
  (TASK-39: that 0.3 is the level k, the same on every race. Each race's own hardness, even the real
  one known exactly, adds nothing here.)

What it means:  The levers change
how often a race splits, and the expected order over 40 runs barely moves. Where it matters is the
*conditional* question a plan asks: if we ride the Aqueduc at 1.35, what happens? That needs its own
yardstick (Plan, below).

## Plan

What this work showed, in order of weight:

1. W3 already ranks who makes a selection better than any single best (0.82 against 0.78 for the
   5-min). Swapping the drop model doesn't improve it.
2. The sim's riders arrive at climbs with too little W′: dropped riders have a median 0.37 of their
   W′ against 0.76 in real races, and 55 % of them run empty on the climb. So a drop costs twice the
   real gap and is almost never undone.
3. The race that started this (Innsbruckring) was lost on rider strength: the winner had no bests
   and the runner-up's numbers underrate them. Nothing on a climb can fix that.

**Step 0: complete data everywhere** (one ticket; done, TASK-36, see "Step 0: done" below):
- ZwiftPower histories into the bench, the yardsticks and the hindsight scripts.
- The replay page's win chance (`simOfRace`) should take a race's ZwiftPower races, as scouting
  already does.
- W3 re-baselined on the bench and the group yardstick, and its vELO weight refitted (the sim alone
  is much stronger now, so vELO's share should fall).
- W2's models read the ladder races only (`mlBasis`); whether ZwiftPower races help them is a
  separate check.

**Step 1 (revised 9 Nov): fix the sim's W′ first.** (Done, TASK-37: fixed, with drops by required power on top; landed 10 Nov by the user's decision though the bench's mean ties. See "TASK-37" below.) Sim riders must reach a climb's foot as fresh
as real ones (median W′ share 0.76 for those later dropped, against 0.37 in the sim). Then
hardness-driven selection in the sim: no glue on climbs, drops from the required power at the climb's
context pace on every lap, scored on the bench and on the two-stage check above.

**Step 2, the plan yardstick (9 Nov, after the climb levers): does the sim answer "what if we ride
it hard?" as real races do?** Real races vary how hard each climb is ridden, from 1.17 to 1.34 × CP on
the Aqueduc. That is a natural experiment: on climbs of 3 min+, a rider 10 % better uphill gains 0.23
places more when the climb is ridden 0.1 × CP harder than its course implies.
- Replay real races from the foot of their decisive climb (live start, as attack-replay does), with
  the climb forced to the intensity really ridden.
- Check that the sim's shift in places and team result matches the real shift between hard and easy
  races, by climb length.
- A plan's "+x %" is only worth showing where this matches. It is the yardstick for every change to
  climbs, drops and W′ that follows.

 Measure before
changing anything:
- Compare real and sim W′ share at fixed points: every climb's foot, 1 km to go, the line, by race
  progress and by where the rider sits (front group, chasers).
- Compare real and sim power of riders holding a wheel in a group, by grade. The suspects are the
  pace table above CP and the glue that holds the wheel at any cost.
- The target is the real W′ distribution, held races only. A change lands only if the bench and the
  drop table (sim against real, section 3) both get better. No switch is kept for a change that
  doesn't win.

**Step 2: the climb drop model, redone on a sim with the right W′.** Once riders arrive fresh,
the model should matter (dropped riders 4–5 s down, a quarter coming back). Scored the same way.

**Step 3: riders the numbers misjudge.** For riders without bests or with few races, check what
their placings against their numbers in earlier races say. This is not CP from races, which
TASK-32 tried and dropped.

**For the HUD, now:** the climb drop model as it stands (section 2). It beats the HUD's drop model
on every climb class (within-group AUC 0.708 against 0.680, log loss 0.296 against 0.337) and covers
the finale, which the HUD's model leaves out.

### Strategy (10 Nov): the niches

The easy gains are gone. The bench's mean is close to its floor: vELO absorbs most of what the sim
adds, and the CI is about ±0.002. From here, gains come one niche at a time: short decisive climbs,
finale climbs, uphill finishes. They count only if the sim's races look like real ones, because
planning lives on that.

**Gates, in order:**
1. **Real data.** A lever has to show in real races before it is built.
2. **Realism.** The sim reproduces the real distributions: W′, drops, gaps at the top, comebacks,
   groups, intensity per climb.
3. **Bench.** No worse anywhere, and a significant gain where the niche lives (course type, race type
   or checkpoint). A tie on the mean is fine.

Riders are always shuffled and only held races count. A change that fails a gate is removed and
written up.

**Roadmap:**
1. **Land the calibrated pace and the drops by required power** (TASK-37, landing): W′ that matches
   real races, realistic drops and comebacks, a better forecast at the start and on short decisive
   climbs.
2. **The plan yardstick** (TASK-38). The sim restarts at the foot of a race's decisive climb with
   the intensity really ridden forced on it. Its shift in places and team result is scored against
   the real shift between hard and easy races, by climb length. The same frame later scores the other
   plan moves: attacks, tempo, sitting in for the sprint.
   (Done, TASK-38: the sim's shift is right in direction but too small on climbs under 3 minutes,
   and backwards on climbs of 3 min+ and in the finale: harder, its better climbers lose places,
   real ones gain. W3 answers better than W3_Q5 overall. See "TASK-38" below.)
3. **Each race's own hardness on long climbs** (TASK-39). About 0.3 rank correlation sits there on
   climbs of 3 min+. Composition by bests doesn't explain it. Do some riders or teams habitually
   drive climbs, persistently from race to race? If yes, a "driver" mechanic: a team chooses the
   climb's pace, its drivers pay for it, and drops follow from required power. That is also the plan
   option "drive the climb". If no, the hardness is the day's luck, and only a plan sets it.
   (Done, TASK-39: no. The habits persist but explain 2.5 % of the spread (5 % on 3 min+), and even
   the real intensity known exactly adds nothing to the two-stage check: the 0.3 is the level, not
   each race's own hardness. See "TASK-39" below.)
4. **The finale.** Sim riders reach the line with no W′ left (real 0.29), and uphill finishes are
   where the expert sort beat W3. Finish climbs at duration power, and a sprint that doesn't empty
   everyone.
5. **The niches, found systematically.** courseBench (below) and DRAFT-1's expert sort, broken down
   by course and race type: work on wherever the sim trails or the error concentrates, one niche per
   ticket.
6. **Data upkeep.** ZwiftPower histories for new ladder riders, fetched regularly (the set ends on
   9 Nov). Whether W2's models gain from ZwiftPower races too (`mlBasis` reads ladder races only).
7. **For the HUD:** the climb drop and required-power models (section 2, Climb levers), ready to
   transfer.

Order: 1, then 2 and 3 in parallel, then 4; 5 alongside.

## Step 0: done (TASK-36, 9 Nov)

- **The replay page.** `simOfRace` takes each rider's ZwiftPower races (`withBests`, races before the
  race day only). The Judge panel's win chance uses the histories the replay has read (the
  ZwiftPower button, or the browser's cache), and rides again when they arrive. Without them it is
  as before.
- **The bench scripts.** `sim-yardstick`, `group-yardstick` and `attack-replay` read the histories
  from `ZP_DIRS` (colon-separated folders of `<id>.json.gz`; `scripts/zp-histories.ts`).
- **Riders shuffled.** The shared race files list the riders in their real finishing order, and
  `lineupOfRace` keeps it. Anything that breaks ties by rider index could copy the real result. The
  bench scripts now shuffle each race's riders with a seed fixed per race (`scripts/shuffle-riders.ts`;
  `SHUFFLE=0` gives the files' order). This found one bug in the bench script itself:
  `sim-yardstick` looked for the checkpoints on the first rider's stream only. In finishing order
  that rider (the winner) almost always has a stream; shuffled, 5 of 307 held and 45 of 2,458
  training races lost their checkpoints. It now uses every stream. W3 itself doesn't copy the order:
  as shipped, unshuffled against shuffled, mean Brier 0.1211 against 0.1222, −0.0011
  [−0.0032, +0.0009].

### Win-chance bench

Held races (307), riders shuffled in every run. Brier per checkpoint; paired differences against
W3 as shipped, race bootstrap:

| Wattson | 0 % | 25 % | 50 % | 75 % | 90 % | 1.5 km | mean | v W3 as shipped |
|---|---|---|---|---|---|---|---|---|
| W3 as shipped, ladder bests (`w3x`) | 0.157 | 0.151 | 0.140 | 0.109 | 0.091 | 0.086 | 0.1222 | — |
| **W3 as shipped, + ZwiftPower bests** (`w3zx`) | **0.155** | **0.146** | **0.135** | 0.109 | 0.090 | 0.085 | **0.1200** | −0.0022 [−0.0050, +0.0004] |
| + ZwiftPower, vELO weight refitted (`w3zvx`) | 0.157 | 0.149 | 0.135 | 0.110 | 0.090 | 0.085 | 0.1208 | −0.0014 [−0.0041, +0.0013] |
| The sim alone, ladder bests (`w3x-all`) | 0.188 | 0.167 | 0.145 | 0.110 | 0.091 | 0.085 | 0.1309 | +0.0088 |
| The sim alone, + ZwiftPower (`w3zx-all`) | 0.175 | 0.155 | 0.137 | 0.111 | 0.090 | 0.085 | 0.1253 | +0.0031 |

- **The sim alone gains clearly**: −0.0056 [−0.0100, −0.0014] on the mean, −0.013 [−0.022, −0.004]
  at the start. On the 2,451 training races −0.0060 [−0.0078, −0.0044].
- **With its vELO runs the gain is smaller and its CI just takes in 0 on the held races**
  (−0.0022 [−0.0050, +0.0004]); most of it is at 25 and 50 %. On the training races, the sim alone
  blended with the forecast at the shipped weight: −0.0028 [−0.0038, −0.0017]. vELO already carried
  much of what ZwiftPower adds.
- **The vELO weight, refitted** on the sim alone with ZwiftPower bests (2,458 training races,
  `winchance-bench.py` `w3zx-velo-weight`): 0.49 / 0.24 / 0.12 / 0.05 / 0.02 / 0.02 from the start to
  1.5 km out, against 0.61 / 0.36 / 0.20 / 0.08 / 0.02 / 0.02. vELO's share falls, as expected. **On
  the held races it is worse than the shipped weight**: +0.0009 [−0.0004, +0.0020] against W3 with
  ZwiftPower bests and the shipped weight, and its gain over W3 as shipped is not significant. So
  `W3_VELO_WEIGHT` stays. (Files' order, not shuffled: the same refit, 0.48 / 0.24 / 0.12 / 0.05 /
  0.02 / 0.02, the blend at it −0.0022 [−0.0051, +0.0007] against W3 as shipped, the blend at the
  shipped weight −0.0027 [−0.0058, +0.0003].)
- **What ships.** Nothing behind a switch: the replay's win chance takes the bests from ZwiftPower
  races whenever the page has them, with W3's vELO weight unchanged.

### Group yardstick

2,458 training races, 60 runs, riders shuffled; real − sim (`scripts/group-yardstick.ts`, doc-5):

| | Ladder bests | + ZwiftPower |
|---|---|---|
| Groups at the line, real 5.19 | 4.93 (+0.27) | 4.87 (+0.32) |
| Groups mid-race, bias over all marks / at 50 % / at 90 % | −0.35 / −0.59 / −0.22 | −0.31 / −0.53 / −0.17 |
| Front group's share, bias | −0.039 | −0.046 |
| Regroup error | 0.081 | 0.082 |
| Splits at 15 / 40 / 65 / 85 % (real 0.018 / 0.029 / 0.046 / 0.032) | 0.035 / 0.040 / 0.030 / 0.014 | 0.033 / 0.039 / 0.030 / 0.014 |

The race's shape barely moves. Mid-race a few groups fewer (nearer the real count), at the line
0.05 fewer (further from it), the front group a little bigger. Unshuffled, ladder bests (TASK-34's
run), every number was the same but two splits, 0.034 and 0.015.

### Running it
```sh
T=<work dir>; ZP=…/zwiftLadderBuddy/data/ladder/zp/history:…/tmp/zp/history
node_modules/.bin/rolldown scripts/sim-yardstick.ts --platform node --format esm --file $T/yard.mjs
RACES=held.txt SHARES=…/shares-crawled OUT=$T/w3zx-held-0.jsonl RUNS=300 LIVE_RUNS=200 SLICE=0/6 W2=1 ZP_DIRS=$ZP node $T/yard.mjs
# the sim alone: W2OPTS='{"w2Velo":false}'; the files' rider order: SHUFFLE=0
```

## TASK-37: W′ at the climbs, then drops by required power (9–10 Nov)

**Outcome.** The sim's missing W′ is found and fixed in a prototype, and drops by required power
on that fixed W′ improve the drop table, the order on races with a decisive climb and the sim's win
chance on 2,785 held races. On the win-chance bench's 307 held races neither change is better
than W3 (ties). On the same bench run on all 2,785 held races, the
best variant (calibrated pace + drops by required power) is better at the start (−0.0036
[−0.0064, −0.0009]) but not on the mean over the checkpoints (−0.0012 [−0.0027, +0.0003]). Under the
landing rule nothing lands: the sim is unchanged, and the prototype code was never in the main tree
(it lived in a scratch worktree, removed).

Scratch scripts (none in git): `wy.ts` (the W′ yardstick, real and sim), `wyan.py` (its report),
`dropt.py` (the drop table), `cal.py` (the pace calibration), `bigscore.py` and `twostage.py`
(the sim alone on 2,785 held races), `pairw.py` / `pairall.py` (paired Brier).

### 1. The W′ yardstick

doc-6's held list (2,785 crawled races: md5(id) mod 5 = 0 and the bench's held races among them, 57 of the 307), riders shuffled, ZwiftPower
bests. Real W′ is Skiba's balance on the sim's CP and W′ for the rider (`simRider`, CP and W′
× 1.065) from their real 1 Hz power; the sim's is its own balance, 3 runs per race. At every listed
climb's foot (laps unrolled, the finale's climbs too), every 10 % of the race, 1 km out and the line.
Groups at a point: riders within 2 s of each other; the front group, chasers (2+ riders behind it),
alone (a single rider behind it).

Riders on a climb, by what happens on it (groups of 2+ at the foot; dropped: behind the first 2+
cluster at the top). Median W′ share at the foot (p25 / p50 / p75):

| At the foot | Real | W3 |
|---|---|---|
| front group, later dropped | 0.58 / 0.78 / 0.92 | 0.15 / 0.42 / 0.70 |
| front group, kept | 0.57 / 0.77 / 0.92 | 0.40 / 0.65 / 0.85 |
| chasers, later dropped | 0.58 / 0.76 / 0.89 | 0.15 / 0.41 / 0.66 |
| chasers, kept | 0.58 / 0.75 / 0.88 | 0.33 / 0.57 / 0.77 |
| dropped riders who run W′ empty on the climb | 23 % | 57 % |

In real races W′ at the foot says nothing about who is dropped (0.77 against 0.76). In the sim the
dropped are the drained ones: W2's drop model reads W′, and the sim drains it.

Every rider at fixed points (median):

| | 10 % | 30 % | 50 % | 70 % | 90 % | 1 km out | line |
|---|---|---|---|---|---|---|---|
| Real | 0.85 | 0.57 | 0.62 | 0.66 | 0.71 | 0.67 | 0.29 |
| W3 | 0.74 | 0.46 | 0.48 | 0.59 | 0.71 | 0.69 | 0.00 |

By group the picture is the same: the sim is 0.1–0.25 low in the first three quarters (chasers
most), level from 90 %. At the line the sim has spent everything in the sprint; real riders keep a
third.

### 2. Where the sim spends it

Mean power ÷ CP (rider-seconds, before the last 1.5 km and after):

| Terrain | Group | Real | W3 |
|---|---|---|---|
| listed climbs | front | 1.11 | 1.12 |
| other uphill (2 %+) | front | 1.08 | 1.17 |
| flat | front | 0.83 | 0.94 |
| flat | chasers | 0.82 | 0.93 |
| descents (−2 %) | front | 0.70 | 0.84 |

The climbs are ridden as hard as in real races. **The flats and descents are ridden 11–14 % too
hard**, so the sim's riders recover too little between climbs. The cause is the W1 pace table: it was
fitted as power ÷ the scouted CP from ladder races only. Since TASK-26 the sim's CP is 1.065 × that,
and since TASK-36 it comes from ZwiftPower bests too (higher), and the table is applied to it
unchanged.

Net W′ change per rider-race in the sim by what the rider was doing (W3, share of W′):

| Doing | Seconds | Net ΔW′ |
|---|---|---|
| riding the pace in a group (glued) | 1,687 | +0.75 (climbs −0.34, flats +0.87) |
| regroup: riding up to the group ahead within 5 s | 108 | −0.56 |
| in a group with a move under way (following, fighting for the wheel) | 64 | −0.58 |
| own attacks | 25 | −0.22 |
| jumps to an attacker's wheel | | −0.05 |
| the sprint | 22 | −0.45 |

Moves and regroups cost a lot per second, but switching them off is not a fix: they were fitted to
real moves and groups (TASK-24, TASK-34). With regroups off (diagnostic) the dropped riders' median
at the foot is 0.64, with no attacks 0.74 (and 0.96 at 10 %, far above real); with the pace on the
scouted CP (`paceOnScouted`, TASK-28) 0.59.

### 3. The fix: the pace table calibrated to real power

Per cell of the pace table (grade × race share × group size), the sim's realised power ÷ CP was set
to the real one on 1,976 training races (bench training races, none held), outside the finale: f ×
real ÷ sim, twice (`c1`, `c2`; the second changes little). Flats and descents come down by about
12 %, steep climbs (4 %+) go up 3–9 %. Afterwards (held races): flat front group 0.83 (real 0.83),
descents 0.70 (0.70), climbs 1.09 (1.11).

| At the foot, median | Real | W3 | Calibrated (c2) |
|---|---|---|---|
| front group, later dropped | 0.78 | 0.42 | 0.75 |
| front group, kept | 0.77 | 0.65 | 0.81 |
| chasers, later dropped | 0.76 | 0.41 | 0.78 |
| chasers, kept | 0.75 | 0.57 | 0.84 |
| dropped riders who run empty on the climb | 23 % | 57 % | 30 % |

At the fixed points the calibrated sim is now *above* real 1 Hz W′ (50 %: 0.75 against 0.62; 90 %:
0.88 against 0.71). That is the sim's smooth power: real power at the same mean drains more W′,
because every surge spends at once and every soft second recovers only in proportion to what is
missing. With the real power smoothed over 30 s (as smooth as the sim's), real W′ is 0.74 at 50 %
and 0.82 at 90 %, and the calibrated sim matches it: mean |Δ median| at the fixed points 0.037 (W3
0.229), at the climbs' feet 0.057 (W3 0.340). A pace halfway between (`ch`) matches the 1 Hz
points (0.045) but leaves the feet low (0.098).

Drop table, held races (sim 3 runs per race):

| Climb | Real dropped | W3 | c2 | n3 | n3m | n2 | Real gap p50 / p90, s | W3 | c2 | n3m |
|---|---|---|---|---|---|---|---|---|---|---|
| < 45 s | 3.9 % | 3.5 % | 4.7 % | 4.2 % | 4.1 % | 4.7 % | 3.7 / 9.0 | 3.9 / 8.3 | 4.1 / 8.6 | 4.3 / 9.2 |
| 45–90 s | 9.3 % | 10.3 % | 11.7 % | 9.5 % | 8.5 % | 10.7 % | 5.1 / 14.7 | 8.4 / 21.9 | 7.6 / 20.9 | 7.5 / 21.8 |
| 90–180 s | 15.0 % | 17.6 % | 18.4 % | 19.0 % | 17.0 % | 23.5 % | 8.1 / 25.4 | 13.8 / 34.2 | 12.9 / 33.1 | 12.8 / 34.5 |
| 180 s+ | 28.9 % | 29.8 % | 30.6 % | 35.5 % | 32.5 % | 41.9 % | 18.8 / 70.8 | 31.0 / 93.0 | 30.1 / 92.6 | 30.8 / 94.1 |
| finale < 45 s | 9.8 % | 8.1 % | 5.7 % | 6.4 % | 6.3 % | 7.0 % | 4.0 / 11.1 | 4.4 / 10.0 | 3.8 / 8.8 | 3.9 / 9.1 |
| finale 45–90 s | 20.7 % | 7.2 % | 7.2 % | 9.5 % | 8.9 % | 10.7 % | 6.1 / 17.3 | 6.1 / 17.3 | 4.3 / 13.1 | 6.2 / 16.0 |
| finale 90–180 s | 28.2 % | 12.2 % | 9.9 % | 20.4 % | 19.2 % | 21.3 % | 9.4 / 29.1 | 7.7 / 19.9 | 7.9 / 19.3 | 12.8 / 36.4 |
| finale 180 s+ | 41.4 % | 24.1 % | 23.1 % | 36.9 % | 35.6 % | 39.3 % | 18.0 / 71.3 | 8.7 / 37.2 | 8.8 / 29.7 | 20.1 / 83.8 |

Back with the front group by the next climb, riders dropped from it (same extraction for real and sim;
not the same definition as section 3's table, whose numbers differ):

| Gap at the top | Real | W3 | c2 | n3 | n3m | n2 |
|---|---|---|---|---|---|---|
| < 5 s | 53 % | 37 % | 53 % | 55 % | 55 % | 52 % |
| 5–15 s | 22 % | 6 % | 12 % | 12 % | 13 % | 11 % |
| 15 s+ | 2 % | 1 % | 1 % | 1 % | 1 % | 0 % |

(c2: the calibrated pace; n3, n3m, n2: section 4.)

The calibrated pace brings the comebacks from under 5 s to the real rate (53 %) and doubles them
from 5–15 s (6 → 12 %, real 22 %); the gaps shrink a little (45–90 s climbs 8.4 → 7.6 s, real 5.1).

**Scores.** Win-chance bench, 307 held races, paired against W3 with ZwiftPower bests:

| Wattson | 0 % | 25 % | 50 % | 75 % | 90 % | 1.5 km | mean | v W3 + ZP |
|---|---|---|---|---|---|---|---|---|
| W3 + ZwiftPower (as shipped) | 0.155 | 0.146 | 0.135 | 0.109 | 0.090 | 0.085 | 0.1200 | — |
| pace calibrated, once (c1) | 0.155 | 0.147 | 0.137 | 0.109 | 0.089 | 0.083 | 0.1200 | −0.0000 [−0.0018, +0.0019] |
| pace calibrated (c2) | 0.156 | 0.147 | 0.137 | 0.109 | 0.089 | 0.084 | 0.1204 | +0.0004 [−0.0016, +0.0023] |
| pace on the scouted CP (pos) | | | | | | | | −0.0000 [−0.0011, +0.0011] |
| c2 + drops by need (n3) | 0.156 | 0.150 | 0.137 | 0.108 | 0.088 | 0.083 | 0.1205 | +0.0005 [−0.0029, +0.0039] |
| c2 + drops by need, −0.3 (n3m) | 0.157 | 0.150 | 0.137 | 0.108 | 0.088 | 0.083 | 0.1205 | +0.0005 [−0.0029, +0.0039] |
| c2 + drops by need, glue off on climbs (n2) | 0.156 | 0.152 | 0.139 | 0.112 | 0.087 | 0.083 | 0.1215 | +0.0016 [−0.0019, +0.0051] |

The sim alone (no vELO runs) against W3's sim alone: c1 −0.0004 [−0.0033, +0.0025], c2 +0.0003,
n3 −0.0000, n3m −0.0002 [−0.0049, +0.0043], n2 +0.0018. All ties.

And the sim alone from the start on all 2,785 held races (100 runs, riders shuffled, ZwiftPower
bests; Brier of the win chance, rank correlation with the real order, team result right):

| Sim alone | Brier | Δ | Rank corr | Δ | Team right |
|---|---|---|---|---|---|
| W3 + ZP | 0.1768 | — | 0.479 | — | 72.1 % |
| c1 | 0.1734 | −0.0034 [−0.0059, −0.0010] | 0.480 | +0.001 [−0.003, +0.005] | 72.7 % |
| c2 | 0.1736 | −0.0032 [−0.0059, −0.0005] | 0.477 | −0.002 [−0.006, +0.002] | 72.6 % |
| n3 | 0.1725 | −0.0042 [−0.0076, −0.0009] | 0.484 | +0.006 [+0.001, +0.011] | 72.6 % |
| n3m | 0.1723 | −0.0044 [−0.0079, −0.0010] | 0.485 | +0.007 [+0.002, +0.012] | 72.7 % |
| n2 | 0.1729 | −0.0039 [−0.0071, −0.0008] | 0.481 | +0.002 [−0.003, +0.008] | 72.7 % |

The calibrated pace helps the sim's win chance at the start; it doesn't rank the riders better. That
fits the 307-race bench, where the sim alone at the start gains a little (c1 −0.0029) and the blend
with vELO hides it.

### 4. Drops by required power, on the fixed W′

Built on the calibrated pace (prototype, removed again):
- At every climb's foot, the finale's climbs too, every rider of a group of 2+ is dropped with
  sigmoid(−2.03 + 3.61 ln(need) − 0.92 W′ + 2.47 ln(need) W′ + 0.44 ln S) (levers D, fitted on real
  group-climbs), in place of W2's hard-climb coin and drop model. `need` is the group's pace up the
  climb (the pace table's factor at the climb's grade × the group's median CP/kg) over the rider's
  best for the climb's duration (their bests curve × form on the day; no curve: CP + W′/S); S is the
  median-CP rider's time up the climb at that pace; W′ the rider's share at the foot. A dropped rider
  rides their own pace × 0.85 from a random point to the top, as with W2.
- At the line, only riders still within 2 s of each other share out places by W2's sprint scores
  (before, the whole group of 1 km out did, erasing a split on a final climb).
- Variants: `n3` as above; `n3m` with the intercept 0.3 lower (fewer drops on long climbs); `n2` with
  the glue off on climbs too (riders hold the wheel there only as far as their W′ lasts).

Drop rates in the finale come up to real ones (finale climbs of 90–180 s: W3 12 %, n3m 19 %, real
28 %; 180 s+: 24 → 36 %, real 41 %), with real gaps (180 s+: 8.7 → 20 s median, real 18 s). Long
climbs before the finale over-drop: 180 s+ 35.5 % (n3), 32.5 % (n3m), 41.9 % with the glue off
(n2), real 28.9 %. The glue off on climbs doubles up with the drop chance, which already holds every
real drop: worse on every score below. Comebacks from 5–15 s stay at 12–13 % (real 22 %).

The two-stage check, the sim's side: rank correlation of the sim's expected place with the real order
on the 2,092 held races with a decisive climb, by the climb's duration:

| Decisive climb | Races | W3 | c2 | n3 | n3m | n2 | n3m − W3 |
|---|---|---|---|---|---|---|---|
| all | 2,092 | 0.485 | 0.486 | 0.494 | 0.496 | 0.490 | +0.011 [+0.005, +0.016] |
| under 1 min | 437 | 0.437 | 0.445 | 0.468 | 0.470 | 0.462 | +0.033 [+0.020, +0.046] |
| 1–3 min | 704 | 0.465 | 0.460 | 0.476 | 0.475 | 0.471 | +0.010 [+0.001, +0.020] |
| 3 min+ | 951 | 0.522 | 0.523 | 0.519 | 0.523 | 0.517 | +0.001 [−0.008, +0.009] |

The drops by need help on short and middle climbs. On climbs of 3 min+, where the offline two-stage
forecast reached 0.545 with the hardness set right (k 1.3), the sim gains nothing: it rides those
climbs at the pace table's average intensity for their grade, and the hardness that carries the
information (the race's own pace on that climb, the route's habit) is not in it. This is the plan
yardstick's question (Step 2), not the drop model's.

### The bench on all 2,785 held races

The 307 races can't tell gains of 0.001–0.004 apart, so the bench (with vELO runs, 300 + 5 × 200
runs, live checkpoints) was run on all 2,785 held races for W3 + ZP and the best variant, n3m (picked
among three on held races, so slightly optimistic). Truth: each race's own team points.

| | 0 % | 25 % | 50 % | 75 % | 90 % | 1.5 km | mean |
|---|---|---|---|---|---|---|---|
| W3 + ZP | 0.1728 | 0.1515 | 0.1274 | 0.1016 | 0.0868 | 0.0850 | 0.1208 |
| n3m | 0.1692 | 0.1491 | 0.1266 | 0.1003 | 0.0872 | 0.0854 | 0.1196 |
| n3m − W3 | −0.0036 [−0.0064, −0.0009] | −0.0025 [−0.0052, +0.0002] | −0.0008 [−0.0031, +0.0014] | −0.0013 [−0.0031, +0.0005] | +0.0004 [−0.0014, +0.0022] | +0.0004 [−0.0013, +0.0023] | −0.0012 [−0.0027, +0.0003] |

Better at the start and leaning better to 75 %, a hair worse from 90 %; the mean's CI takes in 0.

### What it means

- **The W′ gap had a plain cause: the pace off the climbs.** The W1 pace table, fitted on the scouted
  CP from ladder races, is applied to a CP that is now 1.065 × higher and comes from ZwiftPower bests.
  Flats and descents run 11–14 % too hard, so riders recover too little between climbs. Calibrated
  per cell to real power, the climbs' feet match real W′ (and the fixed points match real W′ on
  power as smooth as the sim's).
- **Fixing W′ and dropping by required power make the drops more real** (finale drop rates and gaps,
  comebacks from under 5 s) and improve the sim alone at the start and the order on races with a
  short or middle decisive climb. **None of it improves the win-chance bench's mean**: ties on the 307
  races, −0.0012 [−0.0027, +0.0003] on 2,785. Under the rule, nothing lands. The code lived in a
  scratch worktree and was removed; the sim and the replay page are unchanged.
- **The glue off on climbs is worse on every score** (n2): it adds W′ drops on top of a drop chance
  that already holds every real drop.
- **Still unlike real races:** dropped riders lose too much (45–90 s climbs 7.5 s against 5.1 s) and
  come back too rarely from 5–15 s (13 % against 22 %); dropped riders ride their own pace × 0.85 to
  the top and then alone. And the sprint empties everyone's W′ (real riders cross the line with 0.29).
- **Next, if this is taken up:** the start gain is significant on 2,785 races, so the calibrated pace
  with drops by need is the strongest candidate so far; it needs its vELO weight refitted (the sim
  alone changed) and a decision on whether a start-only gain is worth a change. The 3 min+ climbs'
  information needs the hardness itself (Step 2, the plan yardstick).

### What landed (10 Nov, the user's decision)

The bench's mean ties, but the start is significantly better on 2,785 held races and the drops,
gaps, comebacks and W′ are now realistic, so c2 + n3m landed as W3 (`options.ts`; the earlier W3 is
kept as `W3_Q5`):
- `pace.ts`: the calibrated pace table (c2) in place of W1's.
- `w2.ts`: at every climb's foot, the finale's too, drops by required power (`needDrop`,
  `needChances`, `bestFor`; the coefficients from "Climb levers" D, intercept −0.3) in place of the
  HUD's drop model and its hard-climb coin, which are gone from the code (the `drop` model stays in
  `w2-models.json`, unused). At the line only riders within 2 s share out places (`together`).
- `rider.ts`: each rider carries their bests curve, times form on the day.
- A live start decides a group on a climb from where it is, by the same chance.

vELO weight, refitted on the sim alone (2,458 training races, shuffled, ZwiftPower bests): 0.45 / 0.20
/ 0.10 / 0.04 / 0.02 / 0.01 (from the start to 1.5 km out). On the 307 held races it was worse than
the shipped W3_VELO_WEIGHT (0.61 / 0.36 / 0.20 / 0.08 / 0.02 / 0.02): mean Brier 0.1220 against 0.1211.
**The shipped weight stays.**

Win-chance bench, 307 held races, paired against W3 + ZwiftPower (0.1200):

| | 0 % | 25 % | 50 % | 75 % | 90 % | 1.5 km | mean | v W3 + ZP |
|---|---|---|---|---|---|---|---|---|
| W3 as landed, shipped vELO weight | 0.156 | 0.152 | 0.139 | 0.108 | 0.088 | 0.084 | 0.1211 | +0.0011 [−0.0025, +0.0047] |
| W3 as landed, refitted vELO weight | 0.159 | 0.154 | 0.139 | 0.108 | 0.088 | 0.084 | 0.1220 | +0.0020 [−0.0016, +0.0056] |
| The sim alone, as landed | 0.174 | 0.160 | 0.141 | 0.109 | 0.088 | 0.084 | 0.1260 | +0.0007 [−0.0039, +0.0052] v the sim alone |

(The prototype n3m scored +0.0005 here; the landed code draws its random numbers a little
differently, the hard-climb draw being gone.) The landed code reproduces the prototype's drop table
and W′: later-dropped riders' median W′ at the foot 0.74 (real 0.77), 34 % run empty (real 23 %);
finale climbs 180 s+ dropped 36.6 % (real 41.4 %), gap 21 s (real 18 s); back from under 5 s 55 %
(real 53 %), from 5–15 s 11 % (real 22 %).

The bench on all 2,785 held races for the landed code was still running when this was written; the
prototype's run there: −0.0012 [−0.0027, +0.0003] on the mean, −0.0036 [−0.0064, −0.0009] at the start.

A side effect: R1/R2's fight for a move's wheel is a share above the rider's own pace, which is now
12 % lower on the flat; in the unit test's 160 % move the rivals now let it go at once
(`test/plan-behaviour.test.ts` pins that mechanism test to W3_Q5's pace).

## TASK-39: each race's own hardness: do riders or teams drive climbs? (10 Nov)

The question: the ±6 % race-to-race spread in how hard a climb is ridden (after course context) is
it who is there? Do some riders or teams drive climbs harder than the course implies, persistently?

**Data.** The climb-levers crawl again (12,708 races, 60,351 groups of 3+ on climbs of 20 s+), now
with who sets the pace: each second of the group's climb (median foot to median top of the kept
riders), each rider's distance ahead of the group's median rider and whether they are the front
rider (ties split; the files' finishing order is never used). Team = the ladder team (`race.teams`
id), persistent from race to race. Target: a group's residual intensity
r = log(median power/CP ÷ the context table) − the route's habit on that climb, the habit from earlier
days only (shrunk, 10 groups). Its sd: 0.130 (held: 0.153 under 1 min, 0.102 at 1–3 min, 0.065 at
3 min+).

**Habits, from earlier days only** (online by date, shrunk to 0 with a pseudo-count of 10 groups;
3 and 30 give the same picture):
- a rider's *hardness*: the residual of the groups they rode, measured on the *other* riders' power
  (so a rider's own CP error can't make it);
- a rider's *front share*: share of the climb at the front, above 1/n;
- a rider's *driving hardness*: the residual of the groups they led 40 %+ of the climb;
- a team's *hardness*: the residual of the *other* team's riders in mixed groups with them; and its
  front share above its numbers.

A group's prediction: its members' habits, plain mean or weighted by their expected front share
(the "driver" reading), plus its teams' habits; a linear fit on the training races, scored on the
held ones (md5 mod 5 = 0).

### Who sets the pace

| | |
|---|---|
| Share of the climb led by the group's most-leading rider | median 0.71 (middle half 0.55–0.93) |
| The lead rider's power / the group's median | 1.032 (the others 0.992) |
| Kept with the group at the top | lead rider 97.5 %, the others 86.3 % |

Most climbs have one clear pace-setter, and it is a strong rider who stays: no cost in drops is
visible. But the pace-setter doesn't make the climb harder:

| Climb | corr(r, lead rider's own power vs group) | corr(r, lead's front share) | r, one rider leads 60 %+ | r, shared lead |
|---|---|---|---|---|
| all | +0.016 | −0.084 | −0.005 | +0.012 |
| under 1 min | +0.027 | −0.086 | +0.004 | +0.026 |
| 1–3 min | −0.018 | −0.137 | −0.021 | 0.000 |
| 3 min+ | −0.088 | −0.108 | −0.008 | +0.004 |

A climb with one rider on the front is ridden, if anything, slightly *easier* than one with a
shared lead.

### Persistence: split halves by date

Riders with 20+ group-climbs (teams 20+), the mean of the first half of their climbs against the
second half:

| Climb | Rider hardness | Rider front share | Rider driving hardness | Team hardness | Team front share |
|---|---|---|---|---|---|
| all | +0.29 (n 4,208) | +0.31 | +0.17 (n 2,201) | **+0.46** (n 430) | +0.14 |
| under 1 min | +0.25 | +0.24 | +0.21 | +0.27 | +0.07 |
| 1–3 min | +0.28 | +0.27 | +0.17 | +0.42 | +0.16 |
| 3 min+ | +0.31 (n 946) | +0.30 | +0.22 (n 84) | +0.36 (n 252) | +0.26 |

So the habits are real and persist, teams more than riders. They are small: the persistent part is
about 2 % of CP for riders and teams alike over all climbs (sd of the halves × √correlation), about
1.2–1.4 % on climbs of 3 min+.

### Share of the residual spread explained, out of sample

R² on the held groups (11,405), habits from earlier days only:

| Habit | all | under 1 min | 1–3 min | 3 min+ |
|---|---|---|---|---|
| riders: mean hardness | 0.015 | 0.016 | 0.014 | 0.023 |
| riders: weighted by expected front share ("driver") | 0.016 | 0.018 | 0.014 | 0.019 |
| riders: their hardness when driving | 0.010 | 0.013 | 0.007 | 0.011 |
| riders: all five | 0.025 | 0.024 | 0.028 | 0.049 |
| teams: hardness | 0.011 | 0.009 | 0.015 | 0.023 |
| teams: weighted by front share | 0.011 | 0.009 | 0.015 | 0.023 |
| teams: all three | 0.013 | 0.014 | 0.012 | 0.026 |
| riders + teams | **0.026** | **0.025** | **0.028** | **0.053** |

At best 5 % of the spread on long climbs, about 1.5 % of CP of the 6.5 % there; 2.5–3 % elsewhere.
Weighting by who is likely to lead adds nothing over the plain mean: the habit is "hard races
follow these riders and teams", not "they drive".

**Partly level, not habit.** The group's median vELO, median CP, CP spread and size, linear,
explain more of the residual than the habits do (held R² 0.039 all, 0.118 on 3 min+; likely the CP
from bests reading high or low by level). The habits add 0.016 on top (3 min+: +0.014).

**Within a race the hardness does carry over:** the residuals of the front group on two climbs of
the same race correlate +0.19 (3 min+: +0.37), front and chasers on the same climb +0.20. Part of
each race's hardness is the day's, shared across its climbs. That is a live signal (after the first
climb) for the HUD or a live start, not a pre-race one.

### Pre-score on the two-stage check

The decisive climb's usual intensity (table × route) times exp(the habit's prediction for the whole
field: the field is known before the race, the front group isn't), on the 1,484 held races with a
decisive climb, a front group on it and habits. The prediction of the front group's residual there:
held R² 0.029. Every variant at the same mean level, so only the race-to-race part differs. Rank
correlation, two stages alone:

| Decisive climb | k | usual | habit | the real intensity (oracle) | the real absolute pace (oracle) | habit − usual |
|---|---|---|---|---|---|---|
| all | 1.0 | 0.365 | 0.364 | 0.361 | 0.366 | −0.000 [−0.002, +0.002] |
| under 1 min | 1.0 | 0.370 | 0.370 | 0.374 | 0.375 | −0.000 |
| 1–3 min | 1.0 | 0.312 | 0.311 | 0.314 | 0.316 | −0.002 [−0.003, −0.000] |
| 3 min+ | 1.0 | 0.401 | 0.403 | 0.390 | 0.398 | +0.001 [−0.002, +0.005] |
| 3 min+ | 1.15 | 0.509 | 0.508 | 0.508 | 0.512 | −0.001 [−0.005, +0.003] |
| 3 min+ | 1.3 | 0.539 | 0.539 | 0.534 | 0.540 | +0.000 [−0.003, +0.003] |

With W3 at equal weight, 3 min+: usual 0.517 / 0.538 / 0.535 (k 1.0 / 1.15 / 1.3), habit 0.518 /
0.539 / 0.534, the real intensity 0.512 / 0.537 / 0.532. In the lever frame (W3 + a weight on the
required power that grows with the race's hardness, fitted on the training races), the fit picks
no growth for the habit and for the real intensity alike: 0.547 on 3 min+ for all three.

**The surprise: even knowing the real intensity doesn't help.** The "0.3 rank correlation" of the
Correction above is the *level* k, the same factor on every race: how much the forecast leans on
the climbing order against the sprint. Each race's own deviation from its climb's usual intensity,
known exactly, is worth nothing in this check (−0.011 to +0.005). So there is no pre-race ceiling
for any hardness model to reach.

### Decision

**No driver mechanic.** Riders' and teams' climb habits persist (split halves +0.3 riders, +0.46
teams) but explain 2.5 % of the residual spread (5 % on climbs of 3 min+, partly the level of the
group, not a habit), the pace-setter doesn't make a climb harder, and the pre-score is zero, as is
the oracle's. For the forecast, the race-to-race hardness is the day's luck. Only a plan sets it,
and its value has to be shown on the conditional question (TASK-38's plan yardstick: does the sim
shift places as real races do when the climb is ridden hard), not on forecast accuracy. The plan
option "drive the climb" stays a plan, scored there.

Kept for later: the within-race carry-over (+0.37 between climbs of 3 min+) for a live start or
the HUD: after the first climb, the next one's hardness is partly known.

Scratch (not in git): `t39/groups2.ts` (the crawl with who leads), `build39.py`, `habit.py`,
`eval39.py`, `persist.py`, `confound.py`, `hard39.py`.

## TASK-38: the plan yardstick: does the sim answer "what if we ride the climb hard?" as real races do? (10 Nov)

**Outcome.** Real races show the lever where doc-6 found it: on long decisive climbs a harder pace
sorts the front group by climbing. **The sim gets it right in direction but too small on climbs
under 3 minutes, and backwards on climbs of 3 min+ and in the finale**: there, riding harder costs
its better climbers places, where in real races it gains them. W3 as landed answers better than
W3_Q5 overall (calibration slope +0.58 against +0.22, paired +0.36 [+0.08, +0.64]), mostly on short
climbs and in the finale, but not on long climbs. So a plan's "drive the climb" is not yet worth
showing as a number on climbs of 3 min+. Nothing in the sim's default changed; the fix is a later
ticket (see "Why, on long climbs" below).

### The natural experiment

**Real side** (`scripts/plan-yardstick.py climbs`, from the climb levers' crawl): per race, the
**decisive climb** is the last ascent of the biggest climb (gain within max(3 m, 20 %) of the
biggest, 10 m+). Its **front group** is the first group at the foot with 3+ riders with power
(riders within 2 s, as "Climb levers"). **I** is the front group's median power ÷ CP on it.
**Context** is the levers' L1 table (duration × grade × dominance × phase) times the route's habit
on that climb, both fitted on the training races, with the duration taken as the route's median
front-group time there in training races (3+ needed). **Hd = I − context**, in CP. 10,759 races have
one, 2,000 of them held. Hd's sd: 0.22 under 1 min, 0.12 at 1–3 min, 0.054 at 3 min+, 0.15 in the
finale (the classes below leave the finale out of the durations). Riders: the front group's, with
relT = log(their best for the climb's duration ÷ the group's median).

**Sim side** (`scripts/plan-yardstick.ts`): the sim restarts 2 s before the front group's first
rider reaches the foot, from the race as it stood (`startAt`: positions, groups, W′ from real power,
the HUD state), and rides to the line, 100 runs on paired draws, the sim alone (no vELO runs),
riders shuffled, ZwiftPower bests. Four conditions: the climb set to its **context** intensity, to
the **real** one, to the context's **+ 0.1** × CP, and the sim's **own** pace. Each rider's expected
place, the home team's points and win share, the front group's intensity and drops on the climb.

**The hook** (`options.ts` `climbPace`, off by default): from `fromM` to `toM`, every group of 2+
rides at f × CP (as far as each rider's legs go; the pace table's f is eased above CP as W′ falls,
this isn't, so the realised intensity follows f), and the drops by required power there use f as
the group's pace (`needChances`' `set`). Dropped riders ride their own pace, eased, as before.
Realised against set: 1.128 against the real 1.078 overall (a little over: moves and regroups on
top), 1.449 against 1.422 under 1 min. Unit test in `test/plan-w2.test.ts`.

### The real effect

Places against W3's pre-race expectation (ZwiftPower bests, before TASK-37), in a 10-rider race;
lever = the extra places a rider 10 % better uphill than the front group gains when the climb is
ridden 0.1 × CP harder than its context (negative: gains). Selection = the extra chance to be kept
(in the first cluster of 2+ at the top). Team = the team better uphill in the front group: its result
(1 / ½ / 0) minus W3's pre-race win chance, slope per 0.1 × CP of Hd.

| Decisive climb | Places, held (2,000) | Places, all (10,759) | Kept, held | Kept, all | Team, held | Team, all |
|---|---|---|---|---|---|---|
| all | −0.012 [−0.046, +0.025] | **−0.056 [−0.072, −0.043]** | **+0.007** [+0.000, +0.013] | **+0.005** [+0.002, +0.007] | +0.008 [−0.006, +0.022] | **+0.008** [+0.002, +0.015] |
| under 1 min | +0.002 [−0.036, +0.047] | **−0.030 [−0.050, −0.011]** | +0.004 [−0.001, +0.009] | +0.002 [−0.000, +0.004] | +0.020 [−0.005, +0.039] | +0.006 [−0.006, +0.018] |
| 1–3 min | +0.012 [−0.086, +0.098] | **−0.063 [−0.099, −0.028]** | **+0.015** [+0.001, +0.031] | **+0.016** [+0.011, +0.022] | −0.001 [−0.031, +0.029] | +0.008 [−0.006, +0.021] |
| 3 min+ | +0.026 [−0.199, +0.238] | −0.044 [−0.123, +0.034] | **+0.074 [+0.038, +0.104]** | **+0.051 [+0.036, +0.063]** | −0.017 [−0.079, +0.042] | −0.010 [−0.035, +0.014] |
| finale | −0.070 [−0.134, +0.008] | **−0.091 [−0.117, −0.069]** | +0.001 [−0.010, +0.015] | +0.002 [−0.004, +0.009] | +0.003 [−0.029, +0.027] | +0.010 [−0.001, +0.022] |

(All races: the route's habit was fitted on the training races among them, which shrinks their Hd
a little; the held column is clean. The real side is data, nothing in the sim is fitted on it.)

- **Selection is where the lever shows:** on long decisive climbs, a rider 10 % better uphill is
  kept 7 points more often (5 on all races) per 0.1 × CP harder. That is a large effect against an
  Hd sd of 0.054 there.
- **In places, on the decisive climb's front group, the lever is smaller than doc-6's −0.23**
  (which pooled every group on every long climb, chasers included, with a context from gradient
  boosting): −0.044 on all races, not significant; on held races alone no class is. It is clear on
  1–3 min climbs and in the finale, which "Climb levers" saw as small.
- **Team results show no shift** by class; +0.008 per 0.1 × CP overall on all races.

### The sim's shift against the real one

Places, the same lever, held races; the real column against the sim's own forecast from the foot
(the climb at its context: everything before the climb is then the race's own):

| Decisive climb | Real v W3 pre-race | Real v the sim at context | W3: at real I v context | W3: +0.1 v context | W3_Q5: at real I v context | W3_Q5: +0.1 v context |
|---|---|---|---|---|---|---|
| all | −0.012 [−0.046, +0.025] | −0.007 [−0.034, +0.020] | −0.006 [−0.008, −0.003] | +0.017 [+0.013, +0.022] | −0.004 [−0.006, −0.001] | +0.024 [+0.021, +0.028] |
| under 1 min | +0.002 | −0.001 | −0.010 [−0.013, −0.007] | −0.014 [−0.019, −0.009] | −0.009 | −0.009 |
| 1–3 min | +0.012 | −0.003 | −0.015 [−0.024, −0.006] | −0.005 [−0.011, +0.002] | −0.005 | +0.009 [+0.001, +0.015] |
| 3 min+ | +0.026 | −0.056 [−0.246, +0.101] | **+0.033 [+0.022, +0.047]** | **+0.068 [+0.058, +0.078]** | +0.038 | +0.073 |
| finale | −0.070 | −0.039 [−0.085, +0.009] | +0.005 [+0.001, +0.009] | **+0.029 [+0.020, +0.038]** | +0.005 | +0.033 |

Selection on the climb (the change in the chance to be kept), held races:

| Decisive climb | Real | W3: at real I v context | W3: +0.1 v context | W3_Q5: +0.1 v context | Who is kept, AUC: relT / the sim's kept share at real I |
|---|---|---|---|---|---|
| under 1 min | +0.004 [−0.001, +0.009] | +0.006 | +0.008 [+0.006, +0.009] | +0.007 | 0.646 / 0.722 |
| 1–3 min | **+0.015** [+0.001, +0.031] | +0.012 [+0.010, +0.015] | +0.008 [+0.006, +0.010] | +0.009 | 0.652 / 0.694 |
| 3 min+ | **+0.074 [+0.038, +0.104]** | +0.001 [−0.005, +0.007] | **−0.015 [−0.018, −0.013]** | −0.017 | 0.697 / 0.727 |
| finale | +0.001 [−0.010, +0.015] | +0.002 | +0.001 | −0.000 | 0.647 / 0.725 |

**Calibration**: the real place minus the sim's at context, on the sim's shift (at the real I minus
at context), both centred per race; slope 1: the sim's shift is the real one, 0: it says nothing.
And the rank correlation of the front group's real order with the sim's expected places, with the
climb at the real intensity against at its context:

| Decisive climb | Slope, W3 | Slope, W3_Q5 | W3 − W3_Q5 (paired) | Order gain from the real I, W3 | W3_Q5 | W3 − W3_Q5 |
|---|---|---|---|---|---|---|
| all | **+0.58 [+0.28, +0.87]** | +0.22 [−0.11, +0.53] | **+0.36 [+0.08, +0.64]** | +0.005 [−0.000, +0.011] | −0.001 [−0.007, +0.005] | +0.006 [−0.001, +0.013] |
| under 1 min | **+1.00 [+0.18, +1.66]** | +0.15 [−0.72, +0.88] | +0.85 [−0.03, +1.69] | +0.008 [−0.008, +0.027] | −0.010 | +0.018 [−0.010, +0.040] |
| 1–3 min | +0.57 [−0.06, +1.18] | +0.22 [−0.44, +0.88] | +0.35 [−0.16, +0.92] | −0.002 [−0.011, +0.010] | −0.001 | −0.000 |
| 3 min+ | +0.35 [−0.16, +0.82] | +0.08 [−0.47, +0.70] | +0.28 [−0.19, +0.77] | +0.005 [−0.003, +0.014] | −0.004 | +0.009 [−0.003, +0.022] |
| finale | **+0.72 [+0.07, +1.30]** | +0.51 [−0.22, +1.16] | +0.22 [−0.19, +0.62] | +0.011 [−0.002, +0.024] | +0.009 | +0.002 |

The sim's shift is small: its sd is 0.13–0.15 places per rider. Team results: the sim's shift in the
uphill team's win share is −0.000 per 0.1 × CP of Hd at the real intensity and −0.003 for +0.1 × CP
(W3; W3_Q5 −0.004), the real one +0.008 n.s.; calibration slopes all take in 0 (W3 +0.31
[−0.45, +1.08]). Win Brier from the foot, the climb at context / at the real I / the sim's own:
0.1235 / 0.1237 / 0.1237 (W3), 0.1256 / 0.1257 / 0.1261 (W3_Q5).

Realism on the decisive climb, W3 (front group: median power ÷ CP; share dropped):

| Decisive climb | Real I | Context | Sim's own I | corr(real I, sim's own) | Real dropped | Sim's own | at real I | at context | +0.1 |
|---|---|---|---|---|---|---|---|---|---|
| all | 1.078 | 1.067 | 1.060 | +0.63 | 0.258 | 0.259 | 0.259 | 0.255 | 0.290 |
| under 1 min | 1.422 | 1.393 | **1.142** | +0.26 | 0.069 | 0.048 | 0.075 | 0.068 | 0.083 |
| 1–3 min | 1.163 | 1.136 | 1.100 | +0.72 | 0.207 | 0.192 | 0.188 | 0.181 | 0.219 |
| 3 min+ | 1.020 | 1.009 | 1.012 | +0.47 | 0.332 | 0.383 | 0.369 | 0.367 | 0.416 |
| finale | 1.081 | 1.075 | 1.081 | +0.73 | 0.307 | 0.266 | 0.273 | 0.274 | 0.294 |

W3_Q5's own: 1.159 / 1.132 / 1.040 / 1.111, dropped 0.037 / 0.182 / 0.427 / 0.277.

- **The sim rides short decisive climbs far too easily on its own:** 1.14 × CP against 1.42 real.
  The pace table knows grade, race share and group size, not a climb's length; real riders punch
  short climbs. With the real intensity set, its drops there are real (0.075 against 0.069).
- **Long climbs over-drop on the sim's own pace** (0.383 against 0.332; W3_Q5 0.427), as in TASK-37.

### Why, on long climbs

Climbs of 3 min+, W3, by fifths of how good uphill a rider is in the front group: real kept share;
the sim's kept share and W′ at the top with the climb at its context / + 0.1 × CP; the sim's place
shift (+0.1 against context, 10-rider race):

| Fifth (relT) | Real kept | Sim kept | W′ at the top | Place shift |
|---|---|---|---|---|
| 1 (−0.080) | 0.40 | 0.45 / 0.42 | 0.34 / 0.33 | −0.069 |
| 2 (−0.025) | 0.60 | 0.57 / 0.53 | 0.36 / 0.31 | −0.007 |
| 3 (0.000) | 0.67 | 0.63 / 0.58 | 0.38 / 0.31 | +0.042 |
| 4 (+0.025) | 0.76 | 0.69 / 0.63 | 0.41 / 0.31 | +0.042 |
| 5 (+0.080) | 0.84 | 0.77 / 0.71 | 0.47 / 0.35 | +0.066 |

Harder, the sim drops riders evenly (3–6 points in every fifth) instead of the weaker ones, and it
takes W′ from those who stay with the pace (the best fifth 0.47 → 0.35) while the weakest lose
none (0.34 → 0.33): they ride their own pace once dropped, or hold the wheel glued with W′ at 0,
which then costs them nothing. So the better climbers pay for the hard climb and reach the finale
emptier, and the weaker gain places. On real long climbs the hard pace sorts by climbing (kept
0.40 → 0.84 across the fifths, and +7 points per 0.1 × CP harder for a rider 10 % better). The
required-power drop chance alone would sort in the right direction (by its formula it rises most
for riders nearer an even chance, the weaker ones), but the sim's selection at the top doesn't follow it. Suspects for the fix
ticket, in order: the glue (an empty rider holds any pace for free), the dropped rider's eased own
pace (and regroup within 5 s after the top), and the realised W′ cost of holding the wheel uphill.

### What it means

- **Plan moves on climbs:** the sim's "ride it hard" is credible in direction on climbs under 3
  minutes (the places a tenth to a half of the real shift, the selection about real) and wrong on
  climbs of 3 min+ and in the finale. A plan's "+x %" for driving a long climb should not be shown
  until this yardstick passes there.
- **W3 as landed answers better than W3_Q5** (calibration +0.36 [+0.08, +0.64] overall), but the
  long-climb inversion is in both: it is not the pace table, it is the selection mechanics.
- **The forecast doesn't gain from knowing the real intensity** (+0.005 rank correlation, n.s.), in
  line with TASK-39's oracle: the real hardness matters for a plan's conditional answer, not for the
  forecast.
- **Next (a later ticket): long-climb selection in the sim**, gated on this yardstick (the
  selection lever on 3 min+ climbs: real +0.074 held, the sim −0.015) and then the bench. The short
  climbs' own pace (1.14 against 1.42 × CP) is a realism miss for the pace table's niche work.

### Running it

```sh
T=<work dir>; LV=…/tmp/lv; ZP=…/zwiftLadderBuddy/data/ladder/zp/history:…/tmp/zp/history
python scripts/plan-yardstick.py climbs $LV/groups.jsonl $LV/levers.json …/tmp/cd/allzp.jsonl $T/climbs.jsonl
node_modules/.bin/rolldown scripts/plan-yardstick.ts --platform node --format esm --file $T/py.mjs
# 8 slices in parallel, ~20 min each set on 2,000 held races
CLIMBS=$T/climbs.jsonl HELD=1 SHARES=…/shares-crawled OUT=$T/w3-0.jsonl RUNS=100 SLICE=0/8 BASE=W3 OPTS='{"w2Velo":false}' ZP_DIRS=$ZP node $T/py.mjs
python scripts/plan-yardstick.py real $T/climbs.jsonl          # the real effect
python scripts/plan-yardstick.py score $T/climbs.jsonl $T/w3.jsonl   # the sim against it
python scripts/plan-yardstick.py pair $T/climbs.jsonl $T/w3.jsonl $T/q5.jsonl
```

The inputs (the climb levers' crawl `groups.jsonl` and fitted `levers.json`, W3's pre-race places
`allzp.jsonl`) and every output hold other riders' data: scratch only. Scratch for this run:
`t38/` (`climbs.jsonl`, `w3.jsonl`, `q5.jsonl`, `score-*.txt`, `real-final.txt`, `pair.txt`).

## TASK-40: courseBench, the bench per course type, finish and route (10 Nov)

The bench's 307 held races are too few per niche (10 mountain races). courseBench runs the same harness (sim-yardstick.ts: six checkpoints, 300 runs at the start, 200 live, riders shuffled, ZwiftPower bests) on the current epoch's md5-held races: dated ≥ 2025-12-01, md5(race id) mod 5 == 0, 1,081 races (57 of them also in the bench's held set). Mean Brier over the six checkpoints; truth from outcome-races.csv.

**Types** (per route, the majority over the epoch's races): mountain = a climb of 150 m+ or 18 m+ per km; crit = laps ≤ 4.5 km, 3+ laps, no climb of 60 m+; hilly = a climb of 60 m+ or 11 m+ per km; rolling = a climb of 20 m+; flat = the rest. **Uphill finish** = a climb of 25 m+ ending within 300 m of the line (BRAEk-fast, Hell of the North, Bologna, London Uprising, Legends and Lava …).

| | flat finish | uphill finish |
|---|---|---|
| flat | 283 | – |
| rolling | 270 | 15 |
| hilly | 217 | 93 |
| crit | 161 | 4 |
| mountain | 30 | 8 |

### The first table (W3 before = 2fb55fd with ladder bests; + ZwiftPower = 2fb55fd with ZP_DIRS; landed = 4fbc55e, TASK-37)

| type | n | W3 before | W3 + ZwiftPower | W3 landed | landed − W3+ZP [95 % CI] |
|---|---|---|---|---|---|
| hilly | 310 | 0.1139 | **0.1050** | 0.1063 | +0.0013 [−0.0039, +0.0063] |
| rolling | 285 | 0.1382 | 0.1297 | **0.1287** | −0.0010 [−0.0060, +0.0041] |
| flat | 283 | 0.1264 | 0.1232 | **0.1223** | −0.0009 [−0.0046, +0.0028] |
| crit | 165 | 0.1296 | **0.1224** | 0.1266 | +0.0042 [−0.0009, +0.0093] |
| mountain | 38 | 0.0918 | 0.0849 | **0.0783** | −0.0066 [−0.0253, +0.0083] |
| **all** | 1,081 | 0.1252 | **0.1182** | 0.1185 | +0.0003 [−0.0022, +0.0028] |

- ZwiftPower bests help every type (−0.007 overall); on the 307 races they had looked worse on crits and mountains: too few races.
- TASK-37 is neutral overall. Its weak spots: crits (+0.004, n.s.), hilly with a flat finish (+0.002, n.s.) and **rolling with an uphill finish +0.0243 [+0.0085, +0.0419]** (n 15). Its gains: mountains (−0.007), **Power Punches −0.0251 [−0.0602, −0.0019]**, Innsbruckring −0.006, Downtown Titans −0.016 (n.s.).
- Rolling is the hardest type (0.129), hilly the easiest of the big ones (0.106). The worst routes: Outer Scotland 0.214, Power Punches 0.200, Glasgow Crit Six 0.135.
- vELO alone at the start: 0.166 on the 539 races that have its forecast; it trails W3 on every type.
- Caveat: the md5 split is not the bench's split, so some of these races were among the 2,458 the vELO weight was fitted on (six numbers; the same for all three runs).

Next: TASK-41, why TASK-37 costs on crits and rolling courses with an uphill finish.

### Running it

```sh
# the course table (once, or after a crawl), then the race list
node_modules/.bin/rolldown scripts/coursebench-meta.ts --platform node --format esm --file $T/meta.mjs
SHARES=../zwiftLadderBuddy/data/ladder/shares-crawled OUT=$T/meta.jsonl node $T/meta.mjs
python3 scripts/coursebench.py prep $T/meta.jsonl $T/cb
# each candidate: the yardstick on $T/cb/races.txt (8 slices, ~40 min under load), lines concatenated into $T/cb/<name>.jsonl
RACES=$T/cb/races.txt SHARES=… OUT=… RUNS=300 LIVE_RUNS=200 SLICE=k/8 W2=1 W2OPTS='{}' ZP_DIRS=$LB/data/ladder/zp/history:$T/zp/history node yard.mjs
../zwiftLadderBuddy/ml/.venv/bin/python scripts/coursebench.py score $T/meta.jsonl $T/cb before zp landed
```

## TASK-41: courseBench's weak spots: why TASK-37 costs on crits and rolling courses with an uphill finish (10 Nov)

**Outcome.** The cost has two causes, one per niche. On crits it is the **calibrated pace on the
flat**: the pre-race sim gets under-confident (its win chance too close to 50 %), and none of three
real-data fixes (a W′ cost for surging, the moves' hold on the old pace, real climb intensities)
brings it back. On rolling courses with an uphill finish it is mostly **the line's sprint split**
(`together`): the sim's own time gaps at the line, a few seconds after a 1 km sprint, override the
fitted sprint model's order. A fix for the second (only riders dropped on a finale climb stay split
off at the line) is better on courseBench (−0.0010 [−0.0022, +0.0002], every gain kept) but
**slightly worse on the 307-race bench** (0.1213 against 0.1211). Under the rule nothing lands; the code
lived in a scratch worktree only and is removed.

### The split

Ablations of the landed W3 (current code, riders shuffled, ZwiftPower bests, 300 + 200 runs) on the
180 crit and rolling/uphill races; mean Brier over the six checkpoints, paired against W3 + ZwiftPower
before TASK-37 (`zp`, 2fb55fd); the landed code reproduces `landed` exactly.

| Run | all 180 | crits with climbs (118) | crits without (47) | rolling, uphill finish (15) |
|---|---|---|---|---|
| landed − zp | +0.0059 [+0.0008, +0.0113] | +0.0050 | +0.0023 | +0.0243 [+0.0092, +0.0412] |
| W1's pace table back | +0.0035 | +0.0020 | +0.0018 | +0.0206 |
| W1's pace on the flat only (< 2 %) | +0.0032 | +0.0014 | +0.0023 | +0.0206 |
| W1's pace on climbs only (2 %+) | +0.0061 | +0.0057 | +0.0019 | +0.0219 |
| no sprint split at the line (`together` off) | +0.0046 | +0.0055 | +0.0004 | +0.0110 |
| the HUD's drop model and coin back (finale climbs left out) | +0.0066 | +0.0062 | +0.0023 | +0.0231 |
| drops by need, finale climbs left out | +0.0067 | +0.0067 | +0.0023 | +0.0199 |
| all three back (≈ zp) | +0.0025 | +0.0035 | 0.0000 | +0.0025 |

By checkpoint (all 180, landed − zp): +0.0082 / +0.0066 / +0.0073 / +0.0018 / +0.0049 / +0.0067 from
the start to 1.5 km out. The pace takes the start's share (+0.0082 → +0.0013 with W1's table), the
sprint split the late ones on rolling/uphill (90 %: +0.0489 → +0.0129).

- **Drops by required power cost nothing**: putting the HUD's drop model back is worse (−0.0007 on
  the 180), so is leaving the finale's climbs out.
- **Crits: the pace on the flat.** W1's flat pace alone recovers what the whole table does.
- **Rolling, uphill finish: mostly the sprint split** (half of the +0.024), the rest the pace. Three
  of the 15 races (No Sleep Till Brooklyn ×2, NYC KOM After Party) hold most of it; the cost over the
  types is spread (Duchy Estate, Times Square Circuit, Volcano Circuit lead on crits).

### Against the real races

- **Groups at the line are not the cause.** Riders in the front group at the line (riders within
  2 s of the winner), share of races with 1 / 2–3 / 4+, crits: real 52 / 25 / 23 %, zp 22 / 30 / 48 %,
  landed 32 / 35 / 34 %. TASK-37 is closer to the real splits and still scores worse.
- **The start is under-confident.** On all 1,081 races, the start's chance: zp sharpness (mean |p −
  ½|) 0.242, calibration slope 0.95; landed 0.204, slope 1.22 (1.0 is calibrated, above 1 too timid).
  Crits 1.17 → 1.35, flat 0.98 → 1.24, hilly 1.01 → 1.22; rolling 0.78 → 1.17 (zp was too bold there,
  which is why rolling gained). By 1.5 km out both are calibrated (0.95). W1's flat pace makes the start
  sharper again (0.229 on the 180) because its 12 % too hard flats drain the weaker riders. The
  calibrated pace is right on mean power (crits, flat front group: real 0.85 × CP, landed 0.84).
- **W′: the sim reaches the finale fuller than real riders.** Median W′ share 1 km out on crits:
  real (1 Hz) 0.62, real on 30 s smoothed power 0.75, landed 0.86, W3_Q5 0.70. Real surges cost W′
  that smooth power doesn't. Fitted on 600 training races (300 crits): real 30 s power ridden as two
  half-seconds at p(1 ± σ) below CP gives the 1 Hz W′ at σ = 0.33 on crits and 0.29 elsewhere, so
  surging isn't crit-specific.
- **The sprint split.** At the line, W3 lets only riders within 2 s of each other share out places
  by the sprint model (`together`). In a sprint block the gaps come from the engine's own sprint
  (each rider's drawn sprint power from their launch) and the last kick up an uphill finish. The
  sprint model was fitted on real sprints and knows the finale's grade; the sim's gaps from it are
  worse than its order.
- **Short kickers.** The calibrated table rides crit kickers at 1.07 × CP (real 1.14) and lowered the
  2–4 % cells by 7–17 %; riding listed climbs at their real intensity (L1 below) doesn't recover the
  cost.

### What was tried (scratch worktree, removed)

Each on the 180, then the promising ones on all 1,081:

| Variant | The 180 v landed | All 1,081 v landed |
|---|---|---|
| **Surge**: Skiba's balance in two half-seconds at p(1 ± 0.3) below CP (σ from the training races) | −0.0007 | |
| Surge in the sprint model's state too (its work over 0.5–1.2 × CP) | −0.0011 | −0.0003 [−0.0007, +0.0001] |
| **Hold**: a rider letting a move go holds up to W1's pace × (1 + fight), as R1/R2 were fitted on | +0.0004 | |
| **L1**: listed climbs ridden at their real intensity (doc-6 Climb levers, duration × grade × dominance × phase), drops at it | −0.0004 | |
| L1 + T1 | −0.0008 | |
| **No sprint split** (`together` off) | −0.0013 | −0.0013 [−0.0029, +0.0002] |
| **T1**: only riders dropped on a finale climb (top within 1 km) stay split off; everyone else in the block sprints by the model | −0.0010 | −0.0010 [−0.0022, +0.0002] |
| Surge + T1 | | −0.0012 [−0.0024, +0.0001] |

The surge brings W′ to real 1 Hz levels and the hold brings back bigger front groups (crits with
climbs, 4+: 34 → 51 %, past real 23 %), but neither brings the start back (its Brier on the 180: zp
0.1634, landed 0.1716, surge 0.1700, hold 0.1727; slope 1.37, 1.41, 1.26). The crit cost stays; it is n.s. on courseBench (+0.0042 [−0.0009, +0.0093]).

T1 against landed on courseBench:

| | n | zp | landed | T1 | T1 − landed [95 % CI] |
|---|---|---|---|---|---|
| hilly | 310 | 0.1050 | 0.1063 | 0.1048 | −0.0015 [−0.0042, +0.0011] |
| rolling | 285 | 0.1297 | 0.1287 | 0.1275 | −0.0012 [−0.0033, +0.0009] |
| flat | 283 | 0.1232 | 0.1223 | 0.1221 | −0.0002 [−0.0023, +0.0017] |
| crit | 165 | 0.1224 | 0.1266 | 0.1263 | −0.0004 [−0.0036, +0.0025] |
| mountain | 38 | 0.0849 | 0.0783 | 0.0737 | −0.0046 [−0.0125, +0.0000] |
| flat finish | 961 | 0.1187 | 0.1190 | 0.1185 | −0.0005 [−0.0017, +0.0006] |
| uphill finish | 120 | 0.1142 | 0.1146 | 0.1096 | −0.0050 [−0.0114, +0.0015] |
| rolling / uphill | 15 | 0.0854 | 0.1097 | 0.1017 | −0.0080 [−0.0172, −0.0006] * |
| hilly / uphill | 93 | 0.1240 | 0.1231 | 0.1179 | −0.0052 [−0.0128, +0.0022] |
| mountain / uphill | 8 | 0.0923 | 0.0538 | 0.0538 | +0.0000 |
| Power Punches | 15 | 0.2248 | 0.1997 | 0.1974 | −0.0023 [−0.0070, +0.0019] |
| Innsbruckring | 38 | 0.1133 | 0.1072 | 0.1046 | −0.0026 [−0.0085, +0.0019] |
| **all** | 1,081 | 0.1182 | 0.1185 | **0.1175** | −0.0010 [−0.0022, +0.0002] |

No split at all (`together` off) scores −0.0013 overall but gives back the uphill mountain finishes
(+0.0149, n 8), where TASK-37's split on the final climb is real. T1 keeps that.

**The bench, 307 held races:** landed 0.1211 (reproduced), T1 0.1213 (+0.0001 [−0.0023, +0.0025]),
no split 0.1214. Worse in the mean, so under the rule T1 doesn't land.

### What it means, and the plan

- **The crit cost is the price of a realistic flat pace on a sim whose strength sorting came from an
  unrealistic one.** W1's flats drained the weaker riders and made the start bold enough; the
  calibrated pace is right on mean power but the start's chance is now too timid everywhere but on
  mountains (slope 1.22). The sim lacks a mechanism that sorts riders on the flat the way real races
  do, and neither W′ (the surge) nor the moves (the hold) is it.
- **Next, in order:**
  1. **Recalibrate the start, not the sim**: a temperature on the sim's chance per checkpoint (logit ×
     k; the 1,081 races say k ≈ 1.2 at the start, 1 by 1.5 km out), fitted on the bench's training
     races with the shipped vELO weight, gated on courseBench and the 307. Cheap, and it attacks the
     measured miss directly.
  2. **T1 again with it**, if the temperature lands: its gain on uphill finishes (−0.005) is the
     clearest single effect found here; it failed the 307 bench by 0.0002, inside the noise.
  3. Only then a flat-sorting mechanism (who drives a crit's pace, corner accelerations), with the
     W′ yardstick by course type as its gate.

Scratch (none in git): `t41/` (`run.sh`, `cmp.py` / `calib.py` / `front.py` / `gains.py` the split and
checks, `sigfit.ts` the surge fit, `out/` every run).

## TASK-42: who gets dropped on long climbs: a harder pace must drop the weaker climbers first (10 Nov)

**Outcome.** The inversion on long climbs has two parts, both in the selection mechanics: (1) the
**glue is free at W′ 0**, so the weakest riders hold any pace without paying for it, and (2) the
sim's **moves** do much of its sorting on long climbs, and a harder pace switches them off (an
attack needs half a W′). The fix (`climbDebt`, on in W3): holding the wheel runs W′ into a debt of
up to a full W′, a rider in full debt on a climb of 3 min+ is let go, and the drop chance there is
0.9 lower in its intercept (set on training races so the sim's own pace drops as many riders as real
races). On TASK-38's yardstick the 3 min+ levers now have the real sign (place +0.068 → −0.039,
selection −0.015 → +0.011) and the calibration slope rises 0.35 → 0.59; the finale's place lever
shrinks but keeps its wrong sign (+0.029 → +0.010). Both benches are no worse (courseBench 0.1185 →
0.1185, −0.00004; the 307 races 0.1211 → 0.1208), so it **landed**.

### The mechanism

Plan yardstick, climbs of 3 min+ (held, 1,192 decisive climbs of 3 min+ or in the finale, 60 runs,
the climb at its context and +0.1 × CP), each front-group rider's runs split into: dropped by the
drop draw at the foot (`drawn`), kept although drawn, and **lost though not drawn** (not in the first
cluster of 2+ at the top without a drop draw). By fifths of relT (the uphill best against the
group's median):

| Fifth | Real kept | Drawn (ctx / +0.1) | Lost, not drawn | Kept | W′ at the top | Glued at W′ 0 above CP, s |
|---|---|---|---|---|---|---|
| 1 (−0.080) | 0.40 | 0.40 / 0.49 | 0.17 / 0.11 | 0.45 / 0.42 | 0.34 / 0.33 | 84 / 113 |
| 2 (−0.025) | 0.60 | 0.33 / 0.42 | 0.12 / 0.08 | 0.57 / 0.53 | 0.36 / 0.31 | 62 / 97 |
| 3 (0.000) | 0.67 | 0.29 / 0.38 | 0.09 / 0.06 | 0.63 / 0.58 | 0.38 / 0.31 | 52 / 90 |
| 4 (+0.025) | 0.77 | 0.26 / 0.34 | 0.08 / 0.05 | 0.69 / 0.63 | 0.41 / 0.31 | 41 / 77 |
| 5 (+0.080) | 0.84 | 0.20 / 0.28 | 0.05 / 0.04 | 0.77 / 0.71 | 0.47 / 0.34 | 29 / 62 |

- **The drop draw rises about evenly** (+8–9 points in every fifth): its formula's interaction with
  how good a rider is uphill is small (+0.010 per 0.1 relT and 0.1 × CP).
- **Riders lost without a drop draw are the weak ones, and a harder pace saves them**: 17 → 11 %
  in the weakest fifth, 5 → 4 % in the best. They are lost to moves: an attack on the climb takes the
  glue off ("legs decide"), and the weakest, at W′ 0 from holding the wheel for free, can't follow
  (W′ 25 %+ needed) or hold. With moves off (diagnostic) nobody is lost undrawn and the kept lever
  turns positive (+0.008). A harder pace drains W′ below the 50 % an attack needs: fewer moves,
  fewer weak riders split off. Net: kept −3 points in the weakest fifth, −6 in the best.
- **W′:** the best fifth reaches the top with 0.47 → 0.34, the weakest 0.34 → 0.33: they were at 0
  already and held the wheel at no cost (84 → 113 s glued at W′ 0 above CP).
- Places follow the selection: the best climbers lose places (+0.066), the weakest gain (−0.069).

**The drop model can't carry the real lever on its own.** Applied to the real riders on the real
decisive climbs, the drop chance by required power gives a selection lever of +0.012 on climbs of
3 min+ (real +0.074 held, +0.052 all): the real lever is far steeper than a logistic in ln(need)
gives at these drop rates. Refitted with the need slope by duration (D1: + 1.99 · ln(need) ·
ln(S / 180), training races, held log loss 0.2977 → 0.2941) it gives +0.018. So the fix has to come
from the pace, not the draw.

### What was tried (scratch worktree, removed)

Yardstick, held races (2,000; the sim's lever: ctx + 0.1 against ctx; real: held, place against W3's
pre-race expectation / against the sim at ctx), and the 307-race bench:

| Variant | Place 3 min+ | Place finale | Selection 3 min+ | Selection finale | Calibration 3 min+ / finale | 307 bench |
|---|---|---|---|---|---|---|
| real | +0.026 / −0.056 | −0.070 / −0.039 | +0.077 | +0.002 | 1 | |
| landed | +0.068 | +0.029 | −0.015 | +0.001 | 0.35 / 0.72 | 0.1211 |
| debt (glue costs W′ to −1 W′) | +0.064 | +0.025 | −0.015 | +0.001 | 0.51 / 0.71 | 0.1211 |
| D1 (need slope by duration) | +0.043 | +0.022 | −0.010 | +0.003 | 0.26 / 0.71 | 0.1210 |
| debt + let go at −1 W′, every climb | −0.023 | +0.009 | +0.002 | +0.006 | 0.60 / 0.65 | 0.1214 |
| the same at −0.5 W′ | −0.056 | −0.013 | −0.001 | +0.010 | 0.38 / 0.61 | 0.1214 |
| the same at −2 W′ | +0.031 | +0.023 | −0.007 | +0.001 | 0.57 / 0.74 | |
| let go at −1 W′, climbs of 3 min+ only | −0.022 | +0.012 | +0.002 | +0.005 | 0.62 / 0.65 | 0.1212 |
| D1 + that | −0.018 | +0.009 | −0.003 | +0.006 | 0.31 / 0.65 | 0.1210 |
| **that, the drop intercept −0.9 on 3 min+ (landed)** | **−0.039** | **+0.010** | **+0.011** | **+0.006** | **0.59 / 0.84** | **0.1208** |

courseBench (all 1,081) for the main ones: let go everywhere 0.1186 (+0.0001), 3 min+ only 0.1186
(+0.0001), D1 + 3 min+ only 0.1186 (+0.00003), D1 alone 0.1184 (−0.0001; but its yardstick levers
keep the wrong sign and its slope falls to 0.26, so it fails the yardstick gate).

Letting riders go adds drops: on 3 min+ decisive climbs the sim's own pace dropped 0.383 (landed,
real 0.332) and 0.401 with the release. The intercept for 3 min+ climbs was set on 1,000 training
races' long decisive climbs (40 runs, the sim's own pace): −0.3 → 0.376, −0.6 → 0.349, −0.9 → 0.324,
real 0.319. Held: 0.318 against real 0.332.

### What landed

`climbDebt` in W3 (`options.ts`; W3_Q5 and older sets unchanged):
- `engine.ts`: a rider holding the wheel by the glue pays above CP into a W′ debt of up to a full W′
  (`DEBT`); they recover from it as from any deficit (Skiba). Pace choices read W′ as no lower than 0;
  the replay's W′ trace too.
- `w2.ts`: each climb's duration as decided (`needPace`, `climbS`); on a climb of 3 min+ (`LONG_S`)
  a rider in full debt is let go (`w2Spent`: the glue off, they hold CP at most), and the drop chance
  there is 0.9 lower in its intercept (`LONG_SHIFT`). Unit test in `test/plan-w2.test.ts`.

The landed code reproduces the prototype exactly on the 307 races.

Yardstick, held races, landed → new:

| Decisive climb | Place lever, +0.1 | Place lever, at real I | Selection, +0.1 | Selection, at real I | Calibration slope | Dropped, sim's own (real) |
|---|---|---|---|---|---|---|
| under 1 min | −0.014 → −0.012 | −0.010 → −0.008 | +0.008 → +0.008 | +0.006 → +0.006 | +1.00 → +0.61 | 0.048 → 0.048 (0.069) |
| 1–3 min | −0.005 → −0.011 | −0.015 → −0.016 | +0.008 → +0.008 | +0.012 → +0.013 | +0.57 → +0.65 | 0.192 → 0.186 (0.207) |
| 3 min+ | **+0.068 → −0.039** | **+0.033 → −0.030** | **−0.015 → +0.011** | +0.001 → **+0.023** | **+0.35 → +0.59** | 0.383 → 0.318 (0.332) |
| finale | +0.029 → +0.010 | +0.005 → +0.003 | +0.001 → +0.006 | +0.002 → +0.003 | +0.72 → +0.84 | 0.266 → 0.248 (0.307) |

Paired (plan-yardstick.py pair, new − landed), calibration slope: 3 min+ +0.24 [−0.34, +0.80],
finale +0.12 [−0.34, +0.56], under 1 min −0.38 [−0.87, +0.08] (n.s.; the short climbs' levers are
unchanged, the climbs after them in the race are not). By fifth on 3 min+, kept at ctx / +0.1: 0.46 /
0.38, 0.62 / 0.54, 0.69 / 0.61, 0.75 / 0.68, 0.83 / 0.77 (real 0.40, 0.60, 0.67, 0.76, 0.84); place
shift +0.028 … −0.036 (the best fifth now gains).

courseBench, new − landed:

| type | n | landed | new | new − landed [95 % CI] |
|---|---|---|---|---|
| hilly | 310 | 0.1063 | 0.1063 | +0.0000 [−0.0012, +0.0013] |
| rolling | 285 | 0.1287 | 0.1289 | +0.0002 [−0.0005, +0.0010] |
| flat | 283 | 0.1223 | 0.1225 | +0.0002 [−0.0003, +0.0007] |
| crit | 165 | 0.1266 | 0.1265 | −0.0002 [−0.0008, +0.0005] |
| mountain | 38 | 0.0783 | 0.0746 | −0.0037 [−0.0081, +0.0002] |
| flat finish | 961 | 0.1190 | 0.1189 | −0.0001 [−0.0005, +0.0003] |
| uphill finish | 120 | 0.1146 | 0.1152 | +0.0007 [−0.0017, +0.0034] |
| mountain / uphill | 8 | 0.0538 | 0.0391 | −0.0147 * |
| **all** | 1,081 | 0.1185 | 0.1185 | −0.0000 [−0.0005, +0.0004] |

No type significantly worse. The 307-race bench: 0.1211 → 0.1208 (−0.0003 [−0.0011, +0.0004]; start
−0.0008 [−0.0018, +0.0002]). Start sharpness on the 1,081 (mean |p − ½|) 0.204 → 0.208, its
calibration slope 1.27 → 1.24 (TASK-41's timid start, a little less timid).

**With TASK-41's T1** (only riders dropped on a finale climb stay split at the line) on top:
courseBench 0.1174 (−0.0012 [−0.0025, +0.0002] against landed; mountain −0.0078 *), the 307 races
0.1210 (−0.0001 against landed, +0.0002 against the new W3). T1 failed the 307 bench by 0.0002
before; on top of this it passes both benches against the landed W3. Not landed here (a separate
decision, TASK-41's plan item 2).

**Innsbruckring, 4 Nov** (Pampilho v SRT Gold Diggers): unchanged. Its climbs are under 3 min, so
nothing here touches them: home win 10.8 % → 10.5 % (riders shuffled; 12 % → 11 % in the file's
order), rank correlation with the real order −0.36 → −0.36. Per rider (real place: side, CP W/kg, sim
rank old → new): 1 home 3.03, 10 → 10; 2 home 3.35, 7 → 7; 3 away 3.62, 2 → 2; 4 away 3.33, 4 → 4;
5 away 3.53, 5 → 5; 6 home 2.92, 9 → 9; 7 home 3.08, 6 → 6; 8 away 3.49, 3 → 3; 9 home 3.20, 8 → 8;
10 away 3.67, 1 → 1. Its miss is the short finishing climb's punch (TASK-38: short climbs ridden at
1.14 × CP against 1.42), not long-climb selection.

### What it means, and next

- A plan's "drive the long climb" now answers in the right direction: the better climbers are kept
  more and gain places. The size is still short of real (selection +0.011 against +0.077), and the
  real lever is steeper than any per-rider drop chance gives; part of it may not be causal.
- **The finale's place lever keeps its wrong sign** (+0.010; real −0.07). Finale climbs are mostly
  short and end in the sprint block: the line (the sprint split, T1) and the short climbs' pace
  (1.14 against 1.42 × CP) are the levers there.
- Next, in order: (1) T1 on top of this (passes both benches now); (2) the short and finale climbs'
  intensity by duration (the pace table doesn't know a climb's length), gated on this yardstick's
  under-1-min and finale rows; (3) the moves' W′ gate on climbs (an attack needs half a W′, so a hard
  pace silences them) checked against real attacks by climb intensity.

Scratch (none in git): `t42/` (`t42diag.ts` the selection parts, `dan.py` its report, `modlev.py` the
drop model's lever on real climbs, `fitD.py` D1, `y-*.jsonl` yardstick runs, `bench/`, `cbd/`).

## TASK-43: T1 on top of TASK-42 (10 Nov): not landed

T1 (at the line only riders dropped on a climb topping out in the last km keep their gap; the rest
of the sprint block finishes by the sprint model, in place of `together`) was built on 0de141a and
re-scored (riders shuffled, ZwiftPower bests; it reproduces the prototype exactly):

| | courseBench (1,081) | 307 bench |
|---|---|---|
| W3 before TASK-42 | 0.1185 | 0.1211 |
| W3 as landed (0de141a, TASK-42) | 0.1185 | 0.1208 |
| + T1 | **0.1174** (−0.0011 [−0.0025, +0.0002]) | 0.1210 (+0.0003 [−0.0022, +0.0026]) |

T1 against 0de141a: better on every course type on courseBench (hilly −0.0019, rolling −0.0012,
mountain −0.0041; uphill finishes −0.0061; mountain / flat and rolling / uphill significantly
better, mountain / uphill significantly worse, +0.0027, n 8), but worse on the 307 races, all of it
late (75 %: 0.1089 → 0.1112; 1.5 km out better, 0.0838 → 0.0821). The gate was "neither bench worse
than 0de141a", so **it did not land** and the code is gone again. The earlier "passes both" (TASK-42)
was against the W3 before TASK-42 (0.1211); against the W3 that TASK-42 landed (0.1208) it doesn't.

T1 has now won courseBench twice by about 0.001 (n.s.) and lost the 307 bench twice by 0.0001–0.0003
(n.s.), with the loss at 75 % each time. The 307 races can't tell it apart; a decision on it needs
either a larger second bench (the 2,785 held races, TASK-37's) or a look at the 75 % checkpoint's
races, where the live start puts riders in a block whose real gaps T1 then erases.

## TASK-44: short and finale climbs ridden as hard as real ones (10 Nov): not landed

**Outcome.** Riding each listed climb at the levers' L1 intensity (duration × grade × dominance ×
finale, fitted on training races' real groups), calibrated so the sim realises it, makes the sim's
intensity on decisive climbs real in every class (under 1 min 1.142 → 1.474 × CP, real 1.422). But it
does not turn the finale's place lever: that one is the line's split (T1), not the climb's pace. The
best build (intensity + T1) beats the landed W3 on both benches (courseBench 0.1185 → 0.1173, the 307
races 0.1208 → 0.1206) but fails the yardstick gate on 1–3 min climbs (calibration slope −0.36
[−0.75, −0.03]) and mountain races with an uphill finish get significantly worse (+0.031, n 8), and
it makes the Innsbruckring race worse (rank correlation −0.36 → −0.52). **Nothing landed**; the code
lived in a scratch worktree only.

### What was built (scratch, removed)

- **L1 intensity per climb:** at the run's start every listed climb gets the L1 table's value for its
  duration (the race's median rider at that pace, iterated), grade, dominance (gain ≥ 1.5 × the next
  different climb's) and finale (top within 1.5 km); the pace table's factor is replaced by it on the
  climb. Eased above CP by W′ as the table is (`L1`), or as a set intensity like the yardstick's
  `climbPace` (`L1s`).
- **Calibrated** (`L1c`): the sim realises more than it is set on long climbs (moves, regroups) and
  less on short ones, so the table was scaled per duration bin × finale until the sim's own intensity
  on 2,500 training races' decisive climbs matched real (two rounds: under 45 s ×1.13, 45–90 s ×1.11,
  90–180 s ×0.98, 3 min+ ×0.93; finale ×0.97 / 1.01 / 0.93 / 0.91).
- **Drops on the real intensity** (`L1r`): the drop chance by required power takes the table's
  uncorrected value (the real group's pace, as it was fitted), not the corrected one the sim rides.
- **+ T1** (TASK-43's line).

Sim's own intensity on the decisive climb (held, front group's median power ÷ CP) and its drops:

| | under 1 min | 1–3 min | 3 min+ | finale |
|---|---|---|---|---|
| real I | 1.422 | 1.163 | 1.020 | 1.081 |
| W3 (0de141a) | 1.142 | 1.101 | 1.025 | 1.089 |
| L1 (eased) | 1.213 | 1.130 | 1.062 | 1.125 |
| L1s (set) | 1.281 | 1.170 | 1.072 | 1.155 |
| L1c / L1r (calibrated) | 1.474 | 1.161 | 1.020 | 1.099 |
| dropped: real / W3 / L1r | 0.069 / 0.048 / 0.048 | 0.207 / 0.186 / 0.154 | 0.332 / 0.318 / 0.294 | 0.307 / 0.248 / 0.236 |

Yardstick levers (held; the sim's lever at ctx + 0.1, real in the first row) and calibration slope:

| | Place under 1 min | Place 1–3 min | Place finale | Selection finale | Slope < 1 min / 1–3 / 3+ / finale |
|---|---|---|---|---|---|
| real (v W3 pre-race / v the sim at ctx) | +0.002 / +0.001 | +0.012 / −0.003 | −0.070 / −0.044 | +0.002 | 1 |
| W3 (0de141a) | −0.012 | −0.011 | +0.010 | +0.006 | 0.61 / 0.65 / 0.59 / 0.84 |
| L1r | −0.015 | −0.007 | +0.008 | +0.007 | 0.83 / 0.35 / 0.48 / 0.87 |
| T1 alone | −0.014 | −0.013 | **−0.004** | +0.006 | 0.71 / 0.46 / 0.53 / 0.83 |
| L1r + T1 | −0.015 | −0.009 | **−0.005** | +0.007 | 0.53 / 0.29 / 0.45 / 0.79 |

Paired, L1r + T1 − W3: calibration slope under 1 min −0.08 [−0.77, +0.56], **1–3 min −0.36 [−0.75,
−0.03]**, 3 min+ −0.14, finale −0.05; the finale's rank correlation with the real order 0.353 →
0.377 (T1 alone 0.386).

Benches (riders shuffled, ZwiftPower bests):

| | courseBench (1,081) | 307 bench |
|---|---|---|
| W3 (0de141a) | 0.1185 | 0.1208 |
| T1 | 0.1174 | 0.1210 |
| L1s | | 0.1208 |
| L1c | | 0.1208 |
| L1r | 0.1185 (+0.0001; mountain +0.0026 *) | **0.1202** (−0.0006 [−0.0015, +0.0003]) |
| L1r + T1 | **0.1173** (−0.0012 [−0.0026, +0.0001]) | 0.1206 (−0.0002) |

L1r + T1 against W3 by type: hilly −0.0026, rolling −0.0009, flat −0.0013, crit +0.0002, mountain
+0.0023 (n.s.); uphill finishes −0.0060; rolling / uphill −0.0099 *, **mountain / uphill +0.0308 \***
(n 8). Against T1: −0.0001 on courseBench (flat −0.0010 *), −0.0004 on the 307.

**Innsbruckring, 4 Nov** (riders shuffled; real place: side, CP W/kg, sim rank W3 → L1r + T1): 1 home
3.03, 10 → 10; 2 home 3.35, 7 → 8; 3 away 3.62, 2 → 4; 4 away 3.33, 4 → 3; 5 away 3.53, 5 → 5; 6 home
2.92, 9 → 9; 7 home 3.08, 6 → 6; 8 away 3.49, 3 → 2; 9 home 3.20, 8 → 7; 10 away 3.67, 1 → 1. Home
win 10.5 % → 10.5 %, rank correlation −0.36 → −0.52 (T1 alone −0.43, L1r alone −0.36). Riding its
475 m finishing climb as hard as real races do doesn't lift its winner (CP 3.03, 5.7 W/kg for a
minute); the sprint model ranks him last either way.

### What it means, and the plan

- **The finale's place lever is the line, not the pace.** T1 alone turns it (+0.010 → −0.004);
  intensity alone doesn't (+0.008). So AC #2 of TASK-44 needs T1, which the 307 bench can't decide
  (four runs now within ±0.0003 of W3; courseBench −0.0011 each time).
- **Realistic short-climb intensity is a realism win but not a forecast win** on courseBench (L1r
  +0.0001, mountain significantly worse), and it makes the yardstick's answer on 1–3 min climbs less
  informative. The sim's drops don't follow the harder pace (1–3 min 0.186 → 0.154 dropped, real
  0.207): the drop chance's pace and S both move, and its intercept was set with the pace table.
- **Next, in order:**
  1. **Decide T1 on the 2,785 held races** (TASK-37's big bench, 6× the 307): it is the only change
     that turns the finale lever, and courseBench has favoured it three times.
  2. **Intensity only where it is missing:** climbs under 3 min outside mountain courses, with the
     drop intercept for those durations re-set on training races so drops stay real (as TASK-42 did
     for 3 min+), gated on the same yardstick rows.
  3. **Innsbruckring-type uphill finishes:** the miss is the sprint model's order on a 30–60 s
     finishing climb (1-min power), not the climb's pace; a look at the sprint model's inputs on
     uphill finishes, against real ones.

Scratch (none in git): `t44/` (`l1.json` the table, `cal.py` the calibration, `y-*.jsonl`, `bench/`,
`cbd/`, `inno-*.json`).

## TASK-46: the gate for sim changes is the 2,785 held races; T1 decided there (10 Nov): landed

**The rule (the user's decision).** The 307-race bench can't tell changes of ±0.0003 apart (T1: four
runs within that of W3, courseBench −0.0011 each time). From now on the **deciding gate** is the
win-chance harness on all **2,785 held races** (md5(race id) mod 5 == 0, every epoch; TASK-37's
list): six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests, mean Brier over the
checkpoints paired against the current sim. A change lands when it is not worse there and **no course
type is significantly worse** (courseBench's types, scored on the same races). courseBench (1,081, the
current epoch) stays for the per-type breakdown; the 307-race bench is only a check against the HUD's
numbers. (`scripts/coursebench.py`'s docstring says the same.)

```sh
T=…/tmp; ZP=$LB/data/ladder/zp/history:$T/zp/history
node_modules/.bin/rolldown scripts/sim-yardstick.ts --platform node --format esm --file $T/yard.mjs
# 14 slices in parallel, ~15 min on 14 cores
RACES=$T/w37/races-held.txt SHARES=$LB/data/ladder/shares-crawled OUT=…/name-k.jsonl RUNS=300 LIVE_RUNS=200 \
  SLICE=k/14 W2=1 W2OPTS='{}' ZP_DIRS=$ZP node $T/yard.mjs
```

**T1 against 0de141a on the 2,785** (the T1 bundle built from 5e8dd6e in a scratch worktree):

| Checkpoint | 0de141a | T1 | T1 − 0de141a [95 % CI] |
|---|---|---|---|
| start | 0.1692 | 0.1697 | +0.0005 [−0.0002, +0.0011] |
| 25 % | 0.1481 | 0.1479 | −0.0002 [−0.0010, +0.0006] |
| 50 % | 0.1268 | 0.1262 | −0.0006 [−0.0016, +0.0003] |
| 75 % | 0.0998 | 0.0999 | +0.0001 [−0.0010, +0.0012] |
| 90 % | 0.0865 | 0.0860 | −0.0005 [−0.0019, +0.0009] |
| 1.5 km | 0.0842 | 0.0839 | −0.0003 [−0.0017, +0.0012] |
| **mean** | **0.1191** | **0.1189** | **−0.0002 [−0.0010, +0.0006]** |

| Type | n | 0de141a | T1 | Δ [95 % CI] |
|---|---|---|---|---|
| hilly | 803 | 0.1103 | 0.1095 | −0.0007 [−0.0026, +0.0011] |
| rolling | 737 | 0.1196 | 0.1194 | −0.0003 [−0.0015, +0.0010] |
| flat | 690 | 0.1265 | 0.1264 | −0.0002 [−0.0017, +0.0012] |
| crit | 473 | 0.1309 | 0.1322 | +0.0013 [−0.0006, +0.0032] |
| mountain | 82 | 0.0705 | 0.0681 | −0.0024 [−0.0063, +0.0002] |
| flat finish | 2,516 | 0.1192 | 0.1195 | +0.0003 [−0.0004, +0.0010] |
| uphill finish | 269 | 0.1184 | 0.1138 | −0.0046 [−0.0101, +0.0004] |

By type and finish: hilly / uphill −0.0052 (n 207), rolling / uphill −0.0045 (43), mountain / flat
−0.0030 * (73), mountain / uphill +0.0024 * (n 9, the same few races as on courseBench), crit / flat
+0.0013 (463, n.s.).

T1 is not worse on the 2,785 and no course type is significantly worse, so it **landed** (w2.ts
`w2Finish`: only riders dropped on a climb topping out in the last km keep their gap; the rest of
the sprint block finishes by the sprint model; `together` is gone, for every option set). Its gain
is where the finale climbs are (uphill finishes −0.005); its cost, n.s., on crits. With it, the
yardstick's finale place lever turns to the real sign (TASK-44: +0.010 → −0.004).

## TASK-45: the fixes combined (climb intensity, route habit, T1, short finales sorted by 40 s bests) (10 Nov): D landed, A and B not

**Outcome.** On today's W3 (b256eff, with T1 = part C already landed by TASK-46) the other three
fixes were rebuilt in one scratch worktree and scored as a factorial: A, the levers' L1 intensity on
climbs under 3 min, with the drop intercept for those climbs re-set on training races; B, the route's
habit per climb; D, short-finale climbs sorted by 30–60 s bests. **D's premise, as the user put it
(all-time bests), doesn't hold.** The finale on short finishing climbs does follow short bests,
but the **90-day** 40 s best ranks it better than the all-time one, and far better than the sim.
Sorting the block at the line by 40 s bests alone made the forecast worse. Adding the 90-day 40 s
best to the sprint model's score, at half the weight a rank-ordered logit gives it, ties on the 2,785
held races (0.1189 → 0.1188, −0.0001 [−0.0004, +0.0002]) with no course type worse, so it
**landed**. A makes short climbs real (under 1 min 1.14 → 1.40 × CP, real 1.42) but costs on
rolling courses (+0.0009 *), and B adds nothing, so **both were removed**.

### D's premise: who wins a short finale climb

Every crawled race whose last listed climb tops out in the last 1.5 km. Riders are the front group
at its foot (riders within 2 s, the first group of 3+), in their real order at the line. Bests come
from ladder and ZwiftPower races strictly before the race day. There is no 40 s point in either
source: 40 s is log-interpolated between 30 and 60 s. Mean Spearman per race [95 % CI]:

| Finale (front group's climb time) | Races | all-time 30 / 40 / 60 s | 90-day 30 / 40 / 60 s | the sim (W3, 0de141a) | the rider's W/kg on the climb |
|---|---|---|---|---|---|
| uphill finish, ≤ 90 s, all crawled | 726 | 0.369 / 0.357 / 0.302 | 0.403 / **0.403** / 0.337 | | 0.776 |
| the same, held races | 130 | 0.301 / 0.294 / 0.289 | 0.351 / **0.347** / 0.307 | **0.166** | 0.786 |
| climb ≤ 90 s, top 0.3–1.5 km out, all | 1,515 | 0.268 / 0.262 / 0.227 | 0.305 / **0.305** / 0.269 | | 0.269 |
| the same, held | 290 | 0.256 / 0.253 / 0.214 | 0.281 / 0.272 / 0.226 | 0.189 | 0.319 |
| uphill finish, 90–180 s, all | 320 | 0.211 / 0.234 / 0.221 | 0.291 / 0.322 / 0.346 | (held 0.237) | 0.748 |
| uphill finish, 3 min+, all | 851 | 0.120 / 0.137 / 0.184 | 0.205 / 0.253 / 0.307 (120 s 0.395) | (held 0.418) | 0.758 |
| short finales, relaxed before (front group < 0.85 × CP over the 5 min before the foot) | 1,198 | 0.308 / 0.295 / 0.243 | 0.346 / 0.348 / 0.304 | | |
| Innsbruckring | 37 | 0.505 / 0.471 / 0.417 | 0.498 / 0.484 / 0.502 | | 0.885 |

- **All-time against 90-day 40 s:** −0.046 [−0.078, −0.015] on uphill finishes, −0.043 [−0.064,
  −0.022] on the other short finales. All-time is worse in every class, also in races ridden easy
  until the climb, where everyone goes all out. On Innsbruckring the two tie (+0.02 [−0.12, +0.16]).
- **30 and 40 s are the right durations** for climbs under 90 s; 60 s is 0.04–0.07 worse, and 15 s
  ties. From 90 s, 60–120 s take over.
- **The sim ranks the short finales far worse than one number does:** 0.166 against 0.347 on
  uphill finishes (−0.18 [−0.27, −0.09]). The real power on the climb ranks them at 0.78. Most of it
  is that day's punch, which no best can predict.
- A rank-ordered (Plackett–Luce) logit on the training races, the order on ln(90-day 40 s W/kg):
  β 5.44 on uphill finishes and 3.55 with the top 0.3–1.5 km out. On all-time bests: 4.41 / 2.60,
  with a worse fit.

### What was built (scratch worktree, A and B removed)

- **A:** every listed climb shorter than 3 min, at the field's median rider's pace, is ridden at
  the levers' L1 intensity (duration × grade × dominance × finale). It is set as `climbPace` is,
  with TASK-44's calibration (×1.13 under 45 s … ×0.93 at 90–180 s in the finale). The drops there
  are by need at L1's uncorrected value, with the intercept for climbs under 3 min re-set on 1,374
  training races' decisive climbs (the sim's own pace, 40 runs). Share dropped, all under 3 min:
  real 0.179; W3 0.161; A at +0 0.146, +0.25 0.163, **+0.5 0.181**.
- **B:** each climb's pace (the table's factor, or A's) × exp(the route's habit) from levers.json
  (fitted on the training races), and the drop pace with it.
- **D:** where the last climb tops out in the last 1.5 km and takes the field's median rider 90 s
  or less at L1's finale intensity, the block at the line (T1's riders) is ordered by
  β · ln(the 40 s best W/kg, × form on the day) + Gumbel, in place of the sprint score (D) or on top
  of it (Da). β is 5.44 on an uphill finish (top within 300 m) and 3.55 otherwise, or a share of
  them. Variants: uphill finishes only (Du); all-time bests (Dall).

### Screening: the sim alone from the start, 2,785 held races (200 runs, riders shuffled, ZwiftPower bests)

Against b256eff alone: Brier 0.1712, rank correlation with the real order 0.4886, team result
right 73.0 %.

| Variant | Δ Brier [95 % CI] | Δ rank corr [95 % CI] |
|---|---|---|
| A | −0.0002 [−0.0011, +0.0007] | **+0.0036 [+0.0012, +0.0061]** |
| B | −0.0003 [−0.0009, +0.0004] | +0.0006 [−0.0013, +0.0025] |
| D (40 s best in place of the score) | **+0.0013 [+0.0004, +0.0021]** | **−0.0027 [−0.0054, −0.0002]** |
| D, all-time bests | **+0.0013 [+0.0003, +0.0023]** | **−0.0047 [−0.0072, −0.0020]** |
| D, uphill finishes only | **+0.0005 [+0.0001, +0.0009]** | +0.0002 |
| AB | −0.0004 | **+0.0034** |
| AD / BD / ABD | +0.0007 / **+0.0011** / +0.0006 | +0.0019 / −0.0022 / +0.0014 |
| Da (on top of the score), uphill only, β ×1 / ×½ | −0.0001 / −0.0001 | **+0.0019 / +0.0011** |
| **Da, both, β ×½** | −0.0002 [−0.0006, +0.0001] | **+0.0032 [+0.0018, +0.0046]** |
| Da, both, β ×1 | −0.0003 | **+0.0050 [+0.0030, +0.0069]** |
| B + Da / A + Da / AB + Da | −0.0005 / −0.0004 / −0.0006 | **+0.0044 / +0.0062 / +0.0060** |

On the front group at a short finale's foot (the premise's riders), the sim alone's order: uphill
finishes 0.162 → 0.202 (Da ×½), 0.221 (×1); 0.3–1.5 km out 0.190 → 0.204 / 0.213. With D in place of
the score: 0.171 / 0.160. The sprint model's score carries more than the 40 s best (it reads short
bests, vELO, the race so far), so the best goes on top of it, not in its place.

### The deciding gate: the full harness on the 2,785 held races

Six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests; mean Brier, paired
against b256eff (0.1189):

| Variant | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | mean | Δ mean [95 % CI] | a type significantly worse |
|---|---|---|---|---|---|---|---|---|---|
| b256eff | 0.1697 | 0.1479 | 0.1262 | 0.0999 | 0.0860 | 0.0839 | 0.1189 | | |
| A | 0.1696 | 0.1484 | 0.1268 | 0.1000 | 0.0862 | 0.0841 | 0.1192 | +0.0003 [−0.0001, +0.0006] | rolling +0.0009 * |
| B | 0.1695 | 0.1484 | 0.1263 | 0.0999 | 0.0860 | 0.0838 | 0.1190 | +0.0000 [−0.0001, +0.0002] | |
| Da β ×1 | 0.1695 | 0.1474 | 0.1259 | 0.0998 | 0.0865 | 0.0844 | 0.1189 | −0.0000 [−0.0006, +0.0006] | |
| **Da β ×½** | 0.1695 | 0.1477 | 0.1259 | 0.0998 | 0.0861 | 0.0841 | **0.1188** | **−0.0001 [−0.0004, +0.0002]** | none (mountain better, −0.0005 *) |
| Da β ×¼ | 0.1695 | 0.1478 | 0.1260 | 0.0998 | 0.0861 | 0.0839 | 0.1189 | −0.0001 [−0.0003, +0.0001] | |
| B + Da ×½ | 0.1693 | 0.1482 | 0.1261 | 0.0998 | 0.0861 | 0.0839 | 0.1189 | −0.0000 [−0.0004, +0.0003] | |
| A + Da ×1 | 0.1695 | 0.1480 | 0.1266 | 0.0999 | 0.0866 | 0.0847 | 0.1192 | +0.0003 [−0.0004, +0.0009] | |
| AB + Da ×1 | 0.1694 | 0.1485 | 0.1264 | 0.0999 | 0.0867 | 0.0847 | 0.1193 | +0.0003 [−0.0004, +0.0010] | |

Da ×½ by type: hilly −0.0002, rolling −0.0001, flat −0.0004, crit +0.0005 (n.s.), mountain −0.0005 * (better);
flat finish −0.0001, uphill finish −0.0000; rolling / uphill −0.0007 * (better), hilly / uphill +0.0001 (n.s.).
Its gain is early (start to 50 %, −0.0002 to −0.0003). The last two checkpoints get a little worse
(+0.0001 / +0.0002), more so at β ×1 (+0.0005). Late, the sprint model's live inputs already order
the block, and the best on top counts twice. The β ×½ was picked among three on these races,
which is a little optimistic; the three differ by under 0.0001.

**courseBench** (the 1,081 current-epoch races among them): 0.1174 → 0.1172 (−0.0002 [−0.0007,
+0.0003]). hilly −0.0001, rolling −0.0000, flat −0.0007, crit +0.0002, mountain −0.0001. Flat
finish −0.0002, uphill finish +0.0002 [+0.0000, +0.0005], Innsbruckring +0.0003 (n.s.). **The
307-race bench**, a check against the HUD: 0.1210 → 0.1211 (+0.0001 [−0.0009, +0.0010]).

### The plan yardstick (TASK-38's rows, held, 2,000 decisive climbs, 100 runs)

| | b256eff | Da (landed) | A |
|---|---|---|---|
| sim's own I, under 1 min / 1–3 min / finale (real 1.422 / 1.163 / 1.081) | 1.142 / 1.101 / 1.089 | the same | **1.401 / 1.156 / 1.106** |
| dropped, sim's own, under 1 min / 1–3 min / finale (real 0.069 / 0.207 / 0.307) | 0.048 / 0.186 / 0.248 | the same | **0.069 / 0.213** / 0.271 |
| place lever +0.1, finale (real −0.070 / −0.042 v the sim) | −0.004 | +0.001 | −0.004 |
| calibration slope < 1 min / 1–3 min / 3 min+ / finale | 0.71 / 0.46 / 0.53 / 0.83 | 0.75 / 0.43 / 0.52 / 0.87 | 0.42 / 0.70 / 0.33 / 0.76 |
| finale front group's order, at ctx / sim's own | 0.386 / 0.389 | 0.395 / 0.403 | 0.390 / 0.403 |
| selection lever 3 min+ (real +0.077) | +0.011 | +0.011 | +0.011 |

A makes the short climbs real in intensity and drops. That is a realism win, but its yardstick slopes
move both ways and the forecast doesn't gain. Da leaves the climbs as they are and orders the finale's
front group a little better.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers)

400 runs from the start, W3 with vELO runs, riders shuffled, ZwiftPower bests. Columns: real place,
side, CP W/kg, 90-day 40 s best W/kg (all-time), then the sim's rank for b256eff → Da / A / D in
place of the score / all-time D:

| Real | Side | CP | 40 s, 90 d (all time) | b256eff | Da | A | D | D all-time |
|---|---|---|---|---|---|---|---|---|
| 1 | home | 3.03 | 7.06 (7.06) | 10 | 10 | 10 | 10 | 10 |
| 2 | home | 3.35 | 6.58 (6.58) | 7 | 7 | 8 | 7 | 7 |
| 3 | away | 3.62 | 7.42 (7.63) | 4 | 3 | 3 | 3 | 4 |
| 4 | away | 3.33 | 5.45 (7.15) | 3 | 4 | 4 | 4 | 3 |
| 5 | away | 3.53 | 6.18 (6.99) | 5 | 5 | 5 | 5 | 5 |
| 6 | home | 2.92 | 5.54 (7.05) | 9 | 9 | 9 | 9 | 9 |
| 7 | home | 3.08 | 5.65 (5.99) | 6 | 6 | 6 | 6 | 6 |
| 8 | away | 3.49 | 6.18 (9.19) | 2 | 2 | 2 | 2 | 2 |
| 9 | home | 3.20 | 6.92 (8.04) | 8 | 8 | 7 | 8 | 8 |
| 10 | away | 3.67 | 5.73 (6.93) | 1 | 1 | 1 | 1 | 1 |

Home win 10.5 % → 10.7 % (Da). Rank correlation with the real order −0.43 → −0.42 (A −0.50, D
−0.42, D all-time −0.43). The 90-day 40 s best puts the winner second of ten (and the all-time
best eighth), but no finale order lifts him in the sim. In the sim alone he is in the winner's
sprint block in 9 % of runs: his last drop is on the Leg Snapper in 8 / 17 / 18 % of runs (laps 1–3),
and in most of the rest the field has split before the last km. The winning block holds 3 of 10
riders on average; in the real race the field reached the last climb together. Across the races
with a short finale the sim's front group at the line is as big as the real one (uphill ≤ 90 s:
2.4 against 2.2), so this race's miss is its own: the sim splits a field that stayed together until
the finish. It is not the finale's order.

### What it means, and next

- **"The riders exceed their bests" is not a bug to fix with all-time bests.** Real finales do go
  by short power, but the recent 30–40 s best predicts them better than the all-time one.
  Whoever is strongest on the day is a draw no best can forecast: the real power on the climb
  ranks them at 0.78, the best bests at 0.35–0.40.
- **The sim's finale order is held back by who is in the block, not by how the block is ordered.**
  With the 40 s best alone ordering it, the front group's order moves only 0.16 → 0.17 on uphill
  finishes; the block's membership is set by drops and splits before it.
- **A's realism doesn't pay in the forecast.** Short climbs ridden as hard as real ones, with real
  drop rates, cost on rolling courses and leave the order no better. It joins TASK-44's L1 as a
  realism change that the forecast can't use yet.
- Next (TASK-47 is queued): the race's split before the finale (Innsbruckring: a field together
  until the last climb, the sim splits it). Membership of the sprint block against real races, by
  course type, would be the yardstick for that.

Scratch (none in git): `t45/combo/` (`d/dprem.ts` + `d/prem.py` D's premise, `d/fitpl.py` the
Plackett–Luce fit, `cal.py` A's intercept, `screen.py` / `dfront.py` the screening, `bigscore.py`
the gate, `y-*.jsonl` / `ys-*.txt` the yardstick, `inno-*.json` / `diag.mjs` Innsbruckring; the
bundles `yard2.mjs` / `py2.mjs` hold A, B and the variants, the scratch worktree is removed).

## TASK-47: a power-duration model in the engine (10 Nov): landed (Morton, Pmax on today's CP and W′)

**Outcome.** Each rider's power-duration model was fitted on their 90-day bests dated before race day
(ladder + ZwiftPower) and scored against their real in-race best efforts. Real 15 s–2 min efforts
follow a 3-parameter model far better than CP + W′/t. Nothing beats today's CP at 20 and 40 min
(no endurance slope helps). The engine now runs on **Morton's 3-parameter model with today's CP and W′ and a
Pmax fitted on the whole curve** (`pk`). Its W′ balance is Morton's own: W′ drains by P − CP and comes
back as Skiba's does, and the most a rider can put out falls with what is left, CP + (Pmax − CP) ×
W′ left / W′. So from full, power P lasts W′/(P − CP) − k, the curve. On the 2,785 held races the mean Brier is
0.1188 → 0.1187 (−0.0002 [−0.0005, +0.0001]), better at the start (−0.0009 *) and at 25 % (−0.0007 *).
No course type is worse (crits better, −0.0009 *). courseBench ties (+0.0001), the 307 races tie
(+0.0000), and the yardstick's rows are no worse. It **landed** as W3 (`pd: true`; older option sets keep CP + W′).
The first build (`mcp`: W′ refitted on the curve too) tied the gate as well, but it made mountain
races significantly worse on courseBench and halved the long-climb selection lever, so it was
replaced. Caveat: `pk` was built after `mcp`'s gate results, so its gate is a second look at the
held races and a little optimistic. Its model was chosen on the training races, where it is the
best at every duration up to 5 min.

### The models (per rider, bests before race day, training races only for anything global)

- `cp2`: today's. CP + W′ fitted on 60 s–20 min, W′ capped by the 1-min best, × 1.065, capped by
  the 5 s best.
- `curve`: the bests log-interpolated (w2.ts `bestFor`), flat beyond 20 min.
- `morton`: P = CP + W′/(t + W′/(Pmax − CP)), all three fitted on ln P over 5 s–20 min.
- `ompd`: OmPD (Puchowicz 2020), CP, W′ and Pmax fitted the same way, with A × ln(t/30 min) beyond
  30 min. A = 0.23 CP is the median over the 138 training riders with a 60 min best: sparse, and from
  race efforts, so too steep.
- `loglin`: Pinot & Grappé's record power profile. P = a + s ln t fitted on 2–60 min (ladder races
  give 30 and 60 min bests). The endurance index is s / P(20 min), shrunk to the training median
  (−0.165 per ln t, 16,033 riders; 3 pseudo-points), and only used beyond 20 min.
- `mcp`: a hybrid, today's CP (unscaled), with W′ and Pmax fitted with it held.
- `pk`: today's CP and W′ (capped, unscaled), with only Pmax fitted with them held.

Real: each finisher's best mean power in the race at each duration (40 min: races of 40 min+).
In-race efforts are not all-out, and how hard a race is ridden is unknown beforehand. So the score
is the **within-race RMSE of ln(real / predicted)**, demeaned per race (how well the model sets the
riders against each other), plus the per-race rank correlation. The bias (median ln ratio) is only
the level. Held races (2,785 races, 24,943 riders with bests and a finish; training: 1,976 races,
17,299 riders, the same picture). Δ against `cp2`, 95 % CI by race:

| Duration | `cp2` RMSE / rho | `curve` Δ | `morton` Δ | `ompd` Δ | `loglin` Δ | `mcp` Δ | **`pk` Δ** | `pk` rho |
|---|---|---|---|---|---|---|---|---|
| 15 s | 0.1684 / 0.608 | +0.0010 | −0.0136 * | −0.0121 * | (= curve) | −0.0142 * | **−0.0173 [−0.0181, −0.0165]** | 0.644 |
| 30 s | 0.1360 / 0.630 | +0.0070 * | −0.0103 * | −0.0083 * | (= curve) | −0.0118 * | **−0.0152 [−0.0159, −0.0146]** | 0.672 |
| 40 s | 0.1187 / 0.653 | +0.0039 | −0.0072 * | −0.0051 * | (= curve) | −0.0090 * | **−0.0130 [−0.0135, −0.0125]** | 0.695 |
| 60 s | 0.0954 / 0.700 | +0.0028 * | −0.0017 * | +0.0001 | (= curve) | −0.0036 * | **−0.0086 [−0.0089, −0.0082]** | 0.731 |
| 2 min | 0.0682 / 0.774 | +0.0009 * | +0.0026 * | +0.0017 * | (= curve) | +0.0023 * | **−0.0029 [−0.0031, −0.0028]** | 0.786 |
| 5 min | 0.0537 / 0.834 | +0.0025 * | −0.0004 * | −0.0015 * | (= curve) | +0.0018 * | −0.0003 * | 0.836 |
| 20 min | 0.0538 / 0.836 | +0.0002 * | +0.0010 * | +0.0009 * | +0.0002 * | −0.0002 * | ±0 | 0.836 |
| 40 min (4,813) | 0.0596 / 0.794 | −0.0001 | +0.0020 * | +0.0011 * | +0.0015 * | −0.0002 * | ±0 | 0.794 |

- **The short end is where the models differ.** A 3-parameter curve sets the riders' 15–60 s
  efforts against each other 7–13 % better than CP + W′/t, and far better than the raw bests
  (`curve`), which are noisy point by point. With CP and W′ as they are, the best fit is Pmax alone
  (`pk`), better than refitting W′ (`mcp`) or all three (`morton`, `ompd`). The 1-min cap on W′ is
  right, and the third parameter only has to bend the short end. The same order holds on the training races,
  where the choice was made (sum of Δ over the seven durations: `pk` −0.043, `mcp` −0.016, `morton`
  −0.012, `ompd` −0.010, `curve` +0.036).
- **The long end: nothing beats CP.** At 20 and 40 min no slope (OmPD's A, Pinot & Grappé's index
  from 30 and 60 min bests) sets the riders better. The 30/60 min bests are race averages, as
  submaximal as the target. A long-end term changes the level, which the race's own pace decides,
  not the order. **No hybrid with a log-linear long end:** the data doesn't support one.
- Levels from full (held, median): CP + W′/t gives 2.13 × CP for 40 s; `mcp` 2.04; `pk` 1.84. The
  in-race 40 s best is 1.59 × CP (p90 1.96). The model is the ceiling, not what is ridden.

### In the engine (model/pd.ts, rider.ts, engine.ts)

- `rider.ts`: with `pd`, Pmax is fitted on the bests (5 s–20 min, 3+ points, one of 30 s or
  under; golden section on ln(Pmax − CP)) with CP and W′ as fitted. It is scaled with them (× 1.065:
  the whole curve scales) and by form on the day. Riders without such a curve get Pmax through their
  5 s best: P(5 s) = p5.
- `engine.ts`: `capacity` is min(p5, CP + (Pmax − CP) × W′ left / W′) in place of min(p5, CP + W′
  left). W′ still drains by P − CP and comes back as before, so the live start's W′ from real power,
  the drop model's W′ share and the climb debt keep their meaning.
- What a rider holds for t seconds on the W′ left (`holdPower`): CP + W′ left / (t + k), k = W′/(Pmax −
  CP), in place of CP + W′ left / t. It is used by flat-out plan moves and lead-outs (racing.ts), the hard test's
  pacing (hardtest.ts) and the planner's flat-out power (plan.ts).
- A first design drained W′ at W′/t(P) (OmPD-style, power-dependent). With it a 1 s spike at the
  5 s best costs a fifth of W′, and real 1 Hz power would empty riders at every live start. Morton's
  balance gives the same curve from full and keeps Skiba's drain, so it was used instead.

### Screening: the sim alone from the start, 2,785 held races (200 runs, riders shuffled, ZwiftPower bests)

| | Brier | Δ [95 % CI] | Rank corr | Δ [95 % CI] | Team right |
|---|---|---|---|---|---|
| c952e71 (W3) | 0.1709 | | 0.4919 | | 73.2 % |
| `mcp` | 0.1700 | **−0.0010 [−0.0019, −0.0001]** | 0.4970 | **+0.0051 [+0.0023, +0.0079]** | 73.0 % |
| `pk` | 0.1700 | **−0.0010 [−0.0018, −0.0001]** | 0.4954 | **+0.0035 [+0.0014, +0.0057]** | 73.4 % |

### The deciding gate: the full harness on the 2,785 held races

Six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests, paired against a fresh
run at c952e71. That run reproduces TASK-45's Da run exactly (0.1188).

| Checkpoint | c952e71 | `mcp` | Δ | `pk` | Δ [95 % CI] |
|---|---|---|---|---|---|
| start | 0.1695 | 0.1685 | −0.0010 * | 0.1686 | **−0.0009 [−0.0016, −0.0002]** |
| 25 % | 0.1477 | 0.1471 | −0.0005 | 0.1470 | **−0.0007 [−0.0014, −0.0000]** |
| 50 % | 0.1259 | 0.1259 | −0.0000 | 0.1259 | −0.0000 [−0.0006, +0.0006] |
| 75 % | 0.0998 | 0.1002 | +0.0004 | 0.1001 | +0.0004 [−0.0001, +0.0008] |
| 90 % | 0.0861 | 0.0863 | +0.0002 | 0.0863 | +0.0001 [−0.0002, +0.0004] |
| 1.5 km | 0.0841 | 0.0840 | −0.0001 | 0.0841 | +0.0000 [−0.0003, +0.0003] |
| **mean** | **0.1188** | 0.1187 | −0.0002 [−0.0005, +0.0002] | **0.1187** | **−0.0002 [−0.0005, +0.0001]** |

| Type | n | c952e71 | `mcp` Δ | `pk` | `pk` Δ [95 % CI] |
|---|---|---|---|---|---|
| hilly | 803 | 0.1094 | +0.0002 | 0.1091 | −0.0002 [−0.0007, +0.0002] |
| rolling | 737 | 0.1193 | −0.0003 | 0.1195 | +0.0003 [−0.0003, +0.0009] |
| flat | 690 | 0.1260 | −0.0001 | 0.1259 | −0.0001 [−0.0009, +0.0007] |
| crit | 473 | 0.1327 | −0.0008 | 0.1318 | **−0.0009 [−0.0017, −0.0002]** |
| mountain | 82 | 0.0676 | +0.0004 | 0.0675 | −0.0001 [−0.0006, +0.0004] |
| flat finish | 2,516 | 0.1194 | −0.0002 | 0.1192 | −0.0002 [−0.0006, +0.0001] |
| uphill finish | 269 | 0.1137 | +0.0001 | 0.1140 | +0.0003 [−0.0006, +0.0012] |

By type and finish (`pk`): crit / flat −0.0010 *, mountain / uphill −0.0010 * (n 9, better), hilly /
uphill +0.0004 (n.s.), rolling / flat +0.0003 (n.s.); none significantly worse. (`mcp`: mountain /
uphill +0.0045 *, worse.) As with T1 and D, the gain is early (start to 25 %) and the late
checkpoints are a hair worse (75 %: +0.0004, n.s.). The live starts already carry each rider's W′ from real
power.

**courseBench** (the 1,081 current-epoch races among them): 0.1172 → `pk` 0.1173 (+0.0001
[−0.0003, +0.0005]): hilly +0.0004, rolling +0.0008, flat −0.0006, crit −0.0003, mountain −0.0002, uphill
finishes +0.0008, none significantly. Innsbruckring −0.0002. `mcp`: 0.1174, **mountain +0.0014
[+0.0000, +0.0028] \***, mountain / uphill +0.0035 *. **The 307-race bench** (a check against the
HUD): 0.1211 → `pk` 0.1211 (+0.0000 [−0.0007, +0.0008]); `mcp` 0.1212.

### The plan yardstick (TASK-38's rows, held, 2,000 decisive climbs, 100 runs)

| | c952e71 | `mcp` | `pk` (landed) | real |
|---|---|---|---|---|
| sim's own I, < 1 min / 1–3 min / 3 min+ / finale | 1.142 / 1.101 / 1.025 / 1.089 | 1.139 / 1.115 / 1.037 / 1.102 | 1.139 / 1.100 / 1.024 / 1.084 | 1.422 / 1.163 / 1.020 / 1.081 |
| dropped, sim's own, same classes | 0.048 / 0.186 / 0.318 / 0.248 | 0.052 / 0.195 / 0.305 / 0.240 | **0.053 / 0.197 / 0.327 / 0.251** | 0.069 / 0.207 / 0.332 / 0.307 |
| calibration slope, all / < 1 / 1–3 / 3+ / finale | 0.58 / 0.75 / 0.43 / 0.52 / 0.87 | 0.61 / 1.57 / 0.28 / 0.39 / 0.89 | **0.70 / 0.97 / 0.57 / 0.80** / 0.52 | 1 |
| place lever +0.1, 3 min+ / finale (real v the sim at ctx −0.082 / −0.026) | −0.046 / +0.001 | −0.002 / +0.010 | −0.041 / +0.002 | |
| selection lever 3 min+, +0.1 / at real I (real +0.077) | +0.011 / +0.023 | +0.005 / +0.016 | +0.009 / +0.019 | |
| finale front group's order, ctx / own | 0.395 / 0.403 | 0.393 / 0.401 | 0.392 / 0.404 | |

Paired slope differences (`pk` − c952e71): all +0.12 [−0.12, +0.40], under 1 min +0.23, 1–3 min
+0.13, 3 min+ +0.27 [−0.10, +0.73], finale −0.35 [−0.69, +0.02]: none significant. `mcp` raises W′ by
half (median 12.0 → 18.3 kJ), so weak riders on long climbs keep W′ out of debt at + 0.1 × CP. The
long-climb levers TASK-42 had turned shrink again (place −0.046 → −0.002, selection +0.011 → +0.005),
the finale's place lever turns back to the wrong sign (+0.010), and the slope under 1 min overshoots (1.57).
`pk` keeps W′ and leaves them as they were. The climbs' intensity doesn't move: the model sets the
ceiling, the pace table how hard a group rides, and the short climbs are still ridden at 1.14 × CP
(real 1.42).

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers)

400 runs from the start, W3 with vELO runs, riders shuffled, ZwiftPower bests. Columns: real place, side,
CP W/kg, what the rider holds for 40 s from full in W/kg (CP + W′/40 → `pk`), the sim's rank
(c952e71 / `mcp` / `pk`):

| Real | Side | CP | 40 s from full | Sim rank |
|---|---|---|---|---|
| 1 | home | 3.03 | 7.63 → 6.52 | 10 / 10 / 10 |
| 2 | home | 3.35 | 7.09 → 6.06 | 7 / 7 / 7 |
| 3 | away | 3.62 | 7.96 → 6.68 | 3 / 3 / 3 |
| 4 | away | 3.33 | 6.14 → 5.64 | 4 / 4 / 4 |
| 5 | away | 3.53 | 7.17 → 6.10 | 5 / 5 / 5 |
| 6 | home | 2.92 | 6.00 → 5.30 | 9 / 9 / 9 |
| 7 | home | 3.08 | 6.01 → 5.21 | 6 / 6 / 6 |
| 8 | away | 3.49 | 6.93 → 6.00 | 2 / 2 / 2 |
| 9 | home | 3.20 | 7.55 → 6.23 | 8 / 8 / 8 |
| 10 | away | 3.67 | 5.58 → 5.25 | 1 / 1 / 1 |

Home win 10.75 % → 12.25 % (`pk`; `mcp` 13.25 %); home won 30:25. Rank correlation with the real
order −0.42 in all three. The model puts the winner second of ten for 40 s (as the 90-day 40 s best
did, TASK-45), but the sim's ranks don't move: as TASK-45 found, this race's miss is the
sim splitting a field that stayed together to the last climb, not the riders' short power.

### What it means, and next

- **The shape of the short end is now in the engine**, for every effort, not only the finale's
  order (TASK-45's D) or the drop chance (`bestFor`). It helps the forecast from the start and at
  25 %, where the sim alone decides most. Late, the live starts' real W′ already carries it.
- **No long-end model:** the data can't tell one, since the bests at 30 and 60 min are race averages. A test
  would need all-out long efforts (time trials, climbs ridden alone), not in-race bests.
- The short climbs' pace (1.14 × CP against 1.42) is still the pace table's. With a ceiling that
  falls with W′, TASK-45's A (short climbs at L1's intensity) may now cost less on rolling courses;
  that is the next thing worth re-screening. And the split before the finale (TASK-45's next) remains.

Scratch (none in git): `t47/` (`pdx.mjs` + `pdfit.py` the bests and in-race efforts and the model
table, `rep-all-*.txt`; `screen.py` / `bigscore.py` and `big/` the gate; `cbsub/`; `ys-*.txt` the
yardstick; `inno-*.json`; `pd-mcp.ts` / `rider-mcp.ts` the `mcp` build). The scratch worktree is removed.

## TASK-48: the win chance's calibration per checkpoint: a temperature by race share (10 Nov): landed

**Outcome.** The shipped win chance (W3, its vELO runs mixed in) is a little too timid from the start
to halfway and right from 75 % on. TASK-41's slope of 1.22 at the start was the current epoch's held
races; on 3,200 training races of every epoch it is 1.08 (c952e71), and **1.03 after TASK-47**, whose
power-duration model already sharpened the start. A temperature on the counted chance, p → σ(k · logit p)
with k by the leader's share (1.05 at the start, 1.11 at 25 %, 1.10 at 50 %, 1 from 75 %), fitted on
the training races, makes the 2,785 held races' mean Brier 0.1187 → 0.1185 (−0.0001 [−0.0003, +0.0000];
start and 25 % better), no course type worse; courseBench 0.1173 → 0.1170 *; the 307 bench 0.1211 →
0.1208. It **landed**, in the chance as shown: the replay's curve and moves, the planner, the search
and the harness. Refitting the vELO weight with it adds nothing.

### Data and method

- **Training races:** 3,200 crawled races drawn at random (seed 48) from those not among the 2,785 held
  (md5 mod 5 == 0, also excluded when not on that list) nor in the 307 bench's held list, all epochs,
  every one with courseBench's course table. The full harness on them (six checkpoints, 300 + 200 runs,
  riders shuffled, ZwiftPower bests), first on c952e71, then on 739281d (TASK-47) once it landed.
- **Calibration:** per checkpoint, the logistic regression of the outcome on logit p (p clipped to
  0.005; a draw counts half each way): slope 1 and intercept 0 are calibrated, a slope above 1 too timid.
- **The rescale:** p → σ(a(s) + k(s) · logit p), k and a piecewise linear in the leader's share s
  (as racing.ts reads it for the vELO weight; the checkpoints sit at 0, 0.25, 0.5, 0.75, 0.9 and
  1 − 1.5 km / length). Its form was chosen by 5-fold CV on the training races alone (mean Brier):

| Form (c952e71's training runs) | CV Brier − shipped |
|---|---|
| k only, knots 0 / .25 / .5 / .75 / .9 / 1 | −0.0001 [−0.0003, +0.0001] |
| k only, knots 0 / .25 / .5 / .75 / 1 | −0.0001 |
| **k only, 1 from 75 % on** | **−0.0002 [−0.0004, +0.0001]** (lowest) |
| k only, 1 from 50 % on | −0.0001 |
| k + intercept a(s) | −0.0000 (the intercept doesn't carry over between epochs, below) |
| log loss instead of Brier | the same or worse |

- **The vELO weight with it** (c952e71): the harness on the training races with the weight at 0 (the
  sim alone) and at 1 (every run in vELO's order) gives the chance for any weight as their mixture.
  Refitting the weight alone: −0.0000 in CV (0.61 / 0.36 / 0.20 → 0.45 / 0.21 / 0.12); weight and k
  together: −0.0002, the same as k alone (0.11993 against 0.11992). The blend stays, the temperature
  goes on top of it. On the training races the vELO runs barely help at all (sim alone 0.12028, with
  them 0.12021), but their weight isn't where the timid start comes from.

### The fit, before and after TASK-47

| Engine | k at 0 / 25 % / 50 % (bootstrap 95 %) | Held 2,785, mean Brier | start | 25 % |
|---|---|---|---|---|
| c952e71 | 1.10 [1.03, 1.22] / 1.16 [1.08, 1.28] / 1.13 [1.04, 1.25] | 0.1188 → 0.1186, −0.0003 [−0.0005, −0.0000] * | −0.0006 * | −0.0007 * |
| **739281d (TASK-47)** | **1.05 / 1.11 / 1.10** (refitted) | **0.1187 → 0.1185, −0.0001 [−0.0003, +0.0000]** | −0.0002 * | −0.0004 |
| 739281d with c952e71's k | 1.10 / 1.16 / 1.13 | 0.1187 → 0.1185, −0.0002 [−0.0004, +0.0001] | −0.0004 | −0.0004 |

TASK-47 took about half of the start's timidity away; the refit k is lower and the gain smaller. The
third row is for comparison only: the shipped values are the 739281d refit, chosen on training races.

### Calibration per checkpoint (739281d), slope / intercept, before → after

| Checkpoint | Training 3,200 (in-sample) | Held 2,785 | courseBench 1,081 | Sharpness, held (mean \|p − ½\|) |
|---|---|---|---|---|
| start | 1.03 / −0.026 → 0.99 | 1.09 / +0.016 → 1.04 | 1.16 / +0.134 → 1.11 | 0.217 → 0.224 |
| 25 % | 1.05 / +0.014 → 0.95 | 1.11 / +0.032 → 1.00 | 1.25 / +0.135 → 1.13 | 0.252 → 0.266 |
| 50 % | 1.00 / +0.014 → 0.92 | 1.03 / +0.048 → 0.95 | 1.18 / +0.119 → 1.08 | 0.294 → 0.306 |
| 75 % | 0.89 / +0.051 | 0.94 / +0.076 | 1.06 / +0.165 | 0.347 |
| 90 % | 0.82 / +0.053 | 0.84 / +0.064 | 0.95 / +0.171 | 0.381 |
| 1.5 km | 0.82 / +0.038 | 0.81 / +0.047 | 0.91 / +0.128 | 0.391 |

(The intercept doesn't change: no a(s).) The same on c952e71: training 1.08 / 1.08 / 1.02 / 0.90 / 0.83
/ 0.82, held 1.15 / 1.14 / 1.05 / 0.95 / 0.84 / 0.81, courseBench 1.20 / 1.30 / 1.20 / 1.07 / 0.96 / 0.91.

- **The late slopes under 1 aren't a temperature's to fix.** They come from the tails: chances of 0 or
  1 from 200 runs that are sometimes wrong. The Brier-best k late is 0.95–1.0 and CV keeps it at 1.
- **The intercept is the epoch's.** Training races by epoch, intercept at the start / 50 % / 90 %:
  before June 2025 −0.08 / −0.02 / +0.00, June–Nov 2025 −0.08 / −0.04 / +0.06, since Dec 2025
  +0.05 / +0.06 / +0.10 (held since Dec 2025: +0.13 / +0.11 / +0.18). In the current epoch the home team
  wins more than the sim says, before that less. Over all epochs an intercept doesn't pay (CV).
- **TASK-41's 1.22 was partly the sample:** the current-epoch training races give 1.07 at the start
  (c952e71), the current-epoch held races 1.20.

### The gate: the 2,785 held races (739281d, one run: the chance as counted and as shown)

| Checkpoint | as counted | as shown | Δ [95 % CI] |
|---|---|---|---|
| start | 0.1686 | 0.1684 | −0.0002 [−0.0005, −0.0000] * |
| 25 % | 0.1470 | 0.1466 | −0.0004 [−0.0008, +0.0001] |
| 50 % | 0.1259 | 0.1257 | −0.0002 [−0.0005, +0.0002] |
| 75 % / 90 % / 1.5 km | 0.1001 / 0.0863 / 0.0841 | the same | 0 |
| **mean** | **0.1187** | **0.1185** | **−0.0001 [−0.0003, +0.0000]** |

| Type | n | as counted | as shown | Δ [95 % CI] |
|---|---|---|---|---|
| hilly | 803 | 0.1091 | 0.1089 | −0.0002 [−0.0005, +0.0001] |
| rolling | 737 | 0.1195 | 0.1194 | −0.0002 [−0.0005, +0.0001] |
| flat | 690 | 0.1259 | 0.1259 | −0.0000 [−0.0003, +0.0003] |
| crit | 473 | 0.1318 | 0.1318 | +0.0000 [−0.0004, +0.0004] |
| mountain | 82 | 0.0675 | 0.0667 | −0.0009 [−0.0015, −0.0001] * |
| flat finish | 2,516 | 0.1192 | 0.1190 | −0.0001 [−0.0003, +0.0000] |
| uphill finish | 269 | 0.1140 | 0.1137 | −0.0003 [−0.0007, +0.0002] |

By type and finish nothing is worse (crit / flat +0.0001 n.s.; crit / uphill, mountain / uphill better *).
**courseBench** (the 1,081 among them): 0.1173 → 0.1170 (−0.0003 [−0.0005, −0.0000] *); hilly −0.0004,
rolling −0.0001, flat −0.0002, crit −0.0002, mountain −0.0009; hilly / flat and rolling / uphill better *.
**The 307 bench:** 0.1211 → 0.1208 (−0.0003 [−0.0008, +0.0002]; start −0.0007 *). On c952e71 the same
form (k 1.10 / 1.16 / 1.13) gave −0.0003 * on the 2,785, courseBench −0.0005 *, the 307 −0.0006.

### What landed

- `options.ts`: `winScale` ([share, k] points) and W3's `W3_WIN_SCALE`; `winChance(c, share)` takes
  the runs won / drawn / lost to the shown chance (draws kept, the same for either side; 0 and 1 stay),
  `winShown(p)` for a win share alone. Other option sets (W3_Q5 and older, W1) have none: as counted.
- Where the chance is shown: `live.ts` `chanceOf(…, share)` with `jobShare` (the start's leader,
  `racing.ts` `shareOf`, the share the vELO weight reads), so the replay's curve and each move's
  before / after; `baseline.ts` and `plan.ts` (the planner, at the start; the verdict still reads the
  paired runs as counted); the search's levels (`Search.tsx`, its gains as counted);
  `sim-yardstick.ts` (pWin as shown, `raw` and `share` too). Unit test in `test/plan-live.test.ts`.
- The paired worth of a move (`pairedOf`) stays as counted.

### Next

- **The current epoch's home side**: since Dec 2025 the home team beats the sim's chance by an intercept
  of about +0.1 on training and held races alike. An intercept by date doesn't belong in a forecast,
  but its cause might (home picks the route: a route-fit feature by side).
- The late tails (chances of 0 / 1 that are wrong): more live runs, or a floor fitted on training races.

Scratch (none in git): `t48/` (`lib.py`, `fitcal.py` the calibration and CV, `joint.py` the vELO weight
with it, `epoch.py`, `retrans.py` the shown chance from `raw`, `bigscore.py`; `big/tr-*` training runs
(head, v0, v1, pd), `ho-*` / `hp-*` the 2,785, `b307-*` / `b3-*` the 307; `cbd*/` courseBench). The
scratch worktree is removed.

## TASK-49: the front block in the last km: the sim's moves split their group, real ones don't (10 Nov): landed

**Outcome.** Across the 2,785 held races the sim's front block 1 km out is real in size (3.14 riders
against 3.22) but made the wrong way. The sim loses riders from the front block at 1.8 × the real rate
(6.4 against 3.6 per rider-hour), 2.5 × on the flats of the first half, and 89 % of those losses come
in a move. A real move's group is still together 30 s on in 79 % of moves; in the sim it is together in
46 %. The cause is R3's fight for a move's wheel. A rider letting a move go holds at most their own
pace × (1 + fight), and the pace on the flat is 12 % lower since TASK-37, so they let it go within
seconds. Every sim move also lasts the same 34 s at 1.36 × CP, where real moves spread from 9 to
83 s. The fix (fitted on training races' moves) draws each move's length and power from the real
spread, and a rider letting a move go holds its wheel up to 4 × their own pace at first (R3: 2 ×),
fading as before. The yardstick improves on membership:
per-rider Brier 0.2018 → 0.1968 (all rider-races), AUC within a race 0.782 → 0.796, the real winner in the sim's block
0.47 → 0.54. Losses from the block per rider-hour are now 3.3 (real 3.6), and on early flats exactly
real. The block is a little too big now (3.49 against 3.22). On the 2,785 held races the win chance ties
(0.1185 → 0.1185, −0.0000 [−0.0006, +0.0006]), crits better (−0.0026 \*), no type worse; courseBench
ties, the 307 bench 0.1208 → 0.1201. So it **landed**. The Innsbruckring race is not
fixed: its winner is still in the block 1 km out in only 8 % of runs.

### The yardstick: the front block at every climb and 1 km out (`ys49.ts`, `an.py`)

The front block is the riders within 2 s of the leader's group, chained, as they cross a point: every
listed climb's foot and top (laps unrolled), 10 / 25 / 50 / 75 % of the race, and 1 km out. The real
side comes from the streams. The sim side is the sim alone from the start, 60 runs per race, riders
shuffled, ZwiftPower bests. Sizes count only riders with a real stream, on both sides. Per rider, the
sim's P(in the front block) is scored against the real 0/1. 2,785 held races, the code before
(739281d, the same sim as today's head; TASK-48 only changes how the chance is shown) and the new
moves:

| 1 km out | n | real | before | new | P(real winner in the block), before → new | per-rider Brier, before → new |
|---|---|---|---|---|---|---|
| all | 2,781 | 3.22 | 3.14 (−0.08) | 3.49 (+0.27) | 0.471 → 0.536 | 0.2022 → 0.1973 * |
| hilly | 802 | 2.71 | 2.85 | 2.97 | 0.467 → 0.497 | 0.1792 → 0.1769 * |
| rolling | 736 | 3.22 | 3.09 | 3.38 | 0.469 → 0.523 | 0.2026 → 0.1990 * |
| flat | 688 | 3.77 | 3.44 * | 4.04 | 0.471 → 0.574 | 0.2283 → 0.2191 * |
| crit | 473 | 3.56 | 3.51 | 4.04 | 0.496 → 0.594 | 0.2174 → 0.2115 * |
| mountain | 82 | 1.52 | 1.73 | 1.71 | 0.380 → 0.381 | 0.1176 → 0.1160 * |
| uphill finish | 269 | 3.38 | 3.03 * | 3.17 | 0.483 → 0.514 | 0.2038 → 0.2004 |
| no listed climb | 366 | 3.91 | 3.37 * | 4.16 | 0.450 → 0.579 | 0.2335 → 0.2208 * |
| last climb in the last 1.5 km | 1,098 | 3.12 | 3.13 | 3.39 | 0.478 → 0.532 | 0.1978 → 0.1948 * |
| Innsbruckring | 91 | 2.70 | 2.94 | 3.02 | 0.470 → 0.490 | 0.1851 → 0.1841 |

(* in the size columns: the sim's size differs from the real one, 95 % CI by race; in the Brier column:
the paired difference.) The real winner is in the real block 1 km out in 96 % of races. Calibration of
P(in the block), all 25,287 rider-races: mean p 0.345 → 0.384 (real 0.354), log loss 0.587 → 0.574;
within a race the sim's P ranks who is in the block better (AUC 0.782 → 0.796). By route the sizes are
real within noise on most routes before and after; the sim's blocks were too small on flat routes
(Seaside Sprint 3.49 against 4.38, Croissant 3.06 against 3.90) and are now real (4.14, 4.10).

The block's share of the riders crossing at each climb's top, by race share: real 0.78 / 0.62 / 0.48 /
0.37 / 0.30 (< 25 %, 25–50, 50–75, 75–90, 90 %+); before 0.72 / 0.53 / 0.41 / 0.35 / 0.32 (too small
by 6–9 points up to 75 %, *), new 0.79 / 0.56 / 0.43 / 0.37 / 0.35.

Rider-segments between two marks, in the block → out of it (and out → in), real / before / new:

| Segment | in → out | out → in |
|---|---|---|
| flat to a climb's foot, first half | 0.090 / 0.158 / 0.108 | 0.164 / 0.139 / 0.087 |
| flat to a % mark, first half | 0.128 / 0.208 / 0.147 | 0.209 / 0.175 / 0.115 |
| flat to a % mark, 50–90 % | 0.171 / 0.206 / 0.177 | 0.120 / 0.074 / 0.064 |
| a climb, foot to top, first half | 0.148 / 0.130 / 0.124 | 0.140 / 0.136 / 0.075 |
| a climb, foot to top, 50–90 % | 0.146 / 0.102 / 0.101 | 0.044 / 0.049 / 0.031 |
| a climb, foot to top, 90 %+ | 0.179 / 0.084 / 0.079 | 0.021 / 0.033 / 0.021 |
| the last mark to 1 km out | 0.162 / 0.105 / 0.078 | 0.036 / 0.036 / 0.033 |

Back in the block at the next mark, by the gap behind it (real / before / new): under 5 s 0.42 / 0.58 /
0.43, 5–15 s 0.15 / 0.15 / 0.16, 15–30 s 0.020 / 0.010 / 0.023 after a % mark; after a climb's top 0.46 /
0.48 / 0.37, 0.13 / 0.085 / 0.085.

So before, the sim split too often on the flats early in the race and too rarely on the climbs late in
it. Its block 1 km out was the right size by chance: the early splits made up for the late selection it
lacked. New, the early flats are close to real, and the climbs late in the race still select too little.

### The mechanism: moves split their group

**Ablations of the sim** (the yardstick, held races):
- **No moves:** the block 1 km out is 7.2 riders (real 3.2) and splits on flats vanish (in → out
  0.001). The sim's flats split only through moves. Even on climbs, two thirds of its splits are moves
  (foot to top 0.130 → 0.055 without them, real 0.148).
- **Regroup reach 5 → 15 s:** the block becomes 5.7 riders. Comebacks from 5–15 s rise to 0.34, against
  0.15 real; before, they were real already (0.15). **Regrouping is not the miss.**
- **The drops by required power** carry a third of the climbs' splits. Off on Innsbruckring, they barely
  change the early block (top of lap 1 7.6 against 7.0).

**Where riders lose the front block** (`loss.ts`, `loan.py`). The block is taken every second, as
above, at the leader's speed. A loss is a rider who was in it for the 20 s before and is out of it for
the 20 s after. Exposure and losses come by terrain (a listed climb; other uphill of 2 %+ over ±100 m;
flat; descent) and phase. 578 of 700 training races with every rider's stream; the sim 5 runs each.
Losses per rider-hour in the block:

| Terrain | Phase | real | before | of them in a move | new |
|---|---|---|---|---|---|
| listed climb | < 50 % | 6.5 | 7.2 | 66 % | 6.1 |
| listed climb | 50–90 % | 6.7 | 5.2 | 54 % | 4.5 |
| listed climb | 90 %–1 km | 6.6 | 4.3 | 62 % | 3.7 |
| other uphill | < 50 % | 5.0 | 5.8 | 92 % | 4.2 |
| flat | < 50 % | 3.1 | 7.7 | 95 % | 3.1 |
| flat | 50–90 % | 2.8 | 4.8 | 95 % | 2.3 |
| flat | 90 %–1 km | 3.0 | 3.1 | 96 % | 1.6 |
| descent | < 50 % | 2.9 | 6.7 | 87 % | 3.5 |
| descent | 50–90 % | 2.2 | 4.5 | 90 % | 2.4 |
| all | | 3.6 | 6.4 | 89 % | 3.3 |

(Flats are 70 % of the time in the block.)

**What a move does to its group** (`moves.ts`, `mvan.py`, the same 700 training races). Real moves are
the analysis's attacks and counters from a group of 3+ before 90 % of the race (8.9 per race). Sim
moves are its own (natural) moves from a group of 3+ (7.9 per run). At +30 / +60 / +120 / +300 s the
launch group's riders still racing are clustered by 2 s:

| | real | before | new |
|---|---|---|---|
| the whole group in one cluster | 0.79 / 0.68 / 0.62 / 0.47 | 0.46 / 0.36 / 0.51 / 0.40 | 0.81 / 0.62 / 0.52 / 0.40 |
| share of the others with the attacker | 0.86 / 0.80 / 0.78 / 0.71 | 0.60 / 0.53 / 0.69 / 0.65 | 0.94 / 0.82 / 0.74 / 0.68 |
| the attacker clear of every opponent of the group | 0.11 / 0.14 / 0.12 / 0.12 | 0.18 / 0.20 / 0.11 / 0.11 | 0.02 / 0.08 / 0.11 / 0.10 |

Real groups stay together through a move; real moves are about as often clear early as late, and real
groups split no differently on the flats of the first half and the second. In the sim, a move breaks its
group within 30 s more often than not, and the regroup then closes some of it (0.36 → 0.51 from +60 to
+120 s). **The mechanism is R3's fight for a move's wheel on TASK-37's pace.** A rider who lets a move
go (64 %: TYPICAL follow 0.36) holds up to their own pace × (1 + e^(−t/30)). R1 and R2 fitted that on
W1's pace table. TASK-37 lowered the flat pace by 12 % and with it this hold, and TASK-37's own notes
saw the side effect ("the rivals now let it go at once"). Weaker riders, whose own pace is lower against
the attacker's watts, drop first, then the rest, in pieces. Moves also all last the same: TYPICAL's
median, 34 s at 1.36 × CP, for every move. Real moves spread widely (34,426 on the training races'
digests: median 27 s, p10 9 s, p90 83 s; sd of ln(length) 0.84, of ln(power) 0.148, correlation −0.40),
so in real races a few long, strong moves get clear while most are absorbed whole.

### The fix, and what was tried

`attackSpread` (each natural move's length and power drawn around the rider's medians with the real
spread above; the medians stay the rider's) and R4 (`letGo` 3, otherwise R3). letGo was fitted on the
700 training races' moves: the RMSE over the twelve numbers of the table above (three measures × four
times), real against sim, for letGo 1, 1.25, 1.5, 2, 2.5, 3, 4. Without the spread letGo 1.5 fits best;
with it, 3. Each candidate then went through the yardstick and the harness (held races; the harness on
739281d, against a fresh base run there that reproduces TASK-47's `pk` exactly):

| Variant | Move fit (RMSE, training) | Losses / rider-hour (real 3.61) | Block 1 km out (real 3.22) | Per-rider Brier | AUC | 2,785 mean Brier Δ [95 % CI] | A type significantly worse |
|---|---|---|---|---|---|---|---|
| before (R3) | 0.180 | 6.43 | 3.14 | 0.2018 | 0.782 | (0.1187) | |
| letGo 1.5 | 0.057 | 3.66 | 4.32 | 0.2140 | 0.799 | −0.0004 [−0.0008, +0.0001] | none |
| letGo 1.5, drop intercept 0 (B0_SHIFT was −0.3 for the sim's moves) | | 3.70 | 4.19 | 0.2113 | 0.798 | −0.0001 [−0.0005, +0.0004] | mountain +0.0015 * |
| spread, letGo 2 | 0.069 | 4.13 | 3.25 | 0.1967 | 0.794 | −0.0001 [−0.0005, +0.0004] | none (crit −0.0023 *) |
| **spread, letGo 3** | **0.056** | **3.28** | **3.49** | **0.1968** | **0.796** | −0.0002 [−0.0008, +0.0004] | none (crit −0.0028 *) |
| TYPICAL refitted on the training digests (rate 0.067 / km, follow 0.26, 27 s, 1.39 × CP), letGo 1 / 1.25 / 1.5 / 2 | 0.153 / 0.093 / 0.084 / 0.090 | | | | | | |
| regroup reach 15 s (a diagnostic) | | | 5.73 | 0.2840 | 0.786 | | |

- **letGo 1.5 alone** fits the moves and the loss rate as well as the spread does, and it scores best
  on the harness. But it keeps the field together too well late in the race: its block is a rider too
  big, its per-rider Brier worse than before, and its attackers never get clear (0.04–0.09 against
  0.11–0.14). So it fails the yardstick.
- **The drop intercept at the model's own value** (B0_SHIFT 0: the −0.3 was set because the sim's
  moves dropped riders on climbs too) adds few drops (climbs 50–90 % 4.9 → 5.3 per hour, real 6.7) and
  makes mountains worse. Removed.
- **TYPICAL refitted** on 23,030 training rider-races (TYPICAL is 8 races, 77 riders) is worse on the
  moves at every letGo: shorter moves (27 s) end before they can get clear. TYPICAL stays.
- With the spread, letGo 3 is the training fit; letGo 2 was run first and is nearer the real block
  size (3.25), but was picked on nothing held. Both tie on the harness.

### The deciding gate: the full harness on the 2,785 held races, on today's head

The code went onto c4cf610, which has TASK-48's temperature. Both runs are on that head: six
checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests. The base run reproduces
TASK-48's 0.1185.

| Checkpoint | before | new | Δ [95 % CI] |
|---|---|---|---|
| start | 0.1684 | 0.1675 | −0.0009 [−0.0021, +0.0005] |
| 25 % | 0.1466 | 0.1474 | +0.0009 [−0.0005, +0.0023] |
| 50 % | 0.1257 | 0.1261 | +0.0004 [−0.0007, +0.0016] |
| 75 % | 0.1001 | 0.0995 | −0.0006 [−0.0014, +0.0001] |
| 90 % | 0.0863 | 0.0863 | −0.0000 [−0.0004, +0.0004] |
| 1.5 km | 0.0841 | 0.0840 | −0.0001 [−0.0004, +0.0002] |
| **mean** | **0.1185** | **0.1185** | **−0.0000 [−0.0006, +0.0006]** |

| Type | n | before | new | Δ [95 % CI] |
|---|---|---|---|---|
| hilly | 803 | 0.1089 | 0.1094 | +0.0005 [−0.0003, +0.0013] |
| rolling | 737 | 0.1194 | 0.1196 | +0.0002 [−0.0008, +0.0012] |
| flat | 690 | 0.1259 | 0.1266 | +0.0007 [−0.0009, +0.0024] |
| crit | 473 | 0.1318 | 0.1292 | **−0.0026 [−0.0042, −0.0010] \*** |
| mountain | 82 | 0.0667 | 0.0672 | +0.0006 [−0.0004, +0.0016] |
| flat finish | 2,516 | 0.1190 | 0.1189 | −0.0001 [−0.0007, +0.0005] |
| uphill finish | 269 | 0.1137 | 0.1140 | +0.0003 [−0.0012, +0.0019] |

By type and finish: crit / flat −0.0026 * (better); hilly / uphill +0.0010 (n.s.), rolling / uphill
−0.0022 (n.s.), crit / uphill −0.0036 (n.s.); none is significantly worse. On 739281d, before TASK-48's
temperature, the same change scored −0.0002 [−0.0008, +0.0004]: start −0.0012, 25 % +0.0004, crit
−0.0028 *. The temperature was fitted on the old engine, and part of what it adds early (k 1.11 at
25 %) the new moves now give too. **courseBench** (the 1,081 current-epoch races among them): 0.1170 →
0.1170 (+0.0000 [−0.0008, +0.0009]): hilly +0.0005, rolling +0.0004, flat −0.0004, crit −0.0010,
mountain +0.0009, uphill finishes +0.0011, none significant; Croissant and Scotland Smash better *.
Innsbruckring +0.0001. **The 307-race bench** (a check against the HUD): 0.1208 → 0.1201 (−0.0007
[−0.0019, +0.0006]; start −0.0017, 25 % −0.0021).

### The plan yardstick (TASK-38's rows, held, 2,000 decisive climbs, 100 runs, today's head)

| | before | new | real |
|---|---|---|---|
| sim's own I, < 1 min / 1–3 min / 3 min+ / finale | 1.139 / 1.100 / 1.024 / 1.084 | 1.139 / 1.109 / 1.028 / 1.083 | 1.422 / 1.163 / 1.020 / 1.081 |
| dropped, sim's own, same classes | 0.053 / 0.197 / 0.327 / 0.251 | 0.047 / 0.195 / 0.338 / 0.256 | 0.069 / 0.207 / 0.332 / 0.307 |
| calibration slope, all / < 1 / 1–3 / 3+ / finale | 0.70 / 0.97 / 0.57 / 0.80 / 0.52 | 0.48 / 0.32 / 0.38 / 0.46 / 0.80 | 1 |
| place lever +0.1, 3 min+ / finale | −0.041 / +0.002 | −0.037 / −0.001 | |
| selection lever 3 min+, +0.1 / at real I (real +0.077) | +0.009 / +0.019 | +0.009 / +0.016 | |
| finale front group's order, ctx / own | 0.392 / 0.404 | 0.391 / 0.403 | |

Paired slope differences (before − new): all +0.23 [−0.06, +0.56], under 1 min +0.65 [−0.23, +1.60],
1–3 min +0.19, 3 min+ +0.33 [−0.23, +0.85], finale −0.27 [−0.70, +0.19]: none significant. The levers
and the selection are as before; the slopes, the yardstick's noisiest rows, lean lower (the finale's
higher).

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers)

400 runs from the start, W3 with vELO runs and TASK-48's temperature, riders shuffled, ZwiftPower
bests, today's head before → new. Real place, side, CP W/kg, the sim's expected place and rank:

| Real | Side | CP | Expected place | Rank |
|---|---|---|---|---|
| 1 | home | 3.03 | 7.54 → 7.75 | 10 → 10 |
| 2 | home | 3.35 | 6.00 → 5.88 | 7 → 7 |
| 3 | away | 3.62 | 4.49 → 4.42 | 3 → 3 |
| 4 | away | 3.33 | 4.60 → 4.43 | 4 → 4 |
| 5 | away | 3.53 | 4.71 → 4.64 | 5 → 5 |
| 6 | home | 2.92 | 7.52 → 7.58 | 9 → 9 |
| 7 | home | 3.08 | 5.49 → 5.63 | 6 → 6 |
| 8 | away | 3.49 | 4.28 → 4.26 | 2 → 2 |
| 9 | home | 3.20 | 6.11 → 6.22 | 8 → 8 |
| 10 | away | 3.67 | 4.25 → 4.18 | 1 → 1 |

Home win 9.1 % → 7.4 % (home won, 30:25). The sim alone (400 runs), the front block and the winner's
P(in it), before → new: the first Leg Snapper's foot 6.7 → 8.2 riders (real 10), the winner 0.62 →
0.76; its top 5.9 → 6.4 (real 10), 0.51 → 0.54; lap 2's foot 4.3 → 5.1 (real 8), 0.22 → 0.21; 1 km out
3.0 → 3.3 (real 8), **0.10 → 0.08**; the last top 1.4 → 1.5 (real 4), 0.03 → 0.02. The new moves
keep the field together over the first 5 km. But the winner, the third-weakest by CP, still loses it
between lap 1's top and lap 2's foot, and on each Leg Snapper (with moves off: 0.93 at lap 2's foot,
0.66 at its top, 0.64 1 km out). Across the 91 Innsbruckring races the sim's block 1 km out is real
(3.02 against 2.70). This race, a field together to the last climb, is the exception the sim doesn't
see: its weaker riders lose the wheel of a stronger attacker in the sim and not in the real race.

### What landed

`options.ts`: `attackSpread` (sd of ln(length), sd of ln(power), their correlation) and
`ATTACK_SPREAD` (0.84, 0.148, −0.40); R4 (R3 with `letGo` 3); W3 = W3_Q5 + R4 + ATTACK_SPREAD + the
rest as before. `racing.ts` `naturalAttack`: each natural move's length and power are the rider's
medians × exp(the drawn spread), from the run's state RNG. Older option sets (W3_Q5 and before) are
unchanged. The planner's own moves (plan.ts) are not drawn: they keep the power and length the plan
sets.

### What it means, and next

- **The sim's moves were its splitter, and they split the wrong riders at the wrong time.** Before, the
  field broke up in the first half on the flats through moves that real groups absorb. The block 1 km
  out was the right size only because of that. Now the field stays together through moves as real ones
  do, a few long moves get away, and who is in the block 1 km out is forecast better (Brier, AUC, the
  winner). On crits, where moves were the whole race, the win chance gains (−0.0026 *). Elsewhere it
  ties.
- **The late race selects too little now** (listed climbs from halfway on: 4.5 and 3.7 losses per
  rider-hour against 6.7 and 6.6; the last mark to 1 km out 0.078 against 0.162). The block 1 km out is
  0.3 rider too big. Setting the drop intercept back to the model's own value (−0.3 → 0) adds too few
  drops and costs on mountains. The miss is not in the drop model.
- **Next, in order:**
  1. **Followers draft the attacker.** The engine charges every member of a group the same air share,
     the attacker too, so following a move costs what attacking does. A weaker rider is then dropped
     by a stronger one's move, as the Innsbruckring winner is. With the attacker at the front's full
     drag and the followers in the draft, letGo could come down, and the weaker riders would hold the
     wheel as in real races. Gate: this ticket's move table and loss rates (training), then the
     yardstick and the 2,785.
  2. **Late-race selection:** where real riders lose the block after halfway (climbs and the run-in),
     against the sim's riders, by W′ and by how they rank on the climb's duration. Then a mechanism
     for it (the pace rising late, or fatigue), checked on the losses table.
  3. **TASK-48's temperature refitted on this engine** (training races): it was fitted on the old
     engine's early chances, and part of its early gain now comes from the moves.

Scratch (none in git): `t49/` (`ys/ys49.ts` + `an.py` the front-block yardstick, `ys/loss.ts` +
`loan.py` where riders lose the block, `ys/moves.ts` + `mvan.py` / `mvloss.py` what a move does and the
letGo fit, `ys/inno*.ts` Innsbruckring, `ys/out/` every run, `big/` the harness, `py/` the plan
yardstick, `cb.sh` / `run307.sh`). The diagnostic hooks (a move log for the scripts, a drop scale, the
drop intercept) lived in the scratch worktree only; it is removed.

## TASK-52: the home side's edge since Dec 2025 (10 Nov): there is none; no sim change

**Outcome.** TASK-48's intercept of about +0.1 since Dec 2025 is on the logit scale. In win share it is
about +1.3 points, not 10, and it was the held sample's luck. A third, independent sample of 1,200
current-epoch races, run the same way, has the opposite sign (−1.2 points, intercept −0.10). Over all
3,492 current-epoch races the home residual is +0.004 [−0.007, +0.015] in wins and −0.02 ± 0.17 in team
points at every checkpoint. There is no break at Dec 2025 to date: the best month split is Jan 2026,
and it is not significant (permutation p 0.28). Every candidate cause was measured on the replays. None
carries more than a fraction of a point, and those fractions don't add up to an edge. The one real
epoch difference is older: **before June 2025 the sim overrated the home side at the start** (−1.7
points *, −0.39 team points *). It is gone by halfway. No home term, intercept or route-fit feature is
warranted. The proposed ticket instead fixes what the analysis turned up: the start checkpoint races
riders who never started.

### Data and method

- The TASK-48 runs on 739281d, as counted (`raw`): 3,200 training and 2,785 held races. These were run again
  in a scratch copy of the harness that also writes each rider's mean place from every checkpoint and the
  real group at it. The chances reproduce TASK-48's exactly (max |Δp| 0). A third sample, 1,200 current-epoch races
  drawn at random (seed 52) from those in neither list, ran the same way. The setup was 300 + 200 runs,
  riders shuffled, ZwiftPower bests. TASK-49 landed after these runs; it is not in them.
- Home residual: real result (a draw counts half) − the sim's chance (win + ½ draw). Team points:
  real home − away margin − the sim's mean margin, with the ladder's points (11 − place). A rider
  out of the race at a checkpoint scores 0 in the sim.
- Per rider and side (`extract.ts`): DNS (no data), DNF, DQ, official points and team scores, the side's
  source (the replay's home / away list or the fallback), CP, W′, Pmax and weight as the sim has them, the age of
  the ladder and ZwiftPower data, races in 90 days, earlier races on the route, real best 15 s / 1 / 5 /
  20 min and average power in the race, and the bests in the 30 days after race day against the 90 before.
- Exploration was on training races; held and the third sample confirm. 95 % bootstrap CIs by race,
  * = excludes 0.

### The residual by epoch, sample and checkpoint (win share; team points below each row)

| Sample | Epoch | n | start | 25 % | 50 % | 75 % | 90 % | 1.5 km |
|---|---|---|---|---|---|---|---|---|
| all | before Jun 2025 | 2,511 | **−0.017 ***, pts **−0.39 *** | −0.008, −0.14 | −0.003, +0.04 | +0.002, +0.22 | −0.001, +0.19 | −0.002, +0.17 |
| all | Jun–Nov 2025 | 1,182 | −0.002, −0.05 | +0.003, +0.03 | +0.005, +0.07 | +0.007, +0.22 | +0.009, +0.21 | +0.013, +0.26 |
| training | since Dec 2025 | 1,211 | +0.008, −0.31 | +0.012, −0.23 | +0.009, −0.34 | +0.011, −0.27 | +0.012, −0.19 | +0.007, −0.26 |
| held | since Dec 2025 | 1,081 | +0.020, **+0.63 *** | +0.016, **+0.50 *** | +0.014, +0.39 | +0.017, **+0.35 *** | +0.016, **+0.31 *** | +0.012, +0.25 |
| third | since Dec 2025 | 1,200 | −0.019, −0.17 | −0.014, −0.12 | −0.010, −0.12 | −0.009, −0.06 | −0.012, −0.07 | −0.008, −0.02 |
| **all** | **since Dec 2025** | **3,492** | **+0.003**, +0.03 | +0.005, +0.03 | +0.004, −0.04 | +0.006, −0.01 | +0.005, +0.01 | +0.004, −0.02 |

Win share CIs are about ±0.013 for all races since Dec 2025 and ±0.02 per sample. Team-points CIs are about
±0.25 and ±0.45. The held and training current-epoch samples differ by +0.94 team points at the
start [+0.27, +1.59] (re-split permutation p 0.006). The held sample is above training in 10 of the
11 months. Both are random draws of the same epoch, and the third sample sits with training. So
the held current-epoch slice is an unlucky draw for this question, not a different population. The
two lists are built the same way (md5 mod 5, and a seeded draw from the rest). Calibration intercepts (TASK-48's
fit, start / 50 % / 90 %): training +0.05 / +0.07 / +0.10, held +0.13 / +0.12 / +0.17, third −0.11 /
−0.06 / −0.13, all since Dec 2025 +0.02 / +0.04 / +0.04, before −0.07 / −0.01 / +0.01. Since Dec 2025 − before,
mean over checkpoints, all samples: +0.006 [−0.009, +0.020].

**Dating.** By month the residual swings ±0.05–0.08 (SE ≈ 0.045 per 100 races) with no step. A scan of
every month as a split point (t of after − before, training + held) peaks at Jan 2026 (t 2.1) and
rises gradually from Apr 2025 on. With residuals permuted over dates the max |t| is that large 28 % of the time.

**By course type and finish** (training + held, since Dec 2025): crits +0.042 [+0.008, +0.077] *
(training +0.057 *, held +0.024). The third sample's crits are at −0.007 [−0.054, +0.039], so it
doesn't replicate. Flat finishes +0.016 *, the third sample −0.014. Rolling +0.017, hilly +0.003,
mountain +0.002, uphill finishes −0.010. No type stands out across all three samples.

### The candidate causes, ranked by what they carry (since Dec 2025 unless stated)

1. **Sampling noise (the main cause).** The edge appears in two samples and reverses in the third. Pooled, it is
   +0.004 in wins and 0 in points. The per-month spread matches the binomial noise. By team, the spread of
   per-team means is 0.092 against 0.077 expected, and dropping any one of the top 40 teams moves the mean
   by 0.002 or less.
2. **Rider data by side: home riders ~0.2 % stronger than modelled, worth +0.3 to +0.6 points of win share.**
   In-race 20 min best / CP, home − away: +0.002 [+0.000, +0.004] * (before Jun 2025 +0.001). Average power /
   CP: +0.002 *. Bests in the 30 days after the race against the 90 before: +0.002 at 5 and 20 min (n.s.;
   before Jun 2025 +0.001). The sim's slope is 12.3 logit per unit ln CP/kg, so +0.2 % is +0.6 points at
   50 %. The regression contribution at the start is +0.5 (in-race) and +0.2 (form trend). Home riders' ladder data
   is 4 days older (21.9 v 18.0 days since their last ladder race; before June 2.6 days). They have
   fewer ladder races in 90 days (6.2 v 6.5) and fewer with a 90-day CP fit (`ml` 90 % v 92 %). The
   ZwiftPower data is equally fresh (5.0 v 5.0 days) and covers over 99.5 % of riders on both sides. Data age doesn't predict the residual
   (slope +0.005 ± 0.017 per SD). Weight in the replay against the sim's: no side difference.
3. **vELO in the blend, since Apr 2026 only (vELO exists from then; 0 % of riders before).** The blend
   lowers the home chance at the start by 1.3 points [0.5, 2.1] * against the sim alone (training,
   Apr–Oct 2026). The sim alone is at −0.012 there, so the blend moves the residual to 0. vELO rates home riders 30 points
   lower (1,395 v 1,425 *) and the vELO order alone gives +0.010. It doesn't make a home edge.
4. **Lineup: who starts. ±0.2 per race, symmetric, net −0.2 points.** Riders who never start
   (no data) are raced from the start. In the 15.9 % of current races with a DNS (8.4 % before June), the
   start residual is −0.22 when home has more DNS and +0.26 when away has more. Races where
   everyone started and finished show the same epoch picture (+0.016 since Dec 2025, −0.020 before June).
   DNS / DQ per side: home +0.007 / +0.014 * more. The contributions are −0.16 and −0.17 points of win share at the start. DQs
   (after the line, unknowable) cost home −0.06 team points from every checkpoint. This is a real error of the start
   checkpoint but not a home one. DNS races carry 17 % of the start's Brier (0.185 against 0.170).
5. **Route choice and fit: home picks routes that suit it; the sim already sees it.** Home riders
   have ridden the race's route more often (0.62 v 0.41 earlier races; before June 0.35 v 0.26).
   Hillier routes go with a home side of higher W/kg relative to the opponent (corr(up/km, Δ CP/kg) +0.20
   in both epochs). The residual doesn't follow fit: fit × up/km, light side × up/km and sprint ratio
   × flatness all have slopes under 0.013 per SD (± 0.017) and contribute 0.1 points or less. Familiarity
   doesn't predict it either (−0.008 ± 0.017). Route means: χ²/df 0.81 (training) and 0.91 (held) over routes with
   10+ races, i.e. no route effect beyond noise.
6. **Pacing and tactics by segment: no home gain anywhere since Dec 2025.** Team points real − sim from
   each checkpoint (all three samples) stay at 0 ± 0.2 from the start to 1.5 km out. Within the real front group at
   each checkpoint (training + held), home riders' places against the sim's mean place: +0.04 / +0.07 / +0.06 / +0.04 /
   +0.01 / +0.01 places (start … 1.5 km, all n.s.). By segment (rider class: front group, groups
   behind, DQ, DNF) nothing is significant since Dec 2025. Jun–Nov 2025 shows a finale front-group gain
   of +0.28 points * from 90 % and 1.5 km. The before-June start overrating sits in the front group
   (−0.42 *, places −0.09 *) and is gone by 25–50 %.
7. **Rules and scoring: no change.** Official points are 11 − place in all three epochs (98.9 % or more of
   riders at each place). A team's score is the sum of its riders' points (0.04 % / 2.7 % / 0.09 % mismatches). The home side comes from
   the replay's list in 99 % of races in every epoch (the fallback is 1.0 / 1.4 / 1.1 %). Draws: 2.4 → 3.7 %.
   The official result and the line-time result agree in 93 % (before) and 91 % (since Dec 2025) of races, symmetrically (home won
   officially but not on the line 3.6 %, the reverse 3.7 %). Scoring by line, official result or
   outcome-races.csv changes the residual by 0.002 or less. "Home" is the weaker side in every epoch
   (CP/kg −0.025 / −0.019 / −0.029 *, home wins 46–49 %), so its meaning didn't change.
8. **Sample bias: none.** 94–99 % of the ladder's result pages in every 1,000-id block (Mar 2024 →
   Oct 2026) have a packed share. The training and held draws are random within that. The 307 bench (Oct 2026) is at −0.015.

### What it means, and the proposed fix

- Don't add a home or date term or an intercept, and don't add a route-fit feature for the home side. Nothing
  in the replays carries one. TASK-48's "Next" item on the home side is closed by this. Any later
  calibration by epoch should be read on at least two independent samples. A 1,000-race slice has a
  win-share SE of about 0.012 and an intercept SE of about 0.1.
- The held current-epoch slice reads +0.6 team points high at the start. Gates that compare two sims on the
  same races (paired) are unaffected, but absolute calibration on that slice alone is not to be trusted.
- **Proposed ticket: "The start checkpoint races only the riders who start".** In the harness and in the
  replay's chance at the gun, riders with no data at the start (DNS) are out, as they already are
  from 25 % on. They are 15.9 % of current races and 17 % of the start's Brier, with ±0.22–0.26 errors either way. AC: the
  2,785 held races' start Brier, by type, and the 307 bench, gated by TASK-46's rule. The planner
  (before the race) is unchanged, since it can't know who won't start. A second, smaller item: home
  riders ride ~0.2 % above their modelled CP since Dec 2025 (twice the earlier gap). TASK-47's
  model / ZwiftPower freshness ticket could test a form trend (bests in the last 30 days weighted
  up) on training races, worth at most ~0.5 point.

Scratch (none in git): `t52/` (`extract.ts` per-rider data → `ex.jsonl`; `yard52.mjs` the harness with
places → `yp.jsonl` and `c3.jsonl`, the third sample `races-c3.txt`; `resid.py`, `pooled.py` the epoch and
month scan; `rules*.py`, `side.py`, `reg.py`, `form.py`, `route.py`, `teams.py`, `velo*.py`, `lineup.py`,
`places.py`, `decomp.py`, `split*.py`, `final.py`, `calc3.py`, `cover.py`). The scratch worktree is removed.

## TASK-50: the sprint model on ZwiftPower + ladder bests, refitted on training races (10 Nov): landed

**Outcome.** The sprint model (w2.ts `sprintScores`, the conditional logit that orders each group 1 km
out) took its bests (90/180/365-day, 5–1200 s) and its CP fit from ladder races only. Riders without a
90-day ladder CP fit were unknown to it and got their group's median score: 14 % of the riders in a
group 1 km out. Its inputs now come from the ladder and ZwiftPower races before race day, as the rest
of the sim's do (TASK-36), so 9 % are unknown. It was refitted on the training races' real groups 1 km
out. The fit also tested the last km's grade. On its own the grade has no weight, since it is the same
for every rider in a group. Crossed with the rider's CP W/kg and ln(kg), it helps on rising finishes.
The short finale's 40 s best (TASK-45) was refitted jointly. On the held races the model orders the
sprint better: log loss 0.940 → 0.922 \*, Brier of who wins the group 0.607 → 0.598 \*, rank
correlation 0.297 → 0.311. On the 2,785 held races the mean Brier is **0.1185 → 0.1170, −0.0015
[−0.0028, −0.0001] \***, with the late checkpoints better (90 % −0.0022 \*, 1.5 km −0.0028 \*). The
chance as counted, before TASK-48's temperature, gives the same, −0.0014 \*. No course type is
significantly worse. courseBench is −0.0019 (n.s.) and the 307 bench −0.0030 (n.s.). So it **landed**.

### Data and method

- **Rows** (`t50/x/rows.ts`): every crawled race. At the first second any rider is 1 km out, the
  groups are taken as `startAt` reads them (2 s chain). Each rider of a 2+ group gets the sprint
  model's inputs as the sim builds them (`w2Start`: state from their real power second by second, HR
  inputs, place in the group over the last 30 s, `sprintScores`' group inputs). There are three
  bases: **L** (ladder races only, today's), **B** (ladder + ZwiftPower bests, the CP fit from the
  ladder), and **Z** (ladder + ZwiftPower for the bests and the CP fit). Every ZwiftPower race counts
  only if dated at least a day before the race. The label is the real line time.
- **Training:** 9,128 races with a group 1 km out, from TASK-48's training lists (md5 mod 5 ≠ 0, not
  among the 2,785 nor the 307 bench's held races), 15,760 groups. **Held:** the 2,785 (2,750 with
  a group, 4,780 groups). Riders are shuffled as in the harness. No score breaks ties by index:
  Spearman uses average ranks, and pairs count only when the line times are 0.3 s+ apart.
- **The fit** is Ladder Buddy's `train.py` Logistic: training-median fill, was-missing flags (none for
  the HR inputs, which the sim fills as typical), standardized, and the conditional logit on
  within-group pairs finishing 0.3 s+ apart, C = 0.05. The feature list is today's 90 inputs. Extra
  terms: `sf_u` / `sf_f` = ln(90-day 40 s W/kg) on a short finale (shortFinale's classes), `g_cp` =
  CP W/kg × the last km's grade in % (uphill only), `g_lnkg` = ln(kg) × the same, `g_ln40` = ln(40 s
  W/kg) × the same.
- **Scores per group:** Spearman between the score and the real order, the share of pairs ordered
  right, the Plackett–Luce log loss per place (the sim draws the order as score + Gumbel), and the
  Brier of P(first in the group) = softmax(score) against the real first. Unknown riders get the
  group's median score, as in the sim.
- **Today's model** was fitted in Ladder Buddy on its own non-held split. That split includes 456 of
  the 2,785 held races, and some training races. So today's numbers below are a little optimistic for it.

Known to the model 1 km out (training / held): L 86.1 / 86.9 %, B the same, Z **91.3 / 91.4 %**.

### Training races, 5-fold CV by race (15,760 groups)

| Model | Spearman | pairs right | log loss | Brier (first) | grade ≥ 2 %: Spearman / log loss (2,312) |
|---|---|---|---|---|---|
| today (L inputs, today's coefficients, today's 40 s term) | 0.3049 | 0.6524 | 0.9366 | 0.6021 | 0.2008 / 1.0178 |
| refit, L | 0.2994 | 0.6489 | 0.9227 | 0.5985 | 0.1962 / 0.9900 |
| refit, B | 0.3021 | 0.6505 | 0.9229 | 0.5970 | 0.2029 / 0.9944 |
| refit, Z | 0.3228 | 0.6628 | 0.9180 | 0.5915 | 0.2093 / 0.9925 |
| Z + today's 40 s term on top | 0.3232 | 0.6633 | 0.9226 | 0.5933 | 0.2159 / 0.9947 |
| Z, 40 s term fitted jointly (sf) | 0.3230 | 0.6627 | 0.9180 | 0.5914 | 0.2066 / 0.9919 |
| Z sf + g_ln40 | 0.3230 | 0.6628 | 0.9179 | 0.5914 | 0.2083 / 0.9888 |
| Z sf + g_lnkg | 0.3281 | 0.6648 | 0.9160 | 0.5904 | 0.2387 / 0.9752 |
| Z sf + g_cp | 0.3285 | 0.6659 | 0.9142 | 0.5894 | 0.2492 / 0.9670 |
| **Z sf + g_cp + g_lnkg** (landed) | **0.3312** | **0.6671** | **0.9139** | **0.5892** | **0.2559 / 0.9631** |
| Z sf + g_cp + g_lnkg + g_ln40 | 0.3298 | 0.6664 | 0.9139 | 0.5892 | 0.2547 / 0.9590 |

- **Most of the gain is from knowing more riders**, not from the better bests. With the CP fit still
  from the ladder (B), ZwiftPower's bests alone add little (+0.003 Spearman). With the CP fit merged too
  (Z), 5 % more riders get a score, and Spearman gains +0.023.
- **The refit alone (L) is better calibrated than today's** (log loss 0.937 → 0.923) though it ranks a
  little worse. Today's coefficients are a little too sharp for these rows.
- **The finale's grade:** grade × CP W/kg and grade × ln(kg) carry it. In raw units the landed fit is
  +0.40 per W/kg and −0.31 per ln(kg), per % of the last km's grade. On a 5 % last km, +1 W/kg of CP is
  worth +2.0 on the score, and 10 % more weight −0.15. Rising finishes (grade ≥ 2 %) rank 0.209 → 0.256.
  The 40 s best by grade (g_ln40) adds nothing beyond them.
- **The short finale's 40 s best**, fitted jointly: **1.37** on an uphill finish (TASK-45: 2.72), **0.14**
  with the top 0.3–1.5 km out (TASK-45: 1.78). The model's own inputs now carry most of what that
  term added, since it knows more riders and reads their ZwiftPower short bests. Caveat: on uphill
  short finales alone (1,342 groups), CV's log loss is lowest with no 40 s term (0.904 against 0.913 at
  1.37), though the rank correlation is the other way. The joint fit's value was kept and gated.

### Held races: the sprint order, today's against the landed model (95 % CI by race)

| Groups 1 km out | n (races) | Spearman | pairs right | log loss | Brier (first) |
|---|---|---|---|---|---|
| all | 4,780 (2,750) | 0.297 → 0.311 [−0.000, +0.028] | 0.646 → 0.652 | **0.940 → 0.922 [−0.025, −0.010] \*** | **0.607 → 0.598 [−0.016, −0.003] \*** |
| uphill finish, short climb (shortFinale's uphill class) | 370 (215) | 0.335 → 0.359 [−0.029, +0.077] | 0.672 → 0.684 | 0.926 → 0.901 [−0.054, +0.003] | 0.604 → 0.583 [−0.044, +0.003] |
| short climb, top 0.3–1.5 km out | 701 (411) | 0.299 → 0.296 [−0.042, +0.038] | 0.654 → 0.643 | **1.006 → 0.965 \*** | **0.633 → 0.610 \*** |
| last km ≥ 2 % | 694 (402) | 0.161 → 0.196 [−0.008, +0.077] | 0.571 → 0.586 | **1.026 → 0.998 \*** | 0.664 → 0.649 [−0.036, +0.004] |
| last km < 1 % | 3,673 (2,114) | 0.324 → 0.334 | 0.661 → 0.666 | **0.924 → 0.908 \*** | **0.596 → 0.587 \*** |

"Today" includes today's 40 s term (2.72 / 1.78). On uphill finishes the order is better by every
measure (n.s.). With the top 0.3–1.5 km out the rank is unchanged, but the chances are better
calibrated: the old 1.78 was too sharp.

### The deciding gate: the full harness on the 2,785 held races

Six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests, paired against today's head.
The base run is TASK-49's landed run. The head bundle reproduces it exactly (checked on six races). The
chance is scored as shown (TASK-48's temperature) and as counted:

| Checkpoint | head | TASK-50 | Δ as shown [95 % CI] | Δ as counted [95 % CI] |
|---|---|---|---|---|
| start | 0.1675 | 0.1677 | +0.0002 [−0.0009, +0.0013] | +0.0002 [−0.0009, +0.0012] |
| 25 % | 0.1474 | 0.1465 | −0.0009 [−0.0023, +0.0004] | −0.0009 [−0.0022, +0.0003] |
| 50 % | 0.1261 | 0.1248 | −0.0014 [−0.0029, +0.0002] | −0.0013 [−0.0027, +0.0002] |
| 75 % | 0.0995 | 0.0978 | −0.0017 [−0.0035, +0.0001] | −0.0017 [−0.0035, +0.0001] |
| 90 % | 0.0863 | 0.0841 | **−0.0022 [−0.0042, −0.0003] \*** | **−0.0022 \*** |
| 1.5 km | 0.0840 | 0.0812 | **−0.0028 [−0.0048, −0.0008] \*** | **−0.0028 \*** |
| **mean** | **0.1185** | **0.1170** | **−0.0015 [−0.0028, −0.0001] \*** | **−0.0014 [−0.0028, −0.0001] \*** (0.1184 → 0.1170) |

| Type | n | head | TASK-50 | Δ [95 % CI] |
|---|---|---|---|---|
| hilly | 803 | 0.1094 | 0.1087 | −0.0007 [−0.0027, +0.0013] |
| rolling | 737 | 0.1196 | 0.1182 | −0.0014 [−0.0040, +0.0011] |
| flat | 690 | 0.1266 | 0.1250 | −0.0016 [−0.0046, +0.0013] |
| crit | 473 | 0.1292 | 0.1261 | −0.0031 [−0.0073, +0.0009] |
| mountain | 82 | 0.0672 | 0.0685 | +0.0013 [−0.0016, +0.0047] |
| flat finish | 2,516 | 0.1189 | 0.1173 | **−0.0017 [−0.0031, −0.0003] \*** |
| uphill finish | 269 | 0.1140 | 0.1149 | +0.0009 [−0.0035, +0.0052] |

By type and finish: crit / flat −0.0033, rolling / flat −0.0015, flat / flat −0.0016, hilly / flat
−0.0013, hilly / uphill +0.0010 [−0.0046, +0.0066], mountain / flat +0.0016 [−0.0019, +0.0055],
rolling / uphill −0.0002, crit / uphill +0.0043 (n 10), mountain / uphill −0.0010 (n 9). None is
significantly worse. The temperature doesn't change the picture: as counted, every row is within
0.0002 of the shown one. It was fitted on 739281d and doesn't hide or make the gain.

The gain is where the sprint decides: late in the race, when the live start already has the groups.
Uphill finishes don't gain on the win chance (+0.0009, n.s.), though the order in their groups is
better. Their result is decided more by who reaches the finale in the group (TASK-45, TASK-49) than
by the order in it.

**courseBench** (the 1,081 current-epoch races among them, as shown): 0.1170 → 0.1151 (−0.0019
[−0.0041, +0.0002]). Hilly −0.0006, rolling −0.0033, flat −0.0019, crit −0.0028, mountain +0.0017
[−0.0045, +0.0086]. Flat finish −0.0021, uphill finish −0.0004. None is significantly worse (crit /
uphill −0.0017 \*, n 4). By route (15+ races) Downtown Dolphin, Scotland Smash and Seaside Sprint are
better \*, and Glasgow Crit Six (+0.0201, n 24) and Toefield Tornado (+0.0235, n 15) worse \*. That is
two of 17 routes, about what chance gives. **The 307-race bench** (a check against the HUD): 0.1201 →
0.1171 (−0.0030 [−0.0066, +0.0004]; 50 % −0.0041 \*, 75 % −0.0058 \*); as counted 0.1204 → 0.1174.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers)

400 runs from the start, W3 with vELO runs, riders shuffled, ZwiftPower bests, head → TASK-50:

| Real | Side | CP | Expected place | Rank |
|---|---|---|---|---|
| 1 | home | 3.03 | 7.75 → 7.78 | 10 → 10 |
| 2 | home | 3.35 | 5.88 → 5.76 | 7 → 7 |
| 3 | away | 3.62 | 4.42 → 4.42 | 3 → 4 |
| 4 | away | 3.33 | 4.43 → 4.40 | 4 → 3 |
| 5 | away | 3.53 | 4.65 → 4.68 | 5 → 5 |
| 6 | home | 2.92 | 7.58 → 7.59 | 9 → 9 |
| 7 | home | 3.08 | 5.64 → 5.65 | 6 → 6 |
| 8 | away | 3.49 | 4.26 → 4.25 | 2 → 2 |
| 9 | home | 3.20 | 6.22 → 6.32 | 8 → 8 |
| 10 | away | 3.67 | 4.18 → 4.16 | 1 → 1 |

Home win 7.4 % → 8.1 % (home won, 30:25). Rank correlation with the real order −0.42 → −0.43. As
TASK-45 and TASK-49 found, this race's miss is who is in the block at the finale, not the order in it.

### What landed

- `w2.ts` `mlBasis(p, raceDay, kg, zp)`: the CP fit and the 90/180/365-day bests from the ladder and
  ZwiftPower races before the race day. `sprintScores` adds `g_cp` and `g_lnkg` (the last km's uphill
  grade in % × CP W/kg, × ln kg). `SHORT_FINALE` is now 1.37 / 0.14.
- `w2-models.json`: the sprint entry refitted (92 inputs, 25 missing flags). `scripts/w2-models.py`
  keeps that entry when it refits the rest.
- The ZwiftPower races are passed through: `rider.ts` `simRider(…, zp)`, `live.ts` `simOfRace`, and
  the planner (`Planner.tsx` `zp`, from the scouting page's ZwiftPower races).

### What it means, and next

- **The sprint model's blind spot was riders without recent ladder races.** One in seven riders in a
  group 1 km out got the median score. Most of the gain comes from scoring them from their ZwiftPower
  races, and the late checkpoints, where the order in the group decides, gain the most.
- **The finale's grade matters, through the riders' CP and weight.** On rising finishes the order goes
  more by CP W/kg and lighter weight than the flat-trained model says.
- **The short finale's 40 s best is now worth half as much (uphill), and next to nothing with the top
  0.3–1.5 km out.** With the merged bests the model reads the short power itself. On uphill short
  finales alone, CV's log loss prefers no 40 s term; a refit of that class alone, once more such races
  are crawled, would settle it.
- **TASK-56** (the temperature refitted on the current engine) should now be fitted on this engine.
  The late checkpoints are sharper and better.

Scratch (none in git): `t50/` (`x/rows.ts` the rows 1 km out → `rows/train.jsonl`, `rows/held.jsonl`;
`x/fit.py`, `cv*.py`, `final.py` the fits and `model-z.json`; `x/heldrep.py` the held sprint order;
`big/` the harness, `bigscore.py` (RAW=1: as counted), `cb.sh`, `run307.sh`; `x/inno.ts`
Innsbruckring). The scratch worktree is removed.

## TASK-55: the start checkpoint races only the riders who start (10 Nov): landed

**Outcome.** The harness raced the start from scratch with every rider on the list, including those
who never started (no data, DNS). From 25 % on, `startAt` already leaves them out. Now the start does
the same: `live.ts` `gunStart` is the race at the gun with the starters in the one group at the line,
everyone fresh, and a rider with no data in no group, scoring nothing. When everyone started (or no one
did) it is null and the start is ridden from scratch exactly as before, so those races don't change at all.
On the 2,785 held races (on TASK-50's head) the start's Brier goes 0.1677 → 0.1607 (−0.0070 *), and the
mean over the checkpoints 0.1170 → 0.1159 (−0.0012 *). In the 337 races with a DNS the start goes
0.1906 → 0.1328. That is now below the other races' 0.1646, where it was 16 % above them. No type or
finish is worse. courseBench: 0.1151 → 0.1130 *. TASK-52's third sample: 0.1780 → 0.1624 *. The 307 bench
has 19 DNS races: +0.0023 at the start, n.s. It **landed**.

- **The replay page was already right.** Its chance at the gun is the curve's first moment,
  `startAt(t = 0)`, which never put a rider without data in a group. On race 5716902 (one away
  rider DNS) the starters at t = 0 are the nine with data. Home's share is 0.483 from there,
  0.490 from `gunStart`, and 0.113 from scratch with the DNS rider raced. Only the harness and the
  numbers scored on it (the 2,785, courseBench, the 307, the training races of TASK-48) carried the error.
  This was checked with the kernel's own `simOfRace` / `livePlan` on the shared replay, not in a browser.
- **The planner is unchanged.** Before the race it can't know who won't start. `baseline.ts`,
  `plan.ts` and the search ride from scratch as before.

### The gate (TASK-46's rule; 300 + 200 runs, riders shuffled, ZwiftPower bests)

The change touches only the start of races with a DNS. So the new bundle ran the start alone
(`LIVE_RUNS=0`), and the five live checkpoints were taken from the head's full run. The head's run on
the 2,785 is TASK-50's (`t50/big/t50.jsonl`, the same bundle as dab4120's but for a path comment). The
splice is exact: the start of all 2,448 races without a DNS reproduces the head's bit for bit. Two DNS
races run in full give the same live checkpoints. The 337 races whose start changed are exactly the held
races with a rider without data (TASK-52's `ex.jsonl`). First gated on f1be07c, then rebased onto
TASK-50 and gated again. Both give the same picture (f1be07c: start −0.0067 *, mean −0.0011 *, courseBench
−0.0021 *, the third sample −0.0159 *, the 307 +0.0021 n.s.).

| Checkpoint (2,785 held) | head (dab4120) | TASK-55 | Δ [95 % CI] |
|---|---|---|---|
| start | 0.1677 | 0.1607 | −0.0070 [−0.0102, −0.0037] * |
| start, DNS races (337) | 0.1906 | 0.1328 | −0.0578 [−0.0842, −0.0307] * |
| start, the rest (2,448) | 0.1646 | 0.1646 | 0 (identical) |
| 25 % / 50 % / 75 % / 90 % / 1.5 km | 0.1465 / 0.1248 / 0.0978 / 0.0841 / 0.0812 | the same | 0 |
| **mean** | **0.1170** | **0.1159** | **−0.0012 [−0.0017, −0.0006] *** |

| Type / finish | n | mean, head → new | Δ mean | Δ start | start, DNS races: n, head → new |
|---|---|---|---|---|---|
| hilly | 803 | 0.1087 → 0.1073 | −0.0014 * | −0.0086 * | 110, 0.184 → 0.122 * |
| rolling | 737 | 0.1182 → 0.1169 | −0.0012 * | −0.0073 * | 93, 0.198 → 0.140 * |
| flat | 690 | 0.1250 → 0.1241 | −0.0009 | −0.0052 | 74, 0.200 → 0.151 |
| crit | 473 | 0.1261 → 0.1250 | −0.0011 | −0.0064 | 46, 0.202 → 0.136 |
| mountain | 82 | 0.0685 → 0.0673 | −0.0012 | −0.0074 | 14, 0.103 → 0.060 |
| flat finish | 2,516 | 0.1173 → 0.1162 | −0.0011 * | −0.0065 * | 296, 0.194 → 0.139 * |
| uphill finish | 269 | 0.1149 → 0.1130 | −0.0019 * | −0.0112 * | 41, 0.163 → 0.090 * |
| rolling / flat | 694 | 0.1180 → 0.1169 | −0.0011 | −0.0068 | 87, 0.199 → 0.144 |
| flat / flat | 690 | 0.1250 → 0.1241 | −0.0009 | −0.0052 | 74, 0.200 → 0.151 |
| hilly / flat | 596 | 0.1050 → 0.1037 | −0.0013 * | −0.0078 * | 79, 0.191 → 0.132 * |
| crit / flat | 463 | 0.1273 → 0.1263 | −0.0011 | −0.0065 | 46, 0.202 → 0.136 |
| hilly / uphill | 207 | 0.1195 → 0.1177 | −0.0018 * | −0.0109 * | 31, 0.169 → 0.096 * |
| mountain / flat | 73 | 0.0727 → 0.0716 | −0.0011 | −0.0066 | 10, 0.111 → 0.063 |
| rolling / uphill | 43 | 0.1201 → 0.1176 | −0.0025 | −0.0149 | 6, 0.189 → 0.083 |
| crit / uphill | 10 | 0.0680 → 0.0680 | 0 | 0 | 0 |
| mountain / uphill | 9 | 0.0347 → 0.0325 | −0.0022 | −0.0132 | 4, 0.083 → 0.053 |

- **courseBench** (the 1,081 current-epoch races among them, 539 with vELO): 0.1151 → 0.1130, −0.0021
  [−0.0032, −0.0011] *. Hilly −0.0028 *, crit −0.0030 *, rolling −0.0018, flat −0.0013, mountain −0.0014;
  uphill finishes −0.0030 *. No route of 15+ races is significantly worse. Glasgow Crit Six is +0.0066,
  at the edge of 0, with 7 races.
- **TASK-52's third sample** (1,200 current-epoch races, start only; head and new both run): 0.1780 →
  0.1624, −0.0156 [−0.0212, −0.0101] *. The 202 DNS races go 0.2138 → 0.1210. The current epoch has more DNS
  (17 % of these races, 12 % of the held).
- **The 307 bench** (Oct 2026, 19 DNS races): start 0.1523 → 0.1546, +0.0023 [−0.0022, +0.0074]; mean
  over the checkpoints 0.1171 → 0.1175, +0.0004 [−0.0004, +0.0012]. Both n.s. With 19 races this is noise
  (the DNS races' CI is ±0.075).
- **By side** (held, f1be07c's run): in races where home had more DNS, the start residual (real − the
  sim's home share) goes −0.189 → +0.077 (n 174, SE 0.029); where away had more, +0.246 → −0.017 (n 144).
  The error that pointed the other way per race is gone. The +0.08 left on the home side fits the held
  sample's current-epoch lean towards home (TASK-52: +0.9 team points, not seen in the third sample).

### What landed

- `live.ts` `gunStart(race, riders, course)`: the start at the gun for the riders with data (null when
  all or none have data). `sim-yardstick.ts` rides the start from it. A test in `test/plan-live.test.ts`
  checks that a race where everyone started gives null, and that a rider without data is in no group and
  scores nothing.
- TASK-48's temperature (k 1.05 at the start) was fitted on training runs that still raced the DNS. With
  the start sharper now, the start's k may want a refit. TASK-56 (the temperature refit) should run its
  training races on this head.

Scratch (none in git): `t55/` (`run.sh` the harness on a list, start only with `LIVE_RUNS=0`;
`splice.py` the head's live checkpoints with the new start; `score55.py` the gate by type, DNS races / the
rest; `plain.py` the 307 and the third sample; `big/`, `cbsub/`, `*-score.txt`, `chk/` the replay check).
The scratch worktree is removed.

## TASK-51: TASK-45's A again, on Morton's model and TASK-49's moves (10 Nov): not landed

**Outcome.** A was rebuilt on today's W3: each listed climb under 3 min (the field's median rider at the
levers' L1 intensity) is ridden at L1's intensity (duration × grade × dominance × finale), calibrated so the
sim realises it, and the drops there are by required power at L1's own value with the intercept re-set on
training races. The realism is now right. On the held decisive climbs the sim's own intensity under 1 min is
1.139 → 1.431 × CP (real 1.422), 1–3 min 1.109 → 1.160 (real 1.163), and the share dropped is 0.047 → 0.068
(real 0.069) and 0.195 → 0.212 (real 0.207). The front block 1 km out shrinks from 3.49 to 3.35 riders (real
3.22), and late climbs select more. **But the forecast gets worse, as in TASK-45.** On the 2,785 held races the
mean Brier is 0.1185 → 0.1188 (+0.0003 [−0.0000, +0.0006]) on TASK-49's head, with rolling / uphill +0.0032 \*
and crit / uphill +0.0044 \*. Re-run on today's head (TASK-50's sprint model and TASK-55's start) it is 0.1159 →
0.1162 (+0.0004 [+0.0001, +0.0007] \*), with mountain +0.0009 \* and uphill finishes +0.0010 \*. Morton's
falling ceiling didn't make it cheaper. **It was removed** (no switch left in the code).

### What was built (scratch worktree, removed)

- `shortClimbs` (options.ts) with `w2.ts` `shortPace`: at a run's start, for every listed climb, L1's f and
  the median rider's time up it at f (iterated four times, as `shortFinale` does). If that time is under
  3 min, the climb's set intensity is f × cal[duration bin][finale]. `racing.ts` `setPace` rides it as
  `climbPace` does (every group of 2+, × each rider's CP, as far as their legs go, not eased by W′). `decide`
  draws the drops by required power at L1's own f. `needDrop`'s intercept is `shift` higher on climbs under 3 min.
  The L1 table (both columns) came from TASK-45's bundle (`t45/combo/yard2.mjs`). Its finale column is the one
  `shortFinale` already carries.
- **Calibration on training races** (TASK-45's 1,374 training decisive climbs under 3 min, the sim's own
  pace from the foot, 40 runs; front group's median power ÷ CP, share dropped):

| | < 45 s | 45–90 s | 90–180 s | finale < 90 s | finale 90–180 s | all < 3 min, dropped |
|---|---|---|---|---|---|---|
| real | 1.413 | 1.340 | 1.140 | 1.352 | 1.108 | 0.179 |
| W3 (426509b) | 1.125 | 1.190 | 1.102 | 1.206 | 1.099 | 0.162 |
| A, TASK-45's cal and +0.5 | 1.386 | 1.310 | 1.132 | 1.328 | 1.091 | 0.196 |
| A, cal one round on, +0.5 | 1.417 | 1.332 | 1.136 | 1.339 | 1.103 | 0.198 |
| **A, the same cal, +0.25** | **1.417** | **1.335** | **1.141** | **1.346** | **1.105** | **0.180** |
| A, the same cal, +0 | 1.419 | 1.341 | 1.143 | 1.346 | 1.109 | 0.164 |

  The calibration (× by duration bin, before the finale / in it): < 45 s 1.148 / 0.983, 45–90 s 1.138 /
  1.029, 90–180 s 0.990 / 0.945. TASK-45 needed +0.5 on the intercept; with Morton's model and TASK-49's
  moves, +0.25 gives the real share dropped (0.180 against 0.179).

### The deciding gate: the 2,785 held races

Six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests; one bundle per head, A by
`W2OPTS`. Both base runs reproduce their head's landed run exactly (TASK-49's `new`, TASK-55's spliced run).
The chance as shown (TASK-48's temperature) and as counted:

| Checkpoint | 426509b | A | Δ, shown [95 % CI] | Δ, counted | f680961 (today) | A | Δ, shown [95 % CI] | Δ, counted |
|---|---|---|---|---|---|---|---|---|
| start | 0.1675 | 0.1678 | +0.0002 [−0.0004, +0.0009] | +0.0002 | 0.1607 | 0.1610 | +0.0003 [−0.0004, +0.0009] | +0.0003 |
| 25 % | 0.1474 | 0.1474 | −0.0000 [−0.0008, +0.0007] | −0.0000 | 0.1465 | 0.1468 | +0.0004 [−0.0004, +0.0011] | +0.0003 |
| 50 % | 0.1261 | 0.1268 | +0.0007 [−0.0001, +0.0014] | +0.0007 \* | 0.1248 | 0.1254 | +0.0007 [−0.0000, +0.0014] | +0.0007 \* |
| 75 % | 0.0995 | 0.0999 | +0.0004 [−0.0002, +0.0010] | +0.0004 | 0.0978 | 0.0982 | +0.0004 [−0.0002, +0.0010] | +0.0004 |
| 90 % | 0.0863 | 0.0864 | +0.0002 [−0.0001, +0.0005] | +0.0002 | 0.0841 | 0.0844 | +0.0003 [−0.0000, +0.0006] | +0.0003 |
| 1.5 km | 0.0840 | 0.0844 | +0.0004 [+0.0000, +0.0009] \* | +0.0004 \* | 0.0812 | 0.0816 | +0.0004 [−0.0001, +0.0008] | +0.0004 |
| **mean** | **0.1185** | **0.1188** | **+0.0003 [−0.0000, +0.0006]** | +0.0003 [+0.0000, +0.0006] \* | **0.1159** | **0.1162** | **+0.0004 [+0.0001, +0.0007] \*** | +0.0004 [+0.0001, +0.0007] \* |

As counted, the base means are 0.1184 (426509b) and 0.1158 (f680961): TASK-48's temperature now costs
0.0001 on both heads (TASK-56 refits it).

| Type / finish | n | 426509b → A, Δ [95 % CI] | f680961 → A, Δ [95 % CI] |
|---|---|---|---|
| hilly | 803 | +0.0000 [−0.0004, +0.0005] | +0.0002 [−0.0002, +0.0006] |
| rolling | 737 | +0.0005 [−0.0001, +0.0012] | +0.0004 [−0.0002, +0.0011] |
| flat | 690 | +0.0003 [−0.0003, +0.0008] | +0.0002 [−0.0004, +0.0008] |
| crit | 473 | +0.0004 [−0.0007, +0.0015] | +0.0008 [−0.0001, +0.0017] |
| mountain | 82 | +0.0009 [−0.0000, +0.0017] | **+0.0009 [+0.0002, +0.0017] \*** |
| flat finish | 2,516 | +0.0003 [−0.0001, +0.0006] | **+0.0003 [+0.0000, +0.0006] \*** |
| uphill finish | 269 | +0.0008 [−0.0001, +0.0017] | **+0.0010 [+0.0002, +0.0019] \*** |
| rolling / uphill | 43 | **+0.0032 [+0.0001, +0.0064] \*** | +0.0029 [−0.0006, +0.0066] |
| crit / uphill | 10 | **+0.0044 [+0.0013, +0.0076] \*** | +0.0021 [−0.0007, +0.0050] |
| mountain / flat | 73 | +0.0010 [−0.0001, +0.0019] | **+0.0010 [+0.0002, +0.0019] \*** |
| hilly / uphill | 207 | +0.0002 [−0.0008, +0.0010] | +0.0007 [−0.0001, +0.0014] |

No type is better on either head. The cost is spread over the courses with short climbs. By the number of
short ascents (under 800 m, 2 %+, × laps; 426509b, as counted): 1–2 +0.0005 \*, 3–5 +0.0002, 6+ +0.0003; no
short climb +0.0004 (n.s.); no listed climb ±0.

**courseBench** (the 1,081 current-epoch races among them): 426509b 0.1170 → 0.1173 (+0.0002 [−0.0002,
+0.0007]); hilly +0.0002, rolling +0.0001, flat +0.0005, crit +0.0001, mountain +0.0006; crit / uphill
+0.0047 \* (n 4); Innsbruckring −0.0017 (n.s.). f680961: 0.1130 → 0.1134 (+0.0004 [−0.0001, +0.0008]),
mountain +0.0011 \*, mountain / flat +0.0014 \*. As counted (426509b): 0.1172 → 0.1174. **The 307-race bench**
(426509b): 0.1201 → 0.1207 (+0.0005 [−0.0002, +0.0013]); as counted 0.1204 → 0.1209.

### The plan yardstick (TASK-38's rows, held, 2,000 decisive climbs, 100 runs, 426509b)

| | W3 | A | real |
|---|---|---|---|
| sim's own I, < 1 min / 1–3 min / 3 min+ / finale | 1.139 / 1.109 / 1.028 / 1.083 | **1.431 / 1.160** / 1.028 / 1.108 | 1.422 / 1.163 / 1.020 / 1.081 |
| corr(real I, sim's own), < 1 min / all | 0.28 / 0.64 | 0.08 / 0.75 | |
| dropped, sim's own, same classes | 0.047 / 0.195 / 0.338 / 0.256 | **0.068 / 0.212** / 0.339 / 0.269 | 0.069 / 0.207 / 0.332 / 0.307 |
| place lever +0.1, < 1 min / 1–3 min / 3 min+ / finale | −0.012 / −0.003 / −0.037 / −0.001 | −0.011 / −0.001 / −0.040 / −0.003 | (v the sim at ctx) +0.004 / +0.012 / −0.077 / −0.029 |
| selection lever +0.1, < 1 min / 1–3 min / 3 min+ | +0.007 / +0.007 / +0.009 | +0.007 / +0.006 / +0.009 | +0.004 / +0.015 / +0.077 |
| calibration slope, all / < 1 / 1–3 / 3+ / finale | 0.48 / 0.32 / 0.38 / 0.46 / 0.80 | 0.39 / −0.00 / 0.10 / 0.57 / 0.85 | 1 |
| order gain from the real I, < 1 min / all | +0.002 / −0.004 | **−0.020 / −0.010 \*** | |
| front group's order, own, < 1 min / finale | 0.425 / 0.403 | 0.419 / 0.403 | |
| win Brier from the foot, ctx / real I / own | 0.1215 / 0.1217 / 0.1208 | 0.1212 / 0.1219 / 0.1210 | |

Paired slopes (W3 − A): all +0.08 [−0.15, +0.30], under 1 min +0.32 [−0.34, +0.95], 1–3 min +0.29
[−0.21, +0.71], 3 min+ −0.10, finale −0.05. The order gain from the real intensity, W3 − A: under 1 min
+0.022 [+0.009, +0.036] \*, all +0.006 [+0.001, +0.012] \*. With A, the sim's short climbs are always ridden at
their class's mean. Its own intensity there no longer follows the real one (correlation 0.28 → 0.08), and
setting the real intensity makes the order worse, not better.

### The front block (TASK-49's yardstick, 2,785 held races, 60 runs, 426509b)

| | real | W3 | A |
|---|---|---|---|
| block 1 km out, all / uphill finish / Innsbruckring | 3.22 / 3.38 / 2.70 | 3.49 / 3.17 / 3.02 | **3.35** / 2.95 / 3.27 |
| P(real winner in it) | 0.96 | 0.536 | 0.527 |
| per-rider Brier / within-race AUC | | 0.1973 / 0.796 | 0.1973 (−0.000 [−0.001, +0.001]) / 0.797 |
| leaving the block on a climb, foot → top: early / mid / late | 0.148 / 0.146 / 0.179 | 0.124 / 0.101 / 0.079 | 0.139 / 0.116 / 0.094 |
| back in the block after a top, < 5 s / 5–15 s behind | 0.460 / 0.130 | 0.367 / 0.085 | 0.347 / 0.064 |
| block share at climb tops, 25–50 % / 50–75 % | 0.618 / 0.483 | 0.562 / 0.429 | 0.539 / 0.404 |

A moves the climbs' selection towards real (a sixth of TASK-54's gap late). But the groups it splits stay
split: real riders dropped by under 5 s at a top are back 46 % of the time, the sim's 35 % (W3 37 %), and
from 5–15 s 13 % against 6 % (W3 9 %). Membership 1 km out isn't forecast any better.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers), 426509b

The Leg Snapper three times (lap 1 and 2, then the finish climb). Per rider: real mean W/kg on each
ascent from their stream; the sim alone's mean W/kg there (400 runs, riders shuffled, ZwiftPower bests),
W3 → A; the rank by expected place (W3 with vELO runs, 400 runs):

| Real | Side | CP | Real W/kg, laps 1 / 2 / 3 | Sim W3 | Sim A | Rank W3 → A |
|---|---|---|---|---|---|---|
| 1 | home | 3.03 | 5.11 / 5.09 / 7.70 | 4.01 / 3.60 / 5.39 | 4.91 / 3.95 / 5.35 | 10 → 10 |
| 2 | home | 3.35 | 5.07 / 5.27 / 7.02 | 4.16 / 3.97 / 5.37 | 5.10 / 4.45 / 5.44 | 7 → 7 |
| 3 | away | 3.62 | 5.52 / 5.43 / 7.34 | 4.35 / 4.31 / 6.11 | 5.56 / 4.86 / 6.24 | 3 → 3 |
| 4 | away | 3.33 | 5.15 / 5.04 / 6.92 | 4.05 / 3.88 / 4.87 | 4.84 / 4.32 / 4.93 | 4 → 4 |
| 5 | away | 3.53 | 5.35 / 5.09 / 6.08 | 4.22 / 4.12 / 5.52 | 5.24 / 4.60 / 5.66 | 5 → 5 |
| 6 | home | 2.92 | 5.02 / 4.84 / 5.80 | 3.75 / 3.49 / 4.47 | 4.29 / 3.79 / 4.52 | 9 → 9 |
| 7 | home | 3.08 | 4.85 / 4.70 / 5.07 | 3.81 / 3.62 / 4.61 | 4.42 / 3.98 / 4.66 | 6 → 6 |
| 8 | away | 3.49 | 4.99 / 5.02 / 4.66 | 4.24 / 4.14 / 5.42 | 5.26 / 4.62 / 5.52 | 2 → 2 |
| 9 | home | 3.20 | 4.93 / 5.32 / 5.13 | 4.11 / 3.92 / 5.47 | 5.15 / 4.38 / 5.57 | 8 → 8 |
| 10 | away | 3.67 | 4.67 / 3.93 / 3.36 | 4.11 / 4.02 / 4.70 | 4.80 / 4.42 / 4.78 | 1 → 1 |

Median W/kg ÷ CP on the three ascents: real 1.53 / 1.52 / 1.85, W3 1.23 / 1.19 / 1.56, A 1.50 / 1.30 / 1.59.
Home win 7.4 % → 7.9 % (home won 30:25); rank correlation with the real order −0.42 both. A makes lap 1 real.
On lap 2 the sim's riders are already spread over groups with W′ down, so the set intensity is capped by
Morton's falling ceiling (1.30 against 1.52). On the finish climb it barely moves (the sprint launch decides
the last 60 s). In the real race every rider rode lap 1 and 2 at 4.7–5.5 W/kg and stayed together. The
winner (CP 3.03) rode 5.1 W/kg twice, 1.7 × CP, and then 7.7 W/kg on the finish climb. In the sim that pace
costs him the wheel. A rides lap 1 at the real pace and leaves him a little emptier (lap 2 3.95 W/kg).
His expected place and rank don't change.

### What it means, and next

- **The short climbs' intensity is a realism miss that the forecast can't yet use.** This is the third try
  (TASK-44 L1r, TASK-45 A, now). Each made the climbs real, and each cost the forecast 0.0002–0.0004 with
  some type significantly worse. The engine since TASK-45 (Morton, TASK-49's moves, TASK-50's sprint) didn't change that.
- **Why:** A rides every short climb at its class's mean, so the race's own state no longer sets how hard
  it goes. In the sim the hard climb splits groups, and the splits stay. Real riders less than 5 s behind
  the block at a climb's top (any climb; the yardstick doesn't split them by length) are back in it by the
  next mark nearly half the time (0.46), the sim's a third (0.35 with A). So A's extra drops carry through to the
  line in the sim and not in real races. Where real races are decided on short climbs (uphill finishes,
  mountain courses' run-ins), that is the cost.
- **Better plan, in order:**
  1. **Regrouping after a climb's top** (sim 0.37 / 0.085 back from < 5 s / 5–15 s, real 0.46 / 0.13). Dropped
     riders over a short climb's top come back on the descent and flat in real races (the draft at speed,
     the front easing over the top). Measure the front's power and the chasers' gap closing in the 30–60 s
     after real tops on training races, then set the sim's post-top pace or regroup reach from it. Gate it on
     the comebacks rows and the 2,785. This belongs with TASK-54 (late-climb selection). Selecting more on
     climbs only pays if the sim also lets riders back as real races do.
  2. Then **A again, varying with the race**: the set intensity as L1 × the pace table's own variation (race
     share, group size, W′ state), not a constant per class, so the order gain from the real intensity
     stays positive. Gate it on the yardstick's "order gain" row (W3 +0.002 under 1 min) as well as the 2,785.
  3. The Innsbruckring winner needs TASK-53 (the follower's draft) more than a harder lap 1. On lap 2 the
     sim's weak riders are already off the wheel.

Scratch (none in git): `t51/` (`code.patch` / `code-head.patch` A on 426509b / f680961; `cal.py` and
`py/y-tr*.jsonl` the training calibration; `runbig.sh`, `run307.sh`, `cb.sh`, `bigscore.py`, `big/` the gate
(`base`, `A`, `base2`, `A2`, `*-nt` as counted), `A*-score.txt`; `diag.py` the split by short climbs;
`py/` the plan yardstick (`ys-ybase.txt`, `ys-yA.txt`, `ys-pair.txt`); `ys/` TASK-49's front-block yardstick
(`out/base.jsonl`, `out/A.jsonl`); `inno51.ts` + `inno-*.json` Innsbruckring per rider). The scratch worktree
is removed.

## TASK-53: followers ride in the attacker's draft (10 Nov): not landed

**Outcome.** On real moves the rider on the attacker's wheel pays much less than the attacker. Over 1.37 M
seconds of riders holding the wheel of an attacker at the front of their group, on 1,945 training races,
they put out 0.82 of the attacker's watts and 0.83 of the attacker's power ÷ CP (1.19 against 1.42 × CP).
The engine charges both the same air (0.99 of the attacker's watts). Fed through the engine's own physics,
the real ratio needs the followers' air at **0.70 [0.69, 0.71]** of the front's, with the attacker at
the front's full air. That was built (`moveDraft` 0.70). With the draft alone, R4's fight for the wheel
(letGo 3) kept nearly every move together and the block 1 km out grew to 4.4 riders, so letGo was
refitted on the 700 training races' moves as TASK-49 did (1.25). The move table fits better (RMSE 0.056 →
0.045), and riders dropped by under 5 s at a climb's top come back more often, nearer real (0.37 → 0.40,
real 0.46). The block 1 km out keeps its size (3.49 → 3.50, real 3.22). **But who is in it is forecast
worse** (per-rider Brier 0.1973 → 0.1992 \*, AUC 0.796 → 0.786). On the 2,785 held races the mean ties
(0.1159 → 0.1157, −0.0002 [−0.0009, +0.0005]) and flat courses gain (−0.0021 \*), **but crits are
significantly worse (+0.0027 [+0.0008, +0.0046] \*)**, most of it at the start. So by TASK-46's rule it
**did not land**, and the code was removed. The Innsbruckring winner is in the block 1 km out twice as
often (0.08 → 0.16), and the home side's chance rises from 8.1 % to 10.0 %. He is still ranked last.

### The draft, measured (`fol.ts`, `folan.py`, `folfit.py`; training races only)

Each real move: an attack or counter interpretation from a launch group of 3+, before 90 % of the race,
over its surge's window. Per second, each other rider of the launch group is **holding** (in the
attacker's 2 s group, behind them, within 8 m of the wheel ahead) or **closing** (behind and not holding,
but holding later in the window or within 10 s of its end). CP is the sim's, unscaled, from ZwiftPower
bests. 95 % CIs by race.

| Holding, attacker at the front of the group | rider-moves | follower ÷ attacker, W | attacker × CP | follower × CP | ratio of × CP | air share implied, F ÷ A |
|---|---|---|---|---|---|---|
| all | 81,674 | 0.819 [0.814, 0.824] | 1.42 | 1.19 | 0.834 | 0.820 [0.807, 0.835] |
| move < 15 s | 13,445 | 0.650 | 1.56 | 1.03 | 0.658 | 0.915 |
| 15–30 s | 21,327 | 0.762 | 1.49 | 1.16 | 0.774 | 0.843 |
| 30–60 s | 25,100 | 0.813 | 1.45 | 1.21 | 0.833 | 0.807 |
| 60 s+ | 21,802 | 0.867 | 1.36 | 1.20 | 0.881 | 0.807 |
| descending (< −1 %) | 7,602 | 0.630 | 1.49 | 0.98 | 0.655 | 0.812 |
| flat (−1 to 2 %) | 42,088 | 0.772 | 1.41 | 1.12 | 0.792 | 0.803 |
| 2–5 % | 24,886 | 0.890 | 1.42 | 1.27 | 0.895 | 0.871 |
| 5 %+ | 7,098 | 0.934 | 1.44 | 1.36 | 0.939 | 0.850 (noisy) |
| 1st wheel / 2nd / 3rd+ | 12,103 / 19,087 / 50,974 | 0.868 / 0.841 / 0.806 | | | 0.870 / 0.849 / 0.825 | 0.90 / 0.85 / 0.80 |
| opponents / teammates | 45,522 / 36,152 | 0.828 / 0.808 | | | 0.844 / 0.823 | |

**Closing** on the wheel (32,731 rider-moves, median 7 s, starting on average 20 s into the move): 0.90 of the
attacker's watts (1.25 against 1.37 × CP). Flat 0.88, 2–5 % 0.96, 5 %+ 1.00, moves under 15 s 0.67. The
engine's jump to the wheel (JUMP_S, 8 s at the attacker's W/kg above the follower's CP) is about that.

Short moves are the attacker's kick: the attacker's power holds the acceleration, and the followers come
up to speed a second or two later, in the draft. The "air share implied" column takes each rider's own
speed and acceleration. The engine gives a group one speed and one acceleration, so the follower's share
is fitted on that (`folfit.py`). Per second, the group's speed and acceleration are the attacker's, the
attacker pays the front's air (1 − 0.03 × the draft that shows in the speed), and the follower pays r ×
that. The fitted r reproduces the real watts ratio:

| | real F ÷ A, W | the engine today | r [95 % CI] |
|---|---|---|---|
| all | 0.819 | 0.990 | **0.703 [0.691, 0.714]** |
| moves 15 s+ | 0.830 | 0.990 | 0.720 [0.710, 0.731] |
| flat / 2–5 % / 5 %+ | 0.772 / 0.890 / 0.934 | 0.989 / 0.987 / 1.004 | 0.708 / 0.729 / 0.555 |
| < 15 s / 15–30 / 30–60 / 60 s+ | | | 0.457 / 0.640 / 0.727 / 0.749 |
| 1st wheel / 2nd / 3rd+ | | | 0.715 / 0.705 / 0.700 |

So r ≈ 0.70 on the flat and up to 5 %, and for every place behind the attacker.

### What was built (removed)

- `engine.ts`: `Intent.front` (a move's attacker, natural or the plan's). When a rider with it sets the
  group's pace, they pay `aeroFront` (1 − PLACE_SHARE[0] × draftNet) and every other member pays
  `moveDraft` × that, in place of everyone paying the group's average `aeroShare`. `draft.ts` `frontShare`.
- `options.ts`: `moveDraft` (MOVE_DRAFT 0.70) and R5 (R4 with letGo 1.25), in W3.

**letGo, refitted on the training moves** (TASK-49's twelve numbers: the attacker clear, the group whole,
the others with the attacker, at +30 / +60 / +120 / +300 s; 700 training races, 10 runs; RMSE against real):

| Variant | RMSE | clear at +120 s (real 0.118) | whole at +30 s (real 0.79) |
|---|---|---|---|
| W3 today (R4, letGo 3) | 0.0564 | 0.107 | 0.81 |
| draft 0.70, letGo 3 | 0.0813 | 0.040 | 0.87 |
| draft 0.70, letGo 2 / 1.75 | 0.0635 / 0.0549 | | |
| draft 0.70, letGo 1.5 | 0.0460 | 0.083 | 0.84 |
| **draft 0.70, letGo 1.25** | **0.0454** | | |
| draft 0.70, letGo 1 | 0.0668 | 0.121 | 0.75 |

The front-block yardstick on the training races (60 runs) was worse than W3 for every variant: per-rider
Brier 0.1957 against 0.1974 (draft 0.8, letGo 1.5) to 0.2062 (draft 0.7, letGo 2). Only letGo 1.25 kept the
block's size (3.40 against W3's 3.40, real 3.09). letGo 1.25 went to the gate on its move fit.

### The front block (TASK-49's yardstick, 2,785 held races, 60 runs)

The head's run reproduces TASK-49's numbers exactly (3.49, 0.536, 0.1973, 0.796).

| | real | W3 (head) | draft + R5 | draft alone (letGo 3) |
|---|---|---|---|---|
| block 1 km out, all | 3.22 | 3.49 | 3.50 | 4.44 |
| hilly / flat / crit / uphill finish | 2.71 / 3.77 / 3.56 / 3.38 | 2.97 / 4.04 / 4.04 / 3.17 | 3.10 / 3.92 / 3.94 / 3.28 | |
| Innsbruckring | 2.70 | 3.02 | 3.09 | |
| P(real winner in it) | 0.96 | 0.536 | 0.507 | 0.630 |
| per-rider Brier / within-race AUC | | 0.1973 / 0.796 | 0.1992 (+0.002 \*) / 0.786 | 0.2165 / 0.794 |
| back in the block after a top, < 5 s / 5–15 s | 0.460 / 0.130 | 0.367 / 0.085 | **0.399 / 0.104** | 0.339 / 0.088 |
| leaving it on early flats (→ a % mark) | 0.128 | 0.147 | 0.174 | |
| leaving it on a climb, foot → top, mid / late | 0.146 / 0.179 | 0.101 / 0.079 | 0.099 / 0.081 | |
| the last mark to 1 km out | 0.162 | 0.078 | 0.092 | |
| block share at tops, 25–50 % / 50–75 % | 0.618 / 0.483 | 0.562 / 0.429 | 0.559 / 0.436 | 0.667 / 0.535 |

Regrouping after tops moves a third of the way to real (TASK-51's gap). But with letGo down, more riders
leave the block early on the flats (0.147 → 0.174, real 0.128), and these are the wrong ones: the block's
membership is forecast worse.

### The deciding gate: the 2,785 held races

Six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests. The base is today's head run
(TASK-55's `h-new2full`). The head bundle is byte-identical to TASK-55's, and on six races its rows
reproduce the run exactly. The chance as shown (TASK-48's temperature) and as counted:

| Checkpoint | head | new | Δ shown [95 % CI] | Δ counted [95 % CI] |
|---|---|---|---|---|
| start | 0.1607 | 0.1618 | +0.0011 [−0.0006, +0.0027] | +0.0014 [−0.0002, +0.0030] |
| 25 % | 0.1465 | 0.1456 | −0.0009 [−0.0025, +0.0007] | −0.0003 [−0.0018, +0.0012] |
| 50 % | 0.1248 | 0.1239 | −0.0009 [−0.0021, +0.0004] | −0.0006 [−0.0018, +0.0006] |
| 75 % | 0.0978 | 0.0974 | −0.0004 [−0.0011, +0.0003] | −0.0004 |
| 90 % | 0.0841 | 0.0839 | −0.0002 [−0.0005, +0.0002] | −0.0002 |
| 1.5 km | 0.0812 | 0.0813 | +0.0001 [−0.0002, +0.0003] | +0.0001 |
| **mean** | **0.1159** | **0.1157** | **−0.0002 [−0.0009, +0.0005]** | +0.0000 [−0.0007, +0.0007] (0.1158 → 0.1159) |

| Type / finish | n | head | new | Δ shown [95 % CI] | Δ counted |
|---|---|---|---|---|---|
| hilly | 803 | 0.1073 | 0.1072 | −0.0001 [−0.0010, +0.0009] | |
| rolling | 737 | 0.1169 | 0.1165 | −0.0005 [−0.0016, +0.0007] | |
| flat | 690 | 0.1241 | 0.1221 | **−0.0021 [−0.0042, −0.0001] \*** | −0.0017 (n.s.) |
| crit | 473 | 0.1250 | 0.1277 | **+0.0027 [+0.0008, +0.0046] \*** | +0.0029 \* |
| mountain | 82 | 0.0673 | 0.0672 | −0.0001 [−0.0010, +0.0009] | |
| flat finish | 2,516 | 0.1162 | 0.1160 | −0.0001 [−0.0009, +0.0006] | |
| uphill finish | 269 | 0.1130 | 0.1121 | −0.0009 [−0.0026, +0.0008] | |
| crit / flat | 463 | 0.1263 | 0.1289 | **+0.0027 [+0.0008, +0.0047] \*** | +0.0029 \* |
| hilly / uphill | 207 | 0.1177 | 0.1160 | −0.0018 [−0.0037, +0.0001] | −0.0016 |
| rolling / uphill | 43 | 0.1176 | 0.1196 | +0.0020 [−0.0038, +0.0081] | +0.0022 |
| crit / uphill, mountain / uphill | 10, 9 | | | +0.0022, +0.0014 (n.s.) | |

By checkpoint the crits lose +0.0077 at the start, +0.0027 at 25 %, then +0.0005 to +0.0023. Flat courses gain
at every checkpoint up to 75 % (−0.0026 / −0.0032 / −0.0039 / −0.0020). Crits gave back TASK-49's gain
(−0.0026 \*): there moves are the race, and with the draft and less fight the moves split the field in
other places than the real ones.

- **courseBench** (the 1,081 current-epoch races among them): 0.1130 → 0.1125 (−0.0005 [−0.0015, +0.0004]).
  Hilly −0.0005, rolling −0.0009, flat −0.0014, crit +0.0017 [−0.0004, +0.0039], mountain −0.0011. Hilly /
  uphill −0.0030 \*, mountain / flat −0.0017 \*, crit / uphill +0.0079 \* (n 4). No route of 15+ races is
  significantly different; Innsbruckring +0.0001.
- **The 307 bench**: 0.1175 → 0.1179 (+0.0004 [−0.0010, +0.0018]); start +0.0007 [−0.0014, +0.0027].
- **TASK-52's third sample** (1,200 current-epoch races, the start): 0.1624 → 0.1618 (−0.0006 [−0.0028,
  +0.0015]).

### The plan yardstick (TASK-38's rows, held, 2,000 decisive climbs, 100 runs)

| | head | new | real |
|---|---|---|---|
| sim's own I, < 1 min / 1–3 min / 3 min+ / finale | 1.139 / 1.109 / 1.028 / 1.083 | 1.136 / 1.097 / 1.020 / 1.081 | 1.422 / 1.163 / 1.020 / 1.081 |
| dropped, sim's own, same classes | 0.047 / 0.195 / 0.338 / 0.256 | 0.045 / 0.195 / 0.330 / 0.251 | 0.069 / 0.207 / 0.332 / 0.307 |
| calibration slope, all / < 1 / 1–3 / 3+ / finale | 0.41 / 0.36 / 0.27 / 0.41 / 0.78 | 0.27 / 0.28 / 0.23 / 0.09 / 0.90 | 1 |
| place lever +0.1, 3 min+ / finale | −0.033 / +0.003 | −0.039 / +0.002 | |
| selection lever 3 min+, +0.1 / at real I (real +0.077) | +0.009 / +0.016 | +0.012 / +0.021 | |
| win Brier from the foot, ctx / real I / own | 0.1206 / 0.1204 / 0.1197 | 0.1204 / 0.1208 / 0.1200 | |

Paired slopes (head − new): all +0.14 [−0.18, +0.44], 3 min+ +0.31 [−0.12, +0.81], finale −0.12: none
significant. The long-climb selection lever moves a little towards real.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers)

The sim alone, 400 runs, riders shuffled, ZwiftPower bests, head → new. The front block (riders within 2 s
of the first, chained) and the winner's P(in it):

| Mark | real block | block | the winner (CP 3.03) in it |
|---|---|---|---|
| lap 1, Leg Snapper's foot | 10 | 8.25 → 7.72 | 0.76 → 0.73 |
| lap 1, top | 10 | 6.43 → 6.47 | 0.54 → 0.60 |
| lap 2, foot | 8 | 5.14 → 5.03 | 0.21 → 0.30 |
| lap 2, top | | 3.38 → 3.37 | 0.12 → 0.18 |
| 1 km out | 8 | 3.29 → 3.43 | **0.08 → 0.16** |
| the last top | 4 | 1.45 → 1.42 | 0.02 → 0.03 |

(With the draft and letGo 3: 1 km out 4.16 riders, the winner 0.18.) Per rider, W3 with vELO runs (400),
the expected place and rank, and the sim alone's W/kg on the three ascents (real: 5.11 / 5.09 / 7.70 for the
winner):

| Real | Side | CP | sim W/kg, head → new | P(block 1 km out) | Expected place | Rank |
|---|---|---|---|---|---|---|
| 1 | home | 3.03 | 4.01 / 3.60 / 5.39 → 4.19 / 3.76 / 5.36 | 0.08 → 0.16 | 7.78 → 7.53 | 10 → 10 |
| 2 | home | 3.35 | 4.16 / 3.97 / 5.37 → 4.25 / 4.06 / 5.48 | 0.28 → 0.31 | 5.76 → 5.78 | 7 → 7 |
| 3 | away | 3.62 | 4.35 / 4.31 / 6.11 → 4.40 / 4.36 / 6.25 | 0.54 → 0.50 | 4.42 → 4.53 | 4 → 4 |
| 4 | away | 3.33 | 4.05 / 3.88 / 4.87 → 4.13 / 3.93 / 4.91 | 0.37 → 0.36 | 4.40 → 4.51 | 3 → 3 |
| 5 | away | 3.53 | 4.22 / 4.12 / 5.52 → 4.27 / 4.17 / 5.62 | 0.47 → 0.46 | 4.68 → 4.77 | 5 → 5 |
| 6 | home | 2.92 | 3.75 / 3.49 / 4.47 → 3.85 / 3.53 / 4.52 | 0.13 → 0.14 | 7.59 → 7.49 | 9 → 9 |
| 7 | home | 3.08 | 3.81 / 3.62 / 4.61 → 3.90 / 3.66 / 4.64 | 0.29 → 0.31 | 5.65 → 5.61 | 6 → 6 |
| 8 | away | 3.49 | 4.24 / 4.14 / 5.42 → 4.32 / 4.17 / 5.50 | 0.37 → 0.40 | 4.25 → 4.28 | 2 → 1 |
| 9 | home | 3.20 | 4.11 / 3.92 / 5.47 → 4.19 / 4.00 / 5.59 | 0.31 → 0.36 | 6.32 → 6.16 | 8 → 8 |
| 10 | away | 3.67 | 4.11 / 4.02 / 4.70 → 4.15 / 4.01 / 4.72 | 0.46 → 0.44 | 4.16 → 4.35 | 1 → 2 |

Home win 8.1 % → 10.0 % (home won, 30:25). The weak home riders hold the wheel a little longer, and the
winner reaches the last km in the block twice as often. But the sim's block still breaks up from lap 1's top
(6.5 riders, real 10). The sim's riders climb the Leg Snapper a full W/kg below the real ones (1.2–1.4 ×
CP against 1.5–1.7 × CP), and the sprint model then ranks him last.

### What it means, and next

- **The follower's draft is real and large, and the engine lacks it.** On a move's wheel riders pay 0.82
  of the attacker's watts, and in the engine's physics their air is 0.70 of the attacker's. The engine
  charges both the same. That mechanism is measured and stays true. But putting it in alone shifts how
  moves resolve. It needs the fight for the wheel refitted with it, and the pair forecasts block
  membership worse (training and held) and crits worse.
- **Why the crits:** the draft makes every move cheap to follow, so with letGo 1.25 the sim's splits
  come from who lets a move go (a coin per rider: TYPICAL follow 0.36), not from who can't follow. On
  crits, where moves are the race, the forecast at the start leans more on that coin. Real riders who let
  a move go mostly come back (79 % whole at +30 s). In the sim, riders now let it go and lose the wheel at
  1.25 × their pace.
- **Better plan:**
  1. **Draft with the decision to follow taken from the legs, not a coin.** Keep `moveDraft` 0.70, and
     keep letGo at 3 (no refit). Make the draws that make the block too big go instead: the attacker's
     move length and power (TASK-49's spread) and the share of moves made at all (8.7 per race with the
     draft against 7.3; real 8.9). Then fit who lets a move go on real moves by W′ left and CP against the
     attacker (training digests: `follow` by rider state), in place of TYPICAL's flat 0.36. Gate:
     TASK-49's move table and the block's per-rider Brier on training, then the 2,785.
  2. **The draft in normal groups too.** The implied air in real moves (followers 0.78 of full, the front
     0.95) says the engine's group average (0.88 for eight riders) is too high for those sitting in. That
     moved the pace calibration (TASK-37), so it needs refitting with it.
  3. Innsbruckring's miss is now mostly the climbs' intensity (TASK-51) and the block splitting at lap
     1's top, more than the draft.

Scratch (none in git): `t53/` (`fol.ts` + `fol.jsonl` the real moves, `folan.py` / `folan.txt`,
`folfit.py` / `folfit.txt` the fit; `code.patch` the change; `ys/` the move table (`out/mv-*.jsonl`), the
front block (`out/ys-*.jsonl`, `out/tr-*.jsonl`, `an-*.txt`, `tr-*.txt`); `big/` the gate (`new`, `b307-new`,
`c3-new`; `base*` link to TASK-55's), `new-score.txt`, `new-nt-score.txt`, `cb-score.txt`, `critcp.py`;
`py/` the plan yardstick; `inno53.ts` + `inno-*.json` Innsbruckring). The scratch worktrees are removed.

## TASK-54: more selection on climbs after halfway (11 Nov): not landed

**Outcome.** On the training races the sim loses fewer riders from the front block on listed climbs after
halfway because **its moves dry up late in the race and real ones don't**. Real moves (the analysis's attacks
and counters, 1,972 training races) come about evenly along the race, 0.9 to 1.3 per tenth, more of them on
climbs after halfway. The sim makes 1.26 in the first tenth and then fewer and fewer, down to 0.51 in the last.
Three things in the moves cause it. TYPICAL's `attackWhere` comes from 8 races and puts too few moves late:
0.32 / 0.38 / 0.22 / 0.08, against 0.286 / 0.345 / 0.268 / 0.101 on the training races. `attackPlan` takes
the third before the last 10 % as 0.3 long, but it is 0.23 long, so it gets 22 % fewer moves than its share.
And a move needs half a W′ (`ATTACK_WBAL`). As W′ falls through the race, that gate rejects a quarter of the
sim's attempts on the flat and two fifths on climbs after halfway. Real riders launch a third of their moves
with less than half a W′ (a tenth with less than a quarter). Real moves on late climbs also split more:
block riders with a move on the climb are out at its top in 0.31 of cases from halfway on, against 0.25 before
it. The drop draw itself stays level along the race, and so does the real drop model's chance on real inputs.
Moves timed as real ones (`moveTiming`: the training shares, each part at its own length, no W′ gate)
make the real number of moves late, and the losses on climbs from 50 to 90 % rise from 4.5 to 6.0 per
rider-hour (real 6.7). Early flats stay near real (3.09 → 2.87, real 3.09). **But on the 2,785 held races
the forecast is worse:** 0.1159 → 0.1173, +0.0015 [+0.0009, +0.0021] \*, with rolling, flat, hilly and
mountain all significantly worse. With the W′ gate kept (only the moves' timing), the mean ties at +0.0002
[−0.0001, +0.0005], but rolling and flat are significantly worse (+0.0007 \* each). **Removed.**

### Where real and sim riders leave the block on climbs (`lc.ts`, `lcan.py`, `attk.ts`; training races only)

TASK-49's 700 training races with every rider's stream; the sim alone from the start, 20 runs each, riders
shuffled, ZwiftPower bests. For each listed climb (laps unrolled), every rider in the front block at its foot
(the 2 s chain from the first) who reaches its top. **out**: not in the block at the top. **pR**: the drop
model (`needDrop`, as the sim uses it) on the real inputs. Those are W′ at the foot (Skiba on the sim's CP and
W′), the block's pace up the climb (the median W/kg of those still in it at the top) and its duration. **p S /
drawn**: the sim's own drop chance and its draws, worked out as `decide` does. **out ¬drawn**: lost without a
drop draw (moves, the debt release, the sprint). **needM**: the need from the pace table that `decide` uses;
**need**: the need from the pace actually ridden. **I blk**: the block's median power ÷ CP. Duration is the
real one. Phase is the foot's share of the race: early under 50 %, mid 50–90 %, late 90 %+.

| Cell | n real | out real | out sim | pR | p sim | drawn & out | out ¬drawn | W′ real / sim | need real / sim / needM | I blk real / sim |
|---|---|---|---|---|---|---|---|---|---|---|
| early | 8,320 | 0.166 | 0.147 | 0.096 | 0.073 | 0.061 | 0.086 | 0.77 / 0.73 | 0.76 / 0.71 / 0.66 | 1.21 / 1.11 |
| early, < 1 min | 4,045 | 0.076 | 0.057 | 0.045 | 0.025 | 0.018 | 0.039 | 0.73 / 0.73 | 0.65 / 0.58 / 0.54 | 1.31 / 1.12 |
| early, 1–3 min | 3,208 | 0.179 | 0.185 | 0.132 | 0.102 | 0.084 | 0.100 | 0.80 / 0.72 | 0.83 / 0.80 / 0.74 | 1.14 / 1.11 |
| early, 3 min+ | 1,067 | 0.464 | 0.380 | 0.178 | 0.174 | 0.158 | 0.222 | 0.85 / 0.75 | 0.96 / 0.97 / 0.90 | 1.04 / 1.06 |
| mid | 4,518 | 0.201 | 0.133 | 0.101 | 0.074 | 0.064 | 0.069 | 0.68 / 0.66 | 0.77 / 0.71 / 0.64 | 1.18 / 1.08 |
| mid, < 1 min | 2,189 | 0.087 | 0.044 | 0.051 | 0.027 | 0.020 | 0.024 | 0.63 / 0.65 | 0.65 / 0.56 / 0.52 | 1.28 / 1.09 |
| mid, 1–3 min | 1,528 | 0.208 | 0.141 | 0.138 | 0.101 | 0.088 | 0.053 | 0.71 / 0.68 | 0.85 / 0.78 / 0.71 | 1.12 / 1.09 |
| mid, 3 min+ | 801 | 0.498 | 0.363 | 0.170 | 0.153 | 0.141 | 0.222 | 0.75 / 0.67 | 0.95 / 0.96 / 0.85 | 1.03 / 1.05 |
| mid, < 4 % / 4–6 % / 6 %+ | 3,557 / 693 / 268 | 0.171 / 0.291 / 0.362 | 0.114 / 0.190 / 0.251 | | | | | | 1.06 / 0.80 / 0.93 (need real / needM, 6 %+) | 1.53 / 1.23 (6 %+) |
| late | 881 | 0.194 | 0.121 | 0.109 | 0.055 | 0.043 | 0.078 | 0.66 / 0.66 | 0.77 / 0.73 / 0.59 | 1.31 / 1.29 |
| late, < 1 min | 597 | 0.141 | 0.067 | 0.078 | 0.022 | 0.013 | 0.054 | 0.62 / 0.64 | 0.72 / 0.66 / 0.51 | 1.40 / 1.35 |
| late, 1–3 min | 252 | 0.298 | 0.197 | 0.181 | 0.123 | 0.101 | 0.095 | 0.71 / 0.69 | 0.85 / 0.84 / 0.72 | 1.13 / 1.17 |

(Early by grade: < 4 % 0.149 / 0.122, 4–6 % 0.204 / 0.210, 6 %+ 0.364 / 0.410, real / sim.)

- **The drop draw is not what falls.** The sim's drop chance and its draws are the same before and after
  halfway (0.073 / 0.074), and so is the drop model's chance on the real inputs (0.096 / 0.101). Real riders'
  W′ at the foot falls from 0.77 to 0.68, the sim's from 0.73 to 0.66: the debt state is real. Real
  losses rise from 0.166 to 0.201. The sim's fall from 0.147 to 0.133, all of it in losses without a draw
  (0.086 → 0.069; 1–3 min climbs 0.100 → 0.053).
- **The moves (`lc.ts`, a move in the rider's group launched from 20 s before the foot to the top):**

  | | early | mid | late |
  |---|---|---|---|
  | block riders with a move on the climb, real / sim | 0.489 / 0.473 | 0.528 / 0.318 | 0.362 / 0.190 |
  | out of the block, with a move, real / sim | 0.248 / 0.189 | 0.306 / 0.203 | 0.260 / 0.145 |
  | out of the block, without one, real / sim | 0.087 / 0.109 | 0.084 / 0.101 | 0.157 / 0.116 |
  | moves launched per block rider and climb, real / sim | 0.079 / 0.072 | 0.110 / 0.063 | 0.083 / 0.038 |

  Without a move, real and sim riders leave the block about as often. The gap after halfway is in the moves:
  fewer of them, and each splits less.
- **When moves come** (all moves from groups of 2+, per race, by tenth of the race; real 1,972 training races
  in `attk.ts`, the per-race rows on the 700):

  | Tenth | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | all |
  |---|---|---|---|---|---|---|---|---|---|---|---|
  | real | 0.88 | 1.11 | 1.18 | 1.12 | 1.20 | 1.32 | 1.28 | 1.16 | 1.26 | 1.01 | 11.5 |
  | sim (W3) | 1.26 | 1.01 | 0.92 | 0.95 | 0.97 | 1.03 | 0.84 | 0.63 | 0.62 | 0.51 | 8.7 |
  | the parts at their own lengths | 1.18 | 0.96 | 0.87 | 0.90 | 0.92 | 0.96 | 0.87 | 0.80 | 0.77 | 0.51 | 8.7 |
  | + training shares (`where`) | 1.06 | 0.88 | 0.81 | 0.83 | 0.85 | 0.90 | 0.90 | 0.94 | 0.89 | 0.61 | 8.7 |
  | + W′ gate ¼ | 1.11 | 1.01 | 0.96 | 0.99 | 1.02 | 1.07 | 1.06 | 1.10 | 1.03 | 0.71 | 10.1 |
  | + no W′ gate (`moveTiming`) | 1.13 | 1.08 | 1.04 | 1.08 | 1.11 | 1.16 | 1.15 | 1.17 | 1.09 | 0.75 | 10.8 |

  Real attackers' W′ at launch: under ½ in 33 % of moves (6 % in the first tenth, 33–40 % from the third on),
  under ¼ in 11 %, under 0.1 in 5 %. Without the gate, the sim's launches are under ½ in 22 %, under ¼ in 7 %
  and under 0.1 in 2 %. With the gate at ½ there are none.
- **The pace (a second, smaller cause):** `decide`'s need comes from the pace table, which is lower for
  smaller groups (on 6 %+ grades 1.1–1.4 × CP for 2–3 riders, 1.5–2.1 for 7+). The groups on late climbs are
  smaller, so the need it sees falls from 0.66 to 0.59, while the pace actually ridden stays at 0.71–0.73
  (real 0.76–0.77). On mid-race 6 %+ climbs the block rides 1.23 × CP, real 1.53. Not changed here
  (TASK-51 made the short climbs' pace real, and the forecast lost).

### What was built (removed; `code.patch`)

`moveTiming: { where, wbal }` in W3 (`MOVE_TIMING`: 0.286 / 0.345 / 0.268 / 0.101, wbal 0). `behaviour.ts`
used `where` as TYPICAL's `attackWhere`. `racing.ts` `attackPlan` spread each part's share over the part's
own length (1/3, 1/3, 0.233, 0.1), and `naturalAttack` needed `wbal` of W′ in place of ½.

Training yardsticks (TASK-49's 700 training races; losses per rider-hour in the block, 5 runs; the move
table, 10 runs):

| | real | W3 | parts + where | + W′ gate ¼ | + no gate (`moveTiming`) | the same, letGo 4 / 5 |
|---|---|---|---|---|---|---|
| listed climb, < 50 % / 50–90 % / 90 %–1 km | 6.54 / 6.72 / 6.63 | 6.07 / 4.52 / 3.70 | | 6.35 / 5.69 / 3.94 | 6.66 / 6.01 / 4.06 | 6.38 / 5.78 / 4.08, 6.34 / 5.84 / 3.76 |
| flat, < 50 % / 50–90 % / 90 %–1 km | 3.09 / 2.81 / 3.00 | 3.09 / 2.31 / 1.62 | | 2.83 / 2.95 / 2.23 | 2.87 / 2.96 / 2.10 | 2.49 / 2.61 / 1.81, 2.24 / 2.30 / 1.77 |
| all | 3.61 | 3.28 | | 3.40 | 3.49 | 3.14, 2.94 |
| move table RMSE (TASK-49's twelve numbers) | | 0.056 | | 0.062 | 0.067 | 0.065, 0.065 |
| out of the block on a climb, early / mid / late (`lc.ts`) | 0.166 / 0.201 / 0.194 | 0.147 / 0.133 / 0.121 | 0.138 / 0.146 / 0.130 | 0.150 / 0.155 / 0.127 | 0.155 / 0.157 / 0.127 | |

More moves late split the move table's groups more often at +120 and +300 s (whole 0.52 / 0.40 → 0.50 / 0.37,
real 0.62 / 0.47). A higher letGo doesn't bring that back, and it takes the flats below real, so letGo stays at 3.
`moveTiming` (no gate) went to the gate because it is the fit on training: real launch W′, real timing, and
the loss rates nearest real. Parts + where (the gate at ½) went too, as the cheaper half.

### The deciding gate: the 2,785 held races

Six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests. The base is the head's run
(TASK-55's `h-new2full`). The head bundle differs from TASK-55's only in a path comment, and on six races its
rows reproduce the run exactly. The chance as shown (TASK-48's temperature) and as counted:

| Checkpoint | head | `moveTiming` | Δ shown [95 % CI] | parts + where (gate ½) | Δ shown [95 % CI] |
|---|---|---|---|---|---|
| start | 0.1607 | 0.1616 | +0.0009 [+0.0001, +0.0017] \* | 0.1605 | −0.0002 [−0.0008, +0.0005] |
| 25 % | 0.1465 | 0.1490 | +0.0025 [+0.0014, +0.0037] \* | 0.1466 | +0.0001 [−0.0007, +0.0009] |
| 50 % | 0.1248 | 0.1274 | +0.0026 [+0.0014, +0.0039] \* | 0.1252 | +0.0004 [−0.0004, +0.0012] |
| 75 % | 0.0978 | 0.0996 | +0.0018 [+0.0005, +0.0030] \* | 0.0986 | +0.0008 [+0.0001, +0.0015] \* |
| 90 % | 0.0841 | 0.0846 | +0.0005 [−0.0001, +0.0012] | 0.0842 | +0.0001 [−0.0003, +0.0005] |
| 1.5 km | 0.0812 | 0.0817 | +0.0005 [−0.0001, +0.0010] | 0.0814 | +0.0002 [−0.0001, +0.0004] |
| **mean** | **0.1159** | **0.1173** | **+0.0015 [+0.0009, +0.0021] \*** | **0.1161** | **+0.0002 [−0.0001, +0.0005]** |
| mean, as counted | 0.1158 | 0.1172 | +0.0014 [+0.0008, +0.0019] \* | 0.1161 | +0.0002 [−0.0001, +0.0005] |

| Type / finish | n | `moveTiming` Δ [95 % CI] | parts + where Δ [95 % CI] |
|---|---|---|---|
| hilly | 803 | +0.0009 [+0.0000, +0.0019] \* | −0.0001 [−0.0006, +0.0004] |
| rolling | 737 | +0.0023 [+0.0012, +0.0033] \* | +0.0007 [+0.0001, +0.0013] \* |
| flat | 690 | +0.0028 [+0.0013, +0.0044] \* | +0.0007 [+0.0001, +0.0014] \* |
| crit | 473 | −0.0008 [−0.0023, +0.0007] | −0.0005 [−0.0013, +0.0003] |
| mountain | 82 | +0.0011 [+0.0001, +0.0023] \* | −0.0005 [−0.0013, +0.0003] |
| flat finish | 2,516 | +0.0015 [+0.0009, +0.0022] \* | +0.0003 [−0.0001, +0.0006] |
| uphill finish | 269 | +0.0009 [−0.0006, +0.0025] | +0.0001 [−0.0007, +0.0010] |
| rolling / flat | 694 | +0.0022 \* | +0.0007 \* |
| hilly / flat | 596 | +0.0011 \* | −0.0002 |
| mountain / flat | 73 | +0.0014 \* | −0.0006 |
| hilly / uphill, rolling / uphill | 207, 43 | +0.0005, +0.0041 (n.s.) | +0.0001, +0.0004 |

The forecast is neither sharper nor duller (mean |p − ½| per checkpoint within 0.004). It discriminates
less: the extra moves after halfway add spread that real races don't carry into the result. Its calibration
slopes fall a little (start 0.99 → 0.96, 25 % 0.97 → 0.92).

- **courseBench** (the 1,081 current-epoch races): `moveTiming` 0.1130 → 0.1140, +0.0010 [+0.0002, +0.0018] \*;
  rolling +0.0020 \*, flat +0.0019, hilly +0.0008, crit −0.0017, mountain +0.0006; R.G.V. and Rolling Highlands
  the worst routes, Innsbruckring −0.0006. Parts + where: 0.1132 (+0.0002).
- **The 307 bench** (`moveTiming`): 0.1175 → 0.1184, +0.0008 [−0.0007, +0.0022]; start +0.0002.
- **TASK-52's third sample** (1,200 current-epoch races, the start): 0.1624 → 0.1635, +0.0012 [+0.0001,
  +0.0024] \*.

### The front block (TASK-49's yardstick, 2,785 held races, 60 runs, `moveTiming`)

| | real | W3 (head) | `moveTiming` |
|---|---|---|---|
| block 1 km out, all / hilly / flat / crit / uphill finish | 3.22 / 2.71 / 3.77 / 3.56 / 3.38 | 3.49 / 2.97 / 4.04 / 4.04 / 3.17 | 3.08 / 2.51 / 3.64 / 3.68 / 2.77 |
| Innsbruckring | 2.70 | 3.02 | 2.71 |
| P(real winner in it) | 0.96 | 0.536 | 0.497 |
| per-rider Brier / within-race AUC | | 0.1973 / 0.796 | 0.1963 (−0.001, n.s.) / 0.797 |
| leaving the block on a climb, foot → top: early / mid / late | 0.148 / 0.146 / 0.179 | 0.124 / 0.101 / 0.079 | 0.128 / 0.119 / 0.096 |
| the last mark to 1 km out | 0.162 | 0.078 | 0.118 |
| leaving it on flats to a % mark, early / mid | 0.128 / 0.171 | 0.147 / 0.177 | 0.140 / 0.190 |
| back in the block after a top, < 5 s / 5–15 s | 0.460 / 0.130 | 0.367 / 0.085 | 0.342 / 0.082 |
| block share at tops, 50–75 % / 75–90 % / 90 %+ | 0.483 / 0.370 / 0.302 | 0.429 / 0.374 / 0.347 | 0.411 / 0.339 / 0.307 |

Late selection moves a fifth to a half of the way to real, and the block 1 km out goes from a quarter rider too
big to a seventh too small. The early flats stay where TASK-49 put them. But fewer riders come back after a
top than before, and the real winner is in the block less often.

### The plan yardstick (TASK-38's rows, held, 2,000 decisive climbs, 100 runs)

| | head | `moveTiming` | real |
|---|---|---|---|
| sim's own I, < 1 min / 1–3 min / 3 min+ / finale | 1.139 / 1.109 / 1.028 / 1.083 | 1.143 / 1.117 / 1.027 / 1.085 | 1.422 / 1.163 / 1.020 / 1.081 |
| dropped, sim's own, same classes | 0.047 / 0.195 / 0.338 / 0.256 | 0.053 / 0.243 / **0.415** / 0.283 | 0.069 / 0.207 / 0.332 / 0.307 |
| calibration slope, all / < 1 / 1–3 / 3+ / finale | 0.41 / 0.36 / 0.27 / 0.41 / 0.78 | 0.47 / 0.06 / 0.49 / 0.39 / 1.04 | 1 |
| place lever +0.1, 3 min+ / finale | −0.033 / +0.003 | −0.019 / −0.004 | |
| selection lever 3 min+, +0.1 / at real I (real +0.077) | +0.009 / +0.016 | **+0.002 / +0.014** | |
| front group's rank correlation, ctx (all) | 0.421 | 0.407 | |

Paired slopes (head − new): all −0.06 [−0.37, +0.27], 3 min+ +0.02, finale −0.26, none significant; the order
gain from the real intensity under 1 min +0.024 [+0.008, +0.040] \* (worse with the change). The long climbs
now drop a quarter more riders than real ones, mostly to moves the climb's pace doesn't decide. The selection
lever on climbs of 3 min+ falls further from real.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers)

The sim alone, 400 runs, riders shuffled, ZwiftPower bests, head → `moveTiming`. Block size at lap 1's
Leg Snapper foot / top, lap 2's foot / top, 1 km out: 8.25 / 6.43 / 5.14 / 3.38 / 3.29 → 8.44 / 6.40 / 4.97 /
3.17 / 3.12 (real 10 / 10 / 8 / – / 8). Per rider, W3 with vELO runs (400):

| Real | Side | CP | sim W/kg on the three ascents, head → new | P(block 1 km out) | Expected place | Rank |
|---|---|---|---|---|---|---|
| 1 | home | 3.03 | 4.01 / 3.60 / 5.39 → 4.04 / 3.57 / 5.26 | 0.08 → 0.07 | 7.78 → 7.85 | 10 → 10 |
| 2 | home | 3.35 | 4.16 / 3.97 / 5.37 → 4.19 / 3.94 / 5.29 | 0.28 → 0.23 | 5.76 → 5.89 | 7 → 7 |
| 3 | away | 3.62 | 4.35 / 4.31 / 6.11 → 4.38 / 4.29 / 6.01 | 0.54 → 0.50 | 4.42 → 4.47 | 4 → 4 |
| 4 | away | 3.33 | 4.05 / 3.88 / 4.87 → 4.07 / 3.88 / 4.82 | 0.37 → 0.35 | 4.40 → 4.27 | 3 → 2 |
| 5 | away | 3.53 | 4.22 / 4.12 / 5.52 → 4.24 / 4.11 / 5.48 | 0.47 → 0.49 | 4.68 → 4.64 | 5 → 5 |
| 6 | home | 2.92 | 3.75 / 3.49 / 4.47 → 3.78 / 3.47 / 4.45 | 0.13 → 0.12 | 7.59 → 7.55 | 9 → 9 |
| 7 | home | 3.08 | 3.81 / 3.62 / 4.61 → 3.83 / 3.64 / 4.54 | 0.29 → 0.27 | 5.65 → 5.57 | 6 → 6 |
| 8 | away | 3.49 | 4.24 / 4.14 / 5.42 → 4.28 / 4.10 / 5.33 | 0.37 → 0.34 | 4.25 → 4.30 | 2 → 3 |
| 9 | home | 3.20 | 4.11 / 3.92 / 5.47 → 4.14 / 3.89 / 5.36 | 0.31 → 0.27 | 6.32 → 6.35 | 8 → 8 |
| 10 | away | 3.67 | 4.11 / 4.02 / 4.70 → 4.13 / 4.01 / 4.70 | 0.46 → 0.48 | 4.16 → 4.12 | 1 → 1 |

Home win 8.1 % → 7.4 % (home won, 30:25). The weak home riders lose the block a little more often on lap 2.
This race's miss (the field together to the last climb, the climbs ridden at 1.5–1.7 × CP) is the
opposite of more selection.

### What it means, and next

- **The mechanism is found, and fixing it alone costs the forecast.** The sim's late races are too
  quiet because its moves are front-loaded (TYPICAL's shares from 8 races, the last third shortchanged, a W′
  gate real attackers don't have). With real timing the late climbs select more, and the block 1 km out comes
  out at about the real size. But the forecast is worse wherever moves are frequent and climbs aren't
  decisive (rolling, flat), and even the timing alone, with the gate kept, costs rolling and flat courses.
  The extra moves make splits that the sim keeps and real races don't. The regrouping after tops, already
  short (0.37 against 0.46 back from < 5 s), gets shorter (0.34).
- **Selection without regrouping doesn't pay.** That is the fourth time (TASK-45 A, TASK-49's intercept,
  TASK-51 A, now). Each added real selection, and each forecast got worse because the sim's splits stay split.
- **Better plan, in order:**
  1. **TASK-57 first** (the catch-up effect after tops and after moves). Then re-run `moveTiming` on top
     of it: the timing and W′ numbers above are measured and stay. Gate it on TASK-49's comebacks rows as well
     as the 2,785.
  2. **Who launches late, not just how many.** The per-rider shrinkage leans on TYPICAL with only 3 attacks'
     worth. Real riders who attack late on climbs are the stronger climbers (check on training digests: the
     attacker's relT on the climb against the group). The sim draws them at random, so its late moves split
     the wrong riders. Give `attackPlan` a lean towards the rider's own climbing (their relT on the course's
     climbs) before more moves are added.
  3. **The W′ gate as a chance, not a wall**: P(launch | W′) fitted on real attempts (real attackers' W′ at
     launch against the W′ of the riders around them), in place of either ½ or nothing.
  4. The pace that `decide` reads (the table's, falling with group size) against the pace ridden is a smaller
     second cause (late needM 0.59 against a ridden 0.73). Leave it until regrouping is in: TASK-51 shows a
     harder climb alone costs.

Scratch (none in git): `t54/` (`ys/lc.ts` + `lcan.py` the late-climb table, `ys/attk.ts` the real moves,
`ys/out/lc-*` the variants, `ys/out/lo-*`, `mv-*` TASK-49's loss and move tables, `ys/out/ys-new.jsonl` +
`ys/an-new.txt` the front block on the held races; `code.patch` the change with its diagnostic hooks;
`big/` the gate (`new` = `moveTiming`, `v2` = parts + where; `b307-new`, `c3-new`), `*-score.txt`,
`cb-*.txt`; `py/` the plan yardstick; `inno54.ts` + `inno-new.json` Innsbruckring). The scratch worktree is
removed.

## TASK-57: why front groups come back together over a climb's top: the catch-up effect (11 Nov): landed (the sit-up); with TASK-51's A not

**Outcome.** On 7,484 training races with every rider's stream, a group 2–5 s behind the front block at a
listed climb's top is back in it 500 m on in 36 % of cases (W3: 21 %), and a group 5–15 s behind is back 2 km on
in 14 % (W3: 8 %). Away from climb tops the sim's catch-up is real (2–5 s, 500 m on: 0.36 against 0.37).
**What differs is fronts of both teams over a top.** There nobody drives: where the chasers come back, the
front's power over the first 15 s past the top is 12 % lower and the chasers' 12 % higher than where they
don't. Behind a front of both teams, 2–5 s back, real comebacks in 500 m are 0.30, W3's 0.17. The user's
hypothesis holds in part. Lone fronts are caught twice as often as fronts of 4+ (1 km on: 0.30 against
0.14), and more often with more of the race left (lone fronts 0.20 with under 3 km left, 0.34 with 15–25
km). But a lone front doesn't ease: it rides 0.86 × CP against its chasers' 0.79. And the sim already
catches lone fronts about as often (one team in front, 2–5 s: real 0.46 at 1 km, W3 0.51). W′
recovery doesn't explain it: the real catch rate is flat in the front's W′. Neither does the draft: more
draft makes the sim's comebacks rarer, not more frequent.
The engine's new **sit-up** (`SIT_UP`, in W3) models this. Per run and listed climb, with chance 0.3, to
500 m past the top, a group of both teams with a group within 10 s behind eases to 0.85 of its pace, and
that group rides up to it in 30 s. It was fitted on 2,000 training races. On the 2,785 held races it ties
(0.1159 → 0.1158, −0.00001 [−0.0001, +0.0001]), with no type worse. Riders back in the block after a top
go 0.367 → 0.399 from under 5 s (real 0.460) and 0.085 → 0.107 from 5–15 s (real 0.130). So it
**landed**. **With TASK-51's A it still loses** (+0.00046 [+0.0002, +0.0007] \*; crit, mountain and uphill
finishes \*). The sit-up adds nothing to A (A + sit-up against A: +0.00006, n.s.). A is not landed.

### The measurement (`cu/cu.ts`, `an.py`, `ser.py`): the front block and the group behind it

At every listed climb's top (laps unrolled) and every 1 km mark (before the last 1.5 km), the method is as
follows:
- The front block is a 2 s chain of crossing times, and the next group is the cluster behind it.
- When that group's first rider is 2–30 s behind the block's last rider, the event follows that rider 500 m,
  1 km and 2 km on: are they in the block?
- Power ÷ CP is the mean over the next 500 m, for front and chasers. W′ at the mark comes from the stream
  (Skiba, the sim's CP and W′).
- Real data come from the streams, using only races where every rider has one. The sim is W3 alone from the
  start: 20 runs, riders shuffled, ZwiftPower bests, the same marks and the same code.
- The data are training races only: TASK-48's lists (md5 mod 5 ≠ 0) minus the 307 and TASK-52's third
  sample. That is 8,430 races, 7,484 of them with every stream.
- Sample sizes: 14,301 top events in 5,377 races and 72,859 1 km events. Sim events weigh 1 / runs.

| After a top (real / W3), back in the block 500 m / 1 km / 2 km on | n real | real | W3 |
|---|---|---|---|
| 2–5 s behind | 4,850 | 0.365 / 0.416 / 0.450 | 0.207 / 0.340 / 0.362 |
| 5–15 s | 5,268 | 0.040 / 0.081 / 0.141 | 0.016 / 0.040 / 0.084 |
| 15–30 s | 4,183 | 0.000 / 0.003 / 0.014 | 0.000 / 0.000 / 0.003 |
| at a 1 km mark, 2–5 s | 19,912 | 0.355 / 0.387 / 0.399 | 0.367 / 0.395 / 0.389 |
| at a 1 km mark, 5–15 s | 28,331 | 0.055 / 0.092 / 0.137 | 0.041 / 0.077 / 0.129 |

After a top, under 15 s behind, back 1 km on (real / W3):
- **Grade after the top:** descending < −2 % 0.25 / 0.13; −2 to −0.5 % 0.24 / 0.14; flat 0.23 / 0.15;
  rising 0.5–2 % 0.28 / 0.15. The miss is everywhere, largest on descents.
- **Loneliness (the front's size):** 1 rider 0.30 / 0.20; 2–3 riders 0.27 / 0.16; 4+ riders 0.14 / 0.11.
  - Against the chasers: chasers bigger 0.30 / 0.20; the same size 0.29 / 0.15; smaller 0.16 / 0.11.
  - The mix differs too. Real top splits are 41 % lone fronts (W3 20 %), with 4+ chasers in 35 % (W3 22 %):
    real tops are often a rider or two surging over the top ahead of a group. The sim's are a big front
    shedding single riders.
- **Distance left:** real comebacks rise with it, the sim's don't. Tops and 1 km marks together:
  - Lone fronts: 0.20 with under 3 km left, 0.34 with 15–25 km (W3 0.26 → 0.24).
  - Fronts of 2–3: 0.15 → 0.30 (W3 0.16 → 0.22).
  - Fronts of 4+: 0.08 → 0.14 (W3 0.09 → 0.12).
- **Gap:** with the sim at the real mix (per front size × chasers' size × the front one team or both ×
  chasers with a teammate in front or not), W3's 2–5 s comebacks match by 1 km (0.42 against 0.42) but
  lag at 500 m (0.28 against 0.37). From 5–15 s they lag throughout (1 km 0.05 against 0.08, 2 km 0.11
  against 0.14). Half the miss is the mix, half is within the cells.
- **Who is in front (the clearest split), back 500 m / 1 km / 2 km on, real against W3:**

| Front | Chasers | Gap | n real | real | W3 |
|---|---|---|---|---|---|
| both teams | (a teammate in front) | 2–5 s | 2,430 | 0.30 / 0.35 / 0.37 | 0.17 / 0.30 / 0.31 |
| both teams | | 5–15 s | 2,568 | 0.032 / 0.059 / 0.098 | 0.011 / 0.026 / 0.051 |
| one team | with opponents in front | 2–5 s | 1,929 | 0.41 / 0.46 / 0.51 | 0.34 / 0.51 / 0.57 |
| one team | | 5–15 s | 2,317 | 0.039 / 0.084 / 0.152 | 0.030 / 0.078 / 0.174 |
| one team | only its teammates | 5–15 s | 383 | 0.10 / 0.20 / 0.38 | 0.013 / 0.025 / 0.049 |

  Away from tops, fronts of both teams 2–5 s ahead are caught as often in the sim as in real races (0.31 /
  0.33 / 0.33 against 0.33 / 0.35 / 0.33). One-team breaks are caught a little more often in the sim than
  in real races (lone, 2–5 s: 1 km on 0.58 against 0.46).
  - A one-team front with only its own teammates behind waits for them in real races (front 0.75 × CP,
    chasers 0.82). W3's chasers sit in (SIT_IN, 0.69). These are rare, and both sides are one team.
- **Power and W′, after a top, 2–5 s:**
  - The real front rides 0.816 × CP over the next 500 m, its chasers 0.826. W3: 0.848 and 0.847.
  - Over the last 500 m to the top the real front rides 1.20, the chasers 1.14. W3: 1.12 and 1.07.
  - W′ at the top: the real front has 0.25 of it, the chasers 0.30. W3's front has 0.42, its chasers
    0.29. Real chasers are fresher than their front, W3's emptier.
  - The real catch rate is flat in the front's W′ (0.23–0.25 from empty to 0.75 full) and in the
    chasers'. Real power doesn't follow W′ either. **Regeneration is not the miss.**
- **The 30 s before to 90 s after the top** (`ser.py`, 5 s means, 2–5 s behind), split by whether the
  chasers are back 500 m on:

| s from the top | −15 | −5 | 0 | +5 | +10 | +15 | +30 | +60 |
|---|---|---|---|---|---|---|---|---|
| real, back: front / chasers (× CP) | 1.41 / 1.33 | 1.07 / 1.30 | 0.87 / 1.17 | 0.77 / 1.03 | 0.73 / 0.92 | 0.72 / 0.84 | 0.76 / 0.82 | 0.80 / 0.79 |
| real, not back | 1.45 / 1.31 | 1.18 / 1.19 | 0.99 / 1.04 | 0.89 / 0.90 | 0.83 / 0.83 | 0.79 / 0.79 | 0.81 / 0.78 | 0.83 / 0.82 |
| W3, back | 1.11 / 1.11 | 0.96 / 1.06 | 0.85 / 0.96 | 0.78 / 0.89 | 0.74 / 0.83 | 0.73 / 0.81 | 0.78 / 1.04 | 0.82 / 0.91 |
| W3, not back | 1.23 / 1.03 | 1.10 / 0.97 | 0.99 / 0.89 | 0.90 / 0.84 | 0.85 / 0.79 | 0.82 / 0.76 | 0.83 / 0.80 | 0.84 / 0.87 |

  - Real comebacks happen right over the top. The front sits up 12 % below the fronts that ride on, and
    the chasers keep their climbing effort 10–15 s past their own top, 12 % above the chasers who don't
    come back. The gap closes steadily from the top: 2.8 s → 1.5 s at +30 → 0.5 s at +60.
  - W3's comebacks come later, from the regroup's chase at +25 to +55 s. Where they don't come back, W3
    matches the real race: the gap grows 3.0 → 4.8 s in 30 s against 3.0 → 4.6 s.
  - Real comebacks are 37 % of these events, W3's 21 %.

### What was tried on the training races (2,000 of them, 10 runs; back in the block after a top)

Each row gives 500 m / 1 km / 2 km after a top, 2–5 s and then 5–15 s behind; the error is the mean
relative error of the 6 cells at the real mix.

| Variant | 2–5 s | 5–15 s | rel. err | at a 1 km mark (2–5 / 5–15 s, 1 km) |
|---|---|---|---|---|
| real | 0.336 / 0.388 / 0.427 | 0.038 / 0.072 / 0.139 | | 0.388 / 0.088 |
| W3 | 0.206 / 0.338 / 0.354 | 0.017 / 0.041 / 0.086 | 0.255 | 0.396 / 0.077 |
| regroup over every top (reach 10 / 15 / 20 s, 30 s to close, 1 km) | 0.38 / 0.57 / 0.56 | 0.10–0.15 / 0.23–0.38 / 0.26–0.42 | 1.6–3.1 | |
| the same, reach 6–7 s | 0.36–0.38 / 0.49–0.54 / 0.46–0.52 | 0.03–0.05 / 0.06–0.10 / 0.09–0.12 | 0.27–0.46 | |
| dropped riders ride together (ease 0.85–1, hold 1–1.15 ×) | 0.20–0.22 / 0.33–0.36 / 0.34–0.37 | 0.017 / 0.04 / 0.08 | 0.26–0.28 | |
| more draft (the saving × 1.3 / 1.6, TASK-53's measure) | 0.190 / 0.173 at 500 m | 0.016 | 0.25 / 0.22 | 0.380 / 0.355 |
| sit-up over every top (q 0.3–0.5, either team) | 0.23–0.25 / 0.40–0.44 / 0.43–0.47 | 0.03–0.04 / 0.11–0.16 / 0.18–0.26 | 0.33–0.85 | |
| sit-up, fronts of both teams: q 0.3, 10 s, 40 s, 1 km, 0.9 | 0.251 / 0.397 / 0.405 | 0.030 / 0.081 / 0.125 | 0.132 | 0.406 / 0.085 |
| q 0.4, 8 s, 30 s, 500 m, 0.9 | 0.279 / 0.402 / 0.407 | 0.032 / 0.064 / 0.106 | 0.134 | |
| q 0.5, 10 s, 30 s, 500 m, 0.85 | 0.316 / 0.427 / 0.429 | 0.052 / 0.101 / 0.142 | 0.199 | |
| q 1, 7 s, 30 s, 500 m, 0.9 | 0.379 / 0.492 / 0.481 | 0.037 / 0.069 / 0.108 | 0.171 | |
| **q 0.3, 10 s, 30 s, 500 m, 0.85 (SIT_UP)** | **0.271 / 0.390 / 0.399** | **0.039 / 0.077 / 0.119** | **0.093** | 0.404 / 0.083 |

- **A plain regroup over every top** is deterministic. It either does nothing or brings back far too many
  from 5–15 s. Real comebacks are a coin: either the front sits up or it rides on.
- **The draft:** TASK-53's measure says the engine undercharges the followers' air (0.70–0.78 of full
  against the engine's 0.88). More draft makes the sim's comebacks rarer, because its fronts are the bigger
  groups and gain the most. Its fronts would need the real mix first.
- **The sit-up over any front** catches one-team breaks too, and the sim already catches those a little too
  often.

With the sit-up, back in the block after a top, under 15 s behind (500 m / 1 km / 2 km; the same 2,000
training races):

| | real | W3 | sit-up | A | A + sit-up |
|---|---|---|---|---|---|
| front of both teams | 0.14 / 0.18 / 0.21 | 0.07 / 0.12 / 0.14 | 0.12 / 0.18 / 0.19 | 0.04 / 0.08 / 0.10 | 0.09 / 0.14 / 0.16 |
| front of one team | 0.22 / 0.27 / 0.34 | 0.10 / 0.18 / 0.25 | 0.10 / 0.17 / 0.25 | 0.13 / 0.21 / 0.27 | 0.13 / 0.21 / 0.27 |
| front of 1 / 2–3 / 4+, 1 km | 0.29 / 0.27 / 0.12 | 0.19 / 0.15 / 0.11 | 0.19 / 0.20 / 0.16 | 0.26 / 0.12 / 0.06 | 0.26 / 0.17 / 0.12 |
| km left < 5 / 5–10 / 10–20 / 20+, 1 km | 0.18 / 0.24 / 0.23 / 0.28 | 0.14 / 0.13 / 0.14 / 0.14 | 0.19 / 0.18 / 0.18 / 0.18 | 0.14 / 0.12 / 0.11 / 0.10 | 0.18 / 0.17 / 0.15 / 0.16 |
| grade after: descent / flat / rising, 1 km | 0.23 / 0.19 / 0.25 | 0.13 / 0.14 / 0.15 | 0.16 / 0.20 / 0.20 | 0.10 / 0.12 / 0.15 | 0.14 / 0.18 / 0.19 |

- A makes fronts of both teams lose more riders over short climbs, and fewer come back (0.08 at 1 km
  against W3's 0.12). The sit-up gives back most of that (0.14), short of real (0.18).
- Neither the sit-up nor A makes the comebacks rise with the distance left, as real ones do.

### The deciding gate: the 2,785 held races

- Setup: six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests.
- One bundle (`yard-su.mjs`) carries both options. It reproduces TASK-55's run of today's head exactly
  (`t51/big/base2`, 28 races checked bit for bit), and TASK-51's A run (`A2`) too.
- The landed bundle (SIT_UP in W3) reproduces the sit-up run.

| Checkpoint | head | sit-up | Δ [95 % CI] | A | A + sit-up | Δ against head | Δ against A |
|---|---|---|---|---|---|---|---|
| start | 0.1607 | 0.1606 | −0.0001 [−0.0004, +0.0001] | 0.1610 | 0.1610 | +0.0003 [−0.0003, +0.0009] | +0.0000 |
| 25 % | 0.1465 | 0.1466 | +0.0001 [−0.0002, +0.0004] | 0.1468 | 0.1470 | +0.0005 [−0.0003, +0.0012] | +0.0001 |
| 50 % | 0.1248 | 0.1247 | −0.0001 [−0.0003, +0.0001] | 0.1254 | 0.1255 | +0.0007 [+0.0000, +0.0014] \* | +0.0000 |
| 75 % | 0.0978 | 0.0979 | +0.0001 [−0.0001, +0.0002] | 0.0982 | 0.0983 | +0.0004 [−0.0001, +0.0010] | +0.0001 |
| 90 % | 0.0841 | 0.0841 | +0.0000 [−0.0001, +0.0001] | 0.0844 | 0.0844 | +0.0004 [+0.0000, +0.0007] \* | +0.0000 |
| 1.5 km | 0.0812 | 0.0813 | +0.0000 [−0.0001, +0.0001] | 0.0816 | 0.0817 | +0.0005 [+0.0000, +0.0009] \* | +0.0001 \* |
| **mean** | **0.1159** | **0.1158** | **−0.0000 [−0.0001, +0.0001]** | **0.1162** | **0.1163** | **+0.0005 [+0.0002, +0.0007] \*** | +0.0001 [−0.0000, +0.0001] |

- As counted (no temperature): the sit-up 0.1158 → 0.1158 (−0.00001 [−0.0001, +0.0001]); A + sit-up
  0.1158 → 0.1163 (+0.00045 \*). A alone, as in TASK-51: +0.0004 [+0.0001, +0.0007] \*.

| Type / finish | n | sit-up − head | A + sit-up − head |
|---|---|---|---|
| hilly | 803 | +0.0000 [−0.0001, +0.0002] | +0.0003 [−0.0001, +0.0007] |
| rolling | 737 | +0.0000 [−0.0002, +0.0002] | +0.0003 [−0.0003, +0.0010] |
| flat | 690 | −0.0000 [−0.0002, +0.0001] | +0.0004 [−0.0002, +0.0010] |
| crit | 473 | −0.0001 [−0.0003, +0.0002] | **+0.0009 [+0.0000, +0.0018] \*** |
| mountain | 82 | +0.0000 [−0.0005, +0.0004] | **+0.0010 [+0.0003, +0.0017] \*** |
| flat finish | 2,516 | +0.0000 [−0.0001, +0.0001] | **+0.0004 [+0.0001, +0.0007] \*** |
| uphill finish | 269 | −0.0002 [−0.0006, +0.0002] | **+0.0011 [+0.0002, +0.0020] \*** |
| rolling / uphill | 43 | −0.0010 [−0.0028, +0.0005] | +0.0024 [−0.0010, +0.0061] |
| crit / uphill | 10 | +0.0008 [−0.0003, +0.0020] | +0.0027 [−0.0000, +0.0057] |
| mountain / flat | 73 | +0.0000 [−0.0005, +0.0005] | **+0.0011 [+0.0004, +0.0019] \*** |

With the sit-up no type or finish is significantly worse. With A + sit-up, crits, mountains and both finishes are.

- **courseBench** (the 1,081 current-epoch races among them): the sit-up 0.1130 → 0.1130 (−0.0000
  [−0.0002, +0.0001]).
  - By type: hilly −0.0001, rolling +0.0001, flat −0.0001, crit −0.0001, mountain −0.0001, uphill finishes
    −0.0001; rolling / uphill −0.0013 \* (n 15).
  - Innsbruckring −0.0005 [−0.0011, +0.0000].
  - A + sit-up 0.1130 → 0.1134 (+0.0004 [−0.0001, +0.0008]), the same as A alone.
- **The 307 bench:** the sit-up 0.1175 → 0.1177 (+0.0002 [−0.0000, +0.0004]); A +0.0009 \*; A + sit-up
  +0.0010 \*.
- **TASK-52's third sample** (1,200 races, start only; the head's base reproduces TASK-55's): the sit-up
  0.1624 → 0.1622 (−0.0001 [−0.0005, +0.0002]); A +0.0006 (n.s.); A + sit-up +0.0005 (n.s.).

### With TASK-54's moveTiming (its patch, `t54/code.patch`), as the coordinator asked

TASK-54's move timing makes late selection real, and its splits stay split too. The sit-up was tried on top
of it (2,785 held, the same harness; moveTiming alone is TASK-54's run):

| | mean Brier | Δ against head | Δ against moveTiming |
|---|---|---|---|
| moveTiming | 0.1173 | +0.0015 [+0.0009, +0.0021] \* | |
| moveTiming + sit-up | 0.1173 | +0.0015 [+0.0009, +0.0020] \* | −0.0000 [−0.0001, +0.0001] |
| moveTiming + sit-up + A | 0.1180 | +0.0022 [+0.0014, +0.0029] \* | +0.0007 [+0.0004, +0.0010] \* |

- moveTiming + sit-up is worse than the head on hilly, rolling, flat and mountain courses (all \*); crits are
  −0.0008 (n.s.).
- With moveTiming, back in the block after a top goes 0.342 → 0.374 from under 5 s (real 0.460) and 0.082 →
  0.102 from 5–15 s (real 0.130). The block 1 km out is 3.08 → 3.11 riders (real 3.22), and the per-rider
  Brier is 0.1961 (head 0.1968).
- The sit-up gives back a third of the comebacks the new splits lose, and none of their cost.

### TASK-49's front block (2,785 held, 60 runs) and TASK-38's plan yardstick (2,000 held decisive climbs, 100 runs)

| | real | head | sit-up | A | A + sit-up |
|---|---|---|---|---|---|
| block 1 km out | 3.22 | 3.49 | 3.53 | | |
| per-rider Brier / AUC, 1 km out | | 0.1968 / 0.796 | 0.1968 / 0.796 | 0.1968 / 0.797 | **0.1966** / 0.798 |
| back in the block after a top, < 5 s / 5–15 s | 0.460 / 0.130 | 0.367 / 0.085 | **0.399 / 0.107** | 0.347 / 0.064 | 0.387 / 0.084 |
| back after a % mark, < 5 s / 5–15 s | 0.418 / 0.146 | 0.427 / 0.162 | 0.431 / 0.165 | 0.421 / 0.154 | 0.424 / 0.157 |
| leaving the block on a climb, foot → top: early / mid / late | 0.148 / 0.146 / 0.179 | 0.124 / 0.101 / 0.079 | 0.124 / 0.102 / 0.081 | 0.139 / 0.116 / 0.094 | 0.139 / 0.116 / 0.095 |
| block share at tops, 25–50 % / 50–75 % | 0.618 / 0.483 | 0.562 / 0.429 | 0.564 / 0.433 | 0.539 / 0.404 | 0.542 / 0.409 |
| plan yardstick: sim's own I < 1 min / 1–3 min; dropped < 1 min / 1–3 min | 1.422 / 1.163; 0.069 / 0.207 | 1.139 / 1.109; 0.047 / 0.195 | the same | 1.431 / 1.160; 0.068 / 0.212 | the same |
| calibration slope all / < 1 min / 1–3 min / finale | 1 | 0.41 / 0.36 / 0.27 / 0.78 | 0.46 / 0.27 / 0.46 / 0.79 | 0.35 / 0.10 / 0.12 / 0.91 | 0.40 / 0.11 / 0.39 / 0.91 |
| team Brier from the foot, ctx / real I / own | | 0.1206 / 0.1204 / 0.1197 | 0.1205 / 0.1203 / 0.1198 | 0.1202 / 0.1205 / 0.1199 | 0.1201 / 0.1203 / 0.1198 |

- The sit-up acts after the top, so the climb's own rows (intensity, share dropped, selection lever) are
  unchanged, with or without A. **A's drop intercept (+0.25) needs no re-set in the combination.**
- Paired against the head, setting the real intensity under 1 min gains the front group's order 0.009 less
  with the sit-up (head − sit-up +0.009 [+0.001, +0.017] \*; all climbs +0.002, n.s.). That is a small cost
  on the yardstick's noisiest row. No slope differs.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers)

The sim alone, 400 runs: mean W/kg on the three Leg Snappers; expected place and rank with vELO runs
(head → sit-up; A → A + sit-up):

| Real | Side | CP | Real W/kg | Sim head / sit-up | Sim A / A + sit-up | Place (rank): head, sit-up, A, A + sit-up |
|---|---|---|---|---|---|---|
| 1 | home | 3.03 | 5.11 / 5.09 / 7.70 | 4.01 / 3.60 / 5.39 (the same) | 4.91 / 3.95 / 5.35 | 7.78 (10), 7.79 (10), 7.74 (10), 7.71 (10) |
| 2 | home | 3.35 | 5.07 / 5.27 / 7.02 | 4.16 / 3.97 / 5.37 | 5.10 / 4.45 / 5.44 | 5.76 (7), 5.77 (7), 5.90 (7), 5.88 (7) |
| 3 | away | 3.62 | 5.52 / 5.43 / 7.34 | 4.35 / 4.31 / 6.11 | 5.56 / 4.86 / 6.24 | 4.42 (4), 4.40 (4), 4.38 (4), 4.40 (4) |
| 4 | away | 3.33 | 5.15 / 5.04 / 6.92 | 4.05 / 3.88 / 4.87 | 4.84 / 4.32 / 4.93 | 4.40 (3), 4.39 (3), 4.37 (3), 4.35 (3) |
| 5 | away | 3.53 | 5.35 / 5.09 / 6.08 | 4.22 / 4.12 / 5.52 | 5.24 / 4.60 / 5.66 | 4.68 (5), 4.67 (5), 4.66 (5), 4.67 (5) |
| 6 | home | 2.92 | 5.02 / 4.84 / 5.80 | 3.75 / 3.49 / 4.47 | 4.29 / 3.79 / 4.52 | 7.59 (9), 7.59 (9), 7.54 (9), 7.55 (9) |
| 7 | home | 3.08 | 4.85 / 4.70 / 5.07 | 3.81 / 3.62 / 4.61 | 4.42 / 3.98 / 4.66 | 5.65 (6), 5.69 (6), 5.71 (6), 5.72 (6) |
| 8 | away | 3.49 | 4.99 / 5.02 / 4.66 | 4.24 / 4.14 / 5.42 | 5.26 / 4.62 / 5.52 | 4.25 (2), 4.23 (2), 4.30 (2), 4.28 (2) |
| 9 | home | 3.20 | 4.93 / 5.32 / 5.13 | 4.11 / 3.92 / 5.47 | 5.15 / 4.38 / 5.57 | 6.32 (8), 6.32 (8), 6.25 (8), 6.24 (8) |
| 10 | away | 3.67 | 4.67 / 3.93 / 3.36 | 4.11 / 4.02 / 4.70 | 4.80 / 4.42 / 4.78 | 4.16 (1), 4.17 (1), 4.16 (1), 4.19 (1) |

- Home win: 8.1 % (head), 7.6 % (sit-up), 7.6 % (A), 7.6 % (A + sit-up). Home won, 30:25.
- The sit-up doesn't move this race. Its winner (CP 3.03) loses the wheel on the Leg Snappers themselves,
  not over their tops: on lap 2 the sim has him at 3.60 W/kg against his real 5.09.
- This race needs riders to hold a stronger rider's wheel on the climb (TASK-58: who lets a move go, from
  fitness). It does not need a regroup after the climb.

### What landed

- `options.ts`: `sitUp` and `SIT_UP` ({ q 0.3, reachS 10, closeS 30, afterM 500, ease 0.85 }) in W3.
- `racing.ts`: the sit-up.
  - `sitUpDraw`: per run and listed climb, from the run's seed in a stream of its own, so the run's other
    draws are unchanged.
  - `paceOf`: within afterM past a top where the front sits up, a group of both teams with a group within
    reachS behind rides at ease × its pace. A group within reachS of a group of both teams ahead regroups
    at that reach in closeS.
- A test in `plan-behaviour.test.ts`: a rider dropped on a climb is back with a front of both teams that
  sits up, and not with a front of one team.
- The planner rides with it too. A plan's attack over a top is ridden as before, since the plan's
  attackers don't take the pace from `paceOf`.

### What it means, and next

- **Regrouping over the top is a tactical thing between the teams.** A front of both teams over a climb
  has nobody who wants to tow the other team. It sits up, and the riders just behind come back at once.
  A front of one team is chased and is caught about as often in the sim as in real races.
- **Loneliness and distance left matter in real races:** lone fronts are caught more, and more often
  with more race left. But a lone front doesn't ease in power. The sim gets loneliness right through the
  draft, but not the distance left.
- **TASK-51's A still loses** with the sit-up, and the sit-up doesn't change its cost. A's cost is not
  only in the comebacks. The sit-up gives back most of the comebacks A takes (fronts of both teams 1 km on
  0.08 → 0.14, real 0.18), and the forecast doesn't move (+0.0001 against A).
  - The rest of A's comeback deficit is the mix. A makes the sim's top splits even more "big front, single
    riders shed" (lone fronts 18 %, 4+ chasers 16 %; real 41 % / 35 %).
- **Better plan, in order:**
  1. **Real top splits are a few riders surging over the top**, not the weak ones shed off the back. The
     sim has half the real share of lone fronts at tops. A move over the top (attackClimb's moves timed to
     the last part of a climb, or the strongest rider's surge as the climb ends) would make the mix real,
     and these are the splits that come back. Gate on this ticket's mix and comebacks.
  2. **The distance-left effect:** a front with more race ahead is caught more often. The sit-up's q could
     rise with the distance left (real: 0.15 → 0.30 for fronts of 2–3 from under 3 km to 15–25 km). This
     needs its own fit on training races.
  3. Then A again, and TASK-54's moveTiming. Both make real selections whose splits stay split, and the
     sit-up on its own doesn't rescue either (above). Their costs are not only in the comebacks. They need
     the real mix of splits first (1).

Scratch (none in git): `t57/` (`cu/` the catch-up measurement: `cu.ts`, `an.py`, `ser.py`, `fit.py`,
`fit2.py`, `q*.py`, `out/` real and sim runs; `runbig.sh`, `big/` the gate (`base` = TASK-55's, `A` =
TASK-51's `A2`, `SU`, `ASU`, `b307-*`, `c3-*`), `*-score.txt`; `cb.sh`; `ys/` TASK-49's yardstick; `py/`
the plan yardstick; `inno57.ts` + `inno-*.json`). The scratch worktrees are removed.

## TASK-58: who lets a move go, from the legs, with the followers' draft (11 Nov): not landed

**Outcome.** TASK-53's draft (followers at 0.70 of the attacker's air) was rebased onto today's W3 (with
TASK-57's sit-up), with letGo kept at 3. Who goes with a move was fitted on 506,459 rider-moves of 8,343
training races, replacing TYPICAL's flat 0.36. On the 2,785 held races the pair gains: 0.1158 → 0.1151
(−0.0008 [−0.0013, −0.0002] \*). Flat courses gain (−0.0026 \*), and crits are +0.0011 (n.s.). **But the
fitted let-go does nothing.** The draft alone with the old coin scores the same (0.1151; fit against coin
+0.00001 [−0.0003, +0.0003]). With letGo 3 the fight for the wheel keeps nearly everyone on it whether they
"go" or not, so the decision barely matters: with the draft, riders who go are with the attacker at the
move's end in 0.92 of cases, riders who let it go in 0.86 (real, all riders: 0.83). What the draft does
instead is keep the field together. The front block 1 km out grows from 3.53 to 4.42 riders (real 3.22).
Who is in it is forecast much worse (per-rider Brier +0.018 \*). Riders 2–5 s behind at a top come back
less often (500 m on: 0.27 → 0.25, real 0.34). Several numbers fail TASK-46's rule:
- the draft alone makes crits significantly worse (+0.0016 \*);
- with the fit, mountain / uphill is significantly worse on the held races (+0.0011 \*, 9 races, shown and
  counted);
- courseBench's crits are significantly worse (+0.0017 \*).

The yardstick fails the way TASK-49's letGo 1.5 did: the harness gains, the block is a rider too big, and
the wrong riders are in it. So it **did not land**, and the code is removed. The other way to make the
decision matter, fitting it through the sim's physics with a weaker fight (letGo 1.25, below), matches real
moves better but makes crits significantly worse (+0.0023 \*). The Innsbruckring winner is in the block
1 km out twice as often (0.08 → 0.18). He is ranked 9th, not last, and the home side's chance goes from
7.6 % to 9.3 %.

### Who goes with a real move (`fol2.ts`, `fitfol.py`; training races only)

Each real move is an attack or counter interpretation from a launch group of 3+, before 90 % of the race.
For every other rider of the launch group the script records:
- their state at the launch: W′ left (Skiba on their stream with the sim's CP and W′) and CP W/kg against
  the attacker's;
- the move: the attacker's power ÷ CP, its length, grade and race share;
- the group: front of the race or not (a 2 s chain to the front);
- the label: the analysis's follow (or counter) reading of that move, which is what the digests' `follow`
  and TYPICAL's 0.36 count;
- whether they are in the attacker's 2 s group at the move's end and 30 / 60 s after.

There are 506,459 rider-moves on 8,343 races (281,837 against an opponent's move, 224,622 against a
teammate's).

| | opponents | teammates |
|---|---|---|
| go with it (the follow reading) | 0.257 | 0.235 |
| with the attacker at the move's end / +30 s / +60 s | 0.827 / 0.813 / 0.808 | 0.825 / 0.810 / 0.807 |

Real teammates stay with a teammate's move as often as opponents do. The sim's teammates always let it go.

Logistic on the follow reading, 5-fold CV by race (log loss: one rate 0.5589; + W′ 0.5544; + CP ratio
0.5498; + power and length 0.5273; + race share, teammate, front 0.5267; AUC 0.669). Fitted on all of them
(bootstrap sd by race):

| b0 | W′ left − 0.6 | ln(CP ratio) | ln(power ÷ 1.36 CP) | ln(length ÷ 34 s) | race share | teammate | front |
|---|---|---|---|---|---|---|---|
| −1.203 (0.014) | +0.80 (0.02) | −2.16 (0.07) | +2.90 (0.04) | +0.546 (0.007) | +0.25 (0.02) | −0.117 (0.005) | +0.04 (0.01) |

Riders weaker than the attacker "follow" more: to hold the wheel they must answer with a surge, and the
reading counts that surge. Where riders really lose the attacker is clearer (with the attacker at the
move's end, opponents):

| | real | W3 (head) | the draft, coin | the draft + the fit (V1) | the draft, letGo 1.25 + the physics fit (V3c) |
|---|---|---|---|---|---|
| all | 0.828 | 0.764 | 0.873 | 0.879 | 0.822 |
| CP ÷ attacker's < 0.85 / 0.85–1.15 / 1.15+ | 0.72 / 0.83 / 0.87 | 0.63 / 0.78 / 0.85 | 0.77 / 0.88 / 0.92 | 0.77 / 0.89 / 0.93 | 0.68 / 0.84 / 0.90 |
| move < 30 s / 30–60 / 60–120 / 120 s+ | 0.94 / 0.80 / 0.69 / 0.49 | 0.97 / 0.82 / 0.39 / 0.17 | 0.98 / 0.93 / 0.71 / 0.36 | 0.98 / 0.93 / 0.73 / 0.43 | 0.95 / 0.81 / 0.64 / 0.52 |
| W′ left < 0.25 / 0.9+ | 0.83 / 0.80 | 0.33 / 0.83 | 0.46 / 0.91 | 0.44 / 0.92 | |
| going with it (opponents / teammates) | 0.257 / 0.235 | 0.35 / 0 | 0.35 / 0 | 0.30 / 0.28 | 0.70 / 0.67 |

(The sim: 2,000 training races, 10 runs, riders shuffled, ZwiftPower bests, typical behaviour as in the
harness.)
- With the draft and letGo 3, everyone holds the wheel too well in moves of 30–60 s (0.93, real 0.80),
  whatever they decided.
- Real riders with an empty W′ (by Skiba on the sim's CP) are with the attacker as often as fresh ones. The
  sim's lose it (0.33–0.46). That is the sim's W′, not the decision.

**The fit through the sim's physics** (`simfol.ts`, `mixfit.py`). Take P1(x) and P0(x), the sim's chance to
be with the attacker at the move's end having gone or let it go, as logistic fits on the sim's own rows.
Then fit p(x) by maximum likelihood on the real rows' outcome, as p P1 + (1 − p) P0, with the same features.
- With letGo 3 the real outcome lies below even P0 (0.85), so no p fits it.
- With letGo 0 or 1.25 it fits, after two damped rounds (re-running the sim with the fitted p). With letGo
  1.25 (V3c: b0 1.52, W′ −3.13, CP +2.25, power −1.74, length +0.11, race share −1.13, teammate −0.13, front
  +0.52; 69 % go) the sim's with-the-attacker share is real (0.822 against 0.828), and so is its gradient by
  CP and by length.
- Its fitted W′ slope is negative: it makes up for the sim dropping riders with an empty W′.

### Screening on training races

TASK-49's move table and front block are on 700 training races. The harness is on the same races at 100
runs + 70 live runs.

| Variant | move table RMSE (real) | block 1 km out (real 3.09) | per-rider Brier Δ | harness Δ mean | crit |
|---|---|---|---|---|---|
| W3 (head) | 0.0558 | 3.44 | | | |
| V1: the draft + the follow fit, letGo 3 | 0.0775 | 4.31 | +0.022 \* | −0.0005 | −0.0001 |
| the draft alone, letGo 3 (TASK-53's coin) | | | | −0.0005 | −0.0013 |
| V2c: the draft, letGo 0 + the physics fit | 0.1069 | 3.22 | +0.000 | +0.0015 \* | +0.0042 \* |
| V3c: the draft, letGo 1.25 + the physics fit | **0.0524** | 3.60 | +0.003 \* | +0.0004 | +0.0010 |

V2c's riders who let a move go are gone for good, and real groups come back together (whole at +30 s:
the table's worst). V1 and V3c went to the gate, with the draft alone for attribution.

### The deciding gate: the 2,785 held races

The setup is six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests. The base is
TASK-57's sit-up run (`t57/big/SU`). The head bundle differs from TASK-57's `yard-final.mjs` only in a
path comment. With the options absent the dev bundle reproduces it bit for bit on 28 races, and the
final V1 bundle (FOLLOW_FIT and MOVE_DRAFT in W3) reproduces the V1 run.

| Checkpoint | head | V1 | Δ shown [95 % CI] | Δ counted |
|---|---|---|---|---|
| start | 0.1606 | 0.1592 | −0.0014 [−0.0026, −0.0002] \* | −0.0012 [−0.0024, +0.0000] |
| 25 % | 0.1466 | 0.1453 | −0.0012 [−0.0026, +0.0001] | −0.0009 |
| 50 % | 0.1247 | 0.1232 | −0.0015 [−0.0025, −0.0004] \* | −0.0013 \* |
| 75 % | 0.0979 | 0.0976 | −0.0003 | −0.0003 |
| 90 % | 0.0841 | 0.0838 | −0.0003 | −0.0003 |
| 1.5 km | 0.0813 | 0.0813 | +0.0001 | +0.0001 |
| **mean** | **0.1158** | **0.1151** | **−0.0008 [−0.0013, −0.0002] \*** | −0.0006 [−0.0012, −0.0001] \* |

| Type / finish | n | V1 − head (shown) | counted | the draft alone − head | V3c − head |
|---|---|---|---|---|---|
| hilly | 803 | −0.0007 [−0.0015, +0.0001] | −0.0006 | −0.0009 \* | −0.0005 |
| rolling | 737 | −0.0004 | −0.0003 | −0.0007 | +0.0002 |
| flat | 690 | **−0.0026 [−0.0041, −0.0012] \*** | −0.0024 \* | −0.0025 \* | −0.0009 |
| crit | 473 | +0.0011 [−0.0002, +0.0025] | +0.0013 [−0.0000, +0.0026] | **+0.0016 [+0.0002, +0.0031] \*** | **+0.0023 [+0.0007, +0.0039] \*** |
| mountain | 82 | −0.0000 | +0.0000 | −0.0001 | −0.0001 |
| flat / uphill finish | 2,516 / 269 | −0.0007 \* / −0.0013 \* | −0.0006 \* / −0.0012 | −0.0007 \* / −0.0013 | +0.0002 / −0.0008 |
| hilly / uphill | 207 | −0.0015 \* | −0.0013 | −0.0019 \* | |
| crit / flat | 463 | +0.0012 | +0.0013 | +0.0017 \* | |
| mountain / uphill | 9 | **+0.0011 [+0.0001, +0.0028] \*** | **+0.0010 \*** | +0.0012 | |
| **mean** | 2,785 | **−0.0008 \*** | −0.0006 \* | **−0.0008 \*** (0.1151) | +0.0001 (0.1159) |

V1 against the draft alone: +0.00001 [−0.0003, +0.0003]; crits −0.0005 [−0.0012, +0.0002]. The fit's only
effect is to take the crits' cost from significant to not quite.

- **courseBench** (1,081 current-epoch races), V1: 0.1130 → 0.1125 (−0.0005 [−0.0013, +0.0003]).
  - Flat −0.0021 \*, hilly / uphill −0.0021 \*, **crit +0.0017 [+0.0001, +0.0035] \***, crit / flat
    +0.0017 \*.
  - Innsbruckring +0.0017 [−0.0008, +0.0041]; Rolling Highlands −0.0068 \*.
- **The 307 bench:** V1 0.1177 → 0.1178 (+0.0000 [−0.0010, +0.0010]); the draft alone +0.0002; V3c +0.0001.
- **TASK-52's third sample** (1,200 races, the start): V1 0.1622 → 0.1612 (−0.0011 [−0.0027, +0.0005]);
  the draft alone −0.0011; V3c +0.0004.

### TASK-49's front block (2,785 held, 60 runs), TASK-57's comebacks (2,000 training, 10 runs), TASK-38's plan yardstick (2,000 held decisive climbs, 100 runs)

| | real | head (sit-up) | V1 |
|---|---|---|---|
| block 1 km out, all / flat / crit / hilly | 3.22 / 3.77 / 3.56 / 2.71 | 3.53 / 4.06 / 4.09 / 3.00 | **4.42 / 5.38 / 5.27 / 3.55** |
| per-rider Brier, 1 km out / within-race AUC | | 0.1968 / 0.796 | **0.2152 (+0.018 \*)** / 0.798 |
| P(real winner in the block) | 0.96 | 0.540 | 0.632 |
| block share at tops, 25–50 % / 50–75 % | 0.618 / 0.483 | 0.564 / 0.433 | 0.668 / 0.533 |
| leaving the block on a climb, foot → top: early / mid / late | 0.148 / 0.146 / 0.179 | 0.124 / 0.102 / 0.081 | 0.102 / 0.093 / 0.076 |
| back in the block after a top, < 5 s / 5–15 s | 0.460 / 0.130 | 0.399 / 0.107 | 0.357 / 0.104 |
| TASK-57: 2–5 s behind at a top, back 500 m / 1 km / 2 km on | 0.336 / 0.388 / 0.427 | 0.271 / 0.390 / 0.399 | 0.245 / 0.341 / 0.360 |
| TASK-57: 5–15 s, the same | 0.038 / 0.072 / 0.139 | 0.039 / 0.077 / 0.119 | 0.039 / 0.074 / 0.106 |
| plan yardstick: sim's own I < 1 min / 1–3 / 3+ / finale | 1.422 / 1.163 / 1.020 / 1.081 | 1.139 / 1.109 / 1.028 / 1.083 | 1.136 / 1.098 / 1.022 / 1.080 |
| dropped, sim's own, the same | 0.069 / 0.207 / 0.332 / 0.307 | 0.047 / 0.195 / 0.338 / 0.256 | 0.045 / 0.188 / 0.333 / 0.254 |
| calibration slope all / < 1 / 1–3 / 3+ / finale | 1 | 0.46 / 0.27 / 0.46 / 0.40 / 0.79 | 0.30 / 0.57 / 0.59 / −0.05 / 0.45 |
| selection lever 3 min+, +0.1 / at real I (real +0.077) | | +0.009 / +0.016 | +0.010 / +0.018 |
| team Brier from the foot, ctx / real I / own | | 0.1205 / 0.1203 / 0.1198 | 0.1202 / 0.1195 / 0.1191 |

- The plan yardstick's slopes, paired (head − V1): all +0.16 [−0.16, +0.51], 3 min+ +0.45 [−0.10, +1.01],
  finale +0.34 [−0.04, +0.78]. None is significant.
- The front block grows on every type, most on flats and crits (+1.2 to +1.3 riders). It is the size the
  win chance likes (bunch finishes, close chances) but not the riders who are really in it.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers)

The sim alone, 400 runs, riders shuffled, ZwiftPower bests, head → V1:
- The front block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): 8.25 /
  6.43 / 5.21 / 3.43 / 3.28 → 9.33 / 7.26 / 6.38 / 3.90 / 4.24.
- The last top (real 4): 1.45 → 1.52.
- Per rider, W3 with vELO runs (400):

| Real | Side | CP | sim W/kg on the three ascents, head → V1 | P(block 1 km out) | Expected place | Rank |
|---|---|---|---|---|---|---|
| 1 | home | 3.03 | 4.01 / 3.60 / 5.37 → 4.16 / 3.71 / 5.38 | **0.08 → 0.18** | 7.79 → 7.50 | 10 → 9 |
| 2 | home | 3.35 | 4.16 / 3.96 / 5.38 → 4.26 / 4.03 / 5.46 | 0.26 → 0.41 | 5.77 → 5.73 | 7 → 7 |
| 3 | away | 3.62 | 4.35 / 4.31 / 6.10 → 4.41 / 4.37 / 6.23 | 0.54 → 0.68 | 4.40 → 4.35 | 4 → 2 |
| 4 | away | 3.33 | 4.05 / 3.88 / 4.86 → 4.12 / 3.90 / 4.91 | 0.37 → 0.42 | 4.39 → 4.50 | 3 → 4 |
| 5 | away | 3.53 | 4.22 / 4.12 / 5.53 → 4.27 / 4.15 / 5.64 | 0.47 → 0.58 | 4.67 → 4.79 | 5 → 5 |
| 6 | home | 2.92 | 3.75 / 3.49 / 4.47 → 3.86 / 3.51 / 4.53 | 0.13 → 0.18 | 7.59 → 7.54 | 9 → 10 |
| 7 | home | 3.08 | 3.81 / 3.63 / 4.61 → 3.89 / 3.65 / 4.65 | 0.29 → 0.32 | 5.69 → 5.73 | 6 → 6 |
| 8 | away | 3.49 | 4.24 / 4.13 / 5.41 → 4.33 / 4.20 / 5.50 | 0.36 → 0.50 | 4.23 → 4.32 | 2 → 1 |
| 9 | home | 3.20 | 4.11 / 3.92 / 5.47 → 4.19 / 4.00 / 5.57 | 0.31 → 0.46 | 6.32 → 6.15 | 8 → 8 |
| 10 | away | 3.67 | 4.11 / 4.03 / 4.70 → 4.17 / 4.03 / 4.73 | 0.47 → 0.52 | 4.17 → 4.40 | 1 → 3 |

- The real ascents are 5.11 / 5.09 / 7.70 W/kg for the winner.
- Home win: 7.6 % → 9.3 % (home won, 30:25).
- Everyone holds the wheel longer, the weak home riders as much as the rest. The winner still climbs the Leg
  Snapper at 3.7 W/kg on lap 2 against his real 5.1. His miss is the climbs' intensity (TASK-51), not who
  lets a move go.

### What it means, and next

- **With letGo 3, who lets a move go doesn't matter.** The fight for the wheel (hold up to 4 × their own pace,
  fading over 30 s) keeps riders on it whatever they decided. Fitting the decision on real moves, however
  well, can't move the forecast (+0.00001 against the coin). The ticket's premise came from R5 (letGo 1.25),
  where the decision matters. There, fitted through the sim's physics, it makes moves real (move table
  0.0524, the best yet; with-the-attacker 0.822 against 0.828) but costs crits again (+0.0023 \*).
- **The draft is what moves the forecast, and it moves it by keeping the field together.** The block 1 km
  out becomes 1.2 riders too big, and its membership is forecast much worse. The win chance gains on flat
  courses, where bunch finishes are the rule, and loses on crits. TASK-49 rejected letGo 1.5 for the same
  pattern.
- **Two misses sit under every variant.**
  - The sim's riders with an empty W′ lose the wheel (with the attacker 0.33–0.46). Real riders with an
    empty W′ (Skiba on the sim's CP and W′) don't (0.83). Either the sim's W′ for these riders is too small
    or real riders recover what Skiba says they lack. Every physics fit then gives a negative W′ slope to
    make up for it.
  - Real moves of 30–60 s lose 20 % of the group by their end. The sim with the draft loses 7 %, and without
    it 18 %.
- **Better plan:**
  1. **W′ for followers first:** real riders on a wheel with an "empty" W′ keep it. Measure W′ balance on
     real moves against the sim's capacity rule (CP when W′ is gone), and look at the CP/W′ split from
     ZwiftPower bests for the riders who hold on. Fit W′ (or recovery in the draft, Skiba's τ at 0.70 air)
     on training races until a follower with a low W′ holds the wheel as a real one does. Then the
     follow decision has a real physics under it.
  2. **Then the draft with a weaker fight and the physics fit (V3c),** gated on crits. V3c's moves are the
     most real yet. Its cost is at the start (+0.0026 \* on training) and on crits (+0.0023 \* held). Crits
     need their own look: who wins a crit is decided by who is in the bunch at the end. That forecast needs the block's
     membership right, and V3c's is +0.003 worse.
  3. Innsbruckring stays TASK-51's: the sim's riders climb the Leg Snapper a W/kg below the real ones.

Scratch (none in git): `t58/`.
- `fol2.ts` + `fol2.jsonl`: the real moves.
- `py/fitfol.py` + `fitfol.txt`: the follow fit.
- `simfol.ts`, `sf/` the sim's moves, `py/mixfit.py` + `mixfit.txt`: the physics fit.
- `variants.json`: every variant's options.
- `ys/` (`moves.ts`, `ys49.ts`, `out/`): TASK-49's yardsticks.
- `big/` (`V1`, `V3c`, `md`, `s-*` training screens, `b307-*`, `c3-*`) and `*-score.txt`: the gate.
- `cb-score.txt`, `cu/`, `py/y-yV1.jsonl` + `py-score.txt`: the other yardsticks.
- `inno58.ts` + `inno-*.json`: Innsbruckring.
- `code.patch`: the change (draft, followFit, MOVE_DRAFT, FOLLOW_FIT in W3).

## TASK-59: real move timing on top of the catch-up effect (11 Nov): not landed

**Outcome.** Four layers were built and gated, alone and stacked. None passes TASK-46's rule, so none
landed and all code is removed.
1. **The top-split mix.** Moves placed where real ones start relative to listed climbs, with their real
   lengths, leave the mix as it was (lone fronts 21 % → 22 %, real 40 %). A **surge over the top** does
   make the mix real: the front group's rider surges for the last 20 s of half the climbs. Lone fronts
   go to 42 %, 4+ chasers to 34 %, fronts of both teams to 53 % (real 40 / 34 / 51 %). It holds on every
   course type and climb length. **But the forecast loses:** 0.1158 → 0.1163, +0.0005 \*. Hilly, rolling
   and flat courses are all worse (\*).
2. **The sit-up's chance rising with the distance left** (q = 0.15 + 0.02 per km left after the top,
   ease 0.9; fitted on 2,000 training races). The comebacks over tops now rise with the race left (all
   fronts, 1 km on: under 3 km 0.17, 15–25 km 0.21; real 0.17 → 0.27, head 0.18 → 0.19). On the 2,785 it
   ties (+0.00001), no type worse. **But front-block membership 1 km out is significantly worse**
   (per-rider Brier +0.00028 [+0.00001, +0.00055] \*). courseBench's uphill finishes are worse too
   (+0.0003 \*). Both are tiny, and both break the rule.
3. **moveTiming again**, on top of 2. This uses TASK-54's timing and no W′ gate. In its place there is a
   launch chance fitted on 25,175 real launches (a conditional logit of who in the group launches).
   Real late launchers are not the climbers: they are riders weaker than their group (ln CP ratio −1.3
   on late climbs). So "leaning to the climbers" has no support in the data, and the version with the
   lean (+1) was gated as the coordinator asked. Late climbs select more (out of the block mid-race
   0.135 → 0.155, real 0.201). The forecast loses: +0.0007 \* (TASK-54 alone: +0.0015 \*). Rolling and
   mountain courses are worse (\*).
4. **TASK-51's A again**, on top of 2: +0.0005 \*, mountains and uphill finishes \*. This is the same as
   on TASK-57's sit-up.

Stacked: 1 + 2 is +0.0005 \*; 1 + 2 + 3 is +0.0012 \*; all four are +0.0017 \*, every type but crits \*.

### Where real moves start relative to the climbs (`mv/top.ts`, `zones.py`, `dens.py`; 2,000 training races)

The moves are the analysis's attack and counter readings from groups of 2+, against the sim's launches
(head, 5 runs, riders shuffled, ZwiftPower bests). Zones are relative to the listed climb with the
nearest top.

| Zone | real launches per km | head | real move length, median (p25–p75) | real W′ at launch (share < ½) |
|---|---|---|---|---|
| 500 m before the foot | 0.54 | 0.29 | 50 s (30–80) | 0.71 (0.21) |
| first quarter of the climb | 1.63 | 0.71 | 49 s (31–86) | 0.77 (0.15) |
| second / third quarter | 0.83 / 0.73 | 0.70 / 0.56 | 45 / 43 s | 0.68 / 0.58 |
| last quarter | 0.65 | 0.39 | 32 s (21–50) | 0.46 (0.56) |
| 0–300 m past the top | 0.47 | 0.21 | 15 s (9–27) | 0.41 (0.63) |
| 300–1,000 m past the top | 0.46 | 0.24 | 21 s (11–40) | 0.48 (0.52) |
| off the climbs | 0.49 | 0.40 | 25 s (14–45) | 0.66 (0.28) |

All launches: real 12.6 per race, head 8.8. The head's moves all last 34 s (median) and start with W′ above
½. Real moves are concentrated at the foot and over the top. The ones over the top are short (15 s) and
launched on a half-empty W′.

- **Moves timed to the climbs (`topMoves`)** weighed attackPlan's bins by these zones (fitted in two rounds to
  the real densities relative to off-climb) and gave each move its zone's length. The mix stayed the
  sim's (lone fronts 0.22, events per race 1.27). Even with no fight for the wheel over the top, it only
  reached 0.25. Real lone fronts follow a move in that climb's last 300 m in 36 % of cases (fronts of
  4+: 22 %). Real lone fronts are mostly not "attacks". They are the strongest rider cresting first.
  **Dropped at screening.**
- **The surge over the top (`topSurge`, layer 1):** per run and listed climb, with chance q (by climb length
  < 300 m / 300–800 / 800–2,000 / 2,000 m+: 0.25 / 0.5 / 0.5 / 0.7), the rider of the race's front group
  surges from 20 s before the top to 5 s past it. The surge is 1.4 × CP (real fronts at −15 s: 1.41–1.45).
  The rider is drawn by CP W/kg against the group's median (weight ratio²). The others go with it or let
  it go as with any move, with no fight for the wheel. A front holding the surger sits up as a front of
  both teams does (TASK-57).

### The top-split mix and the comeback curves (TASK-57's measure; 2,000 training races, 10 runs)

| Tops, chasers < 15 s | front 1 / 2–3 / 4+ | chasers 4+ | front of both teams | events per race | back 500 m / 1 km / 2 km from 2–5 s; from 5–15 s |
|---|---|---|---|---|---|
| real | 0.40 / 0.24 / 0.36 | 0.34 | 0.51 | 1.36 | 0.336 / 0.388 / 0.427; 0.038 / 0.072 / 0.139 |
| head (TASK-57's sit-up) | 0.21 / 0.27 / 0.53 | 0.22 | 0.72 | 1.21 | 0.271 / 0.390 / 0.399; 0.039 / 0.077 / 0.119 |
| 1: the surge | **0.42 / 0.29 / 0.30** | **0.34** | **0.53** | 1.65 | 0.223 / 0.367 / 0.414; 0.035 / 0.074 / 0.120 |
| 2: the sit-up by distance left | 0.21 / 0.27 / 0.53 | 0.22 | 0.72 | 1.21 | 0.281 / 0.402 / 0.412; 0.041 / 0.084 / 0.124 |
| 1 + 2 | 0.41 / 0.29 / 0.30 | 0.34 | 0.54 | 1.65 | 0.244 / 0.396 / 0.440; 0.037 / 0.080 / 0.124 |
| 2 + 3 (moveTiming) | 0.19 / 0.27 / 0.54 | 0.19 | 0.73 | 1.24 | 0.271 / 0.404 / 0.422; 0.037 / 0.080 / 0.119 |
| 2 + 4 (A) | 0.18 / 0.27 / 0.55 | 0.16 | 0.73 | 1.31 | 0.238 / 0.367 / 0.381; 0.032 / 0.069 / 0.102 |

With the surge the mix is real on every type and climb length: lone fronts on crits 0.37 (real 0.44),
hilly 0.47 (0.42), flat 0.35 (0.31), climbs < 300 m 0.40 (0.41), 2 km+ 0.61 (0.47). Lone fronts are caught
as often as real ones (1 km on: crit 0.30 / 0.31, rolling 0.31 / 0.30). But there are a fifth more top
splits than in real races (1.65 against 1.36 per race). The surge adds splits instead of replacing the
sim's own.

Back in the block 1 km on, chasers < 15 s, by km left after the mark (< 3 / 3–6 / 6–10 / 10–15 / 15–25):

| | all fronts, tops and 1 km marks | all fronts, tops only | fronts of 2–3, tops and 1 km marks |
|---|---|---|---|
| real | 0.160 / 0.185 / 0.210 / 0.215 / 0.250 | 0.168 / 0.193 / 0.240 / 0.195 / 0.270 | 0.149 / 0.205 / 0.218 / 0.247 / 0.332 |
| head | 0.196 / 0.178 / 0.178 / 0.172 / 0.179 | 0.183 / 0.177 / 0.182 / 0.169 / 0.189 | 0.164 / 0.165 / 0.191 / 0.202 / 0.229 |
| 1 | 0.233 / 0.218 / 0.218 / 0.205 / 0.204 | 0.264 / 0.244 / 0.242 / 0.234 / 0.225 | 0.203 / 0.195 / 0.213 / 0.229 / 0.248 |
| 2 | 0.187 / 0.175 / 0.178 / 0.175 / 0.188 | 0.171 / 0.162 / 0.185 / 0.176 / 0.214 | 0.154 / 0.160 / 0.193 / 0.208 / 0.236 |
| 1 + 2 | 0.223 / 0.213 / 0.220 / 0.213 / 0.224 | 0.231 / 0.224 / 0.247 / 0.257 / 0.282 | 0.187 / 0.191 / 0.217 / 0.242 / 0.277 |

- Half the real distance-left effect is at 1 km marks away from tops, where no sit-up acts. That is why
  the "all" curve hardly moves with 2.
- **Fitting 2** (`cu/fit59.py`): TASK-57's error on the top comebacks at the real mix, plus the error of the
  comeback curve by km left. The grid was q 0–0.3, 0.015–0.04 per km, ease 0.85 / 0.9, reach 8–15 s. The
  curve improves as the top error worsens. q 0.15 + 0.02/km with ease 0.9 is best on both together
  (0.126 + 0.151 against the head's 0.093 + 0.190). A variant keeping SIT_UP's 0.3 / 0.85 at the line
  (0.3 + 0.015/km) matches the tops curve best (0.097). On the 2,785 it is +0.00005 (n.s.), with rolling /
  flat +0.00012 \*, and courseBench +0.0001 \* (hilly \*, rolling \*). It is not taken either.

### Who launches, and the W′ chance (`mv/clogit.py`; conditional logit within the launch group, training races)

| P(this rider launches \| a launch in the group) | n | W′ left (0–1) | ln(CP W/kg ÷ the group's median) |
|---|---|---|---|
| real, first half, on a climb / off | 2,630 / 9,373 | +0.87 / +0.74 | −0.67 / −0.84 |
| real, second half, on a climb / off | 3,573 / 9,599 | +0.41 / +0.14 | **−1.30 / −1.40** |
| head (the ½-W′ gate), second half, climb / off | | +3.65 / +2.63 | −1.09 / −0.87 |
| moveTiming, no gate | | +0.47 / +0.27 | −0.22 / −0.20 |
| + the launch chance (W′ 0.8 / 0.3, CP −0.8 / −1.35 by half) | | +0.48 / +0.22 late | −1.00 / −1.01 late |

- Real launch W′ matters mildly: a full W′ against an empty one is e^0.4–0.9. The head's gate makes it
  e^2.6–3.9.
- Real late launchers are weaker than their group, not stronger. They have to surge to stay in it, and the
  analysis reads that surge as an attack.
- The launch chance replaced the gate as p = e^(w·(W′ − 1)) × e^(c·ln ratio) ÷ the group's largest, with the
  count × rate. On the training screen (700 races, 100 + 70 runs) the fitted version (CP −1 / −1.7)
  cost +0.0028 \* (start +0.0049 \*, flat +0.0066 \*). W′ alone cost +0.0009. The lean to the climbers (late
  CP +1) cost +0.0006 (mountain \*). The last went to the gate as layer 3.

### Screening (training races; TASK-49's 700, 100 + 70 runs, Δ mean Brier against the head)

| Variant | Δ mean | crit |
|---|---|---|
| the surge, q 0.5 everywhere | +0.0004 | **+0.0027 \*** |
| the surge, q by length (layer 1) | +0.0004 | **+0.0021 \*** |
| the same, lean 0 / power 1.25 × CP / 15 s, lower q | +0.0005 \* / +0.0003 / +0.0004 | +0.0025 \* / +0.0017 \* / +0.0016 \* |
| the surge + the sit-up by distance left | +0.0005 | +0.0020 \* |
| the sit-up by distance left (layer 2) | −0.0000 | +0.0003 |
| moveTiming (TASK-54's) + 2 | +0.0016 \* | +0.0025 |
| + the fitted launch chance, rate 1.25 / 1.45 | +0.0028 \* / +0.0015 | +0.0011 / −0.0012 |
| + the launch chance on W′ only / with the climbers' lean (layer 3) | +0.0009 / +0.0006 | +0.0021 / +0.0019 |

### The deciding gate: the 2,785 held races

Six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests. The base is TASK-57's sit-up
run (`t57/big/SU`). The dev bundle with no options reproduces it bit for bit on TASK-57's 28 races. With
A it reproduces TASK-57's A + sit-up run (`ASU`) the same way. The chance is as shown (TASK-48's
temperature); the counted chance is in the last column.

| Δ against the head | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** | hilly | rolling | flat | crit | mountain | flat / uphill finish | counted |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1: the surge | +0.0004 | +0.0010 \* | +0.0008 \* | +0.0003 | +0.0001 | +0.0003 \* | **+0.0005 \*** | +0.0006 \* | +0.0004 \* | +0.0006 \* | +0.0002 | +0.0006 | +0.0005 \* / +0.0004 | +0.0004 \* |
| 2: the sit-up by km left | −0.0000 | +0.0002 | −0.0000 | −0.0001 | −0.0000 | −0.0000 | **+0.0000** | −0.0000 | +0.0001 | −0.0001 | +0.0000 | +0.0001 | +0.0000 / +0.0000 | +0.0000 |
| 2′: 0.3 + 0.015/km, ease 0.85 | +0.0002 | +0.0001 | −0.0000 | +0.0000 | +0.0000 | +0.0000 \* | +0.0001 | +0.0001 | +0.0001 | −0.0000 | −0.0001 | +0.0002 | +0.0001 / +0.0000 | +0.0001 |
| 1 + 2 | +0.0004 | +0.0008 \* | +0.0009 \* | +0.0003 | +0.0001 | +0.0002 \* | **+0.0005 \*** | +0.0006 \* | +0.0004 | +0.0005 \* | +0.0002 | +0.0005 | +0.0005 \* / +0.0003 | +0.0004 \* |
| 2 + 3: moveTiming | +0.0002 | +0.0012 \* | +0.0013 \* | +0.0009 | +0.0003 | +0.0003 | **+0.0007 \*** | +0.0004 | +0.0012 \* | +0.0009 | −0.0001 | +0.0010 \* | +0.0007 \* / +0.0008 | +0.0007 \* |
| 2 + 4: A | +0.0005 | +0.0005 | +0.0009 \* | +0.0003 | +0.0003 \* | +0.0004 | **+0.0005 \*** | +0.0003 | +0.0004 | +0.0005 | +0.0009 | +0.0009 \* | +0.0004 \* / +0.0012 \* | +0.0005 \* |
| 1 + 2 + 3 | +0.0010 \* | +0.0022 \* | +0.0020 \* | +0.0010 | +0.0004 | +0.0006 \* | **+0.0012 \*** | +0.0009 \* | +0.0015 \* | +0.0017 \* | +0.0003 | +0.0015 \* | +0.0012 \* / +0.0012 | +0.0011 \* |
| 1 + 2 + 3 + 4 | +0.0018 \* | +0.0019 \* | +0.0030 \* | +0.0017 \* | +0.0009 \* | +0.0009 \* | **+0.0017 \*** | +0.0012 \* | +0.0019 \* | +0.0025 \* | +0.0009 | +0.0020 \* | +0.0017 \* / +0.0017 \* | +0.0016 \* |

The head's mean is 0.1158. Layer 2 is 0.1159, and 2 + 4 against 2 is +0.0005 \*.

- **courseBench** (1,081 current-epoch races), Δ against the head:
  - 1: +0.0004 \*, hilly / flat \*.
  - 2: +0.0000 [−0.0000, +0.0001]; **uphill finishes +0.0003 [+0.0001, +0.0006] \*** (rolling / uphill
    +0.0012 \*, n 15); Innsbruckring +0.0002.
  - 2′: +0.0001 \* (hilly \*, rolling \*).
  - 1 + 2: +0.0003, flat finishes \*.
  - 2 + 3: +0.0009 \* (rolling \*).
  - 2 + 4: +0.0005 \* (hilly \*).
  - All four: +0.0015 \*.
- **The 307 bench** (2): 0.1177 → 0.1177 (−0.0000 [−0.0002, +0.0001]).
- **TASK-52's third sample** (2; 1,200 races, the start): 0.1622 → 0.1623 (+0.0000 [−0.0003, +0.0004]).

### TASK-49's front block (2,785 held, 60 runs)

| | real | head | 1 | 2 | 2 + 3 | 2 + 4 |
|---|---|---|---|---|---|---|
| block 1 km out | 3.22 | 3.53 | 3.13 | 3.53 | 3.39 | 3.40 |
| per-rider Brier 1 km out, Δ against the head | | 0.1968 | +0.0002 | **+0.0003 [+0.0000, +0.0006] \*** | −0.0009 [−0.0019, +0.0001] | +0.0000 |
| back in the block after a top, < 5 s / 5–15 s | 0.460 / 0.130 | 0.399 / 0.107 | 0.361 / 0.105 | 0.403 / 0.110 | 0.393 / 0.110 | 0.397 / 0.087 |
| leaving the block on a climb, early / mid / late | 0.148 / 0.146 / 0.179 | 0.124 / 0.102 / 0.081 | 0.237 / 0.211 / 0.142 | 0.124 / 0.103 / 0.080 | 0.117 / 0.115 / 0.095 | 0.139 / 0.117 / 0.095 |
| block share at tops, 25–50 % / 50–75 % | 0.618 / 0.483 | 0.564 / 0.433 | 0.452 / 0.334 | 0.565 / 0.434 | 0.598 / 0.456 | 0.545 / 0.411 |

The surge (1) takes the riders it leaves behind out of the block twice as often as real riders leave it on
climbs. That is the cost of a surge on every other climb.

### TASK-54's late-climb table (700 training races, 20 runs) and TASK-49's move table (10 runs)

| | real | head | 2 | 2 + 3 |
|---|---|---|---|---|
| out of the block at the top, early / mid / late | 0.166 / 0.201 / 0.194 | 0.147 / 0.135 / 0.123 | 0.148 / 0.134 / 0.123 | 0.142 / 0.155 / 0.134 |
| block riders with a move on the climb, early / mid / late | 0.489 / 0.528 / 0.362 | 0.473 / 0.322 / 0.193 | 0.473 / 0.321 / 0.193 | 0.448 / 0.401 / 0.235 |
| launches per climb, early / mid / late | 0.836 / 1.141 / 0.753 | 0.625 / 0.494 / 0.283 | 0.625 / 0.493 / 0.280 | 0.616 / 0.705 / 0.368 |
| move table RMSE (TASK-49's twelve numbers) | | 0.0558 | 0.0556 | 0.0594 |

### TASK-38's plan yardstick (2,000 held decisive climbs, 100 runs; layer 2)

- The calibration slope, all / < 1 min / 1–3 min / 3 min+ / finale: head 0.46 / 0.27 / 0.46 / 0.40 / 0.79,
  2 0.38 / −0.07 / 0.43 / 0.34 / 0.82. None differs (paired head − 2: all +0.08 [−0.03, +0.20]).
- Setting the real intensity under 1 min gains the front group's order 0.007 more with 2 (−0.0074
  [−0.0128, −0.0023] \*). This gives back what TASK-57's sit-up cost there.
- The climb's own rows (intensity, share dropped, selection lever) are unchanged: 2 acts after the top.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers)

The sim alone, 400 runs; W3 with vELO runs for place and rank. The columns are the sim's W/kg on the
three ascents, P(block 1 km out), and expected place (rank).

| Real | Side | CP | real W/kg | head | 1: the surge | 2 | 2 + 3 | 2 + 4 |
|---|---|---|---|---|---|---|---|---|
| 1 | home | 3.03 | 5.11 / 5.09 / 7.70 | 4.01 / 3.60 / 5.37; 0.08; 7.79 (10) | 4.00 / 3.59 / 5.42; 0.08; 7.78 (10) | 4.01 / 3.59 / 5.37; 0.08; 7.78 (10) | 4.06 / 3.60 / 5.32; 0.09; 7.78 (10) | 4.91 / 3.95 / 5.36; 0.10; 7.72 (10) |
| 2 | home | 3.35 | 5.07 / 5.27 / 7.02 | 4.16 / 3.96 / 5.38; 0.26; 5.77 (7) | 0.26; 5.82 (7) | 0.26; 5.82 (7) | 0.27; 5.89 (7) | 5.10 / 4.46 / 5.44; 0.32; 5.89 (7) |
| 3 | away | 3.62 | 5.52 / 5.43 / 7.34 | 4.35 / 4.31 / 6.10; 0.54; 4.40 (4) | 0.51; 4.33 (3) | 0.52; 4.39 (3) | 0.55; 4.45 (4) | 0.59; 4.40 (4) |
| 4 | away | 3.33 | 5.15 / 5.04 / 6.92 | 4.05 / 3.88 / 4.86; 0.37; 4.39 (3) | 0.34; 4.43 (4) | 0.36; 4.39 (4) | 0.40; 4.32 (3) | 0.39; 4.34 (3) |
| 5 | away | 3.53 | 5.35 / 5.09 / 6.08 | 4.22 / 4.12 / 5.53; 0.47; 4.67 (5) | 0.45; 4.71 (5) | 0.46; 4.68 (5) | 0.48; 4.66 (5) | 0.51; 4.64 (5) |
| 6 | home | 2.92 | 5.02 / 4.84 / 5.80 | 3.75 / 3.49 / 4.47; 0.13; 7.59 (9) | 0.14; 7.61 (9) | 0.11; 7.57 (9) | 0.14; 7.52 (9) | 0.15; 7.55 (9) |
| 7 | home | 3.08 | 4.85 / 4.70 / 5.07 | 3.81 / 3.63 / 4.61; 0.29; 5.69 (6) | 0.29; 5.61 (6) | 0.29; 5.64 (6) | 0.28; 5.65 (6) | 0.25; 5.72 (6) |
| 8 | away | 3.49 | 4.99 / 5.02 / 4.66 | 4.24 / 4.13 / 5.41; 0.36; 4.23 (2) | 0.33; 4.28 (2) | 0.37; 4.26 (2) | 0.36; 4.24 (2) | 0.40; 4.32 (2) |
| 9 | home | 3.20 | 4.93 / 5.32 / 5.13 | 4.11 / 3.92 / 5.47; 0.31; 6.32 (8) | 0.29; 6.28 (8) | 0.31; 6.31 (8) | 0.31; 6.30 (8) | 0.36; 6.26 (8) |
| 10 | away | 3.67 | 4.67 / 3.93 / 3.36 | 4.11 / 4.03 / 4.70; 0.47; 4.17 (1) | 0.49; 4.16 (1) | 0.48; 4.17 (1) | 0.48; 4.21 (1) | 0.47; 4.17 (1) |

- Home win: head 7.6 %, 1 7.6 %, 2 7.1 %, 2 + 3 8.1 %, 2 + 4 7.4 % (home won, 30:25).
- No layer moves this race. Its winner still climbs lap 2's Leg Snapper at 3.6 W/kg against a real 5.1
  (only A lifts lap 1 to 4.9). His miss is the climb itself (TASK-51, TASK-60), not the top or the
  timing of moves.

### What it means, and next

- **The real mix of top splits can be made**, but only by adding splits. A surge over the top on half
  the climbs gives the real 40 % lone fronts and comebacks as real as those of real lone fronts. But the
  sim gets a fifth more top splits than real races have, and riders leave the block on climbs twice as
  often. The forecast pays for both (+0.0005 \*). In real races the lone front is usually a rider cresting
  first out of a group that rides the climb at the strongest's pace. In the sim the group shares one
  pace up a climb and only moves or the drop draw split it. A surge on top of that is one split too many.
- **The distance-left effect is real but small for the forecast.** Raising the sit-up with the race left
  bends the top comebacks the right way and ties on the 2,785. It costs a hair of front-block membership
  (+0.0003 \*) and courseBench's uphill finishes (+0.0003 \*). Half the real effect sits at plain 1 km
  marks, which the sit-up doesn't touch.
- **Moves timed as real ones still cost**, now +0.0007 \* (from +0.0015 \*). Late climbs select more,
  as in real races. The fitted launch chance shows the premise behind "late launches leaning to the
  climbers" is wrong: real late launchers are weaker than their group.
- **A still costs** (+0.0005 \*), with or without any of this. Its cost is in the climbs, not the tops.
- **Five tickets now say the same thing.** Every real selection added on top of a shared group pace
  (TASK-45, 49, 51, 54, 59) loses. The sim's climbs are ridden as one group at one pace, split by draws
  and moves. Real climbs fragment by ability from the front.
- **Better plan:**
  1. **Climbs ridden by ability, not as one group (replaces 1).** On listed climbs, let each rider's own
     sustainable pace for the climb's duration (Morton's model, W′ left) set how far behind the group's
     pace they fall, or how far ahead they ride. Then splits form by ability from the front and from
     the back, and no extra events are added. Fit the pace spread within a group on real streams
     (real front groups' power ÷ CP by rider, against their relT), on training races. Gate it on this
     ticket's mix and event count (1.36 per race) as well as the 2,785.
  2. **TASK-60 first** (followers' W′): every physics layer above leans on the sim's W′. The surge's
     victims and moveTiming's are the riders the sim drops on an "empty" W′ that real riders still have.
  3. Only then the distance-left comebacks (at 1 km marks too, not only over tops), moveTiming and A.
     Each moved the yardsticks the right way here, and each cost the forecast on its own.

Scratch (none in git): `t59/`.
- `mv/` (`top.ts`, `zones.py`, `dens.py`, `tenth.py`, `clogit.py`, `lone.py`, `out/`): where moves start
  and who launches them.
- `cu/` (`cu.ts`, `mix.py`, `bylen.py`, `bytype.py`, `fit59.py`, `out/`, `mix-final.txt`): TASK-57's mix and
  curves, and the fit of 2.
- `big/` (`L1`, `L2`, `L2p`, `L12`, `L2MT`, `L2A`, `L12MT`, `ALLA`, `s-*` training screens, `b307-*`,
  `c3-*`, `repro*`), `*-score.txt`, `cb-*.txt`: the gate.
- `ys/` (`ys49`, `lc`, `moves`, `an-*.txt`, `lc-*.txt`, `dbr.py`): TASK-49's and TASK-54's yardsticks.
- `py/`: the plan yardstick.
- `inno59.ts` + `inno-*.json`: Innsbruckring.
- `variants.sh`: every layer's options.
- `code.patch`: the change (topMoves, topSurge, sitUpKm, moveTiming with its launch chance, shortClimbs).

## TASK-60: why real riders on an "empty" W′ keep the wheel (11 Nov): not landed

**Outcome.** Measured through one reading for real and sim riders, real riders hold a move's wheel whatever
their W′ (0.79–0.84 with the attacker at the move's end, from below 0 to full). The sim's riders hold it less
the emptier they are (0.41 below 0, 0.53 at 0–0.25, 0.84 when full). **The cause is what holding the wheel
costs.** Real riders who hold it ride at 1.04 × CP and lose almost no W′ over the move (−0.06; with W′
under ¼, 1.02 × CP and −0.01). The sim's riders pay 1.34 × CP and lose a fifth of their W′ (−0.20). Two
measured errors make up the difference:
- **The draft.** The sim's followers pay 0.97 of the attacker's watts; real ones pay 0.79 (TASK-53's 0.70 air
  reproduces that: 0.80).
- **The moves' power.** Real moves average 1.31 × the sim's CP, and the sim's run 1.38, 6.5 % harder at
  every length. TYPICAL's attackPower (1.36) was measured on the scouted reference, but the engine applies
  it to W3's CP, which is 1.065 × the scouted one (TASK-26). On the scouted CP the sim's moves come out
  real: 1.29.

Three smaller parts:
- **Who is empty.** The sim's riders on an empty W′ are the weak ones: 0.91 of the attacker's W/kg, where
  real ones are 0.97. Even at the real cost, they pay 1.13 × CP, against 1.02 for real riders.
- **The reading.** The engine's own balance reads emptier than Skiba on the same power: the jump to the wheel
  is taken from W′ with no watts, and TASK-42's debt adds to it. Riders the engine has in debt hold only 0.21.
  With one reading, the head's empty riders hold 0.41–0.53, not TASK-58's 0.33–0.46.
- **Not the capacity.** CP and W′ from bests are not understated. The race's own bests reach 0.82–0.92 of
  the model's curve. Real riders' Skiba bottoms out at a median of −0.03 W′; 6 % ever go below −½. Morton's
  ceiling doesn't bind, because an empty rider needs only CP.

Fixing the cost makes the sim's moves real but keeps the field together:
- **The draft + moves on the scouted CP:** 2,785 held races −0.0010 \*, but crits +0.0021 \* and
  mountain / uphill +0.0017 \*. The block 1 km out goes from 3.53 to 4.83 riders (real 3.22), per-rider
  Brier +0.036 \*.
- **V3c retried on top** (letGo 1.25, the physics fit refitted): ties (−0.00005), crits +0.0029 \*.
  The fitted W′ slope is still negative (−2.98).
- **Moves on the scouted CP alone (AS):** the only candidate to pass the 2,785. Mean −0.0004 \*, shown and
  counted, and no type worse. courseBench −0.0003, the 307 bench +0.0004, TASK-52's third sample +0.0006
  (none significant). **But front-block membership 1 km out is +0.004 \* worse** (3.53 → 3.79 riders), and
  lone fronts at tops fall from 0.21 to 0.17 (real 0.40).

Under TASK-46's rule nothing landed, and the code is removed.

### Holding the wheel by W′ left, real against sim (`real.ts`, `sim.ts`, `skiba.ts`, `py/curve.py`; 2,000 training races)

Real and sim moves are TASK-58's: real ones are the analysis's attacks and counters from a launch group
of 3+, before 90 % of the race. The sim's are the engine's natural moves from a group of 3+ (5 runs, riders
shuffled, ZwiftPower bests, typical behaviour). The rows are opponents of the attacker in the group. W′ left
is **one reading for both**: Skiba's differential balance on the rider's per-second power, with the sim's
scouted CP and W′, not clamped at 0. The outcome is whether the rider is in the attacker's 2 s group at the
move's end. "(eng)" rows read W′ from the engine's own balance instead (on-the-day CP and W′, with the jump
and climbDebt).

| W′ left at the launch | < 0 | 0–0.25 | 0.25–0.5 | 0.5–0.75 | 0.75–0.9 | 0.9+ | all |
|---|---|---|---|---|---|---|---|
| real (rows) | 0.79 (1,314) | 0.83 (4,924) | 0.84 (13,621) | 0.84 (21,822) | 0.82 (13,537) | 0.81 (11,731) | 0.829 |
| head | 0.41 | 0.53 | 0.63 | 0.74 | 0.80 | 0.84 | 0.774 |
| head (eng) | 0.21 | 0.35 | 0.63 | 0.79 | 0.83 | 0.84 | |
| AS: moves on the scouted CP | 0.46 | 0.58 | 0.68 | 0.78 | 0.84 | 0.86 | 0.812 |
| F1: AS + the draft (0.70) | 0.57 | 0.70 | 0.80 | 0.87 | 0.91 | 0.93 | 0.903 |
| F1 + letGo 1.25 | 0.51 | 0.61 | 0.70 | 0.77 | 0.81 | 0.83 | 0.805 |
| V3R: F1 + letGo 1.25 + the physics fit | 0.54 | 0.63 | 0.74 | 0.82 | 0.85 | 0.88 | 0.850 |

The cost of holding the wheel. Medians over riders with the attacker at the move's end, W′ under ¼ / all:

| | power ÷ CP | ÷ the attacker's watts | W′ change over the move |
|---|---|---|---|
| real | 1.02 / 1.04 | 0.74 / 0.79 | −0.014 / −0.058 |
| head | 1.35 / 1.34 | 0.86 / 0.97 | −0.160 / −0.197 |
| AS | 1.33 / 1.28 | 0.90 / 0.98 | −0.151 / −0.164 |
| F1 | 1.13 / 1.05 | 0.77 / 0.81 | −0.061 / −0.047 |
| V3R | 1.07 / 1.03 | 0.74 / 0.80 | −0.035 / −0.038 |

**Decomposition** for holders with W′ under ¼. Follower ÷ CP = the move's power ÷ the attacker's CP ×
watts ratio × the attacker's CP ÷ theirs.
- Real: 1.33 × 0.74 × 1.04.
- Head: 1.44 × 0.86 × 1.13.
- F1: 1.31 × 0.77 × 1.12.

The draft and the moves' power close most of the gap. What is left is the CP ratio: in the sim, W′ is
sorted by strength more strictly than in real races.

**The moves' power by length** (actual mean power ÷ the sim's CP; < 15 / 15–30 / 30–60 / 60–120 / 120 s+):

| | < 15 s | 15–30 s | 30–60 s | 60–120 s | 120 s+ |
|---|---|---|---|---|---|
| real (19,594 moves) | 1.44 | 1.34 | 1.28 | 1.23 | 1.15 |
| head (74,279) | 1.53 | 1.45 | 1.38 | 1.29 | 1.18 |
| AS | 1.42 | 1.34 | 1.28 | 1.21 | 1.13 |

**The other candidates:**
- *CP and W′ from bests understated:* no. On real rider-races (18,196) the race's best 1 / 5 / 20 min
  powers are 0.89 / 0.92 / 0.88 (median) of the model's P(t). Skiba's minimum over the race has a median of
  −0.03 W′ (q10 −0.40). 54 % dip below 0, and 6 % below −½. The head's riders: +0.07 (q10 −0.48), 41 %,
  and 9 %.
- *Real empty riders are stronger on the day:* only a little. Their race bests are a few % nearer the model
  (5 min 0.94–0.99 against 0.91), and they hold the wheel as often whatever those bests are (20 min best
  ÷ the model's under 0.88 / 0.88–0.95 / 0.95+: 0.84 / 0.84 / 0.78).
- *TASK-42's climb debt:* a small part. The riders in engine debt at a launch are 0.8 % of the rows, and they
  hold 0.21 (real riders below 0 by Skiba: 2 %, 0.79).
- *Morton's ceiling:* doesn't bind. An empty follower needs about CP, and the ceiling there is CP.
- *The engine's W′ balance:* it is Skiba's own (the same differential form, the same recovery below CP).
  The difference is the jump (8 s at the attacker's W/kg, taken from W′ with no watts) and the debt.
- *The reading:* real followers reach a launch with less W′ than the sim's (38 % above ¾ against 63 %). Real
  W′ is low for riders of every strength, while the sim's is low for the weak.

**The physics fit (V3c's method, `py/mixfit60.py`).** On F1 with letGo 1.25, fitted on TASK-58's 506k real
rider-moves in two damped rounds: b0 1.61, W′ −3.03, CP +3.63, power −2.80, length −0.02, race share −1.83,
teammate −0.11, front +0.45 (69 % go). Its with-the-attacker share is 0.850 (real 0.829). The W′ slope stays
negative (−2.98 ± 0.10; V3c: −3.13). Fixing the cost moves the empty riders halfway to real. The rest is
who is empty, and the fit makes up for that as before.

### Screening (training races: TASK-49's 700, 100 + 70 runs; move table 10 runs; front block 60 runs)

| Variant | harness Δ mean | crit | move table RMSE | block 1 km out (real 3.09) | per-rider Brier Δ |
|---|---|---|---|---|---|
| head | | | 0.0558 | 3.44 | (0.1960) |
| AS | −0.0000 | −0.0001 | 0.0567 | 3.70 | +0.004 \* |
| F1 | −0.0002 | −0.0010 | 0.1004 | 4.70 | +0.039 \* |
| F1 + letGo 1.25 | −0.0001 | −0.0005 | 0.0491 | 3.82 | +0.009 \* |
| F1 + letGo 1 | | | **0.0382** | 3.52 | +0.005 \* |
| F1 + letGo 0.75 | | | 0.0602 | 3.21 | +0.005 \* |
| F1 + letGo 1.25 + the physics fit, round 1 | | | 0.0625 | 3.91 | +0.011 \* |

Every variant that makes moves cheaper to follow worsens front-block membership, including the ones that keep
the block's size (letGo 1, 0.75). F1 with letGo 1 fits real moves best of any variant so far.

### The deciding gate: the 2,785 held races

Six checkpoints, RUNS=300 LIVE_RUNS=200, riders shuffled, ZwiftPower bests. The base is TASK-57's sit-up run
(`t57/big/SU`). The dev bundle with no options reproduces it on TASK-57's 28 races, all but the timing
field. Δ against the head, as shown (TASK-48's temperature):

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** | counted |
|---|---|---|---|---|---|---|---|---|
| AS | −0.0003 | −0.0010 \* | −0.0008 \* | +0.0001 | −0.0001 | −0.0001 | **−0.0004 \*** (0.1155) | −0.0003 \* |
| F1 | −0.0010 | −0.0027 \* | −0.0019 \* | −0.0003 | −0.0004 | +0.0000 | **−0.0010 \*** (0.1148) | −0.0008 \* |
| V3R | +0.0009 | −0.0007 | −0.0004 | −0.0000 | −0.0002 | +0.0001 | **−0.0000** (0.1158) | +0.0002 |
| F1 + letGo 1 | +0.0005 | −0.0000 | −0.0012 | −0.0004 | −0.0003 | +0.0001 | **−0.0002** (0.1157) | +0.0000 |

| Type / finish | n | AS | F1 | V3R | F1 + letGo 1 |
|---|---|---|---|---|---|
| hilly | 803 | −0.0006 \* | −0.0010 \* | −0.0008 | −0.0003 |
| rolling | 737 | −0.0002 | −0.0012 | +0.0001 | −0.0005 |
| flat | 690 | −0.0009 \* | −0.0031 \* | −0.0013 | −0.0020 |
| crit | 473 | +0.0004 | **+0.0021 \*** | **+0.0029 \*** | **+0.0031 \*** |
| mountain | 82 | +0.0004 | −0.0002 | −0.0009 | −0.0007 |
| flat / uphill finish | 2,516 / 269 | −0.0004 \* / −0.0003 | −0.0010 \* / −0.0015 | +0.0000 / −0.0006 | |
| hilly / uphill | 207 | −0.0004 | −0.0021 \* | −0.0014 | |
| mountain / uphill | 9 | +0.0001 | **+0.0017 \*** | +0.0008 | +0.0014 |

The counted chance gives the same pattern: AS has no type worse; F1's crits are +0.0023 \* and mountain /
uphill +0.0016 \*; V3R's crits are +0.0031 \*.

- **courseBench** (1,081 current-epoch races):
  - AS −0.0003 [−0.0006, +0.0001]; crit +0.0005, uphill finishes −0.0004, Innsbruckring +0.0003, none \*.
  - F1 −0.0010 [−0.0019, +0.0001]; flat −0.0028 \*, hilly / uphill −0.0029 \*, **crit +0.0026 \***.
  - V3R −0.0001; hilly / uphill −0.0027 \*, crit +0.0015.
- **The 307 bench:** AS +0.0004 [−0.0000, +0.0009], F1 +0.0005, V3R +0.0002. None significant.
- **TASK-52's third sample** (1,200 races, the start): AS 0.1622 → 0.1628 (+0.0006 [−0.0003, +0.0015]),
  F1 −0.0010, V3R +0.0005.

### TASK-49's front block (2,785 held, 60 runs), TASK-57/59's top splits and comebacks (2,000 training, 10 runs), TASK-38's plan yardstick (2,000 held decisive climbs, 100 runs)

| | real | head | AS | F1 | V3R |
|---|---|---|---|---|---|
| block 1 km out, all / flat / crit / hilly | 3.22 / 3.77 / 3.56 / 2.71 | 3.53 / 4.06 / 4.09 / 3.00 | 3.79 / 4.42 / 4.40 / 3.20 | **4.83 / 5.89 / 5.79 / 3.85** | 3.95 / 4.55 / 4.61 / 3.34 |
| per-rider Brier 1 km out, Δ | | 0.1973 | **+0.004 \*** | **+0.036 \*** | **+0.007 \*** |
| P(real winner in the block) | 0.96 | 0.540 | 0.566 | 0.664 | 0.566 |
| block share at tops, 25–50 % / 50–75 % | 0.618 / 0.483 | 0.564 / 0.433 | 0.597 / 0.464 | 0.703 / 0.578 | 0.646 / 0.502 |
| leaving the block on a climb, foot → top: early / mid / late | 0.148 / 0.146 / 0.179 | 0.124 / 0.102 / 0.081 | 0.115 / 0.097 / 0.080 | 0.093 / 0.087 / 0.074 | 0.102 / 0.091 / 0.078 |
| back in the block after a top, < 5 s / 5–15 s | 0.460 / 0.130 | 0.399 / 0.107 | 0.392 / 0.107 | 0.377 / 0.113 | 0.365 / 0.098 |
| move table RMSE (700 training races) | | 0.0558 | 0.0567 | 0.1004 | 0.0582 |
| top splits: front 1 / 2–3 / 4+ | 0.40 / 0.24 / 0.36 | 0.21 / 0.27 / 0.53 | 0.17 / 0.26 / 0.57 | 0.08 / 0.23 / 0.69 | 0.07 / 0.26 / 0.67 |
| chasers 4+ / front of both teams / top splits per race | 0.34 / 0.51 / 1.36 | 0.22 / 0.72 / 1.21 | 0.20 / 0.77 / 1.16 | 0.15 / 0.85 / 1.05 | 0.13 / 0.85 / 1.13 |
| 2–5 s behind at a top, back 500 m / 1 km / 2 km | 0.336 / 0.388 / 0.427 | 0.271 / 0.390 / 0.399 | 0.266 / 0.391 / 0.402 | 0.250 / 0.350 / 0.372 | 0.262 / 0.376 / 0.389 |
| 5–15 s, the same | 0.038 / 0.072 / 0.139 | 0.039 / 0.077 / 0.119 | 0.038 / 0.077 / 0.112 | 0.036 / 0.073 / 0.107 | 0.039 / 0.079 / 0.111 |
| back 1 km on, all fronts, by km left < 3 / 3–6 / 6–10 / 10–15 / 15–25 | 0.160 / 0.185 / 0.210 / 0.215 / 0.250 | 0.196 / 0.178 / 0.178 / 0.172 / 0.179 | 0.192 / 0.174 / 0.178 / 0.163 / 0.177 | 0.167 / 0.158 / 0.152 / 0.147 / 0.154 | 0.164 / 0.157 / 0.150 / 0.144 / 0.150 |
| plan yardstick: sim's own I < 1 min / 1–3 / 3+ / finale | 1.422 / 1.163 / 1.020 / 1.081 | 1.139 / 1.109 / 1.028 / 1.083 | 1.136 / 1.102 / 1.024 / 1.081 | 1.134 / 1.093 / 1.019 / 1.079 | 1.134 / 1.091 / 1.016 / 1.076 |
| dropped, sim's own, the same | 0.069 / 0.207 / 0.332 / 0.307 | 0.047 / 0.195 / 0.338 / 0.256 | 0.043 / 0.186 / 0.332 / 0.253 | 0.040 / 0.177 / 0.321 / 0.248 | 0.044 / 0.190 / 0.332 / 0.252 |
| calibration slope, all / finale | 1 | 0.46 / 0.79 | 0.44 / 0.94 | **0.14** / 0.55 | 0.27 / 0.71 |
| team Brier from the foot, ctx / real I / own | | 0.1205 / 0.1203 / 0.1198 | 0.1208 / 0.1204 / 0.1194 | 0.1203 / 0.1199 / 0.1187 | 0.1206 / 0.1206 / 0.1193 |

- The plan yardstick's slopes, paired (head − variant), all: AS +0.02 [−0.23, +0.27], F1 **+0.32 [+0.04,
  +0.63] \***, V3R +0.19 [−0.15, +0.50]. With AS, setting the real intensity on finale climbs gains the front
  group's order 0.010 more (−0.0098 [−0.0186, −0.0021] \*).
- Cheaper following moves the top splits and the comebacks away from real ones. Fronts over a top stay
  big: lone fronts fall from 0.21 to 0.07–0.17, against a real 0.40. Comebacks don't get the real rise with
  the race left. TASK-59's surge was the opposite case: it added splits. Here the field stays together.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers)

The sim alone, 400 runs; W3 with vELO runs for place and rank. The columns are the sim's W/kg on the
three ascents, P(block 1 km out), and expected place (rank).

| Real | Side | CP | real W/kg | head | AS | F1 | V3R |
|---|---|---|---|---|---|---|---|
| 1 | home | 3.03 | 5.11 / 5.09 / 7.70 | 4.01 / 3.60 / 5.37; 0.08; 7.79 (10) | 4.02 / 3.61 / 5.43; 0.10; 7.78 (10) | 4.23 / 3.76 / 5.41; 0.22; 7.49 (10) | 4.17 / 3.74 / 5.43; 0.18; 7.49 (9) |
| 2 | home | 3.35 | 5.07 / 5.27 / 7.02 | 4.16 / 3.96 / 5.38; 0.26; 5.77 (7) | 0.29; 5.78 (7) | 4.28 / 4.04 / 5.49; 0.45; 5.82 (7) | 0.40; 5.70 (7) |
| 3 | away | 3.62 | 5.52 / 5.43 / 7.34 | 4.35 / 4.31 / 6.10; 0.54; 4.40 (4) | 0.57; 4.38 (3) | 0.67; 4.39 (2) | 0.62; 4.39 (3) |
| 4 | away | 3.33 | 5.15 / 5.04 / 6.92 | 4.05 / 3.88 / 4.86; 0.37; 4.39 (3) | 0.40; 4.40 (4) | 0.47; 4.50 (4) | 0.43; 4.48 (4) |
| 5 | away | 3.53 | 5.35 / 5.09 / 6.08 | 4.22 / 4.12 / 5.53; 0.47; 4.67 (5) | 0.48; 4.59 (5) | 0.61; 4.72 (5) | 0.56; 4.76 (5) |
| 6 | home | 2.92 | 5.02 / 4.84 / 5.80 | 3.75 / 3.49 / 4.47; 0.13; 7.59 (9) | 0.14; 7.56 (9) | 0.23; 7.48 (9) | 0.17; 7.60 (10) |
| 7 | home | 3.08 | 4.85 / 4.70 / 5.07 | 3.81 / 3.63 / 4.61; 0.29; 5.69 (6) | 0.30; 5.68 (6) | 0.34; 5.80 (6) | 0.31; 5.66 (6) |
| 8 | away | 3.49 | 4.99 / 5.02 / 4.66 | 4.24 / 4.13 / 5.41; 0.36; 4.23 (2) | 0.37; 4.31 (2) | 0.53; 4.16 (1) | 0.48; 4.31 (1) |
| 9 | home | 3.20 | 4.93 / 5.32 / 5.13 | 4.11 / 3.92 / 5.47; 0.31; 6.32 (8) | 0.34; 6.23 (8) | 0.49; 6.16 (8) | 0.39; 6.24 (8) |
| 10 | away | 3.67 | 4.67 / 3.93 / 3.36 | 4.11 / 4.03 / 4.70; 0.47; 4.17 (1) | 0.49; 4.29 (1) | 0.55; 4.50 (3) | 0.51; 4.39 (2) |

- The front block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): head
  8.25 / 6.43 / 5.21 / 3.43 / 3.28; AS 8.52 / 6.88 / 5.40 / 3.61 / 3.49; F1 9.31 / 7.60 / 6.67 / 4.16 /
  4.55; V3R 9.08 / 7.14 / 6.07 / 3.88 / 4.03.
- Home win: head 7.6 %, AS 8.8 %, F1 10.0 %, V3R 10.3 % (home won, 30:25).
- With cheaper following, the winner is in the block 1 km out more often (0.08 → 0.22). He still climbs lap
  2's Leg Snapper at 3.6–3.8 W/kg against a real 5.1, and he stays 9th–10th. His miss is the climbs.

### What it means, and next

- **Real riders keep the wheel on an empty W′ because, for them, keeping it costs about CP.** The sim
  charged a third more: no draft behind the attacker, and moves 6.5 % too hard because TYPICAL's attackPower
  is applied to the scaled CP. Both are now measured on real streams. The rest of the gap is who is empty: in
  the sim, the weak riders. Real W′ (by Skiba on the model's CP) is low for riders of every strength. That is
  why the physics fit keeps a negative W′ slope after the fix.
- **The head's forecast leans on the error.** Expensive following stands in for the selection the sim lacks.
  Make following real and the field stays together: a block 1.3 riders too big, lone fronts at tops gone,
  crits significantly worse. The win Brier gains on flat and hilly courses (F1 −0.0010 \*), but the
  per-rider yardsticks get worse. This is TASK-58's pattern again, and it is TASK-62's question.
- **AS (moves on the scouted CP) is right on the data and passes the 2,785 (−0.0004 \*, no type worse).** It
  fails only the front-block rule (+0.004 \*). It is the cleanest candidate to land as soon as the sim's
  selection comes from elsewhere.
- **Better plan:**
  1. **TASK-61 first** (climbs ridden by ability): the selection that real races get on climbs. Then re-gate
     AS on top (the patch is `t60/code.patch`, option `attackScouted`). It should then not grow the block.
  2. **Then the draft with letGo 1** (F1 + letGo 1: move table 0.0382, the best yet; block size 3.52). Gate
     it with crits' own check: the crit block (real 3.56) and who is in it. It costs crits in every variant
     (+0.002 to +0.003 \*).
  3. **For TASK-63's joint tuning:** attackScouted, moveDraft and letGo belong in the parameter set.
     Front-block membership is the constraint that binds.
  4. **For TASK-62:** AS is a clean case. It is right on real moves, gains on the win Brier and costs block
     membership. The gate and the per-rider yardstick disagree there.

Scratch (none in git): `t60/`.
- `real.ts`, `sim.ts`, `skiba.ts`, `out/`, `py/` (`curve.py`, `a*.py`, `mixfit60.py`, `curve.txt`): the
  measurement.
- `big/` (`AS`, `F1`, `V3R`, `F1L1`, `s-*` training screens, `b307-*`, `c3-*`, `repro`), `*-score.txt`,
  `cb-*.txt`, `c3score.py`: the gate.
- `ys/` (`ys49`, `moves`, `an-*.txt`, `out/`), `cu/` (`mix-all.txt`), `py/` (`py-score*.txt`,
  `py-pair-*.txt`): the yardsticks.
- `inno60.mjs`, `inno-*.json`, `inno-table.txt`: Innsbruckring.
- `variants.sh`: every variant's options.
- `code.patch`: the change (TASK-58's draft and followFit, plus attackScouted).

## TASK-64: the following model, measured and rebuilt (11 Nov): on branch following-model

**Outcome.** Following was audited in every situation the engine has and measured on real streams, on
2,000 training races (fold A, TASK-57's `sub2k`) and checked on 2,000 others (fold B: training races not in
fold A, none of the 2,785, the 307 or TASK-52's third sample). Real and sim are read through one piece of code
(`fm.ts`): per second each rider's power, speed, grade and group (the 2 s chain), the sim's group members placed
in the engine's order. The air a rider pays is read through the engine's own physics: implied air share = (power −
gravity, rolling and acceleration) ÷ the full air at their own speed, as ratios of sums.

The old following was wrong in five ways, and all five are replaced (no switches; the old one is in git history):
1. **Steady groups:** everyone paid Zwift's draft by place averaged over the group, scaled by grade
   (`draftNet`). Real riders save more the harder the group rides, and it doesn't depend on grade or speed.
2. **Moves:** the attacker and the followers paid the same air (0.98 of the attacker's), and the attack power
   was a share of W3's 1.065-scaled CP. Real followers ride in the attacker's draft, the attacker leads only 40 %
   of the time, and the attack power was measured on the scouted CP.
3. **The jump:** every follower paid 8 s at the attacker's W/kg out of W′, with no watts. Real riders react a
   median 3 s late, let the attacker open a few metres and close them in the draft.
4. **Between groups:** a rider dropped 1 m behind a group, or a group 10 m behind another, got no draft at all.
   Real riders keep most of a wheel's draft up to 20 m back and some to 80 m.
5. The dead `aeroTable` switch (W1.2) is removed.

On fold B, riders who hold a move's wheel now ride at 1.10 × CP and 0.84 of the attacker's watts (real 1.04 and
0.79; the old engine 1.34 and 0.97), and the attack is 1.27 × CP (real 1.28; old 1.35). The rest of the model was
not retuned (TASK-65). For information only, the 2,785 held races' mean Brier goes 0.1158 → 0.1147 (−0.0011
[−0.0018, −0.0004] \*), but the field stays together: the front block 1 km out grows from 3.53 to 4.47 riders
(real 3.22) and who is in it is forecast worse (per-rider Brier +0.021 \*). That is TASK-65's starting point.

### What real following costs (`fm.ts`, `real.ts`, `py/fit.py`, `py/rho.py`, `py/gi.py`, `py/lone.py`; both folds agree to ±0.01)

**Steady groups (no move in the group, 60 s in to 1.5 km out).** A wheel's air against the front's, by the
front's intensity (its 5 s mean power ÷ CP) and place, grades −3 to +3 %, fold A (fold B within 0.01):

| front's P/CP | 2nd | 3rd | 4–5th | 6–8th | 9th+ |
|---|---|---|---|---|---|
| < 0.6 | 1.02 | 1.00 | 0.98 | 0.96 | 0.94 |
| 0.6–0.8 | 0.98 | 0.97 | 0.95 | 0.92 | 0.91 |
| 0.8–1.0 | 0.93 | 0.91 | 0.88 | 0.86 | 0.85 |
| 1.0–1.2 | 0.89 | 0.85 | 0.83 | 0.80 | 0.79 |
| 1.2–1.4 | 0.89 | 0.85 | 0.82 | 0.79 | 0.77 |
| 1.4+ | 0.89 | 0.84 | 0.80 | 0.77 | 0.75 |

- Group size adds nothing beyond the places (the 2nd wheel at 0.8–1.2 × CP: 0.92–0.93 in groups of 2 to 9+).
- Grade and speed add nothing beyond the intensity. At the same intensity the wheels on 2–5 % save 2–4 points
  less than on the flat, where the air is a small part of the power. By speed the wheel ÷ front ratio is
  0.90–0.92 from under 25 to over 50 km/h.
- The front pays less than a rider alone: 0.97 / 0.95 / 0.93 / 0.92 / 0.92 in groups of 2 / 3 / 4–5 / 6–8 / 9+
  (grade-matched).
- **Places churn, and the cost is shared.** Real riders at the front ride the same power ÷ CP as on a wheel
  (median per rider 0.85 against 0.82; by place 0.82 / 0.82 / 0.81 / 0.81 / 0.81 / 0.82, front to 9th+): the front
  slows and is passed. A pull lasts a median 12 s. The front share barely depends on strength (0.15 of in-group
  seconds below 0.95 of the race's median W/kg, 0.17 above 1.05). W′ through the race differs by 0.02–0.03
  between the riders who are most and least at the front.

**Moves** (TASK-58's: attacks and counters from a launch group of 3+, before 90 % of the race; holders: opponents
in the attacker's group at the move's end):
- **The attacker leads only part of the time:** 0.37 / 0.39 / 0.44 / 0.41 / 0.30 of the seconds a holder is in
  their group, for moves under 15 / 15–30 / 30–60 / 60–120 / 120 s+; the holder leads 0.08–0.12.
- With the attacker at the front, the wheels pay 0.91 / 0.85 / 0.79 of the attacker's air 1 / 2 / 3+ places
  back. The attacker rides at 1.25–1.29 × CP, and the steady table gives 0.89 / 0.85 / 0.82–0.79 at that
  intensity. **Moves are the same draft as any group ridden hard.**
- **The jump:** 71 % of holders are on the wheel from the first second, the rest close in a median 7 s.
- **Real holders' costs by the move's length** (fold B):

| move | < 15 s | 15–30 s | 30–60 s | 60 s+ |
|---|---|---|---|---|
| follower ÷ attacker, W | 0.62 | 0.76 | 0.85 | 0.92 |
| follower × CP | 0.91 | 1.03 | 1.09 | 1.10 |
| W′ change (30 s-smoothed power) | +0.01 | −0.01 | −0.07 | −0.24 |

**Between groups.** A lone rider behind one other (nobody else within 30 m ahead or 15 m behind), air against
riding 80 m+ back, grades −3 to +3 %: 0–25 m 0.90–0.93 (behind an easy front 0.94–0.97, a hard one 0.88–0.91),
25–40 m 0.95, 40–80 m 0.98.

**Chasing back on** (a group 2–20 s behind the one ahead that joins it within 60 s): 1.01 × CP, air 0.89 (the
wheels of chasing groups of 5+: 0.83).

### Short moves, by context (`py/short.py`; the user asked: from deep? how fast and smooth the reaction? rattle or split?)

Holders of real moves under 15 s, fold B (13,660 rider-moves; fold A within 0.02). P/PA and P/CP over the move,
then over the move and 10 s after it:

| class | n | P/PA | P/CP | to +10 s: P/PA | P/CP | react | lag (median) |
|---|---|---|---|---|---|---|---|
| all | 13,660 | 0.62 | 0.91 | 0.88 | 0.90 | 0.73 | 3 s |
| launched from the front | 5,248 | 0.64 | 0.92 | 0.88 | 0.90 | 0.73 | 2 s |
| mid-group | 6,204 | 0.61 | 0.91 | 0.89 | 0.90 | 0.74 | 3 s |
| from deep (back half) | 2,208 | 0.58 | 0.87 | 0.85 | 0.89 | 0.73 | 4 s |
| attacker already rolling (+0.5 m/s) | 582 | 0.56 | 0.88 | 0.83 | 0.90 | 0.85 | 2 s |
| split (the attacker opens 1 s+) | 2,484 | 0.59 | 0.91 | 0.85 | 0.91 | 0.75 | 3 s |
| rattle (under 0.5 s) | 7,041 | 0.63 | 0.90 | 0.89 | 0.90 | 0.72 | 2 s |
| a counter within 30 s | 3,148 | 0.60 | 0.88 | 0.88 | 0.90 | 0.75 | 3 s |
| the group's pace after above before | 6,278 | 0.61 | 0.90 | 0.88 | 0.92 | 0.85 | 3 s |
| split × from deep | 273 | sparse, left out | | | | | |

- **The context hardly changes the cost.** Every class with data has followers at 0.87–0.92 × CP. From deep the
  wheels pay a little less over the move (0.87), not more.
- **What makes short moves cheap is the reaction and the window.** 27 % of holders don't raise their power at all
  (to 1.2 × their own pace within the move + 15 s). The rest react a median 3 s late (quartiles 0 / 3 / 7 s), with
  peak 3 s power 1.35 × their mean (a ramp, not one spike). The attacker opens a median 0.5 s (p90 1.3 s, 5–15 m:
  still in the draft) and sits up after 84 % of short moves (0.63 × CP in the 10 s after, against 0.72 before). The
  followers' surge comes after the attacker's: over the move and 10 s after, they pay 0.88 of the attacker's watts,
  at the same 0.90 × CP.
- So the sim's short moves don't draw an intent or a launch position: the data gives the same cost for all of
  them. What the engine lacked was the reaction: built as a per-rider delay and a lag (below).

### What was built (`model/draft.ts`, `plan/engine.ts`, `plan/racing.ts`)

- `draft.ts`: `frontAir(n)`, `wheelAir(place, intensity)` (the table above, interpolated; the 2nd wheel's 1.02 at
  the easiest pace held at 1), `placeAir`, `groupAir(n, intensity)` (the average over the places) and `gapAir(gap,
  intensity)` (a pair's wheel draft up to 20 m, fading by e every 25 m). `groupShare` and `PLACE_SHARE` go;
  Zwift's own `draftShare` / `draftNet` stay for the replays.
- `engine.ts` `step`:
  - **Steady groups:** everyone pays `groupAir(n, the members' mean power ÷ CP)`. The group's front gets the
    draft of the group ahead (`gapAir`) and so does a lone rider; a dropped rider starts at a gap of 0.
  - **Moves** (`Intent.front`: a natural or a plan attack setting the pace): the attacker leads `LEAD` = 0.4 of
    the time (measured). Lined out (the attacker at the front, each place behind at `placeAir` at the attacker's
    intensity) for that share; shared at `groupAir` for the rest. The member order is kept attacker-first.
  - **The reaction** (`Intent.late`, racing.ts `REACT_S` = 6 s, at most 15): at a move's launch each other rider of
    the group draws a delay. Till then they ride on at their own pace in the draft, then take up the group's speed
    with a lag (`LAG_S` = 6 s), never slower than their own pace would carry them, and they pay the air and
    acceleration of their own speed. Teammates told beforehand (the plan's) react at once.
  - `aeroShare(n, intensity)` replaces `aeroShare(n, grade)` everywhere (w2's climb durations and finale,
    hardtest's foot speed, regroup's power, where it is worked out twice because the draft falls as the effort
    rises).
- `racing.ts`: the jump out of W′ (`JUMP_S`) is gone. A natural move's power is a share of the scouted CP
  (`r.cp / cpScale`).
- Fitted on fold A, the two reaction constants only (REACT_S 2 / 4 / 6 × LAG_S 6 / 10, and the lag alone 3–20,
  LEAD 0.3 / 0.4 / 0.6 / 1, extra closing seconds 0 / 4 / 8), on the holders' cost by length and the reaction's
  distribution. Extra closing seconds without the draft fitted worse and were dropped. Everything else is measured.
- Tests: `plan-moves` pinned the old jump (rivals paid it, told teammates didn't) and now checks only that told
  teammates are in front more often. `plan-behaviour` R2's lead difference is now +2.0 s (pinned at > 2, now > 1.5),
  because riders letting a move go stay in its draft. 357 tests pass; tsc passes.

### Real against sim, before and after (fold B, validation; the sim 3 runs per race, riders shuffled, ZwiftPower bests, typical behaviour)

**Holding a move's wheel** (median over rider-moves):

| | real | old | new |
|---|---|---|---|
| holders × CP, all | 1.042 | 1.337 | 1.099 |
| ÷ the attacker's watts, all | 0.793 | 0.971 | 0.842 |
| W′ change over the move | −0.058 | −0.193 | −0.100 |
| W′ under ¼: × CP / ÷ attacker / W′ change | 1.037 / 0.745 / −0.018 | 1.344 / 0.860 / −0.156 | 1.128 / 0.746 / −0.061 |
| × CP by length < 15 / 15–30 / 30–60 / 60 s+ | 0.91 / 1.03 / 1.09 / 1.10 | 1.48 / 1.40 / 1.29 / 1.16 | 1.03 / 1.12 / 1.12 / 1.07 |
| ÷ attacker by length | 0.62 / 0.76 / 0.85 / 0.92 | 0.99 / 0.98 / 0.96 / 0.97 | 0.72 / 0.83 / 0.87 / 0.92 |
| W′ change (smoothed) by length | +0.01 / −0.01 / −0.07 / −0.24 | −0.03 / −0.12 / −0.22 / −0.29 | 0.00 / −0.03 / −0.10 / −0.18 |
| short moves: react / lag quartiles | 0.73 / 0, 3, 7 s | 0.90 / 0, 0, 0 | 0.74 / 1, 3, 6 s |
| the attacker × CP (attacker at the front) | 1.28 | 1.35 | 1.27 |
| fit error on fold A / B (P/PA, P/CP, 10 × W′ by length) | | 4.87 / 4.64 | 0.43 / 0.49 |

**Holding the wheel by W′ left** (Skiba on the scouted CP, one reading), with the attacker at the move's end:

| W′ left | < 0 | 0–¼ | ¼–½ | ½–¾ | ¾–0.9 | 0.9+ | all |
|---|---|---|---|---|---|---|---|
| real | 0.82 | 0.81 | 0.84 | 0.84 | 0.83 | 0.81 | 0.829 |
| old | 0.44 | 0.56 | 0.66 | 0.76 | 0.82 | 0.85 | 0.789 |
| new | 0.62 | 0.71 | 0.78 | 0.84 | 0.87 | 0.89 | 0.858 |

The empty riders' cost against the attacker is now real (0.746 vs 0.745). What is left of the slope is who is
empty: the sim's empty holders are weaker than the attacker (CP 0.90 of theirs, real 0.97; TASK-60), so the same
ratio is more of their CP. And the decision is left as it was: letGo 3 and the follow coin (TASK-65). Without the
"no following below ¼ W′" rule the curve is the same (0.57–0.89).

**Steady groups**, group mean air ÷ riding alone (grade-matched, riders on a wheel or at the front):

| group of | 2 | 3 | 4–5 | 6–8 | 9+ |
|---|---|---|---|---|---|
| real | 0.960 | 0.928 | 0.889 | 0.862 | 0.845 |
| old | 0.960 | 0.939 | 0.917 | 0.893 | 0.878 |
| new | 0.957 | 0.925 | 0.906 | 0.880 | 0.869 |

By the others' intensity (flat), the sim now falls with it (0.89 at 0.6–0.8 × CP to 0.87 above 1.25; old 0.90
rising to 0.96), but less than real (0.90 to 0.78). The sim rarely rides the flat hard for long, and riders it
drops lose part of the reading's group. In P/CP by place both are flat (real 0.82–0.81; new 0.81–0.79), as the
churn says.

**Between groups**, the lone rider behind one other: real 0.92 / 0.91 / 0.95 / 0.98 at 10 / 15 / 25–40 / 40–80 m;
old 1.00 / 1.00 / 1.01 / 1.01; new 0.91 / 0.91 / 0.95 / 0.99.

**Chasing back on:** real 1.006 × CP, air 0.891; old 1.047, 0.939; new 1.008, 0.85 (chasing groups' fronts pay
the group's average, real fronts 0.94–0.98).

**W′ through the race** (Skiba, the scouted CP, median, at 25 / 50 / 75 %): real 0.57 / 0.62 / 0.68; old 0.68 /
0.71 / 0.80; new 0.76 / 0.76 / 0.82. The riders most and least at the front differ by 0.01–0.02 in the sim, 0.02–0.03
in real. Cheaper following leaves the sim's riders fresher; spending it is the pace's (TASK-65). On 30 s-smoothed
power real riders read 0.70 / 0.73 / 0.79: about 0.04 of the gap is second-to-second variability that the
engine's smooth power doesn't make. Adding it as noise would empty riders that real ones show can still hold
the wheel, so it is left out.

**What doesn't match yet:**
- Short moves still cost the followers 1.03 × CP over the move (real 0.91; 0.96 against 0.90 over the move and
  10 s). Their W′ effect is nil in both.
- Moves on descents of 3 %+: followers at 0.70 × CP (real 0.86). There are few of them.
- The sim's short moves rarely open a gap that the reading sees (the members share one position) and the
  attacker sits up after 39 % of them (real 84 %). Moves are TASK-65's.

### For information (not a gate): TASK-65's starting point

**The 2,785 held races** (TASK-46's harness, 300 + 200 runs, riders shuffled, ZwiftPower bests), Δ against the
base (`t57/big/SU`), as shown (TASK-48's temperature):

| start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|
| −0.0015 \* | −0.0027 \* | −0.0021 \* | −0.0002 | −0.0005 \* | +0.0004 | **−0.0011 [−0.0018, −0.0004] \*** (0.1158 → 0.1147) |

- As counted (RAW): mean −0.0009 \*.
- By type: hilly −0.0009, rolling −0.0010, flat −0.0029 \*, crit +0.0010, mountain −0.0003.
- By finish: flat finish −0.0011 \*, uphill −0.0016; hilly / uphill −0.0020 \*.

**The front block** (TASK-49's yardstick, the 2,785, 60 runs):

| | real | base | new |
|---|---|---|---|
| block 1 km out, all / hilly / flat / crit | 3.22 / 2.71 / 3.77 / 3.56 | 3.53 / 3.00 / 4.06 / 4.09 | 4.47 / 3.72 / 5.30 / 5.24 |
| per-rider Brier 1 km out / within-race AUC | | 0.1968 / 0.796 | 0.2179 (+0.021 \*) / 0.793 |
| P(real winner in the block) | 0.96 | 0.540 | 0.629 |
| block share at tops, < 25 / 25–50 / 50–75 / 75–90 / 90 %+ | 0.78 / 0.62 / 0.48 / 0.37 / 0.30 | 0.79 / 0.56 / 0.43 / 0.38 / 0.35 | 0.84 / 0.66 / 0.54 / 0.48 / 0.45 |
| leaving the block, foot → top, early / mid / late | 0.148 / 0.146 / 0.179 | 0.124 / 0.102 / 0.081 | 0.102 / 0.092 / 0.073 |
| back in the block after a top, < 5 s / 5–15 s | 0.460 / 0.130 | 0.399 / 0.107 | 0.418 / 0.134 |
| move table RMSE (700 training races, 10 runs) | | 0.0558 | 0.0778 |

**Top splits and comebacks** (TASK-57/59's, 2,000 training races, 10 runs):

| | real | base | new |
|---|---|---|---|
| top splits: front 1 / 2–3 / 4+ | 0.40 / 0.24 / 0.36 | 0.21 / 0.27 / 0.53 | 0.16 / 0.23 / 0.61 |
| chasers 4+ / front of both teams / per race | 0.34 / 0.51 / 1.36 | 0.22 / 0.72 / 1.21 | 0.22 / 0.79 / 1.08 |
| 2–5 s behind at a top, back 500 m / 1 km / 2 km | 0.336 / 0.388 / 0.427 | 0.271 / 0.390 / 0.399 | 0.299 / 0.404 / 0.421 |
| 5–15 s, the same | 0.038 / 0.072 / 0.139 | 0.039 / 0.077 / 0.119 | 0.049 / 0.089 / 0.133 |
| back 1 km on, all fronts, km left < 3 / 3–6 / 6–10 / 10–15 / 15–25 | 0.160 / 0.185 / 0.210 / 0.215 / 0.250 | 0.196 / 0.178 / 0.178 / 0.172 / 0.179 | 0.216 / 0.191 / 0.186 / 0.190 / 0.211 |

**Innsbruckring, 4 Nov** (the sim alone, 400 runs; W/kg on the three ascents; P(block 1 km out); expected place
(rank) with vELO runs):

| Real | Side | CP | real W/kg | base | new |
|---|---|---|---|---|---|
| 1 | home | 3.03 | 5.11 / 5.09 / 7.70 | 4.01 / 3.60 / 5.37; 0.08; 7.79 (10) | 4.18 / 3.69 / 5.41; 0.17; 7.57 (10) |
| 2 | home | 3.35 | 5.07 / 5.27 / 7.02 | 4.16 / 3.96 / 5.38; 0.26; 5.77 (7) | 4.24 / 4.05 / 5.47; 0.40; 5.71 (6) |
| 3 | away | 3.62 | 5.52 / 5.43 / 7.34 | 4.35 / 4.31 / 6.10; 0.54; 4.40 (4) | 4.37 / 4.36 / 6.22; 0.61; 4.46 (3) |
| 4 | away | 3.33 | 5.15 / 5.04 / 6.92 | 4.05 / 3.88 / 4.86; 0.37; 4.39 (3) | 4.11 / 3.91 / 4.92; 0.44; 4.62 (4) |
| 5 | away | 3.53 | 5.35 / 5.09 / 6.08 | 4.22 / 4.12 / 5.53; 0.47; 4.67 (5) | 4.25 / 4.17 / 5.63; 0.57; 4.75 (5) |
| 6 | home | 2.92 | 5.02 / 4.84 / 5.80 | 3.75 / 3.49 / 4.47; 0.13; 7.59 (9) | 3.87 / 3.55 / 4.53; 0.19; 7.54 (9) |
| 7 | home | 3.08 | 4.85 / 4.70 / 5.07 | 3.81 / 3.63 / 4.61; 0.29; 5.69 (6) | 3.90 / 3.67 / 4.65; 0.32; 5.74 (7) |
| 8 | away | 3.49 | 4.99 / 5.02 / 4.66 | 4.24 / 4.13 / 5.41; 0.36; 4.23 (2) | 4.31 / 4.19 / 5.51; 0.47; 4.25 (2) |
| 9 | home | 3.20 | 4.93 / 5.32 / 5.13 | 4.11 / 3.92 / 5.47; 0.31; 6.32 (8) | 4.19 / 4.04 / 5.54; 0.47; 6.15 (8) |
| 10 | away | 3.67 | 4.67 / 3.93 / 3.36 | 4.11 / 4.03 / 4.70; 0.47; 4.17 (1) | 4.15 / 4.02 / 4.74; 0.53; 4.22 (1) |

- The front block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): base 8.25 /
  6.43 / 5.21 / 3.43 / 3.28; new 8.65 / 7.27 / 6.31 / 4.12 / 4.16.
- Home win 7.6 % → 8.6 % (home won, 30:25).

### What it means, and next

- **Following is now measured, not assumed, in every situation the engine has.** One mechanism covers groups
  and moves: the harder the front rides, the more the wheels save. Moves are lined out behind an attacker who
  leads 40 % of the time. The followers react late and close in the draft. The draft reaches 20–80 m back.
- **As expected, the field stays together.** Every parameter fitted while following cost a third too much now
  selects too little: the block 1 km out is 1.25 riders too big, and lone fronts at tops fall further (0.16, real
  0.40). The win Brier gains (flat −0.0029 \*), crits don't. This is TASK-65: the pace table and flat-pace cut,
  the drop rule and its intercepts, letGo and who lets a move go (the move table is 0.0778 with letGo 3), the
  moves' rate, length, power and what the attacker does after (real attackers sit up after 84 % of short moves),
  the sit-up, and the CP scale.
- **Left in following:** short moves are still about 0.1 × CP too dear for the followers, and descending moves
  too cheap. The gap a short move opens inside the group isn't a position in the engine. If TASK-65 finds short
  moves matter, give a move's followers a position behind the attacker.

Scratch (none in git): `t64/`.
- `fm.ts` (the one reading), `real.ts`, `sim.ts` (with `mirror/`, the worktree plus a launch hook;
  `mirror-base/`, HEAD 9c9bdf1), `mkmirror.sh`, `mkbase.sh`, `runreal.sh`, `runsim.sh`, `foldA.txt`, `foldB.txt`,
  `excluded.txt`: the measurement.
- `out/` (`real{A,B}`, `sim{A,B}-base`, `sim{A,B}-v9` final, `s3-*`, `s4-*`, `s7-*`, `s8-*`, `swA-*` sweeps), `py/`
  (`an.py`, `mv.py`, `fit.py`, `rho.py`, `gi.py`, `lone.py`, `short.py`, `wsm.py`; `final-*.txt`, `finalA-an.txt`,
  `finalB-an.txt`): the tables.
- `big/F64.jsonl`, `bigscore.py`; `ys/` (`h-F64`, `mv-F64`); `cu/out/F64-10.jsonl`; `inno64.ts`, `inno-F64.json`:
  for information.

## TASK-65: the whole model retuned to the fixed following (11 Nov): landed (letGo 1.5, the temperature refitted)

**Outcome.** Every parameter fitted while following cost a third too much was searched again, jointly, on
training races with common random numbers: the pace table and its flat cut, the CP scale, the drop rule's
intercepts by class, the climb debt and the dropped riders' ease, letGo, the fight's fade and the follow
coin, the moves' rate, length, spread and power, the W′ shares to attack and to follow, and the sit-up.
**The training win Brier is flat around today's values in every direction but one: more selection makes it
worse.** Matching the drop table to real drops costs +0.0015 \* (with the temperature refitted too), and so
do more attacks or harder drop intercepts. Within the noise, only letGo moved: 3 → 1.5 ties on the Brier
(fold A +0.0002, fold B −0.0003) and is better on almost every physical yardstick. Then TASK-48's
temperature was refitted on the 3,200 training races (TASK-56). On the 2,785 held races, against
sim-w1-default (`t57/big/SU`), the mean Brier goes 0.1158 → 0.1148 (−0.0010 [−0.0018, −0.0003] \*). No
type is significantly worse as shown, but crits are worse by +0.0020 [−0.00004, +0.0040], on the edge.
Without the temperature refit, and as counted, crits are significantly worse (+0.0022 \*, +0.0023 \*).
Under TASK-46's rule it **landed**, with the crit cost as the open gap.

### The harness and its noise floor

- **The harness:** the win-chance harness (`sim-yardstick.ts`, six checkpoints, riders shuffled, ZwiftPower
  bests) on two training folds of 1,400 races each (TASK-63's `foldA`, `foldB`). Neither fold contains the
  2,785, the 307 or TASK-52's third sample. It runs 100 + 70 runs with seed 1, so every variant rides the
  same draws (form, sprints, attack points, the drop and vELO coins).
- **The noise floor:**
  - The same build at four seeds scores 0.11175 / 0.11378 / 0.11278 / 0.11367 (sd 0.0009). Seed 2 against
    seed 1 shows "+0.0020 [+0.0003, +0.0037] \*". The race bootstrap can't see that a seed's draws are shared
    by every race, so seed against seed isn't a test.
  - Under common random numbers, a null change (pace × 1.001) reads −0.00004 [−0.0003, +0.0002]. Real changes
    of one parameter read with a CI of ±0.0003–0.0009.
  - So differences under ~0.0005 are noise. Fold B checks the pick.
- **The temperature check:** each variant was also scored with the temperature refitted to it (k per
  checkpoint, `objk.py`), so that a variant that is only sharper or more timid isn't misread.
- **The physical yardsticks** (`ysuite.sh`, about 2 min each) run on 700 training races (`foldA7`;
  comebacks and W′ on 700 of TASK-57's `sub2k`), all against real on the same races:
  - TASK-49's front block (30 runs) and move table (10 runs);
  - TASK-54's late-climb losses (20 runs);
  - TASK-57/59's top splits and comebacks (5 runs);
  - TASK-64's following and W′ through the race (2 runs);
  - TASK-37/38's drops and intensity by climb class (2 runs).

### The pace table: still right

TASK-37's calibration was redone on fold A: the realised power ÷ CP per cell (grade × race share × group
size, outside the finale), real against sim. The ratio is **1.009 overall**, and every cell is within a few
hundredths (flat 0.82 / 0.81, 4–6 % 1.17 / 1.18, descents 0.72 / 0.72 by share). With the cheaper draft
the riders still ride the power real riders ride. So PACE_37 and its flat cut stay. Scaled ±4 % by terrain,
the Brier doesn't move (flat −0.04 / +0.04: +0.0000 / +0.0000; up ±4 %: +0.0003 / +0.0001).

**The W′ gap is not the pace's.** By terrain the sim spends as real riders do (front on climbs 1.09 × CP,
real 1.11; flats 0.83, real 0.83). What differs is the chasers' gross spend above CP (flat 0.18 against
0.44 of W′, climbs 0.21 against 0.45): second-to-second surging the engine's smooth power doesn't make.
Raising the mean pace to empty riders as real 1 Hz W′ shows would ride them harder than real riders ride.

### The drop rule: matching real drops costs the forecast

Fold A's drop table, real against today's sim (dropped from groups of 2+ at the foot):

| | < 45 s | 45–90 | 90–180 | 180 s+ | finale < 45 | 45–90 | 90–180 | 180 s+ |
|---|---|---|---|---|---|---|---|---|
| real | 3.8 % | 9.3 % | 14.2 % | 30.9 % | 10.0 % | 22.0 % | 28.9 % | 42.3 % |
| today | 2.8 % | 7.4 % | 15.3 % | 26.9 % | 4.9 % | 6.5 % | 18.8 % | 32.7 % |
| P0 (intercepts fitted) | 2.8 % | 8.5 % | 14.4 % | 30.0 % | 7.0 % | 13.6 % | 26.0 % | 40.7 % |

- **P0, the intercepts fitted to this table:**
  - B0_SHIFT −0.3 → +0.3;
  - 90–180 s −0.7 (new);
  - the long shift −0.9 (same, from a higher base);
  - a finale shift +1.2 (new);
  - the dropped riders' ease 0.85 → 0.93 (their gaps 9 → 7.6 s on 45–90 s climbs, real 5.4).
- **P0's yardsticks are better:**
  - per-rider block Brier 0.2197 → 0.2155;
  - late-climb losses 0.084 → 0.120 (real 0.165);
  - comebacks 0.29 → 0.32 (real 0.36).
- **P0's forecast is worse:** the training Brier is **+0.0015 [+0.0006, +0.0023] \***, the same with the
  temperature refitted to it.
- **Each step of selection costs more:**
  - b0 +0.6 on top of P0: +0.0007;
  - the finale shift 2.0: +0.0010;
  - b0 back to 0: −0.0004.
- **Around today's values:** b0 −0.6 / 0: +0.0002 / +0.0005 \*; 90–180 s −0.4: +0.0002; long −1.3: +0.0001;
  finale −0.5: +0.0001; ease 0.93 / 1.0: +0.0003 / +0.0002; the debt 1.5: +0.0000 (0.5 around P0: +0.0002). Nothing
  beats today's. The drop rule, its intercepts, DROP_EASE and the debt stay.

The sim's extra drops add noise, not information: they don't pick the riders the real race drops, so the
team result gets harder to call. This is TASK-62's question (does the Brier punish realism?), now with a
number on it.

### Moves, the reaction and the sit-up

Δ training Brier (fold A, against today's; yardsticks on 700 training races):

| | Δ Brier | block 1 km out (real 3.21) | per-rider Brier | move table RMSE | holders × CP (real 1.04) | attacker × CP (real 1.31) |
|---|---|---|---|---|---|---|
| today (letGo 3) | | 4.46 | 0.2197 | 0.0752 | 1.10 | 1.32 |
| **letGo 1.5** | **+0.0002 (fold B −0.0003)** | **4.04** | **0.2124** | **0.0598** | **1.04** | **1.32** |
| letGo 2 / 1.25 / 4 | +0.0002 / +0.0005 / −0.0002 | 4.25 / 3.91 / 4.54 | 0.2125 / 0.2075 / 0.2224 | 0.065 / 0.058 / 0.082 | – / 1.03 / 1.12 | |
| fightS 15 | +0.0003 | | | | | |
| follow 0.26 / 0.46 | +0.0001 / −0.0001 | | | | | |
| attack power 1.45 / 1.55 | +0.0001 / −0.0001 | 4.25 / 4.09 | 0.2138 / 0.2100 | 0.061 / 0.053 | 1.12 / 1.18 | 1.37 / 1.49 |
| attack length 25 s / ln sd 0.6 | −0.0001 / +0.0000 | 5.18 / 4.86 | 0.2531 / 0.2376 | 0.108 / 0.090 | | |
| attack rate 0.065 /km | +0.0007 | | | | | |
| CP scale 1.03 / 1.00 | −0.0002 / +0.0005 | 4.41 / – | 0.2189 | 0.068 | 1.12 | 1.36 |
| sit-up chance 0 / 0.5 | −0.0000 / +0.0001 | 4.42 | 0.2177 | | | |
| W′ to follow 0 / to attack 0.3 (around P0) | +0.0001 / +0.0002 | | | | | |

- **Ruled out by TASK-64's measurements:**
  - Harder attacks shrink the block and fit the move table, but the attacker then rides 1.37–1.49 × CP
    (real 1.31) and the holders 1.12–1.18 (real 1.04). Today's 1.36 gives the real attack.
  - Shorter moves blow the block up to 5.2 riders.
  - A lower CP scale puts the holders at 1.12 × CP.
- **letGo 1.5 is the one that is right in both readings.** The decision now matters: the riders who let a
  move go fall off its wheel. So the holders are the ones who chose to hold it, and they pay what real
  holders pay (1.04 × CP, 0.81 of the attacker's watts; real 1.04 / 0.80; letGo 3 1.10 / 0.84).
- **The combinations** (CP 1.03 + power 1.45 + letGo 2: +0.0003; + power 1.55: +0.0004; letGo 1.5 + long
  shift −0.6: +0.0002, fold B −0.0000; + finale 0.6: +0.0005; + follow 0.46: +0.0006) aren't better than
  letGo 1.5 alone on the Brier.
- **The sprint/finale weights** weren't touched: nothing in the search moved the finale. The attacker's sit-up
  after short moves (real 84 %, sim 39 %) needs a mechanism the engine doesn't have (a group's members share
  one pace), so it's left.

**Parameter paths:**
- Round 1: 32 one-at-a-time variants around P0.
- Round 2: 24 around today's.
- Round 3: 18 more and the combinations.
- Round 5: letGo 1.5 with the drop shifts.
- Fold B: today's, letGo 1.5, 1.5 + long −0.6, 1.25.
- In all: letGo 3 → 1.5. Everything else stays where it was: PACE_37, CP and W′ × 1.065, B0_SHIFT −0.3,
  LONG_SHIFT −0.9, DROP_EASE 0.85, DEBT 1, fightS 30, TYPICAL, ATTACK_SPREAD, SIT_UP. `search.log` holds
  every run.

### The yardsticks after the retune (700 training races; letGo 3 → 1.5)

| | real | today | landed |
|---|---|---|---|
| front block 1 km out / per-rider Brier / within-race AUC | 3.21 | 4.46 / 0.2197 / 0.782 | 4.04 / 0.2124 (−0.007 \*) / 0.781 |
| leaving the block foot → top, early / mid / late | 0.151 / 0.172 / 0.183 | 0.098 / 0.097 / 0.073 | 0.106 / 0.100 / 0.076 |
| late-climb losses (TASK-54), early / mid / late | 0.176 / 0.205 / 0.165 | 0.126 / 0.118 / 0.084 | 0.133 / 0.119 / 0.092 |
| top splits front 1 / 2–3 / 4+ | 0.40 / 0.24 / 0.36 | 0.17 / 0.24 / 0.59 | 0.20 / 0.28 / 0.52 |
| back in the block from 2–5 s, 500 m on | 0.364 | 0.294 | 0.346 |
| move table RMSE | | 0.0752 | 0.0598 |
| holders × CP / ÷ the attacker's watts | 1.04 / 0.80 | 1.10 / 0.84 | 1.04 / 0.81 |
| W′ at 25 / 50 / 75 % (Skiba, 1 Hz) | 0.58 / 0.61 / 0.67 | 0.77 / 0.74 / 0.80 | 0.80 / 0.77 / 0.82 |
| dropped, climbs < 45 s / 45–90 / 90–180 / 180 s+ | 3.8 / 9.3 / 14.2 / 30.9 % | 2.8 / 7.4 / 15.3 / 26.9 % | 2.9 / 7.3 / 15.3 / 25.2 % |
| dropped, finale climbs, the same | 10.0 / 22.0 / 28.9 / 42.3 % | 4.9 / 6.5 / 18.8 / 32.7 % | 5.8 / 8.0 / 20.6 / 34.4 % |
| power ÷ CP, front: climbs / flat / descents | 1.11 / 0.83 / 0.71 | 1.09 / 0.83 / 0.69 | 1.09 / 0.83 / 0.68 |
| front group at the line (harness, fold A) | 2.58 | 4.09 | 3.75 |

On the 2,785 held races (for information, 60 runs) the block 1 km out goes from 4.47 (TASK-64) to 4.09 (real
3.22, sim-w1-default 3.53). Per-rider Brier 0.2181 → 0.2092 (−0.009 \*; sim-w1-default 0.1968).

### The temperature (TASK-56)

- **The data:** the landed build on TASK-48's 3,200 training races (300 + 200 runs), the same form as
  TASK-48: k by the leader's share, 1 from 75 % on, no intercept.
- **The fit:** k 1.05 / 1.11 / 1.10 → **1.2 / 1.2 / 1.16**. Training mean Brier 0.11548 → 0.11536
  (−0.0001 n.s.).
- **5-fold CV:** +0.00002 [−0.0002, +0.0002] (the fold fits 1.15–1.28): a tie.
- **Calibration slopes:**
  - training, start / 25 / 50 %: 1.14 / 1.01 / 0.96 → 1.00 / 0.94 / 0.92;
  - held: 1.11 / 1.03 / 0.98 → 0.97 / 0.96 / 0.94.
- **On the held races:** −0.00009 [−0.0003, +0.0001] (the start −0.0003).
- **The other checks:** courseBench and TASK-52's third sample are below with the gate.
- **Verdict:** it ties, as TASK-48 found the temperature's gain small, and the slopes at the start come to 1.
  It lands with the change: it was fitted on this engine, before the gate was scored.

### The deciding gate: the 2,785 held races (300 + 200 runs; against sim-w1-default, `t57/big/SU`)

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown (new temperature) | −0.0011 | −0.0026 \* | −0.0020 \* | −0.0004 | −0.0004 | +0.0003 | **−0.0010 [−0.0018, −0.0003] \*** (0.1158 → 0.1148) |
| as counted | −0.0004 | −0.0017 \* | −0.0016 \* | −0.0004 | −0.0004 | +0.0003 | −0.0007 [−0.0015, +0.0001] |
| old temperature on both | −0.0008 | −0.0024 \* | −0.0019 \* | −0.0004 | −0.0004 | +0.0003 | −0.0009 [−0.0018, −0.0001] \* |

| | n | as shown | as counted | old temperature |
|---|---|---|---|---|
| hilly | 803 | −0.0011 \* | −0.0009 | −0.0010 \* |
| rolling | 737 | −0.0010 | −0.0007 | −0.0009 |
| flat | 690 | −0.0029 \* | −0.0026 \* | −0.0029 \* |
| crit | 473 | **+0.0020 [−0.00004, +0.0040]** | +0.0023 \* | +0.0022 \* |
| mountain | 82 | −0.0018 \* | −0.0008 | −0.0009 |
| flat finish | 2,516 | −0.0009 \* | −0.0006 | −0.0008 |
| uphill finish | 269 | −0.0019 \* | −0.0017 | −0.0019 \* |
| hilly / uphill | 207 | −0.0025 \* | −0.0026 \* | −0.0028 \* |
| crit / flat | 463 | +0.0020 | +0.0023 \* | +0.0022 \* |
| mountain / flat | 73 | −0.0020 \* | −0.0011 | −0.0012 |
| rolling / uphill, crit / uphill | 43, 10 | −0.0001, +0.0009 | +0.0007, +0.0015 | +0.0004, +0.0017 |

- **Against TASK-64's following alone** (F64, letGo 3), old temperature on both: mean +0.0002 [−0.0002,
  +0.0005], crit +0.0012 \*, mountain −0.0006 \*. The retune adds nothing to the 2,785's mean. Its cost is
  on crits; its gain is in the physics.
- **courseBench** (the 1,081 current-epoch races), as shown: mean −0.0013 [−0.0022, −0.0003] \*. Flat −0.0030
  \*, mountain −0.0020 \*, hilly −0.0013, rolling −0.0010, crit +0.0015 [−0.0011, +0.0039]. As counted: mean
  −0.0008, crit +0.0020 (n.s.).
- **The 307 bench**, as shown: mean +0.0003 [−0.0012, +0.0017]; crit +0.0039 \* (59 races); uphill −0.0027 \*.
  As counted: +0.0006, crit +0.0043 \*.
- **TASK-52's third sample** (1,200, the start only): −0.0016 [−0.0037, +0.0005] as shown, −0.0010 as
  counted. Hilly −0.0041, flat −0.0022, crit +0.0016.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

W/kg on the three ascents; P(in the block 1 km out); expected place (rank) with vELO runs:

| Real | Side | CP | real W/kg | sim-w1-default | TASK-64 | landed |
|---|---|---|---|---|---|---|
| 1 | home | 3.03 | 5.11 / 5.09 / 7.70 | 4.01 / 3.60 / 5.37; 0.08; 7.79 (10) | 4.18 / 3.69 / 5.41; 0.17; 7.57 (10) | 4.20 / 3.77 / 5.35; 0.20; 7.41 (9) |
| 2 | home | 3.35 | 5.07 / 5.27 / 7.02 | 4.16 / 3.96 / 5.38; 0.26; 5.77 (7) | 4.24 / 4.05 / 5.47; 0.40; 5.71 (6) | 4.26 / 4.07 / 5.49; 0.37; 5.70 (7) |
| 3 | away | 3.62 | 5.52 / 5.43 / 7.34 | 4.35 / 4.31 / 6.10; 0.54; 4.40 (4) | 4.37 / 4.36 / 6.22; 0.61; 4.46 (3) | 4.38 / 4.36 / 6.29; 0.56; 4.47 (3) |
| 4 | away | 3.33 | 5.15 / 5.04 / 6.92 | 4.05 / 3.88 / 4.86; 0.37; 4.39 (3) | 4.11 / 3.91 / 4.92; 0.44; 4.62 (4) | 4.11 / 3.92 / 4.94; 0.40; 4.54 (4) |
| 5 | away | 3.53 | 5.35 / 5.09 / 6.08 | 4.22 / 4.12 / 5.53; 0.47; 4.67 (5) | 4.25 / 4.17 / 5.63; 0.57; 4.75 (5) | 4.25 / 4.16 / 5.65; 0.52; 4.82 (5) |
| 6 | home | 2.92 | 5.02 / 4.84 / 5.80 | 3.75 / 3.49 / 4.47; 0.13; 7.59 (9) | 3.87 / 3.55 / 4.53; 0.19; 7.54 (9) | 3.91 / 3.58 / 4.56; 0.18; 7.51 (10) |
| 7 | home | 3.08 | 4.85 / 4.70 / 5.07 | 3.81 / 3.63 / 4.61; 0.29; 5.69 (6) | 3.90 / 3.67 / 4.65; 0.32; 5.74 (7) | 3.91 / 3.67 / 4.66; 0.33; 5.69 (6) |
| 8 | away | 3.49 | 4.99 / 5.02 / 4.66 | 4.24 / 4.13 / 5.41; 0.36; 4.23 (2) | 4.31 / 4.19 / 5.51; 0.47; 4.25 (2) | 4.32 / 4.20 / 5.53; 0.39; 4.38 (2) |
| 9 | home | 3.20 | 4.93 / 5.32 / 5.13 | 4.11 / 3.92 / 5.47; 0.31; 6.32 (8) | 4.19 / 4.04 / 5.54; 0.47; 6.15 (8) | 4.20 / 4.06 / 5.60; 0.41; 6.13 (8) |
| 10 | away | 3.67 | 4.67 / 3.93 / 3.36 | 4.11 / 4.03 / 4.70; 0.47; 4.17 (1) | 4.15 / 4.02 / 4.74; 0.53; 4.22 (1) | 4.15 / 4.05 / 4.74; 0.52; 4.36 (1) |

- The front block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8):
  sim-w1-default 8.25 / 6.43 / 5.21 / 3.43 / 3.28; TASK-64 8.65 / 7.27 / 6.31 / 4.12 / 4.16; landed 7.80 /
  6.94 / 5.31 / 3.85 / 3.88.
- The winner is now 9th, not last. The home win chance is 7.6 % → 8.2 % (home won, 30:25).

### What landed

- `options.ts`: `R5` = R3 with letGo 1.5 (R4: 3), and W3 rides it. W3_WIN_SCALE is 1.2 / 1.2 / 1.16 / 1 / 1.
  The tuning's plumbing (a temporary `t65` option for the drop shifts, the debt, the ease and the W′ shares)
  is gone.
- Everything else was searched and stays.
- The final bundle reproduces the gate's runs exactly (14 of 14 races, all checkpoints).
- 357 tests pass; tsc passes.

### What it means, and next

- **The fixed following didn't make the old parameters wrong for the forecast, only for the physics.** The
  Brier surface around today's values is flat within ±0.0005. The one parameter whose fitted value
  depended on the old, dear following is letGo, the fight for a move's wheel: with real following,
  1.5 gives the real holders.
- **Realism and the Brier pull apart on selection.** Every step toward real drop rates, more moves or more
  late-climb losses costs the training Brier, temperature refitted or not. The sim's selections don't pick
  the riders real races drop, so each one adds noise. That is TASK-62 and TASK-61 (climbs by each rider's
  ability). Fixing *who* is dropped should come before raising *how many*.
- **Left:**
  - crits, consistently worse on every sample (+0.0015–0.0040), from letGo 1.5 (+0.0012 \* against the
    following alone);
  - the field still fresher than real at 1 Hz (smooth power, not the pace);
  - finale drops and late-climb losses still at half the real rate;
  - lone fronts at tops 0.20 (real 0.40);
  - the attacker's sit-up after short moves.

Scratch (none in git): `t65/`.
- `run.sh`, `sweep.sh`, `opts.py`, `obj.py`, `objk.py`, `score.sh`, `search.log`, `r1–r6b.txt`, `big/`: the
  search.
- `ysuite.sh`, `yrep.sh`, `yrow.py`, `ys/`, `cu/`, `fm/`, `wy/`: the yardsticks.
- `wy/out/realA`, `simA-base`, `cal.py`: the pace check.
- `tf/` (`ws.py`, `gate.py`, `c3.py`, `fitcal.py`), `gbig/` (`tr-L15`, `L15`, `b307-L15`, `c3-L15`): the
  temperature and the gate.
- `inno65.ts`, `inno-L15.json`: Innsbruckring.

## TASK-61: listed climbs ridden by each rider's ability (12 Nov): not landed

**Outcome.** Measured on real climb streams, who leaves the front block on a listed climb is decided mostly by
the rider's best for the climb's duration against the group's (within-group AUC 0.73 on fold A, 0.76 on fold B).
Next come the 5 min and 60 s bests, CP, W′/kg, the place at the foot (on climbs under a minute, AUC 0.70) and
W′ left at the foot. A logistic model of these reaches 0.77–0.78 (cross-validated by race). **The sim ranks the
real drops at only 0.62.** Its drop chance alone ranks them at 0.71, but half the sim's losses come without a drop
draw (moves, the debt release), and those don't follow ability. Ridden by ability, the sim's own drops follow ability
as real ones do (0.70 within group, real 0.73), and its losses rank the real drops at 0.63–0.65, up from 0.60 on the
same races. **The forecast gets worse all the same.** Every variant lost on the training races. The worst cost
+0.0045 \*, mostly on finale climbs; the best (I2) cost +0.0007 n.s., with hilly courses significantly worse.
I2 was also gated on the 2,785 held races: mean +0.0005 n.s. as shown, +0.0002 as counted. Hilly / uphill
(+0.0023 \*) and mountain / flat (+0.0056 \*) are significantly worse; crits are better (−0.0008 n.s.). The
yardsticks got worse too: block 1 km out 4.04 → 4.21 (real 3.21), lone fronts at tops 0.20 → 0.16 (real 0.40), late-climb
losses lower. Under TASK-46's rule nothing landed, and the code is removed (`t61/code.patch`).

### Who leaves the block on a climb, real (`ab/abil.ts`, `ab/load61.py`, `ab/an61.py`; training races)

TASK-65's fold A (965 races with every rider's stream and listed climbs, 24,273 rider-climbs) and fold B (974,
24,640). For every listed climb (laps unrolled), every rider in the front block at its foot (the 2 s chain from
the first, 3+ riders, all of whom reach the top). **out**: not in the first 2 s chain at its top. Features are
against the block's median at the foot. Bests come from the sim's riders (ZwiftPower + ladder, 90 days). W′ is Skiba on
the sim's CP and W′. Place at the foot runs from 0 (first) to 1 (last).

| out | < 1 min | 1–3 min | 3 min+ |
|---|---|---|---|
| real, early / mid / late (A) | 0.086 / 0.098 / 0.156 | 0.180 / 0.273 / 0.342 | 0.493 / 0.477 / 0.52 (46) |
| head (10 runs) | 0.044 / 0.045 / 0.069 | 0.169 / 0.158 / 0.188 | 0.370 / 0.330 / 0.25 |

Within-group AUC of each feature for **being dropped** (pairs of a dropped and a kept rider in the same block;
written so that higher means dropped), fold A / fold B:

| feature | all | < 1 min | 1–3 min | 3 min+ |
|---|---|---|---|---|
| best for the climb's duration (lower) | 0.730 / 0.757 | 0.65 / 0.69 | 0.74 / 0.77 | 0.78 / 0.80 |
| 5 min best (lower) | 0.717 / 0.733 | | | |
| 60 s best (lower) | 0.693 / 0.710 | | | |
| CP W/kg (lower) | 0.664 / 0.668 | 0.56 / 0.56 | 0.66 / 0.67 | 0.74 / 0.76 |
| W′/kg (lower) | 0.619 / 0.638 | | | |
| 15 s best (lower) | 0.613 / 0.630 | 0.62 / 0.65 | 0.66 / 0.65 | 0.56 / 0.59 |
| place at the foot (further back) | 0.592 / 0.579 | **0.70 / 0.71** | 0.58 / 0.58 | 0.53 / 0.48 |
| W′ left at the foot (lower) | 0.573 / 0.571 | 0.52 / 0.54 | 0.58 / 0.57 | 0.60 / 0.60 |
| weight (heavier) | 0.545 / 0.574 | | | 0.57 / 0.61 |
| teammates in the block | 0.51 / 0.50 | | | |

- **Ability for the climb decides, more so the longer it is.** The pooled out rate by fifth of that ability is
  0.22 / 0.26 / 0.20 / 0.18 / 0.11: flat across the weaker four fifths of the pooled rows, falling only in the
  strongest fifth. Within a block the ordering is steep.
- **On short climbs the place at the foot matters as much as ability.** The sim has no places within a group.
- **The team doesn't matter.**
- **A logistic model** (ability, CP, 15 s, W′/kg, W′ left, place, teammates, weight, the climb's duration, grade, race
  share and size, ability × duration): cross-validated within-group AUC 0.766 (A) / 0.778 (B). The coefficients
  agree between folds: ability −1.7 / −2.5, ability × ln duration −2.9 / −2.9, CP −2.2 / −1.4, place +0.47 / +0.40,
  W′ left −0.6 / −0.6. The sim's drop model applied to the real inputs (pR, with the realised pace) reaches
  0.732 / 0.752.
- **Real riders drop at a lower need than the pace's mean says.** Out is 19 % at need 0.8–0.9 (the block's pace ÷ the
  rider's best for its duration), 45 % at 0.95–1.0, 58 % at 1.0–1.05 and 94 % above 1.2. With W′ under ¼ at the
  foot each row is 15–30 points higher than with W′ over ¾.

### The pace within the block, real against the head (fold A)

| | real | head |
|---|---|---|
| sd of ln W/kg within the block, all / those kept | 0.078 / 0.060 | 0.064 / 0.040 |
| kept: P/CP; W/kg ÷ best for the duration | 1.18; 0.72 | 1.10; 0.65 |
| kept P/CP by duration < 1 / 1–3 / 3 min+ | 1.29 / 1.11 / 1.04 | 1.10 / 1.10 / 1.06 |
| dropped: P/CP; ÷ best; ÷ the block's pace | 1.09; 0.85; 0.87 | 1.02; 0.79; 0.85 |
| the block's pace ÷ the best for the duration of the 1st / 2nd / median rider | 0.66 / 0.70 / 0.75 | 0.59 / 0.62 / 0.67 |
| first over the top is the strongest for the duration | 0.22 | 0.21 |
| lone first over the top (first chain of 1) | 0.13 | 0.04 |
| dropped: share of the final gap at ¼ / ½ / ¾ | 0.11 / 0.28 / 0.62 | 0.00 / 0.10 / 0.55 |
| dropped: gap at the top, median | 8.4 s | 12.1 s |
| W′ at the foot, median (early, short) | 0.73 | 0.90 |

- **Who sets the pace.** ln(the block's pace) on the bests of the strongest, the second and the median rider:
  on climbs under a minute the median's best carries it (0.70, the strongest 0.11). On 1–3 min the weights are
  0.25 / 0.33 / 0.22, and on 3 min+ the strongest's leads (0.41 / 0.22 / 0.30). The residual sd is 0.19 / 0.13 / 0.08.
  Short climbs are ridden by the bunch; long ones are set from the front.
- **Who hangs on.** The kept ride at 0.72 of their best for the duration. The dropped ride at 0.85 of it, and at 0.87
  of the block's pace: they ride on near their limit.
- **Who drifts.** Real gaps open gradually from the first quarter. The sim's open late, all at once.
- **Real front blocks ride climbs harder than the pace table's average.** Short climbs are ridden at 1.29 × CP
  against the sim's 1.10. TASK-65's pace check (per cell, all riders) is 1.01 overall. The difference is the front
  block on short climbs.

### The sim's drops against the real ones (step 2: one reading, the same races)

The head, 10 runs on fold A, read through the same code. Per real rider-climb, the sim's P(out | in the block at
the foot) over runs, and its mean drop chance at the foot. Within-group AUC against the real outs:

| score | all | < 1 min | 1–3 min | 3 min+ |
|---|---|---|---|---|
| the sim's P(out \| in at the foot) | **0.620** | 0.557 | 0.609 | 0.673 |
| the sim's drop chance (needDrop at the foot) | 0.710 | 0.667 | 0.701 | 0.750 |
| ability for the climb alone (real duration) | 0.730 | 0.647 | 0.738 | 0.780 |
| the real-feature logistic (cross-validated) | 0.766 | 0.726 | 0.769 | 0.791 |

- **The drop chance ranks well; the sim's realised losses don't.** The sim loses 0.132 of the block per climb.
  Of that, 0.061 is drawn and lost; the rest come without a drop draw: moves, which take the glue off, and the
  debt release. Those losses don't follow ability. Pooled out by fifth of ability: real 0.22 / 0.26 / 0.20 / 0.18
  / 0.11, head 0.16 / 0.17 / 0.14 / 0.13 / 0.07.

### What was built (screening, removed): `climbAbility`

On a listed climb, in place of the drop draw and the glue:
- At the foot each rider gets an **own pace up it**. The variants used: the pace table's pace × e^(σ_p z), eased
  with W′ or not; or a share of their best for the climb's duration.
- **The group's speed** is set by whoever rides fastest (the engine's setter; no averaging), or, in the `mean`
  variants, by the members' average pace, as off the climbs.
- Each rider holds it as far as their **limit**: lam × e^(σ z′) × the power they can hold to the top. That is
  either Morton's curve on the W′ they have, or their best for the time left (scaled by W′, or not).
- Past the limit they drop and ride on at it.
- z, z′ are the run's drop draws, turned into normals, so runs stay common.
- A rider over the top behind riders they reached the foot with counts as dropped there, which keeps T1 on finale
  climbs.
- `finM`: climbs topping out within that distance of the line keep the drop draw.
- `minS` / `maxS`: only climbs of those durations go by ability.

### Screening (training harness, TASK-65's: 100 + 70 runs, seed 1, common random numbers; Δ against the head)

| variant | fold A Δ mean | hilly | rolling | flat | crit | mountain | k refitted |
|---|---|---|---|---|---|---|---|
| c1: own pace = table × e^(0.05 z), fastest sets it, limit Morton on W′ | +0.0043 \* | +0.0082 \* | +0.0003 | +0.0077 \* | −0.0004 | +0.0002 | |
| d1: c1, the own pace not eased with W′ | +0.0045 \* | +0.0087 \* | +0.0004 | +0.0077 \* | −0.0001 | +0.0001 | +0.0042 \* |
| d2–d5: d1, limit from bests; pace 1.03; lam 1.05 / 0.95 | +0.0043 to +0.0049 \* | | | | | | |
| e2: d1 with the averaged pace | +0.0037 \* | +0.0076 \* | +0.0003 | +0.0064 \* | −0.0008 | −0.0016 | +0.0035 \* |
| f1 / f2 / f3: e2 with σ 0.25 / limit from bests without W′ / that, lam 1.1 | +0.0034 \* / +0.0034 \* / +0.0039 \* | | | | | | |
| **g1: e2, finale climbs (top within 1.5 km) keep the draw** | **+0.0013 \*** | +0.0053 \* | −0.0005 | +0.0007 | **−0.0020 \*** | −0.0004 | |
| h1 / h2 / h5: g1 on climbs < 1 min / 3 min+ / < 3 min only | +0.0003 / +0.0008 / +0.0007 | +0.0012 \* / +0.0037 \* / +0.0025 \* | | | −0.0008 / −0.0008 / −0.0011 | | |
| h3 / h4: g1, lam 1.1 / fastest sets it | +0.0013 \* / +0.0012 | +0.0053 \* / +0.0052 \* | | | −0.0018 / −0.0018 | | |
| i1: g1, the own pace eased with W′ | +0.0010 | +0.0050 \* | −0.0017 | +0.0004 | −0.0011 | +0.0007 | |
| **i2: i1, the limit from bests without W′ (I2)** | **+0.0007** | **+0.0043 \*** | −0.0012 | −0.0002 | −0.0013 | −0.0000 | +0.0007 |
| i2, fold B | +0.0010 | +0.0011 | +0.0012 | +0.0005 | +0.0016 | −0.0026 | |
| i3 / i4: i1, lam 1.15 σ 0.15 / < 3 min only | +0.0009 / +0.0005 | +0.0046 \* / +0.0027 \* | | | | | |
| **more selection on I2:** lam 0.93 / pace 1.05 / both | +0.0006 / +0.0008 / +0.0010 | +0.0042 \* / +0.0051 \* / +0.0051 \* | | | −0.0018 / −0.0011 / −0.0008 | | |

- **The finale climbs cost the most.** By ability, the climbs topping out in the last 1.5 km cost +0.0024 of e2's +0.0037 (g1),
  and e2's 1.5 km checkpoint alone is +0.0034. There the drop draw with T1 forecasts better than climbing physics.
- **Off the finale, every climb class costs on hilly courses.** That holds for short climbs only, long ones only,
  the averaged or the set pace, any limit and any noise. Crits gain (−0.0008 to −0.0020), but not on fold B (+0.0016).
- **It isn't sharpness.** e2's forecasts move away from ½ (|p − ½| 0.226 → 0.241). Their changes hardly correlate
  with the truth (0.03), and with the temperature refitted per variant the loss stays (+0.0035 \*). The riders' places get worse too
  (within-race Spearman of expected against real place 0.521: d1 −0.0066 \*, e2 −0.0022).
- **More selection on top of it is roughly neutral** (lam 0.93: −0.0001 against I2), where on the head it costs
  (TASK-65's P0 +0.0015 \*). But it starts from a loss.

The drops, the same reading (350 fold A races, 8 runs):

| | out < 1 / 1–3 / 3 min+ | out early / mid / late | kept P/CP by duration | lone front | the sim's P(out \| in) → real drops |
|---|---|---|---|---|---|
| real | 0.095 / 0.213 / 0.487 | 0.181 / 0.217 / 0.213 | 1.29 / 1.11 / 1.04 | 0.127 | |
| head | 0.043 / 0.182 / 0.354 | 0.136 / 0.127 / 0.114 | 1.10 / 1.10 / 1.06 | 0.038 | 0.595 |
| d1 | 0.046 / 0.223 / 0.495 | 0.182 / 0.114 / 0.114 | 1.22 / 1.17 / 1.09 | 0.044 | **0.646** |
| e2 | 0.040 / 0.171 / 0.430 | 0.157 / 0.094 / 0.099 | 1.15 / 1.11 / 1.06 | 0.036 | 0.626 |
| I2 | 0.039 / 0.142 / 0.399 | 0.136 / 0.095 / 0.101 | 1.12 / 1.11 / 1.06 | 0.030 | 0.627 |

By ability, the long climbs drop as many riders as real ones (d1 0.495, real 0.487). Short climbs still drop half
the real rate: real short climbs are ridden 30 % over CP, and the place at the foot matters there. Mid- and late-race
climbs drop fewer riders than early ones (real more), because the sim's riders reach them with more W′ (median 0.78–0.83
against 0.65–0.79). Lone fronts don't come: with the fastest setting the speed, the others hold its wheel to their limit.

### The deciding gate for I2: the 2,785 held races (300 + 200 runs; the base is the head, which reproduces `t65/gbig/L15` on all 2,785 as counted)

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown | −0.0009 | +0.0012 | +0.0017 \* | +0.0011 \* | −0.0001 | −0.0000 | **+0.0005 [−0.0001, +0.0011]** (0.1148 → 0.1153) |
| as counted | −0.0014 \* | +0.0003 | +0.0012 | +0.0011 \* | −0.0001 | −0.0000 | +0.0002 [−0.0004, +0.0008] |

| | n | as shown | as counted |
|---|---|---|---|
| hilly | 803 | +0.0008 | +0.0002 |
| rolling | 737 | +0.0012 | +0.0007 |
| flat | 690 | −0.0002 | −0.0002 |
| crit | 473 | −0.0008 [−0.0017, +0.0001] | −0.0008 [−0.0016, +0.0000] |
| mountain | 82 | +0.0049 [−0.0001, +0.0109] | +0.0044 |
| flat / uphill finish | 2,516 / 269 | +0.0004 / +0.0016 | |
| hilly / uphill | 207 | **+0.0023 \*** | +0.0018 |
| mountain / flat | 73 | **+0.0056 \*** | +0.0051 |
| crit / uphill | 10 | −0.0095 \* | −0.0091 \* |

- **courseBench** (1,081 current-epoch races): +0.0002 [−0.0006, +0.0012] as shown, −0.0000 as counted. Crit −0.0008,
  rolling +0.0014, mountain +0.0049; none significant.
- **The 307 bench:** +0.0004 [−0.0008, +0.0016] as shown, +0.0002 as counted; mountain +0.017 \* (9 races).
- **TASK-52's third sample** (1,200, the start): +0.0003 [−0.0012, +0.0018] as shown, −0.0004 as counted.

### The yardsticks (TASK-65's suite, 700 training races)

| | real | head | I2 |
|---|---|---|---|
| front block 1 km out / per-rider Brier / within-race AUC | 3.21 | 4.04 / 0.2124 / 0.781 | 4.21 / 0.2214 / 0.780 |
| leaving the block foot → top, early / mid / late | 0.151 / 0.172 / 0.183 | 0.106 / 0.100 / 0.076 | 0.095 / 0.073 / 0.062 |
| late-climb losses (TASK-54), early / mid / late | 0.176 / 0.205 / 0.165 | 0.133 / 0.119 / 0.092 | 0.129 / 0.093 / 0.084 |
| top splits front 1 / 2–3 / 4+ | 0.40 / 0.24 / 0.36 | 0.20 / 0.28 / 0.52 | 0.16 / 0.30 / 0.54 |
| chasers 4+ / front of both teams / per race | 0.33 / 0.53 / 1.47 | 0.29 / 0.75 / 1.23 | 0.24 / 0.77 / 1.27 |
| 2–5 s behind at a top, back 500 m / 1 km / 2 km | 0.364 / 0.408 / 0.431 | 0.346 / 0.464 / 0.480 | 0.336 / 0.434 / 0.435 |
| 5–15 s, the same | 0.048 / 0.069 / 0.138 | 0.059 / 0.113 / 0.163 | 0.047 / 0.102 / 0.148 |
| move table RMSE | | 0.0598 | 0.0716 |
| holders × CP / ÷ the attacker's watts | 1.04 / 0.80 | 1.04 / 0.81 | 1.05 / 0.81 |
| W′ at 25 / 50 / 75 % | 0.58 / 0.61 / 0.67 | 0.80 / 0.77 / 0.82 | 0.79 / 0.75 / 0.80 |
| dropped, climbs < 45 s / 45–90 / 90–180 / 180 s+ | 3.8 / 9.3 / 14.2 / 30.9 % | 2.9 / 7.3 / 15.3 / 25.2 % | 2.7 / 4.9 / 13.0 / 31.0 % |
| dropped, finale climbs, the same | 10.0 / 22.0 / 28.9 / 42.3 % | 5.8 / 8.0 / 20.6 / 34.4 % | 4.9 / 6.5 / 18.0 / 30.9 % |
| power ÷ CP, front: climbs / flat / descents | 1.11 / 0.83 / 0.71 | 1.09 / 0.83 / 0.68 | 1.10 / 0.83 / 0.68 |

The head reproduces TASK-65's landed column. I2 makes the long climbs real (180 s+ 31.0 %, real 30.9 %) and the
comebacks from 5–15 s nearer real. Everything else moves away from real: fewer losses after halfway, fewer lone fronts,
a bigger block, and a worse move table.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

W/kg on the three ascents; P(in the block 1 km out); expected place (rank) with vELO runs. The last ascent tops
out at the line and keeps the drop draw (finM).

| Real | Side | CP | real W/kg | head | I2 |
|---|---|---|---|---|---|
| 1 | home | 3.03 | 5.11 / 5.09 / 7.70 | 4.20 / 3.77 / 5.35; 0.20; 7.41 (9) | 4.30 / 3.90 / 5.46; 0.16; 7.60 (9) |
| 2 | home | 3.35 | 5.07 / 5.27 / 7.02 | 4.26 / 4.07 / 5.49; 0.37; 5.70 (7) | 4.37 / 4.40 / 5.48; 0.47; 5.64 (6) |
| 3 | away | 3.62 | 5.52 / 5.43 / 7.34 | 4.38 / 4.36 / 6.29; 0.56; 4.47 (3) | 4.46 / 4.59 / 6.28; 0.64; 4.44 (2) |
| 4 | away | 3.33 | 5.15 / 5.04 / 6.92 | 4.11 / 3.92 / 4.94; 0.40; 4.54 (4) | 4.24 / 4.27 / 4.95; 0.50; 4.54 (4) |
| 5 | away | 3.53 | 5.35 / 5.09 / 6.08 | 4.25 / 4.16 / 5.65; 0.52; 4.82 (5) | 4.36 / 4.48 / 5.68; 0.59; 4.64 (5) |
| 6 | home | 2.92 | 5.02 / 4.84 / 5.80 | 3.91 / 3.58 / 4.56; 0.18; 7.51 (10) | 4.03 / 3.74 / 4.55; 0.18; 7.67 (10) |
| 7 | home | 3.08 | 4.85 / 4.70 / 5.07 | 3.91 / 3.67 / 4.66; 0.33; 5.69 (6) | 4.08 / 4.06 / 4.67; 0.45; 5.70 (7) |
| 8 | away | 3.49 | 4.99 / 5.02 / 4.66 | 4.32 / 4.20 / 5.53; 0.40; 4.38 (2) | 4.41 / 4.48 / 5.51; 0.54; 4.29 (1) |
| 9 | home | 3.20 | 4.93 / 5.32 / 5.13 | 4.20 / 4.06 / 5.60; 0.41; 6.13 (8) | 4.30 / 4.30 / 5.63; 0.42; 6.03 (8) |
| 10 | away | 3.67 | 4.67 / 3.93 / 3.36 | 4.15 / 4.05 / 4.74; 0.52; 4.36 (1) | 4.25 / 4.32 / 4.75; 0.61; 4.47 (3) |

- The front block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): head 7.80 / 6.94 /
  5.31 / 3.85 / 3.88; I2 7.80 / 7.19 / 5.59 / 4.88 / 4.56.
- Home win 8.2 % → 6.9 % (home won, 30:25).
- By ability, the riders climb lap 2 harder (+0.1 to +0.4 W/kg) and stay together. The winner still climbs at 3.9
  W/kg against a real 5.1, and stays 9th. **His miss isn't who gets dropped; it's how hard the race is ridden.**
  Real riders climb the Leg Snapper 20–30 % harder than the sim's on every lap: the real field rode 5 W/kg for 50 s
  and stayed together (10 / 10 / 8).

### What it means, and next

- **The task's premise holds for the climbs and not for the forecast.** Ridden by ability, the sim drops whom real races
  drop on a climb (the ranking 0.60 → 0.65, with the right ordering inside the sim), and long climbs drop the real number.
  But the team forecast and the riders' places get worse. The more climbs are ridden by ability, the worse, finale climbs most,
  then hilly courses. The drop draw's selection, random given the need, forecasts the result better than physics on the
  sim's riders. The physics that select are the sim's CP, W′ and bests on the day, and W′ through the race, which is
  fresher than real (0.80 / 0.77 / 0.82 against 0.58 / 0.61 / 0.67). The errors in those carry straight into who is
  dropped, and the draw is robust to them.
- **Where the sim's selection goes wrong is not the drop draw** (0.71 against the real drops; ability alone 0.73). It is
  the losses without a draw: moves on climbs take the glue off, and who falls off then doesn't follow ability (half the
  sim's losses).
- **Better plan:**
  1. **Moves on climbs by ability, keeping the draw.** When a move takes the glue off on a listed climb, let the riders
     who can't hold it be the ones the drop model would pick: hold = their limit for the rest of the climb, not the
     fight rule. That replaces the random half of the sim's losses and keeps the draw that forecasts. Gate it on
     hilly courses first.
  2. **The draw's ranking from the real features.** Add the place at the foot (for climbs under a minute) and the
     60 s / 5 min bests to the drop model, as fitted here (0.77 against the drop model's 0.73–0.75). The sim needs a
     rider's place in the group for the first: the last riders through at the foot, by the order the group last
     changed in.
  3. **The pace of short climbs** (real front blocks 1.29 × CP, the sim 1.10) and W′ through the race (the sim fresher
     by 0.15–0.20). Both lie behind the late-race and finale drops at half the real rate. Neither selection nor its
     rate can be right while the riders reach the climbs fresher than real ones. TASK-62 should settle whether the Brier
     can reward this before more selection is tried.
  4. **Innsbruckring** needs the field's climbing intensity, not who is dropped. Crits gained slightly by ability
     (held −0.0008, fold A −0.0013) but not on fold B: there's no reliable gain there.

Scratch (none in git): `t61/`.
- `ab/` (`abil.ts`, `load61.py`, `an61.py`, `an61q.py`, `sw.sh`, `out/realA|realB|headA|q-*`, `an-headA.txt`): the
  measurement.
- `big/` (`A-*`, `B-*`), `scr.sh`, `obj.py`, `objk.py`, `rider.py`, `search.log`, `variants.txt`, `s*.txt`: the screens.
- `gbig/` (`H`, `I2`, `b307-*`, `c3-*`), `bigscore.py`, `cbscore.py`, `c3s.py`, `gate-I2*.txt`: the gate.
- `ysuite2.sh`, `yrep.txt`, `ys/`, `cu/`, `fm/`, `wy/`: the yardsticks.
- `inno.mjs`, `inno-H.json`, `inno-I2.json`: Innsbruckring.
- `code.patch`: the change (`climbAbility`).

## TASK-67: the effort model, measured and rebuilt, then retuned (12 Nov): landed

**Outcome.** How hard and how unevenly the sim's riders ride was measured on real streams (TASK-63's two folds of
1,400 training races; none of the 2,785, the 307 or TASK-52's third sample) and rebuilt, read through one piece of
code for real streams and sim runs (`ef/ef.ts`, as TASK-64's `fm.ts`). Five things were wrong and are replaced (no
switches): the engine's power was smooth (cv 0.23 against a real 0.36 around the 3 min mean), so its riders ended
the race fresh; every rider of a group paid the same air, where real stronger riders do more of the work; listed
climbs were ridden by grade alone (short ones 1.12 × CP, real 1.30) and eased as W′ fell (real riders climb as hard
whatever W′ they have); dropped riders rode 0.85 of their own pace; and the pace table was calibrated on the old
engine. With these the sim matches real within the folds' noise on variability, intensity by climb class and
W′ from halfway on; W′ at 25 % stays 0.04–0.06 high. Not gated alone (fold A +0.0016, fold B +0.0017, n.s.: the field
stayed together, the block 1 km out 5.31 riders). Then retuned on top as TASK-65 was: the moves' W′ gates go (real
attackers launch with the W′ of the riders around them), letGo 1.5 → 2, the typical moves 0.074 → 0.08 per km at
1.36 → 1.45 × the scouted CP, CP and W′ × 1.065 → 1.03, and the temperature refitted (1.25 / 1.24 / 1.19). **On the
2,785 held races, against sim-w1-default (`t61/gbig/H`, which reproduces `t65/gbig/L15`): mean 0.1148 → 0.1144
(−0.0004 [−0.0013, +0.0003]), crits −0.0026 \*, no type or type × finish significantly worse.** Under TASK-46's
rule it **landed**.

### What real effort looks like, and the sim before and after (fold B; the sim 2 runs per race, riders shuffled, ZwiftPower bests)

"Effort model" is the engine with the measured changes, before the retune; "landed" after it.

| | real | head | effort model | landed |
|---|---|---|---|---|
| 1 Hz cv around the 3 min mean, all | 0.355 | 0.229 | 0.361 | 0.361 |
| the same, flat front / chasers / alone | 0.309 / 0.329 / 0.251 | 0.197 / 0.176 / 0.096 | 0.321 / 0.310 / 0.250 | |
| the same, listed climbs front / chasers / alone | 0.375 / 0.370 / 0.262 | 0.267 / 0.237 / 0.122 | 0.386 / 0.353 / 0.256 | |
| the same, downhill front / chasers / alone | 0.363 / 0.402 / 0.388 | 0.198 / 0.183 / 0.134 | 0.381 / 0.374 / 0.389 | |
| crits: listed climbs / flat / up | 0.451 / 0.308 / 0.398 | | 0.430 / 0.315 / 0.394 | |
| correlation 1 / 5 / 20 s on (flat, front) | 0.83 / 0.36 / 0.04 | 0.84 / 0.48 / 0.08 | 0.81 / 0.41 / 0.04 | |
| VI (NP ÷ AP per rider-race, median) | 1.096 | 1.066 | 1.097 | |
| W′ spent above CP per hour, 1 Hz / 30 s / 3 min means | 6.01 / 3.44 / 0.92 | 3.85 / 2.54 / 0.88 | 6.63 / 3.83 / 1.22 | 6.95 / 4.06 / – |
| W′ (Skiba 1 Hz) at 10 / 25 / 50 / 75 / 90 % / 1 km | 0.84 / 0.59 / 0.61 / 0.67 / 0.71 / 0.66 | 0.92 / 0.80 / 0.78 / 0.82 / 0.87 / 0.85 | 0.84 / 0.64 / 0.63 / 0.67 / 0.72 / 0.70 | 0.80 / 0.56 / 0.56 / 0.64 / 0.70 / 0.69 |
| the same, front group | 0.85 / 0.59 / 0.59 / 0.61 / 0.66 / 0.63 | 0.93 / 0.79 / 0.72 / 0.73 / 0.79 / 0.80 | 0.85 / 0.65 / 0.61 / 0.62 / 0.67 / 0.65 | 0.81 / 0.58 / 0.52 / 0.56 / 0.63 / 0.63 |
| the same, chasers | 0.83 / 0.58 / 0.61 / 0.68 / 0.70 / 0.64 | 0.90 / 0.83 / 0.83 / 0.86 / 0.89 / 0.87 | 0.82 / 0.65 / 0.68 / 0.72 / 0.76 / 0.74 | 0.76 / 0.54 / 0.60 / 0.67 / 0.74 / 0.73 |
| W′ by CP/kg in the race at 25 %, weak / mid / strong | 0.52 / 0.59 / 0.64 | 0.72 / 0.79 / 0.85 | 0.60 / 0.64 / 0.68 | |
| AP ÷ CP by CP/kg in the race, weak / mid / strong | 0.879 / 0.875 / 0.860 | 0.872 / 0.849 / 0.820 | 0.876 / 0.865 / 0.850 | |
| in groups of 3+ on the flat: W/kg ÷ the group's, CP/kg < 0.93 / ≥ 1.07 of the median | 0.920 / 1.087 | 0.956 / 1.052 | 0.919 / 1.095 | |
| front block on listed climbs, P/CP, < 1 / 1–3 / 3+ min | 1.30 / 1.13 / 1.04 | 1.12 / 1.10 / 1.04 | 1.31 / 1.13 / 1.04 | 1.31 / 1.14 / 1.05 |
| the same, topping out in the last 1.5 km | 1.52 / 1.16 / 1.05 | 1.38 / 1.15 / 1.08 | 1.49 / 1.17 / 1.03 | 1.47 / 1.16 / 1.02 |
| the groups behind the block, < 1 / 1–3 / 3+ min | 1.26 / 1.07 / 1.00 | 1.08 / 1.05 / 1.01 | 1.30 / 1.10 / 1.01 | 1.27 / 1.10 / 1.01 |
| riders dropped from the block: W/kg ÷ the kept's, < 1 / 1–3 / 3+ | 0.81 / 0.87 / 0.91 | 0.74 / 0.84 / 0.88 | 0.79 / 0.87 / 0.90 | |
| their gap at the top, median, s | 5.7 / 9.6 / 20.2 | 6.0 / 13.2 / 29.2 | 5.5 / 9.5 / 20.5 | |
| out of the block, < 1 / 1–3 / 3+ min (finale) | 0.038 / 0.116 / 0.292 (0.072 / 0.227 / 0.438) | 0.032 / 0.137 / 0.310 | 0.021 / 0.110 / 0.257 | 0.033 / 0.146 / 0.327 (0.046 / 0.126 / 0.312) |

- **The variability is real riders' at every scale.** Real 1 Hz power around its 3 min mean has a cv of a third in
  groups (a quarter alone, 0.4 downhill, where riders coast), falling as two processes: one of a few seconds (the
  accordion, accelerations) and one of about fifteen. Crits need no term of their own: their short climbs and
  corners come out as the climbs' and the flats' amplitudes give them.
- **It is what kept the sim fresh.** Real riders spend six W′ an hour above CP at 1 Hz, two-thirds of it at under
  three minutes; the head spent four. Smoothed over 30 s real riders read 0.70 / 0.74 / 0.79 (TASK-37), and so did the
  head on its own power.
- **Climbs are ridden by how long they are**, not their grade: the front block rides climbs under a minute 30 % over
  CP, longer ones at CP, the groups behind and the riders it drops alike. Kept riders with W′ under ½ at the foot
  ride them as hard as those with W′ over 0.8 (1.33 against 1.30 under a minute).
- **The work falls to the stronger.** In real groups a rider 10 % above the median CP/kg puts out 9 % more W/kg than
  the group's mean, one 10 % below 8 % less (the head: ±5 %, from CdA alone). Riders' AP ÷ CP over the race is
  nearly flat by strength (0.88 / 0.88 / 0.86), and real W′ is low for everyone.
- **What doesn't match yet:** W′ at 25 % (real riders are emptiest ten minutes in: P/CP 0.89 in minutes 5–10; the
  sim 0.888, W′ at 10 min 0.63 against 0.58, and its depletion is more spread, a fatter tail in debt and a fresher
  median); chasers fresher by 0.03–0.08 after halfway; real gaps open from a climb's first quarter (0.26 of the final
  gap at ¼ on short climbs, the sim 0.13: half the sim's losses there come from moves, not the drop draw, TASK-61);
  hilly courses' short climbs ridden harder than real (1.34 against 1.25), flat courses' a little softer.

### What was built (`engine.ts`, `effort.ts`, `racing.ts`, `w2.ts`, `pace.ts`, `watch.ts`)

- **`engine.ts` NOISE:** each rider's power this second is the smooth power × (1 + amp · y), y two AR(1)
  processes of unit variance (3 s and 15 s, weights 0.6 / 0.4), amp by terrain (listed climb / up / flat / down) and in
  a group or alone (0.24 / 0.25 / 0.28 / 0.49; alone 0.23 / 0.23 / 0.25 / 0.53), fitted on fold A so the sim's cv
  matches real per cell. Drawn per rider and second from the run's seed by a counter hash, so a plan and its
  baseline (and every variant) share it. Mean-preserving, never below 0 nor above the rider's capacity; a rider
  riding all they have rides smooth; off within 300 m of the line. It drains W′ and is the power the HUD models read;
  the group's speed is the smooth power's. `racing.ts` gives every run its noise.
- **`engine.ts` WORK = 0.9:** in a group (not lined out behind an attacker) each member pays the group's air × (1 +
  0.9 × (their CP/CdA ÷ the group's mean − 1)), the mean unchanged; fitted to the W/kg by strength above.
- **`effort.ts` CLIMB_K:** on a listed climb every rider's pace is the table's × the climb's class factor, by its
  duration for the field's median rider (iterated): 1.267 / 1.062 / 0.991 for < 1 / 1–3 / 3+ min, in the finale
  1.213 / 1.016 / 0.901. The drop model's required power (`needPace`) uses the same factor.
- **`racing.ts` onGrade:** the table's pace is f × CP whatever W′ is left (the old easing above CP as W′ falls is
  gone; capacity still falls with W′).
- **`racing.ts`/`w2.ts` DROP_EASE = 1.05** of what holding the group's pace cost the rider where they lost it (was
  0.85 of their own pace), as far as their legs go: the dropped riders' W/kg and gaps above.
- **`pace.ts` PACE_67** replaces PACE_37: recalibrated four rounds from it off the listed climbs, with two new axes,
  a race-share edge at 12 % (real races are ridden hardest 5–10 minutes in) and the front group or one behind (real
  groups behind ride 3 % harder in the first quarter, 1 % easier late). A cell with under 3,000 rider-seconds takes
  the ratio pooled over group sizes, or sizes and roles.
- **`watch.ts`:** a group drawn as a line orders riders by W′ in 5 % steps (power now flickers).

### Not gated alone (training harness, 100 + 70 runs, seed 1, common random numbers; Δ against the head)

| | fold A | fold B | line front group (real 2.58) | block 1 km out (real 3.21, 700 races) |
|---|---|---|---|---|
| effort model | +0.0016 [−0.0002, +0.0035] | +0.0017 [−0.0001, +0.0036] | 4.91 (head 3.75) | 5.31 (head 4.04) |

Crits were worse (+0.0036, +0.0054 \*). The field stays together: by part (block 1 km out), the moves' W′ gate
−0.55, WORK −0.41, DROP_EASE −0.16, the noise −0.04 riders. As win Brier on fold A: WORK alone off −0.0008,
the noise off +0.0002, CLIMB_K off +0.0006, DROP_EASE 0.85 +0.0004 \*. They stay: they are measured.

### The retune (fold A to search, fold B to check; Δ against the effort model unless said; `search.log`, `r1–r4*.txt`)

- **Round 1** (23 one at a time): the moves' W′ gates at 0 −0.0002 (crits −0.0020), followW 0 −0.0001, CP and
  W′ × 1.03 −0.0003; b0 −0.6 +0.0005 \*, letGo 1 +0.0009 \*, W′ × 1.25 +0.0015 \*, 0.06 attacks per km +0.0018 \*;
  the rest ±0.0003.
- **The gates are measured, not tuned:** on fold A real attackers launch with W′ median 0.65 (p10 0.27; 31 % under
  ½), the riders in their launch group 0.67: no selection by W′. TASK-60/64 found the same for following. With real
  W′ in the engine the old 0.5 / 0.25 held back a third of the moves.
- **Round 2** (18 around the gates at 0): CP × 1.03 −0.0007, 1.45 × CP attacks −0.0007, 0.09 per km −0.0006, letGo 2
  −0.0005; no single one significant.
- **Rounds 3–4** (combinations): c4 (gates 0, CP × 1.03, attacks 1.45, letGo 2) −0.0014 \* against the effort model,
  +0.0002 against the head (fold B −0.0002); with 0.08 attacks per km (d3, landed) fold A −0.0000, fold B −0.0012
  against the head. letGo 2.5, attacks 1.5, CP × 1.0, fightS 45, b0 −0.1, follow 0.3, sit-up 0.45 on c4: +0.0002 to +0.0007.
- **The temperature** (TASK-56's form on TASK-48's 3,200 training races, d3): k 1.2 / 1.2 / 1.16 → 1.25 / 1.24 / 1.19
  (5-fold CV −0.0005 [−0.0009, −0.0001] \* against none).
- The final bundle reproduces the tuned runs exactly (14 of 14 fold B races).

### The yardsticks (TASK-65's suite, 700 training races)

| | real | head | effort model | landed |
|---|---|---|---|---|
| front block 1 km out / per-rider Brier / within-race AUC | 3.21 | 4.04 / 0.2124 / 0.781 | 5.31 / 0.2589 / 0.768 | 4.38 / 0.2166 / 0.785 |
| leaving the block foot → top, early / mid / late | 0.151 / 0.172 / 0.183 | 0.106 / 0.100 / 0.076 | 0.080 / 0.076 / 0.066 | 0.116 / 0.099 / 0.078 |
| late-climb losses, early / mid / late | 0.176 / 0.205 / 0.165 | 0.133 / 0.119 / 0.092 | 0.106 / 0.093 / 0.081 | 0.148 / 0.119 / 0.088 |
| top splits front 1 / 2–3 / 4+ | 0.40 / 0.24 / 0.36 | 0.20 / 0.28 / 0.52 | 0.12 / 0.23 / 0.64 | 0.17 / 0.28 / 0.56 |
| back in the block from 2–5 s, 500 m / 1 km / 2 km | 0.364 / 0.408 / 0.431 | 0.346 / 0.464 / 0.480 | 0.361 / 0.491 / 0.533 | 0.347 / 0.434 / 0.454 |
| move table RMSE | | 0.0598 | 0.0789 | 0.0558 |
| holders × CP / ÷ the attacker's watts; the attacker × CP | 1.04 / 0.80; 1.31 | 1.04 / 0.81; 1.32 | 1.05 / 0.83; 1.29 | 1.09 / 0.82; 1.36 |
| dropped, climbs < 45 s / 45–90 / 90–180 / 180 s+ | 3.8 / 9.3 / 14.2 / 30.9 % | 2.9 / 7.3 / 15.3 / 25.2 % | 2.0 / 7.9 / 13.8 / 23.2 % | 2.7 / 9.4 / 17.4 / 29.8 % |
| dropped, finale climbs, the same | 10.0 / 22.0 / 28.9 / 42.3 % | 5.8 / 8.0 / 20.6 / 34.4 % | 5.3 / 5.9 / 18.1 / 24.9 % | 5.3 / 7.0 / 15.8 / 25.6 % |
| power ÷ CP, front: climbs / up / flat / descents | 1.11 / 1.07 / 0.83 / 0.71 | 1.09 / 1.11 / 0.83 / 0.68 | 1.13 / 1.07 / 0.83 / 0.69 | 1.12 / 1.07 / 0.85 / 0.71 |

The landed model is nearer real than the head on the moves, the climbs' losses, the drops before the finale, the
comebacks and every row of the effort table; further on the block 1 km out (4.38 against 4.04; real 3.21), its
per-rider Brier (+0.004), the holders' cost (1.09 × CP) and the attack's power (1.36), and the finale's drops.

### The deciding gate: the 2,785 held races (300 + 200 runs; against sim-w1-default, `t61/gbig/H`)

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown (new temperature) | −0.0012 | −0.0001 | −0.0005 | −0.0002 | −0.0000 | −0.0006 | **−0.0004 [−0.0013, +0.0003]** (0.1148 → 0.1144) |
| as counted | −0.0010 | −0.0002 | −0.0003 | −0.0002 | −0.0000 | −0.0006 | −0.0004 [−0.0011, +0.0003] |
| old temperature on both | −0.0011 | −0.0001 | −0.0005 | −0.0002 | −0.0000 | −0.0006 | −0.0004 [−0.0012, +0.0003] |

| | n | as shown | as counted | old temperature |
|---|---|---|---|---|
| hilly | 803 | −0.0003 | | −0.0004 |
| rolling | 737 | +0.0003 | | +0.0002 |
| flat | 690 | +0.0002 | | +0.0002 |
| crit | 473 | **−0.0026 [−0.0045, −0.0007] \*** | −0.0022 \* | −0.0024 \* |
| mountain | 82 | +0.0000 | +0.0003 | +0.0003 |
| flat / uphill finish | 2,516 / 269 | −0.0006 / +0.0007 | | |
| crit / flat, crit / uphill | 463, 10 | −0.0025 \*, −0.0065 \* | −0.0022 \*, −0.0060 \* | |
| hilly / flat, hilly / uphill | 596, 207 | −0.0006, +0.0005 | | |
| rolling / uphill, mountain / flat, mountain / uphill | 43, 73, 9 | +0.0028, −0.0005, +0.0044 (all n.s.) | | |

- **courseBench** (1,081 current-epoch races): −0.0005 [−0.0018, +0.0007] as shown, −0.0004 as counted; flat −0.0020,
  crit −0.0015, hilly +0.0001, rolling +0.0006, mountain +0.0008; none significant.
- **The 307 bench:** +0.0009 [−0.0011, +0.0029] as shown, +0.0010 as counted; crit −0.0045 \* (59 races); none worse
  significantly (rolling +0.0041, 75 % +0.0032, both n.s.).
- **TASK-52's third sample** (1,200, the start): −0.0007 [−0.0027, +0.0014] as shown, −0.0004 as counted; crit −0.0036,
  mountain −0.0046.
- **Crits, TASK-66's open gap, turn**: TASK-65's +0.0020 against sim-w1-default's predecessor is now −0.0026 \* against
  TASK-65's model. Second-to-second accelerations were what crits lacked.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

W/kg on the three ascents; P(in the block 1 km out); expected place (rank) with vELO runs. CP is the sim's (× 1.03
since the retune; was × 1.065).

| Real | Side | real W/kg | head (TASK-65) | landed |
|---|---|---|---|---|
| 1 | home | 5.11 / 5.09 / 7.70 | 4.20 / 3.77 / 5.35; 0.20; 7.41 (9) | 4.30 / 4.01 / 4.85; 0.22; 7.29 (9) |
| 2 | home | 5.07 / 5.27 / 7.02 | 4.26 / 4.07 / 5.49; 0.37; 5.70 (7) | 4.38 / 4.21 / 4.96; 0.40; 5.78 (6) |
| 3 | away | 5.52 / 5.43 / 7.34 | 4.38 / 4.36 / 6.29; 0.56; 4.47 (3) | 4.64 / 4.59 / 5.68; 0.67; 4.40 (2) |
| 4 | away | 5.15 / 5.04 / 6.92 | 4.11 / 3.92 / 4.94; 0.40; 4.54 (4) | 4.20 / 4.03 / 4.46; 0.41; 4.59 (4) |
| 5 | away | 5.35 / 5.09 / 6.08 | 4.25 / 4.16 / 5.65; 0.52; 4.82 (5) | 4.46 / 4.38 / 5.15; 0.59; 4.79 (5) |
| 6 | home | 5.02 / 4.84 / 5.80 | 3.91 / 3.58 / 4.56; 0.18; 7.51 (10) | 3.91 / 3.67 / 4.06; 0.19; 7.48 (10) |
| 7 | home | 4.85 / 4.70 / 5.07 | 3.91 / 3.67 / 4.66; 0.33; 5.69 (6) | 3.94 / 3.78 / 4.20; 0.33; 5.86 (7) |
| 8 | away | 4.99 / 5.02 / 4.66 | 4.32 / 4.20 / 5.53; 0.40; 4.38 (2) | 4.46 / 4.33 / 5.02; 0.47; 4.33 (1) |
| 9 | home | 4.93 / 5.32 / 5.13 | 4.20 / 4.06 / 5.60; 0.41; 6.13 (8) | 4.32 / 4.17 / 5.03; 0.39; 5.99 (8) |
| 10 | away | 4.67 / 3.93 / 3.36 | 4.15 / 4.05 / 4.74; 0.52; 4.36 (1) | 4.25 / 4.14 / 4.45; 0.56; 4.51 (3) |

- The front block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): head 7.80 / 6.94 /
  5.31 / 3.85 / 3.88; landed 8.47 / 6.01 / 5.51 / 4.02 / 4.21. Home win 8.2 % → 7.0 % (home won, 30:25).
- The field climbs lap 2 0.1–0.25 W/kg harder (the winner 3.77 → 4.01, real 5.09), and still 15–20 % under real. The
  Leg Snapper is a ~50 s climb, ridden at the class's mean (1.27 × the table); this race rode it at 1.5–1.7 × CP. What
  is left is the race's own intensity (TASK-39's route habit), not the effort model.
- TASK-51's A (short climbs at real intensity) is in the model now (CLIMB_K); it was not re-tested separately.

### What landed

- `engine.ts` NOISE, WORK; `effort.ts`; `racing.ts` (the pace whatever W′, the climbs' factor, the dropped riders' power,
  each run's noise, the moves' W′ gates at 0); `w2.ts` (the climbs' factor in the required power, DROP_EASE); `pace.ts`
  PACE_67; `options.ts` R6 (letGo 2), TYPICAL_67, CP and W′ × 1.03, W3_WIN_SCALE 1.25 / 1.24 / 1.19; `watch.ts`.
- Tests: the pace table's (PACE_67's axes), R1's margin (0.37 → 0.23, was 0.42 → 0.08: rivals reach moves with less
  W′), R2's move detection (a 20 s mean: one second over 1.5 × CP no longer marks a move), the regroup test's weak
  rider (2.8 W/kg: the table rides a 5 % ramp at 1.1 × CP, was 1.2), the behaviour tests against TYPICAL_67; a new
  `plan-effort.test.ts`. 360 tests pass; tsc passes.

### What it means, and next

- **The foundation now rides like real riders**, second to second, by strength and by climb: the sim's riders reach
  climbs and the line with real W′, and the HUD's sprint and drop models read real-like inputs. On its own the fix
  kept the field together (the gates on W′ were set for smooth power); retuned, it ties the 2,785 overall and gains on
  crits (−0.0026 \*), the gap TASK-65 left and TASK-66 was opened for.
- **Left:** the block 1 km out (4.38, real 3.21) and the holders' cost (1.09 × CP) went the wrong way in the retune
  (harder attacks); the finale's drops are still at two-thirds of real; W′ at 25 % 0.04–0.06 high (the hard first ten
  minutes); hilly courses' short climbs ridden too hard; gaps on climbs open late (moves, TASK-61). TASK-66 (crits)
  should be re-measured on this base before anything is built for it.

Scratch (none in git): `t67/`.
- `ef/` (`ef.ts`, `real.ts`, `sim.ts`, `att.ts`, `inno.ts`, `mkmirror.sh`, `run.sh`, `calround.sh`, `py/`, `tab/`, `out/`,
  `valB.txt`): the measurement and the calibration.
- `opts67.py`, `mktune.sh`, `sweep67.sh`, `score67.sh`, `search.log`, `l1–l5.txt`, `r1–r4*.txt`, `big/`: the retune.
- `ysuite67.sh`, `yrep.sh`, `ys/`, `cu/`, `fm/`, `wy/`: the yardsticks. `tf/`, `gbig/` (`F`, `b307-F`, `c3-F`, `tr-d3`),
  `gate-shown.txt`, `gate-raw.txt`: the temperature and the gate.

## TASK-68: the selection model, measured and rebuilt, then retuned (12 Nov): not landed

**Outcome.** Selection on listed climbs was read through one piece of code for real streams and sim runs (`ab/sel.ts`,
TASK-61's `abil.ts` extended; TASK-63's two folds, none of the 2,785, the 307 or the third sample). The main finding is
structural: **real selections are a group's, not a rider's.** Within a block, real drops follow the riders' order much
more sharply than independent draws from a pooled model do (by ability for the climb: real 0.73–0.76; Bernoulli draws of the
fitted model 0.61). A logistic with one shock per group and climb (sd 3.35 on the logit) gives both the real sharpness
(0.72) and the real spread of the share dropped per climb (sd 0.30 against 0.31). Refitted on the sim's own inputs at the
foot (the need, W′, duration, finale or from halfway, place in the group, the 60 s and 5 min bests), it ranks fold B's
drops at 0.79 (TASK-37's model 0.74, which leant on W′; real riders' W′ at the foot ranks real drops at only 0.58). Built
into the engine with moves on climbs decided by the same draw, the sim's selection moved towards real on every axis:
the finale's drops (3+ min 0.43 → 0.63, real 0.64), W′'s weight (0.73 → 0.65, real 0.58), the ranking of real drops
(0.613 → 0.636), the block 1 km out (4.38 → 4.01, real 3.21; per-rider Brier 0.2166 → 0.2062). **The forecast got worse.**
Not gated alone (fold A +0.0032 \*, fold B +0.0010). No retune recovered it: every knob of TASK-65/67's set moved fold A by
less than 0.0007. The best (letGo 3, CP and W′ as scouted) was gated: **on the 2,785 held races 0.1144 → 0.1167
(+0.0023 [+0.0010, +0.0035] \*)**, hilly +0.0043 \*, uphill finishes +0.0082 \*. Under TASK-46's rule it didn't land.
The foundation is committed on the branch `task-68-selection` (W3 unchanged there), not merged, not deployed.

### Real against the sim (fold B, validation; the sim 6 runs per race, riders shuffled, ZwiftPower bests)

"Foundation" is the rebuilt selection on TASK-67's tuning; "retuned" adds letGo 3 and CP and W′ as scouted (the gated model).
Out = not in the block's 2 s chain at the top, of those in it at the foot (3+ riders, all reaching the top). Fin = tops out
within 1.5 km of the line. Classes by the block's median time up the climb.

| | real | head | foundation | retuned |
|---|---|---|---|---|
| out, early < 1 / 1–3 / 3+ min | 0.087 / 0.188 / 0.421 | 0.049 / 0.198 / 0.423 | 0.054 / 0.181 / 0.473 | 0.052 / 0.180 / 0.462 |
| out, from halfway | 0.102 / 0.256 / 0.466 | 0.039 / 0.150 / 0.326 | 0.050 / 0.203 / 0.432 | 0.048 / 0.197 / 0.399 |
| out, finale | 0.220 / 0.439 / 0.637 | 0.067 / 0.214 / 0.430 | 0.117 / 0.315 / 0.631 | 0.108 / 0.298 / 0.600 |
| out, by type: hilly / rolling / flat / crit / mountain | 0.247 / 0.221 / 0.101 / 0.105 / 0.423 | 0.196 / 0.167 / 0.061 / 0.056 / 0.407 | 0.230 / 0.179 / 0.083 / 0.067 / 0.468 | 0.225 / 0.175 / 0.080 / 0.066 / 0.468 |
| finale out, crits | 0.206 | 0.054 | 0.090 | 0.091 |
| who: the sim's own drops by ability for the climb (within-group AUC) | 0.757 | 0.668 | 0.688 | 0.695 |
| the same by 5 min best / CP / W′ at the foot | 0.733 / 0.669 / 0.579 | 0.653 / 0.644 / 0.730 | 0.695 / 0.689 / 0.654 | 0.695 / 0.688 / 0.666 |
| the same by place in the group (the sim's order) | 0.578 | 0.503 | 0.532 | 0.527 |
| **the sim's P(out \| in at the foot) ranking the real drops** | | **0.613** | **0.636** | 0.622 |
| the same < 1 / 1–3 / 3+ min; finale | | 0.536 / 0.607 / 0.680; 0.592 | 0.540 / 0.638 / 0.706; 0.618 | 0.524 / 0.617 / 0.703; 0.597 |
| the sim's outs: drawn at the foot / by a move / other | | – / 0.60 / 0.40 | 0.60 / 0.17 / 0.23 | 0.59 / 0.18 / 0.23 |
| gaps: share of the final gap at ¼ / ½ (out by 5 s+) | 0.12 / 0.29 | 0.00 / 0.12 | 0.05 / 0.35 | 0.05 / 0.34 |
| final gap, < 1 / 1–3 / 3+ min, s | 7.0 / 10.3 / 18.5 | 7.4 / 11.1 / 22.8 | 7.3 / 12.7 / 29.3 | 7.5 / 13.0 / 29.9 |
| dropped W/kg ÷ the block's | 0.80 / 0.86 / 0.91 | 0.81 / 0.89 / 0.91 | 0.79 / 0.86 / 0.88 | 0.78 / 0.86 / 0.88 |

- **The draw is now real; its realisation on short climbs is not.** The draw itself drops the real rate in every class ×
  phase cell (fold B: 0.075 / 0.092 / 0.165, 0.173 / 0.236 / 0.377, 0.455 / 0.471 / 0.613 against real 0.074 / 0.091 /
  0.183, 0.171 / 0.247 / 0.375, 0.446 / 0.433 / 0.607, by the predicted class × early / from halfway / finale). On climbs
  under a minute 40 % of the drawn riders still top out within 2 s of the block: real bunches are strung out over a few
  seconds (the place at the foot ranks real drops at 0.71 on short climbs, with the gap at the foot as much), the sim's
  groups have no length, so a drawn rider at the back starts level and loses less than 2 s up a 40 s ramp.
- **Who.** The sim's own drops follow ability more (0.668 → 0.695) and W′ less (0.730 → 0.666); both still short of real
  (0.757, 0.579). What's left are the riders who aren't drawn: those already in a group 0–2 s behind at the foot (a fifth of
  the outs, W′ at the foot 0.31, ranked by ability at 0.61) and moves launched before the climb.
- **Real dropped riders ride as hard as the kept** against their CP (1.29 / 1.16 / 1.07 against 1.35 / 1.14 / 1.09): they are
  dropped for their W/kg. The sim's dropped now ride their own pace (W/kg ÷ the block's as real); TASK-67's 1.05 × the cost
  where they went made them the group's pace setter (the engine took the fastest wish), so half the drawn weren't dropped.

### What was built (on `task-68-selection`; `code.patch` is the gated version, `code-branch.patch` the branch's)

- **`w2.ts` DROP_68, DROP_TAU, needDrop:** the drop chance as above, a logistic with one standard normal shock per group and
  climb (W2Draw.climbZ: a group's shock is its first rider's), fitted by maximum likelihood (Gauss–Hermite) on folds A + B;
  read on the scouted riders (Draw.base): read on the day's riders, whose form the sim draws again (7 % per rider), it
  ranked by ability at 0.67, real 0.73. **DROP_SHIFT** per class × phase calibrated so the draw (foot and moves) drops the
  real rate (0.45 / 0.14 / 0.37, 0.32 / 0.75 / 0.62, 0.22 / −0.05 / 0.68). TASK-37's B0_SHIFT and LONG_SHIFT go.
- **`w2.ts` w2Move, `racing.ts` react:** a move on a listed climb drops whom the climb's draw (the same uniform, the same
  shock) picks at the need of the rest of the climb with the move in it (holding the attacker's wheel for the move, the
  group's pace after); the riders it would drop later go now. No one lets a move go on a listed climb, and the glue stays on
  there during moves.
- **`w2.ts` DROP_AT = 3:** drawn riders go at the draw's share of the way up, cubed (median an eighth).
- **`racing.ts`:** dropped riders ride their own pace to the top (TASK-67's DROP_EASE goes); **`engine.ts`:** a dropped rider
  doesn't set the group's pace (Intent.dropped). In the gated version this was every rider holding no wheel, sprinters too;
  narrowed on the branch after it broke two sprint tests.

### Not gated alone (training harness, 100 + 70 runs, seed 1, common random numbers; Δ against the head)

| | fold A | fold B | line front (real 2.58) |
|---|---|---|---|
| foundation | +0.0032 [+0.0015, +0.0050] \* | +0.0010 [−0.0009, +0.0028] | 3.75 → 3.50 |

By checkpoint the loss is early (fold A start +0.0041, 25 % +0.0062, 50 % +0.0050), on hilly (+0.0050 \*) and rolling
(+0.0037 \*). It is discrimination, not calibration: the start's calibration slope moved towards 1 (1.12 → 1.05), its
sharpness up (|p − ½| 0.221 → 0.235). Taken out one at a time on fold A, no part explains it: the shock (sd 0) −0.0009, drops
anywhere up the climb (DROP_AT 1) −0.0002, moves as before −0.0001, no calibration shift −0.0004, the day's riders −0.0001,
the setter as before 0.0000 (all n.s.).

### The retune (fold A to search, fold B to check; Δ against the foundation; `search.log`, `r1-score.txt`, `r2-score.txt`)

- **Round 1** (one at a time): letGo 1.5 / 3 −0.0004 / −0.0005, attacks 0.07 / 0.09 per km +0.0001 / +0.0005, at 1.36 / 1.55 ×
  CP −0.0002 / +0.0001, CP and W′ × 1.0 / 1.065 −0.0005 / −0.0004, follow 0.30 / 0.42 −0.0001 / −0.0001; none significant.
- **Round 2:** vELO's weight ± 15 % ±0.0001; letGo 3 with CP and W′ as scouted (c1) −0.0007 (fold B −0.0006), with attacks at
  1.36 too −0.0003. Against the head: c1 fold A +0.0025 \*, fold B +0.0004.
- The temperature was not refitted: the loss as counted is the same (fold A raw +0.0020).
- The final bundle reproduces the tuned runs exactly (14 of 14 fold B races).

### The yardsticks (TASK-65's suite, 700 training races)

| | real | head | foundation | retuned |
|---|---|---|---|---|
| front block 1 km out / per-rider Brier / within-race AUC | 3.21 | 4.38 / 0.2166 / 0.785 | 4.01 / 0.2062 / 0.794 | 3.97 / 0.2041 / 0.799 |
| leaving the block foot → top, early / mid / late | 0.151 / 0.172 / 0.183 | 0.116 / 0.099 / 0.078 | 0.113 / 0.127 / 0.132 | 0.113 / 0.127 / 0.131 |
| the last segment to 1 km out, late | 0.173 | 0.087 | 0.107 | 0.094 |
| late-climb losses, early / mid / late | 0.176 / 0.205 / 0.165 | 0.148 / 0.119 / 0.088 | 0.148 / 0.156 / 0.151 | 0.148 / 0.156 / 0.149 |
| top splits front 1 / 2–3 / 4+ | 0.40 / 0.24 / 0.36 | 0.17 / 0.28 / 0.56 | 0.17 / 0.31 / 0.53 | 0.15 / 0.29 / 0.56 |
| back in the block from 2–5 s, 500 m / 1 km / 2 km | 0.364 / 0.408 / 0.431 | 0.347 / 0.434 / 0.454 | 0.400 / 0.520 / 0.532 | 0.397 / 0.514 / 0.534 |
| move table RMSE | | 0.0558 | 0.0569 | 0.0583 |
| holders × CP / ÷ the attacker's watts; the attacker × CP | 1.04 / 0.80; 1.31 | 1.09 / 0.82; 1.36 | 1.10 / 0.82; 1.36 | 1.14 / 0.84; 1.39 |
| W′ at 25 / 50 / 75 % | 0.58 / 0.61 / 0.67 | 0.56 / 0.54 / 0.62 | 0.55 / 0.55 / 0.64 | 0.53 / 0.53 / 0.63 |
| dropped, climbs < 45 s / 45–90 / 90–180 / 180 s+ | 3.8 / 9.3 / 14.2 / 30.9 % | 2.7 / 9.4 / 17.4 / 29.8 % | 3.5 / 10.3 / 19.2 / 34.5 % | 3.7 / 10.1 / 18.3 / 33.8 % |
| dropped, finale climbs, the same | 10.0 / 22.0 / 28.9 / 42.3 % | 5.3 / 7.0 / 15.8 / 25.6 % | 7.8 / 16.2 / 28.2 / 43.8 % | 7.9 / 15.9 / 27.7 / 41.9 % |

The physical yardsticks moved towards real: the block 1 km out and its per-rider forecast, the losses from halfway and in the
finale, the finale's drops. Further from real: comebacks from 2–5 s (dropped riders come back too often), the holders' cost
(TASK-67's gap, worse with letGo 3), lone fronts at tops (0.17 → 0.15, real 0.40: glued riders hold an attacker's wheel on a
climb unless the draw drops them).

### The deciding gate: the 2,785 held races (300 + 200 runs; against sim-w1-default, `t67/gbig/F`)

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown | +0.0023 \* | +0.0030 \* | +0.0041 \* | +0.0017 \* | +0.0020 \* | +0.0007 | **+0.0023 [+0.0010, +0.0035] \*** (0.1144 → 0.1167) |
| as counted | +0.0009 | +0.0020 \* | +0.0035 \* | +0.0017 \* | +0.0020 \* | +0.0007 | +0.0018 [+0.0006, +0.0029] \* |

| | n | as shown | as counted |
|---|---|---|---|
| hilly | 803 | **+0.0043 [+0.0014, +0.0072] \*** | +0.0035 \* |
| rolling | 737 | +0.0006 | +0.0003 |
| flat | 690 | +0.0016 | +0.0013 |
| crit | 473 | +0.0025 [−0.0001, +0.0054] | +0.0019 |
| mountain | 82 | +0.0024 | +0.0020 |
| flat / uphill finish | 2,516 / 269 | +0.0017 \* / **+0.0082 \*** | +0.0012 \* / +0.0073 \* |
| hilly / flat, hilly / uphill | 596, 207 | +0.0026, **+0.0089 \*** | +0.0019, +0.0081 \* |
| rolling / uphill, crit / uphill, mountain / uphill | 43, 10, 9 | +0.0077, +0.0077, −0.0066 (n.s.) | |

- **courseBench** (1,081 current-epoch races): +0.0017 [−0.0000, +0.0036] as shown, +0.0013 as counted; flat / flat
  +0.0026 \*; hilly / uphill +0.0057 (n.s.).
- **The 307 bench:** +0.0029 [+0.0004, +0.0056] \* as shown, +0.0019 as counted; hilly +0.0048, mountain +0.0131.
- **TASK-52's third sample** (1,200, the start): +0.0008 [−0.0015, +0.0033] as shown, −0.0005 as counted; hilly +0.0037.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

The gated model (CP as scouted, so 3 % under TASK-67's column). W/kg on the three ascents; P(in the block 1 km out); expected
place (rank).

| Real | Side | real W/kg | head | retuned |
|---|---|---|---|---|
| 1 | home | 5.11 / 5.09 / 7.70 | 4.30 / 4.01 / 4.85; 0.22; 7.29 (9) | 4.29 / 3.75 / 4.55; 0.24; 7.45 (9) |
| 2 | home | 5.07 / 5.27 / 7.02 | 4.38 / 4.21 / 4.96; 0.40; 5.78 (6) | 4.34 / 3.97 / 4.66; 0.39; 6.03 (7) |
| 3 | away | 5.52 / 5.43 / 7.34 | 4.64 / 4.59 / 5.68; 0.67; 4.40 (2) | 4.57 / 4.29 / 5.36; 0.67; 4.47 (3) |
| 4 | away | 5.15 / 5.04 / 6.92 | 4.20 / 4.03 / 4.46; 0.41; 4.59 (4) | 4.22 / 3.94 / 4.20; 0.51; 4.51 (4) |
| 5 | away | 5.35 / 5.09 / 6.08 | 4.46 / 4.38 / 5.15; 0.59; 4.79 (5) | 4.42 / 4.12 / 4.84; 0.62; 4.64 (5) |
| 6 | home | 5.02 / 4.84 / 5.80 | 3.91 / 3.67 / 4.06; 0.19; 7.48 (10) | 4.01 / 3.49 / 3.83; 0.24; 7.49 (10) |
| 7 | home | 4.85 / 4.70 / 5.07 | 3.94 / 3.78 / 4.20; 0.33; 5.86 (7) | 4.02 / 3.65 / 3.95; 0.40; 5.84 (6) |
| 8 | away | 4.99 / 5.02 / 4.66 | 4.46 / 4.33 / 5.02; 0.47; 4.33 (1) | 4.46 / 4.11 / 4.73; 0.53; 4.27 (2) |
| 9 | home | 4.93 / 5.32 / 5.13 | 4.32 / 4.17 / 5.03; 0.39; 5.99 (8) | 4.29 / 3.93 / 4.75; 0.43; 6.09 (8) |
| 10 | away | 4.67 / 3.93 / 3.36 | 4.25 / 4.14 / 4.45; 0.56; 4.51 (3) | 4.30 / 4.10 / 4.22; 0.68; 4.22 (1) |

- The block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): head 8.47 / 6.01 / 5.51 / 4.02 /
  4.21; retuned 8.82 / 7.11 / 6.03 / 4.41 / 4.70. Home win 7.0 % → 4.7 % (home won, 30:25). The winner stays 9th: the
  field still climbs the Leg Snapper 15–25 % under its real watts. Selection is not his miss.

### What it means, and next

- **The selection model can be right and the forecast worse.** Measured, the sim now drops the real number of riders by
  class and phase, in the drop model's (real) order, with real group-level variance; the block 1 km out and who is in it are
  forecast better (per-rider Brier −0.010). The team's win chance is worse, early in the race and on hilly courses, and on
  uphill finishes most. As TASK-61 found, the riders the sim's selection keeps are not the ones who win: the step from the
  block to the result is where the loss arises.
- **Uphill finishes (+0.0082 \*).** With real finale rates the draw places far more riders behind at the line (T1), where the
  order used to come from the short bests (TASK-45, b40, all-time bests). On a climb that tops out at the line the drop model's
  order (5 min and 60 s bests, 90 days) replaces the finale sort that forecasts. The finale should be left to the sort.
- **Better plan:**
  1. **A finale climb is the sprint, not a selection.** Keep T1 off climbs topping out within the sprint's reach of the line;
     there the field sorts by all-time short bests (TASK-45). Gate that alone on the branch's foundation.
  2. **Give groups a length.** Real riders 1–2 s behind at a short climb's foot are in the block and the likeliest out; the
     sim's groups have none, so 40 % of the drawn riders on short climbs top out within 2 s, and a fifth of the outs are riders
     in a sim group 0–2 s behind who never were in it. A place in the group that is also a gap would make short climbs real.
  3. **Comebacks:** dropped riders come back too often (1 km on 0.51 against 0.41). The chasers' regroup and sit-up were tuned
     on a sim that dropped half as many.
  4. Only then retune and gate again. Branch `task-68-selection` keeps the measured foundation.

Scratch (none in git): `t68/`.
- `ab/` (`sel.ts`, `load68.py`, `sel68.py`, `selq.py`, `fit68.py`, `fitfinal.py`, `glmm.py`, `calib.py`, `calibd.py`,
  `cross.py`, `diag*.py`, `trace.ts`, `out/realA|realB|headA|headB|s1B|finB|q-*`, `an-*.txt`): the measurement, the fit and the
  calibration.
- `mktune.sh`, `opts68.py`, `sweep68.sh`, `score68.sh`, `lab1.txt`, `lab2.txt`, `r1.txt`, `r2.txt`, `search.log`, `big/`: the
  screens and the retune.
- `ysuite68.sh`, `yrep.sh`, `ys/`, `cu/`, `fm/`, `wy/`: the yardsticks. `gbig/` (`H`, `F`, `b307-*`, `c3-*`), `bigscore.py`,
  `cbscore.py`, `c3s.py`, `gate.log`: the gate. `inno/`: Innsbruckring.
- `code.patch` (the gated change), `code-branch.patch` (the branch's commit).

## TASK-62: the gate audited: the 2,785 Brier doesn't punish realism; the last kilometre counts the selection twice (12 Nov): no sim change

**Outcome.** Nineteen gated pairs were re-read from their own runs on the 2,785 held races (paired, riders shuffled, no
re-runs): the twelve realistic changes that lost or tied (TASK-51, 53, 54, 57's A, 59, 60, 61, 68), the four that won
the mean and didn't land (on a type or a yardstick: TASK-58, TASK-60), and three landed changes as controls. **The gate
measures what it should.** Every change, won or lost, moved discrimination, not calibration: recalibrated freely per
checkpoint (cross-fitted), each Δ stays as it was, and the reliability term moves by 0.0003 at most (the head's
temperature costs TASK-68 0.0005 of its 0.0023, at the start, 25 % and 50 %). The win Brier agrees with the riders'
finishing order on the same races (Spearman of expected against real place: ρ = −0.93 over the 19 pairs, 16 of 19 with
the same verdict). It disagrees with **structural** realism: TASK-49's per-rider block Brier 1 km out (ρ = −0.83 over 13
changes; opposite sign in 10 of 12), the front group at the line moving towards real (ρ = −0.93). **The losses sit in
one place: races whose last listed climb tops out inside the last kilometre** (936 of the 2,785). TASK-68 is +0.0065 \*
there and +0.0002 on the other 1,849; TASK-51 +0.0010 \* / +0.0001; TASK-57's A +0.0012 \* / +0.0001. Inside that
kilometre the sim orders each group by TASK-50's sprint model, which was fitted on real groups 1 km out against their
real line order: it has learned the finale climb's selection already. T1 (TASK-46) then lets the sim's own drops on that
climb keep their gap on top of it. **The selection is counted twice.** The oracle says the same: given the real front
riders at the line, TASK-68 forecasts as well as the head (−0.0006, n.s.); on races whose last climb tops out earlier it
is better with no oracle at all (−0.0013, n.s.; given the real riders −0.0024); inside the last kilometre it loses even
given the real riders (+0.0026). On the training folds, handing the finale's climbs back to the head's draw takes back
0.0011 \* of TASK-68's 0.0025 on fold A (−0.0029 \* on last-kilometre races) and 0.0005 on fold B (where TASK-68 was
+0.0004). The race's shape alone (the real front size) is worth nothing (0.1592 → 0.1592); inputs "on the day" (the
race's own power added to the bests) +0.0002, n.s., for both, and leave TASK-68's loss as it was. **The gate's power:**
a change's mean is seen from 0.0004 to 0.0017 (80 %, by how far it moves the chances; median 0.0009), a course type from
0.0011 (hilly) to 0.0021 (crit, flat), uphill finishes 0.0020, the type × uphill cells 0.002–0.02. The type check as
practised (five types, two finishes, the type × finish cells) fails a change with no effect at all in 23 % of gates.
**Verdict: the foundation is wrong in one place, and the gate is right about it.** Keep TASK-46's mean on the 2,785;
revise the type check (Holm over the five types); report the last-kilometre split and the riders' order with every gate;
stop vetoing on block membership 1 km out. Resume TASK-68's branch with the finale left to the learned order.

### The lost changes, decomposed (the 2,785 held races; each change's own gate runs, paired; `dec.py`, `summ.py`, `rank.py`, `fin2.py`)

Δ mean Brier over the six checkpoints, as shown. "Recal.": both runs recalibrated per checkpoint by a logistic on
logit p (two folds by race id, fitted on one, scored on the other): what any temperature or intercept could reach.
AUC: of the home win, mean over the checkpoints. Sharpness: mean |p − ½|. "Last km": races whose last listed climb
tops out within 1 km of the line (936), "rest" the other 1,849. Favourite: the base's side over ½; upsets: it lost (343–
353 races). Front at line: the sim's front group at the line (real 2.59). The last two columns are per-rider, from the
same runs: who is in the real front group at the line (AUC of the expected place, front against the rest) and the order
within the real front group (Spearman).

| | Δ mean [95 % CI] | start / live | recal. | AUC | sharpness | last km / rest | favourite won / upset | front at line | in the front, AUC | order within it |
|---|---|---|---|---|---|---|---|---|---|---|
| TASK-51 A | +0.0004 [+0.0001, +0.0007] \* | +0.0003 / +0.0004 \* | +0.0004 \* | −0.0007 | −0.0006 | **+0.0010 \*** / +0.0001 | +0.0003 \* / +0.0011 | 3.20 → 3.04 | +0.0007 | −0.0027 |
| TASK-53 draft | −0.0002 [−0.0009, +0.0005] | +0.0011 / −0.0005 | −0.0003 | +0.0000 | −0.0080 | −0.0003 / −0.0002 | +0.0025 \* / −0.0170 \* | 3.20 → 3.21 | +0.0017 | −0.0049 |
| TASK-54 moveTiming | +0.0015 [+0.0009, +0.0021] \* | +0.0009 \* / +0.0016 \* | +0.0013 \* | −0.0023 | +0.0016 | **+0.0022 \*** / +0.0011 \* | +0.0004 / +0.0089 \* | 3.20 → 2.80 | −0.0009 | −0.0156 \* |
| TASK-54 parts + where | +0.0002 [−0.0001, +0.0005] | −0.0002 / +0.0003 \* | +0.0002 | −0.0005 | −0.0003 | +0.0007 \* / +0.0000 | −0.0000 / +0.0023 \* | 3.20 → 3.15 | +0.0010 | +0.0006 |
| TASK-57 A + sit-up | +0.0005 [+0.0002, +0.0008] \* | +0.0004 / +0.0005 \* | +0.0005 \* | −0.0006 | −0.0005 | **+0.0012 \*** / +0.0001 | +0.0004 \* / +0.0013 | 3.23 → 3.07 | +0.0001 | −0.0012 |
| TASK-58 V1 | −0.0008 [−0.0013, −0.0002] \* | −0.0014 \* / −0.0006 \* | −0.0008 \* | +0.0012 | −0.0043 | −0.0012 \* / −0.0006 | +0.0009 \* / −0.0117 \* | 3.23 → 4.00 | +0.0022 | +0.0259 \* |
| TASK-58 draft alone | −0.0008 [−0.0014, −0.0002] \* | −0.0014 \* / −0.0007 \* | −0.0008 \* | +0.0012 | −0.0045 | −0.0010 \* / −0.0007 | +0.0011 \* / −0.0126 \* | 3.23 → 4.06 | +0.0013 | +0.0232 \* |
| TASK-59 1: the surge | +0.0005 [+0.0003, +0.0007] \* | +0.0004 / +0.0005 \* | +0.0004 \* | −0.0008 | −0.0002 | +0.0008 \* / +0.0003 \* | +0.0004 \* / +0.0009 | 3.23 → 2.90 | −0.0014 | −0.0111 \* |
| TASK-59 2 + 3 | +0.0007 [+0.0003, +0.0011] \* | +0.0002 / +0.0008 \* | +0.0007 \* | −0.0010 | +0.0002 | **+0.0014 \*** / +0.0004 | +0.0002 / +0.0043 \* | 3.23 → 3.07 | −0.0006 | −0.0020 |
| TASK-59 1 + 2 + 3 | +0.0012 [+0.0007, +0.0017] \* | +0.0010 \* / +0.0012 \* | +0.0011 \* | −0.0017 | −0.0000 | **+0.0020 \*** / +0.0008 \* | +0.0006 \* / +0.0051 \* | 3.23 → 2.77 | −0.0014 | −0.0144 \* |
| TASK-59 all four | +0.0017 [+0.0011, +0.0023] \* | +0.0018 \* / +0.0017 \* | +0.0016 \* | −0.0025 | +0.0003 | **+0.0029 \*** / +0.0011 \* | +0.0009 \* / +0.0071 \* | 3.23 → 2.70 | −0.0016 | −0.0224 \* |
| TASK-60 AS | −0.0004 [−0.0006, −0.0001] \* | −0.0003 / −0.0004 \* | −0.0003 \* | +0.0006 | −0.0008 | −0.0004 \* / −0.0003 \* | +0.0000 / −0.0028 \* | 3.23 → 3.45 | −0.0002 | +0.0045 |
| TASK-60 F1 | −0.0010 [−0.0018, −0.0003] \* | −0.0010 / −0.0010 \* | −0.0010 \* | +0.0018 | −0.0056 | −0.0013 \* / −0.0009 | +0.0014 \* / −0.0167 \* | 3.23 → 4.37 | +0.0013 | +0.0327 \* |
| TASK-60 V3R | −0.0001 [−0.0008, +0.0007] | +0.0009 / −0.0002 | −0.0001 | −0.0001 | −0.0083 | −0.0001 / −0.0000 | +0.0027 \* / −0.0168 \* | 3.23 → 3.57 | +0.0032 \* | −0.0153 \* |
| TASK-61 I2 | +0.0005 [−0.0001, +0.0012] | −0.0008 / +0.0008 \* | +0.0005 | −0.0006 | +0.0063 | −0.0002 / +0.0009 \* | −0.0007 \* / +0.0080 \* | 3.81 → 3.95 | −0.0023 \* | +0.0014 |
| **TASK-68** | **+0.0023 [+0.0011, +0.0035] \*** | +0.0023 \* / +0.0023 \* | +0.0020 \* | −0.0030 | +0.0043 | **+0.0065 \*** / +0.0002 | +0.0011 \* / +0.0100 \* | 4.10 → 3.51 | **+0.0035 \*** | **−0.0330 \*** |
| landed: TASK-57 sit-up | −0.0000 [−0.0001, +0.0001] | −0.0001 / +0.0000 | −0.0000 | −0.0001 | −0.0002 | −0.0001 / +0.0000 | +0.0000 / −0.0000 | 3.20 → 3.23 | +0.0009 \* | +0.0022 |
| landed: TASK-64 + 65 | −0.0009 [−0.0018, −0.0001] \* | −0.0008 / −0.0010 \* | −0.0009 \* | +0.0017 | −0.0073 | −0.0013 / −0.0008 | +0.0019 \* / −0.0195 \* | 3.23 → 3.81 | +0.0029 \* | +0.0172 \* |
| landed: TASK-67 | −0.0004 [−0.0012, +0.0003] | −0.0012 / −0.0003 | −0.0005 | +0.0006 | +0.0005 | −0.0005 / −0.0004 | +0.0005 / −0.0069 \* | 3.81 → 4.10 | −0.0024 | +0.0163 |

The pairs reproduce their sections' numbers exactly (TASK-51 on f680961; TASK-58/59 against `t57/big/SU`; TASK-61
against `t61/gbig/H`; TASK-68 against `t67/gbig/F`).

- **Discrimination, not calibration.** The recalibrated Δ is the Δ (largest gap 0.0003); the Murphy reliability term
  moves by −0.0002 to +0.0003, the resolution term carries the rest. ΔAUC tracks Δ Brier at ρ = −0.99. As counted (no
  temperature) the verdicts are the same (TASK-68 +0.0018 \*: its start is +0.0009 as counted against +0.0023 as shown,
  25 % +0.0019 against +0.0030; the head's temperature sharpens a sim that is sharper already).
- **Sharper and less discriminating.** The changes that lose make the chances sharper (TASK-61 +0.006, TASK-68 +0.004)
  or leave them, and lose most on upsets (TASK-68 +0.0100 \* on 343 races, +0.0011 \* where the favourite won). The ones
  that win flatten the chances (−0.004 to −0.008) and gain on upsets (−0.012 to −0.020) at a small cost where the
  favourite won. A few races decide every verdict: the 5 % with the largest |Δ| carry 1.2–2.8 × the total; without them
  the sign turns for TASK-61, TASK-68, TASK-58 V1 and TASK-65 alike. No change moves the home side (|Δ chance| ≤ 0.3
  points).
- **The last kilometre.** TASK-51, TASK-57's A and TASK-68 lose only on races whose last climb tops out within 1 km of
  the line; TASK-54 and TASK-59 lose twice as much there as elsewhere. By the last climb's distance from the line,
  TASK-68: under 300 m +0.0066 \* (494 races), 300 m–1 km +0.0063 \* (442), 1–1.5 km +0.0031 (163), 1.5–5 km −0.0002
  (806), 5 km+ −0.0002 (513), no listed climb +0.0002 (367). The changes that win the mean gain most there too (TASK-64
  + 65 −0.0063 \* at 1–1.5 km; TASK-60 F1 the same). TASK-61's I2 kept the finale as it was and loses elsewhere (+0.0009
  \*).
- **Why there.** `w2Finish` orders each group by `sprintScores` from 1 km out (SPRINT_FROM_M), TASK-50's conditional
  logit fitted on real groups 1 km out against their real line times, with the 40 s term and the grade terms for rising
  finishes; the real finale climb's drops are in its labels. T1 keeps the gap of a rider the sim drops on a climb
  topping out after that point. So the more realistic the sim's finale drops (TASK-68: the finale's 3 min+ out 0.43 →
  0.63), the more of the order is decided twice: once by the learned order, once by the draw, and the draw's order wins.
- **Per rider, TASK-68 knows better who is in the front group at the line** (AUC +0.0035 \*) and orders the real front
  group worse (−0.033 \*; hilly −0.060 \*), on last-kilometre races and elsewhere alike (−0.032 and −0.033). The order
  within is where its sharper selection shows in the expected places; it costs the team's win only in the last
  kilometre.
- **Moves.** TASK-54's and TASK-59's layers also lose away from the finale (+0.0008 to +0.0011 \*): more moves and
  surges late, whose drops don't follow ability (TASK-61: half the sim's losses on climbs, ranked at chance). TASK-68
  replaced that on listed climbs; the layers have never been tried on its base.

### The per-rider yardsticks against the win Brier

| Across the pairs (Spearman) | ρ with Δ win Brier | agrees? |
|---|---|---|
| Δ place order, expected against real place (same races, 19 pairs) | −0.93 | yes (16 of 19 the same verdict) |
| Δ AUC of the win chance (19) | −0.99 | yes |
| Δ TASK-49 per-rider Brier, block 1 km out (doc-6's numbers, 13 changes) | −0.83 | **no** (opposite sign in 10 of 12) |
| front group at the line moving towards real (19) | −0.93 | **no** |
| P(the sim's front size = the real one) (19) | +0.91 | **no** |
| Δ team score, expected home points against real (19) | −0.13 | none |
| Δ lost within 60 s of a checkpoint, per rider (the HUD's lost rule, from the real state) | | flat (0.0128–0.0135 in every pair) |

- **The riders' finishing order agrees with the team's win.** It is the same thing at a finer grain: who finishes where.
  The win Brier is not an artefact of team scoring.
- **Structural realism disagrees, and systematically.** The changes that keep the field together (TASK-58, TASK-60 F1,
  TASK-64 + 65: the front at the line 3.2 → 3.8–4.4, real 2.6) forecast who is in the block 1 km out worse (+0.012 to
  +0.036) and the result better. The ones that split it (TASK-54, 59, 68) do the opposite. In a block that reaches the
  line together the learned order decides; each split the sim adds in the last kilometre replaces it with the draw.
- **TASK-38's team Brier from a climb's foot** agreed with the win Brier where it was run (TASK-58 V1 0.1198 → 0.1191,
  TASK-60 F1 0.1187). **TASK-57's comebacks** don't line up either way (V1 further from real and better; TASK-68 too
  many comebacks and worse).

### The oracle (`yo-*.mjs`, `yr-*.mjs`, `cond.py`; scratch worktrees outside the repo)

**Real splits at a checkpoint are the gate's own live checkpoints.** Five of the six checkpoints start the sim from the
race as it stood: every rider's real group and position, W′ from their real power (`startAt`, `w2Start`). The gate is
five-sixths an oracle on splits already, and the realistic changes lose there too:

| Brier | start | 25 % | 50 % | 75 % | 90 % | 1.5 km |
|---|---|---|---|---|---|---|
| head (`t67/gbig/F`) | 0.1583 | 0.1439 | 0.1222 | 0.0973 | 0.0836 | 0.0810 |
| TASK-68 | 0.1606 | 0.1469 | 0.1263 | 0.0990 | 0.0856 | 0.0817 |
| Δ | +0.0023 \* | +0.0030 \* | +0.0041 \* | +0.0017 \* | +0.0020 \* | +0.0007 |

From the real state at 75 % and 90 % TASK-68 still loses: what costs is how it rides the rest, the finale included.

**The conditional oracle** (start, 1,000 runs per race, as counted): the sim's own runs, kept where its race came out
with the real shape (its front group at the line as big as the real one), or the real selection (the same riders in it).
A race counts when both sims have 5+ such runs.

| | races | head | TASK-68 | TASK-68 − head |
|---|---|---|---|---|
| all runs | 2,785 | 0.1593 | 0.1601 | +0.0008 [−0.0007, +0.0023] |
| runs with the real front size | 2,773 | 0.1592 (all runs 0.1592) | 0.1605 | +0.0013 [−0.0007, +0.0035] |
| runs with the real front riders | 1,997 | 0.1287 (all runs 0.1458) | 0.1281 | −0.0006 [−0.0047, +0.0033] |
| last climb inside the last km: all runs / the real riders | 936 / 723 | 0.1590 / 0.1388 | 0.1640 / 0.1414 | **+0.0049 \*** / +0.0026 |
| the rest: all runs / the real riders | 1,849 / 1,274 | 0.1594 / 0.1229 | 0.1581 / 0.1205 | −0.0013 / −0.0024 |

- A run with the real front size is 0.170 of the head's runs, 0.219 of TASK-68's; the real front riders 0.038 against
  0.052 (last-kilometre races 0.048 / 0.074). TASK-68's selection is more often the real one.
- **The race's shape is worth nothing to the forecast** (0.1592 either way). **Who is in front is worth a lot** (0.1458
  → 0.1287, between what the real splits at 25 % and at 50 % are worth). Realism that gets the size right pays only if
  it gets the riders.
- **Given the real front riders TASK-68 is as good as the head**, better on crits (−0.009) and mountains (−0.018), worse
  on hilly (+0.003), none significant. Away from the last kilometre it is better without any oracle. **Realism pays
  under this scoring, except where the finale counts it twice:** there TASK-68 loses even given the real riders.

**Inputs on the day** (`ORACLE=pre`: the race's own power curve up to 1.5 km out, 5 s–20 min, added to each rider's
history as a race the day before; leaky by design): the head 0.1144 → 0.1146 (+0.0002 [−0.0006, +0.0010]), the riders'
order +0.005 \*; TASK-68 0.1167 → 0.1169 (+0.0002). With the day's inputs on both, TASK-68 − head is +0.0023 [+0.0012,
+0.0035] \* as before: last km +0.0068 \*, the rest +0.0001. The day's power before the finale is over the scouted best
for only 5–8 % of riders (15 % at 10 min); the race's own 5 min W/kg orders the result no better than the scouted best
(Spearman 0.415 against 0.409; the sim's expected place 0.530, vELO 0.517 on the 535 races with it). Rider inputs are
not a lever this oracle can find.

**The finale handed back** (diagnostic, training folds only: TASK-63's A and B, 100 + 70 runs, seed 1, common random
numbers; `wt68f`, `T62_FIN_HEAD`): TASK-68 as gated with the head's drop draw (TASK-37's chance, no shock, drops
anywhere up) on climbs topping out within 1.5 km of the line, and the reverse.

| Δ against the head | fold A | last km / rest | fold B | last km / rest |
|---|---|---|---|---|
| TASK-68 as gated | +0.0025 [+0.0007, +0.0044] \* | +0.0044 \* / +0.0016 | +0.0004 [−0.0015, +0.0023] | +0.0034 / −0.0013 |
| finale climbs by the head's draw | +0.0014 [+0.0000, +0.0028] \* | +0.0015 / +0.0014 | −0.0000 [−0.0015, +0.0014] | +0.0016 / −0.0010 |
| only the finale by TASK-68's draw | +0.0017 [+0.0002, +0.0034] \* | +0.0037 \* / +0.0007 | +0.0002 [−0.0015, +0.0019] | +0.0026 / −0.0012 |
| finale by the head's against TASK-68 | **−0.0011 [−0.0019, −0.0003] \*** | −0.0029 \* / −0.0002 | −0.0005 [−0.0014, +0.0005] | −0.0017 / +0.0003 |

The finale's draw alone is two-thirds of TASK-68's last-kilometre loss on fold A. What's left there comes from its other
finale parts (moves on the climb decided by the draw, the dropped riders' own pace); fold A also loses 0.0014 elsewhere,
which the 2,785 doesn't (+0.0002).

### The gate's power (`power.py`, `rule.py`)

The smallest true Δ the gate sees 80 % of the time (two-sided 5 %, 2.8 × the paired SE). The SE grows with how much a
change moves the chances, so the range runs from the smallest change here (TASK-57's sit-up) to the largest (TASK-68);
the median is a typical change.

| | n | median | range |
|---|---|---|---|
| all | 2,785 | 0.0009 | 0.0001–0.0017 |
| flat finish / uphill finish | 2,516 / 269 | 0.0009 / 0.0020 | 0.0001–0.0016 / 0.0005–0.0097 |
| hilly | 803 | 0.0011 | 0.0002–0.0042 |
| rolling | 737 | 0.0015 | 0.0003–0.0028 |
| mountain | 82 | 0.0016 | 0.0007–0.0108 |
| crit | 473 | 0.0020 | 0.0004–0.0040 |
| flat | 690 | 0.0021 | 0.0002–0.0032 |
| hilly / uphill, mountain / uphill | 207, 9 | 0.0022, 0.0021 | to 0.0115, to 0.0219 |
| crit / uphill, rolling / uphill | 10, 43 | 0.0043, 0.0056 | to 0.0267, to 0.0233 |

- **The type check fails changes that do nothing.** With each pair's per-race Δ sign-flipped (a change of no effect with
  the same spread), "no course type significantly worse" fails 12 % of the time over the five types and **23 %** over
  the types, the two finishes and the type × finish cells (n ≥ 9), as it was practised. It wasn't applied the same way
  either: TASK-65 landed with crits +0.0020 as shown (the CI touching 0) and +0.0023 \* as counted; TASK-58's draft and
  TASK-60's F1 didn't, for crits +0.0016 \* and +0.0021 \*.
- **The type checks didn't stop realism.** Re-judged with Holm over the five types (one-sided, family 5 %; cells for
  information), TASK-58 (V1 and the draft alone), TASK-60 F1 and TASK-64 + 65 pass. TASK-51, 54, 59, 61 and 68 still
  fail: they lose the mean (TASK-61's I2 +0.0005, n.s.).
- **The verdicts replicate.** TASK-68: the 2,785 +0.0023 \*, courseBench +0.0017, the 307 +0.0029 \*, the third sample
  +0.0008, fold A +0.0025 \*, fold B +0.0004; the same sign on six samples.
- **By checkpoint.** Averaging the six halves the start's SE (TASK-68 0.00061 against 0.00096; 0.4–0.5 × for most
  pairs), and the start alone would have missed TASK-68 as counted (+0.0009). Equal weights stay.

### What it means, and next

- **The gate doesn't punish realism.** Its Brier is proper and its verdicts are discrimination, they agree with the
  riders' finishing order, and they replicate. A sim with TASK-68's realism forecasts better wherever the selection is
  not counted twice, and as well as the head given the real front riders.
- **The foundation is wrong in one place: the last kilometre.** The learned sprint order (fitted on real groups 1 km
  out) already holds the finale climb's selection; T1 adds the sim's own drops on top and keeps their gaps. Every change
  that made the finale more selective (more intensity, more drops, surges, late moves) paid for it there. The structural
  yardsticks reward exactly those changes, which is why they disagree with the win Brier.
- **The second error is moves that select at random** (TASK-54/59 away from the finale; TASK-61's half of the losses).
  TASK-68 replaced them on listed climbs; late moves on its base are untried.
- **The gate, revised (adopted by the user on 12 Nov; it replaces TASK-46's type checks from TASK-68's continuation on):**
  1. Keep: the 2,785, the mean over the six checkpoints with equal weights, paired, as shown and as counted. A change
     lands when its mean is not worse (Δ ≤ 0 as shown, not significantly worse as counted).
  2. A course type vetoes only when it is significantly worse after Holm over the five types (one-sided, family 5 %).
     Finishes and type × finish cells are reported, not vetoes.
  3. Every gate also reports, from the same runs: the last-kilometre split (the last listed climb inside the last km or
     not), and the riders' order (place Spearman; in the front group at the line, AUC; the order within it).
  4. Block membership 1 km out (TASK-49) and the front's size are realism yardsticks for the foundation's measurement,
     not vetoes: they anti-correlate with the forecast while the finale counts the selection twice. No composite: the
     per-rider order already agrees with the Brier, and the structural ones would pull the gate towards splits the
     learned order then mis-scores.
- **Resume TASK-68's branch (`task-68-selection`), in this order:**
  1. **One selection in the last kilometre.** Within the sprint's reach, the learned order decides alone: no draw on
     climbs topping out after 1 km out and no T1 there (dropped riders rejoin the block's order), or refit TASK-50's
     sprint model on groups at the foot of the finale climb so the draw decides only what the labels don't. Measure on
     fold A/B, last-km races (the head's draw there took back 0.0011 \* on fold A).
  2. Then TASK-68's next steps 2–3 (groups with a length, comebacks), then late moves by the draw (TASK-54/59's timing
     on TASK-68's base), retune, and gate once with the revised rule.

Scratch (none in git): `t62/`.
- `lib.py`, `pairs.txt`, `dec.py` (`dec.txt`, `dec-raw.txt`, `dec-rows.json`), `summ.py`, `tableA.txt`, `rank.py`,
  `rank2.py`, `fin.py`, `fin2.py`, `check.py`: the decomposition. `inputs.py`, `dump.mjs`, `dump-held.jsonl`: the
  inputs.
- `power.py`, `rule.py` (`power.txt`, `rule.txt`): the power and the rule.
- `yo-head.mjs`, `yo-68.mjs` (`ORACLE=pre|full`), `yr-wt.mjs`, `yr-wt68.mjs` (every run's result), `yo-68f.mjs`
  (`T62_FIN_HEAD`), `cond.py` (`cond.txt`), `run.sh`, `chain*.sh`, `big/` (`head-Opre`, `68-Opre`, `runs-head`,
  `runs-68`, `A|B-68fin`, `A|B-68non`, `rep*`), `diag.txt`: the oracles. `src/`
  (`sim-yardstick-oracle.ts`, `sim-yardstick-runs.ts`, `t62-dump.ts`) and `code-68f.patch` (TASK-68's `code.patch` +
  `T62_FIN_HEAD`) are their sources; built in scratch worktrees outside the repo, since removed (no branch).

## TASK-69: one selection in the last kilometre (12 Nov): on branch task-68-selection

**Outcome.** TASK-62's double count is measured and removed. On fold A's last-kilometre races (the last listed climb
tops out within 1 km of the line) **a fifth of the sim's sprint block (19.9 % of riders; 36 % of blocks) was placed by
T1**: dropped by the finale climb's draw after the block formed and kept behind it in the draw's order, though the
sprint model, fitted on real groups 1 km out against their real line order, already orders those riders (39 % of a
real 1 km group on such races finish outside the lead chain, 23 % elsewhere). Five ways of selecting once were run on
TASK-63's training folds (A to compare, B to check; none of the 2,785, the 307 or the third sample). **All five forecast
better than the branch's foundation, by about the same, and only two keep the sim's finale as physical as it was.**
The one built (C, below) reads the sprint at the foot of a finale climb with TASK-50's model refitted there, keeps the
climb's draw for how many lose time, and lets the learned order alone decide who: fold A **−0.0016 [−0.0027, −0.0004]
\*** (last-km races −0.0040 \*), fold B −0.0008 [−0.0019, +0.0004] (last km −0.0019); the order within the real front
group at the line from 90 % +0.07 \* on both folds; every physical yardstick unchanged. Committed on
`task-68-selection` (1383fd8), not gated (TASK-73 gates the branch once).

### The candidates (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier against the branch's foundation)

- **A2**: T1 off only. The draw drops riders on finale climbs as before; within a sprint block every rider takes the
  block's own times by score (the drawn riders' slow times stay in the block: how many lose time is the draw's).
- **A** (the ticket's A): T1 off, no draw and no move-drops on climbs topping out after 1 km out (their part before 1 km
  out too); the block 1 km out sprints by score.
- **B0 / B** (the ticket's B): the sprint read at the foot of the last listed climb when it tops out inside the last km
  with its foot before 1 km out (within 3 km of the line: 1,430 of 1,703 such training races; the median foot 1.6 km out,
  the 90th percentile 3.1 km), no draw on that climb, T1 off; B0 with today's sprint model, B with it refitted at that
  foot (below).
- **C**: B's foot and refitted model, the climb's draw kept for the gaps, T1 off (A2's rule from the foot). C0: the same
  with today's model.

| | fold A | last km / rest (476 / 924) | fold B | last km / rest (512 / 888) | front at the line, last km (real 2.43 / 2.19) |
|---|---|---|---|---|---|
| A2 | −0.0009 [−0.0015, −0.0003] \* | −0.0026 \* / 0 | −0.0002 [−0.0009, +0.0004] | −0.0007 / 0 | 3.01 / 3.03 (as before) |
| A | −0.0015 [−0.0030, −0.0001] \* | −0.0045 \* / 0 | −0.0011 [−0.0027, +0.0004] | −0.0030 / 0 | 3.56 / 3.60 |
| B0 | −0.0013 [−0.0028, +0.0002] | −0.0038 / 0 | −0.0012 [−0.0028, +0.0004] | −0.0032 / 0 | 3.56 / 3.60 |
| B | −0.0016 [−0.0029, −0.0003] \* | −0.0041 \* / −0.0003 \* | −0.0014 [−0.0029, +0.0000] | −0.0037 / −0.0001 | 3.56 / 3.60 |
| C0 | −0.0013 [−0.0026, −0.0000] \* | −0.0037 \* / 0 | −0.0006 [−0.0019, +0.0006] | −0.0017 / 0 | 3.01 / 3.03 |
| **C (built)** | **−0.0016 [−0.0027, −0.0004] \*** | **−0.0040 \* / −0.0003 \*** | −0.0008 [−0.0019, +0.0004] | −0.0019 / −0.0001 | 3.01 / 3.03 |
| the refit alone (1 km rows, today's T1) | −0.0001 | −0.0001 / −0.0001 | +0.0000 | +0.0001 / +0.0000 | |

As counted the same within 0.0002. Paired between candidates nothing is significant: C − A2 −0.0007 / −0.0005, B − C
0.0000 / −0.0007, A − C +0.0001 / −0.0004, C − C0 −0.0003 / −0.0001 (fold A / fold B). By checkpoint the gain is from
25 % on (fold A last km: −0.0071, −0.0064, −0.0017, −0.0044, −0.0035 at 25 / 50 / 75 / 90 % / 1.5 km); fold B's is at
the start and 25–75 %, its 90 % and 1.5 km flat (+0.0001 / +0.0004). "Rest" moves only with the refitted model.

**The riders' order at the line**, last-km races (the harness now writes each live checkpoint's expected places; Δ per
race against the foundation):

| fold A / fold B | place Spearman, 90 % | in the real front group, AUC, 1.5 km | order within it, 90 % |
|---|---|---|---|
| foundation | 0.799 / 0.807 | 0.927 / 0.934 | 0.282 / 0.261 |
| A2 | +0.006 / +0.003 | +0.002 / −0.002 | +0.034 / +0.033 |
| A | +0.007 / −0.009 | −0.003 / −0.012 \* | +0.059 / +0.027 |
| B | +0.008 / −0.006 | −0.002 / −0.012 \* | +0.069 \* / +0.058 |
| **C** | **+0.009 \* / −0.003** | +0.003 / −0.009 \* | **+0.073 \* / +0.077 \*** |

The learned order orders the front group much better once it decides alone (+0.07 of 0.27). Without the draw (A, B) the
whole block reaches the line together, so who is in the front group gets worse late on fold B; C keeps the draw's gaps
and loses less (−0.009 \* at 1.5 km, where the live start is often on the climb itself). On the other races the refitted
model orders the front group from 90 % a little worse on fold B (−0.016 \*, fold A +0.004).

### The finale yardsticks (TASK-49's ys49, 700 fold A races, 30 runs; the 235 last-km races)

| | the last climb: out of the foot's block at its top | the block 1 km out | per-rider Brier, in it |
|---|---|---|---|
| real | 0.324 | 3.19 | |
| foundation, A2, C | 0.231 | 3.91 | 0.2062 |
| B (A alike) | 0.069 | 4.43 | 0.2251 |

C changes only who takes which time at the line, not the race: its yardsticks are the foundation's to the digit. A and B
win the same Brier by riding the finale climb without a selection, further from real on every count (the line's front
3.0 → 3.6 against a real 2.4). So C: the sim stays as real as it was and the order moves towards real.

### The sprint model at the foot (`x/rows69.ts`, `x/fit69.py`; TASK-50's rows and fit on the branch's code)

Rows as TASK-50's: every group (2+) as `startAt` reads it, each rider's inputs as the sim builds them (its own basis:
ladder + ZwiftPower), the label their real line time; at 1 km out on every race, and at the last climb's foot on the
1,430 races above, the finale's inputs then from the foot to the line. Training: TASK-50's training races without
TASK-52's third sample (804 of them were in TASK-50's fit): 8,330 races, 14,565 groups 1 km out, 2,400 at the feet. Fit:
`fit.py`'s conditional logit (C 0.05, 'sf gcp gkg'), the foot's groups in place of the 1 km ones on those races.
5-fold CV by race:

| groups (out of fold) | 1 km model | foot model |
|---|---|---|
| at the foot (2,378) | Spearman 0.273, pairs 0.631, log loss 1.011, Brier (first) 0.643 | **0.292, 0.639, 1.003, 0.639** |
| 1 km out on the same races (2,390) | 0.280, 0.635, 0.968, 0.623 | 0.289, 0.640, 0.968, 0.624 |

The foot's order is harder (more riders, the climb still to come) and the foot model reads it better, while it orders
the groups 1 km out as well as the 1 km model. Refitted on the 1 km rows alone the model is today's (coefficients
ρ 0.99; in the sim ±0.0001). The short finale's 40 s terms: 1.26 uphill (1.37), 0.09 with the top 0.3–1.5 km out (0.14).

### What was built (on `task-68-selection`, 1383fd8; `code.patch`)

- **`w2.ts` `sprintFrom`, `SPRINT_FOOT_MAX_M` = 3,000:** the sprint is read at the foot of a last listed climb that tops
  out inside the last km with its foot before 1 km out and within 3 km of the line; else 1 km out (`W2Run.sprintM`).
  `finaleSeg` reads the finale from there. Longer finale climbs stay selections, drawn as before, with the sprint 1 km out.
- **`w2Finish`:** T1 goes. Every rider of a sprint block takes the block's own times by score + Gumbel (+ the 40 s term);
  the riders the draw drops after the block formed keep their times in it. `SHORT_FINALE` 1.2645 / 0.0935.
- **`w2-models.json`:** the sprint entry refitted as above (`scripts/w2-models.py` keeps it).
- **`sim-yardstick.ts`:** each live checkpoint also writes the expected places and the front at the line (TASK-62's
  rule 3: the riders' order with every gate).
- Tests: the T1 test replaced by one selection's; `sprintFrom`'s cases. `npm test` and `tsc` pass. The committed
  bundle reproduces C's runs exactly on both folds.

### What it means, and next

- **The double count was the last kilometre's main error, and taking it out pays without touching the race.** A fifth of
  the block was ordered by the draw on top of a model that already knew the result. Every way of selecting once wins on
  last-km races (−0.0026 to −0.0045 on fold A). The ones that ride the finale climb without a selection (A, B) win as
  much but move the sim's finale away from real; reading the sprint at the climb's foot (C over A2) adds a little more.
- **The draw still sets the finale's size, and it is short**: the last climb drops 0.23 of the foot's block against a
  real 0.32, and the line's front is 3.0 against 2.4. That no longer costs the order, so TASK-70's groups with a length
  (real riders 1–2 s behind at a short climb's foot are the likeliest out) can make it real without the double count.
- **For TASK-70–73:** the late in-front AUC on fold B (−0.009 \* at 1.5 km) is the one per-rider loss: a live start on
  a finale climb with groups already split; TASK-70's lengths act there. Long finale climbs (foot 3 km+ out: 16 % of the
  finale climbs that start before 1 km out) are still read 1 km out with the draw before it. TASK-73's gate reports the last-km split and the
  riders' order from the live places the harness now writes.

Scratch (none in git): `t69/`.
- `run.sh`, `chain*.sh`, `search.log`, `big/` (`A|B-base`, `-A2`, `-A`, `-B0`, `-B`, `-C0`, `-C`, `-Kref`, `-final`),
  `s69.py` (`sc1.txt`, `final-score.txt`): the training harness and its scoring. `screen.patch`: the screening variants
  (env `T69`, removed). `yard-stat.mjs`, `parts/A-stat.err`: the share T1 placed.
- `x/rows69.ts`, `x/runrows.sh`, `rows/train.jsonl`, `x/fit69.py` (`cv3000.txt`, `model-K.json`, `model-F3000.json`),
  `x/train69.txt`: the rows and the refit.
- `ys/` (`ys49.ts`, `ysfin.py`, `out/y-*`): the finale yardsticks. `code.patch`: the branch's commit.

## TASK-70: groups with a length (12 Nov): on branch task-68-selection

**Outcome.** Real bunches were measured on TASK-63's training folds (none of the 2,785, the 307 or the third sample) and
the sim's groups given their length: a group's place is its head's, and each rider rides behind it by the real spacing of
their place, in the order the group last changed in. A rider who drops leaves from their own place, and the draft from
the group ahead and catching it are to its last rider. **Real chains are 0.7 s long in a pair, 1.9 s at 6–8 riders, 2.1 s
at 9+** (the sim's were 0.1–0.3 s). With the length the finale's short climbs drop more (< 1 min: fold A 0.12 → 0.18, fold
B 0.10 → 0.17, real 0.19 / 0.22), the last climb of last-km races drops 0.23 → 0.27 of its foot's block (real 0.32), the
front group at the line on last-km races is 3.0 → 2.8 (real 2.4), and the place at the foot orders the drops (0.56 →
0.62, real 0.58–0.59). Short climbs before the finale stay short (0.05–0.06 against 0.09–0.10), and the gap share at a
quarter overshoots (0.05 → 0.17, real 0.11–0.12): **the length was not the main reason drawn riders stay in the block.**
60 % of the riders the draw drops on climbs under a minute still top out in it: they climb at a median 0.94 of the
block's W/kg (those kept 0.99), real outs at 0.80. The win Brier is unchanged (fold A −0.0002, fold B −0.0002, n.s.). Committed on `task-68-selection`
(b938713), not gated (TASK-73 gates the branch once).

### Real bunch lengths (fold A, every 10 s from 60 s in to 300 m from the line; 1,240 races, 710,000 chains of 2+, 3.2 million gaps; `len/len.ts`, `py/len1–3.py`)

A chain: riders ordered on the road, split where the gap to the rider ahead (distance ÷ the follower's 3 s speed) is 2 s
or more, as `analysis/channels.ts` reads groups.

| riders | 2 | 3 | 4–5 | 6–8 | 9+ |
|---|---|---|---|---|---|
| length, s (median; p90) | 0.66 (0.55; 1.40) | 1.13 (1.02; 2.08) | 1.51 (1.34; 2.66) | 1.92 (1.71; 3.22) | 2.16 (1.95; 3.58) |
| length, m | 6.7 | 11.6 | 15.7 | 20.4 | 23.4 |
| gap per place, s, < 20 / 20–30 / 30–38 / 38–45 / 45+ km/h | 0.81 / 0.69 / 0.63 / 0.64 / 0.66 | 0.73 / 0.60 / 0.54 / 0.54 / 0.56 | 0.63 / 0.48 / 0.41 / 0.43 / 0.44 | 0.46 / 0.35 / 0.30 / 0.31 / 0.33 | 0.36 / 0.27 / 0.23 / 0.25 / 0.28 |

- **By place:** the gap behind the head and in front of the last rider are the longest (0.44 / 0.45 s on average), the
  places between tighter (0.25 s; 0.18–0.20 in groups of 9–10), a pair 0.67 s. Bigger groups are tighter per place and
  longer in all.
- **Speed and grade:** in metres the gap grows with speed (a group of 6–8: 2.2 m below 20 km/h, 4.7 m at 45+); in seconds
  it is longest at the lowest speeds. At a given speed the grade adds a little (0.38–0.48 s from the flat to 8 %+ at
  30–38 km/h). On listed climbs 0.51 s per gap against 0.41 off them.
- **The model** (`engine.ts` BUNCH, spacingS): ln(gap, s) = a by place class (a pair, the first gap, the last, the rest) +
  b by place class × ln n + 0.091 ln(v ÷ 9 m/s) + 0.567 ln²(v ÷ 9) + 0.280 × grade (% ÷ 10), fitted on fold A's cell
  means; on fold B it gives the means by size × speed within 0.02 s (pairs below 20 km/h 1.0 against 0.8) and by place
  class and grade within 0.03 s.
- **Membership follows the chain.** A real rider in a chain is still in it (with its head) 30 s later 99 % of the time
  within 0.25 s of the rider ahead, 98 / 97.5 / 94 / 84 % at 0.25–0.5 / 0.5–1 / 1–1.5 / 1.5–2 s on the flat (on listed
  climbs 96.5 / 95 / 92 / 85 / 75 %). Riders strung out up to 2 s behind the one ahead ride as members, so a sim group's
  members are all its riders at the real spacing: what the 2 s chain counts as in the group is what the sim's group is.
  The real spread of the spacing (median 0.21 s, p90 0.84) is left out: the sim lays riders out at the mean of their
  place. On real climbs under a minute riders with 1–2 s to the rider ahead at the foot go out 29 % of the time against 9 %
  within 0.25 s, but they are 3.5 % of the block: about a sixth of the short climbs' outs.

### What was built (on `task-68-selection`, b938713; `code.patch`)

- **`engine.ts`:** `Race.back` (each rider's distance behind their group's head), `layOut` (after every second: the
  group's riders behind its head at `spacingS` × its speed, in its order), `riderPos`, `tailOf`. A rider who can't hold
  the pace leaves from their place (the first of them), not from the head. The draft from the group ahead (`gapAir`) is
  measured to its last rider, as TASK-64 measured it on real streams, and a group catches the one ahead at its last rider
  (MERGE_M), joining on its back. A rider finishes at their own place.
- **`racing.ts`:** crossing times, the climbs' drop points and holding the wheel are at the rider's own place; regroup,
  bridging and the sit-up read the gap to the group ahead's last rider. A live start lays its groups out.
- **`live.ts`:** a live start's group is at its head (was its riders' mean place).
- **`watch.ts`:** draws the engine's places (its own 2 m slots by W′ go).
- Tests: a group's length and order, a drop from its place, equal riders over the line in one strung-out group, the
  watched line. `plan-baseline`'s eight-race guard on the racing order loosened from 0.03 to 0.05 (ρ 0.46 / 0.43, was 0.44 /
  0.49; the folds' order unchanged). `npm test` and `tsc` pass.

### Real against the sim (sel.ts on TASK-68's reading, 6 runs per race, riders shuffled, ZwiftPower bests)

Out = not in the block's 2 s chain at the top, of those in it at the foot (3+ riders, all reaching the top); classes by
the block's median time up the climb.

| fold A / fold B | real | head (b. 1383fd8) | lengths |
|---|---|---|---|
| out, early < 1 / 1–3 / 3+ min | 0.086 / 0.180 / 0.493; 0.087 / 0.188 / 0.421 | 0.052 / 0.175 / 0.455; 0.054 / 0.181 / 0.473 | 0.055 / 0.165 / 0.441; 0.056 / 0.170 / 0.464 |
| out, from halfway | 0.097 / 0.271 / 0.429; 0.103 / 0.257 / 0.466 | 0.050 / 0.213 / 0.399; 0.051 / 0.203 / 0.432 | 0.059 / 0.207 / 0.403; 0.056 / 0.201 / 0.425 |
| out, finale | 0.191 / 0.357 / 0.590; 0.220 / 0.439 / 0.637 | 0.123 / 0.291 / 0.602; 0.100 / 0.318 / 0.600 | **0.179** / 0.323 / 0.627; **0.170** / 0.333 / 0.626 |
| out, all | 0.195; 0.192 | 0.160; 0.159 | 0.164; 0.161 |
| gap share of the final gap at ¼ / ½ (out by 5 s+, median) | 0.11 / 0.28; 0.12 / 0.29 | 0.06 / 0.34; 0.05 / 0.35 | 0.17 / 0.40; 0.18 / 0.42 |
| final gap < 1 / 1–3 / 3+ min, s | 6.0 / 10.5 / 29.5; 5.8 / 10.9 / 27.1 | 5.7 / 13.4 / 38.9; 5.6 / 13.4 / 39.0 | 7.2 / 14.5 / 36.3; 7.1 / 14.9 / 37.2 |
| drops ordered by ability for the climb / by place at the foot (AUC) | 0.731 / 0.592; 0.757 / 0.579 | 0.686 / 0.556; 0.688 / 0.565 | 0.696 / 0.625; 0.691 / 0.622 |
| drawn by the climb's draw but in the block at the top: all / < 1 min | | 0.39 / 0.70; 0.40 / 0.72 | 0.37 / 0.60; 0.37 / 0.62 |
| the block at a < 1 min climb's foot, s long (n) (fold B) | 1.76 (7.5) | 0.19 (7.0) | 2.14 (7.2) |
| a < 1 min out's gap to the first at the foot / ¼ / ½ / ¾ / top, s (fold B) | 1.48 / 1.68 / 2.53 / 4.11 / 5.75 | 0.50 / 0.73 / 1.52 / 3.52 / 5.55 | 1.86 / 2.38 / 3.30 / 5.24 / 7.13 |

The sim's chains against real (`len` on fold A, 2 runs): length by size 0.74 / 1.23 / 1.71 / 2.16 / 2.42 s against 0.67 /
1.13 / 1.51 / 1.91 / 2.13 (the head's 0.14–0.26), per gap 0.46 s at 30–38 km/h against 0.40, 1.0 below 20 km/h against
0.71 (the fit's ln² term at climbing speeds, and the sim's chains taking in a group within 2 s of a tail).

- **The finale's short climbs drop as real now** (fold A 0.18 against 0.19), and the place at the foot orders drops as
  real ones do (it slightly overshoots: drawn riders at the back now start behind). The quarter's gap share overshoots
  because the outs start further back than real ones (1.86 s against 1.48: the sim's blocks at a short climb's foot are
  2.1 s long against 1.8) and the gap opens from there as fast as before.
- **Short climbs before the finale barely move** (0.05 → 0.06; real 0.09–0.10). The drawn riders who stay in the block on
  climbs under a minute (0.60) ride at 0.99 of the block's W/kg (median): their own pace (the pace
  table's cell for a rider alone behind) is the group's or more for a third of them, and they rode off its front or on with
  it, caught again each second. Real outs climb at 0.80 of the block's W/kg at the kept riders' intensity (1.29 against
  1.31 × CP): they are weaker riders, where the sim's drawn are average riders easing (1.2 × CP against the kept riders' 1.3).
- Long climbs: outs a little lower (0.46 → 0.44, real 0.42–0.49), final gaps a little shorter (39 → 37 s, real 27–30).

**Tried and not built** (fold B, the same reading; `ab/out/L2–L4*`):

| | out, < 1 min early / half / finale | 3+ min early | final gap 1–3 / 3+ min | drawn but kept, < 1 min |
|---|---|---|---|---|
| lengths (built) | 0.056 / 0.056 / 0.170 | 0.464 | 14.9 / 37.2 | 0.62 |
| + a dropped rider no faster than the group they left | 0.057 / 0.064 / 0.162 | 0.496 | 15.3 / 41.3 | 0.58 |
| + at most real outs' share of its W/kg (0.77 at 20 s to 0.91 at 10 min) | 0.067 / 0.068 / 0.167 | 0.518 | 18.1 / 50.7 | 0.46 |
| + as hard against their CP as the group's kept riders, no faster | 0.059 / 0.059 / 0.151 | 0.488 | 14.8 / 41.2 | 0.60 |

None reached the real short-climb rates and all moved long climbs away from real (more outs, gaps to 50 s against 27);
the real outs' share is a climb's mean over riders who were never dropped (a block split in two), so it overstates a
dropped rider's loss. Drawing the drops later up the climb (DROP_AT 1–2 with the share) loses short-climb outs; one round
of DROP_SHIFT against the outs (they were calibrated against the draw) moves no cell by more than 0.006. Removed.

### Finale and the block (TASK-49's ys49 on 700 fold A races, 30 runs; the 235 last-km races for the finale)

| | real | head | lengths |
|---|---|---|---|
| last climb, last-km races: out of the foot's block at the top | 0.324 | 0.231 | **0.269** |
| the block 1 km out, last-km races / all races | 3.19 / 3.21 | 3.91 / 4.01 | 4.01 / 4.11 |
| per-rider Brier, in the block 1 km out, last-km / all | | 0.2062 / 0.2062 | 0.2039 / 0.2079 |
| leaving the block foot → top, early / mid / late | 0.151 / 0.172 / 0.183 | 0.113 / 0.127 / 0.124 | 0.110 / 0.130 / **0.155** |
| back in the block foot → top, early / mid / late | 0.124 / 0.046 / 0.028 | 0.132 / 0.060 / 0.036 | 0.151 / 0.074 / 0.046 |
| the last segment to 1 km out, late: leaving / back | 0.173 / 0.041 | 0.107 / 0.063 | 0.117 / 0.073 |
| holders × CP / ÷ the attacker's watts; the attacker × CP (fm, 700 races) | 1.04 / 0.80; 1.31 | 1.10 / 0.82; 1.36 | 1.09 / 0.82; 1.35 |
| W′ at 25 / 50 / 75 % | 0.58 / 0.61 / 0.67 | 0.55 / 0.55 / 0.64 | 0.56 / 0.55 / 0.64 |

- **Selection late in races moves towards real** (late climbs 0.124 → 0.155, real 0.183; the last climb of last-km races
  0.23 → 0.27), and the block 1 km out on last-km races is forecast better per rider (0.2062 → 0.2039).
- **Comebacks rise** (into the block foot → top 0.132 → 0.151 early, real 0.124), and with them the block 1 km out over
  all races (4.01 → 4.11, real 3.21): a group within 2 s of the block's *last* rider is in its chain now, and chasers catch
  at the last rider. Catching at the head instead (tried, `y-hm`) leaves it as it is (4.09): the chain does it, not the
  merge. This is TASK-71's.
- Holders' cost and W′ unchanged.

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ against the branch's head; `s69.py`)

| | fold A | last km / rest (476 / 924) | fold B | last km / rest (512 / 888) |
|---|---|---|---|---|
| lengths | −0.0002 [−0.0009, +0.0006] | +0.0005 / −0.0005 | −0.0002 [−0.0011, +0.0006] | −0.0009 / +0.0002 |

As counted −0.0001 on both. The riders' order: place Spearman from the start +0.006 (last km, both folds), rest +0.000 /
+0.007 \* (A / B), from 90 % and 1.5 km within ±0.003; in the real front group, AUC within ±0.005; the order within it
−0.029 to +0.014 (n.s.). The front group at the line, last-km races: fold A 3.01 → 2.80 from the start (real 2.43), fold
B 3.03 → 2.82 (real 2.19); the other races 4.01 → 3.92 (real 2.67). The base bundle reproduces TASK-69's final runs (28 of
28 races).

### What it means, and next

- **Groups now have their real length, and the finale's short climbs drop as real ones do.** With the selection counted
  once (TASK-69), the front group at the line moves towards real (3.0 → 2.8) at no cost to the forecast.
- **What keeps short climbs short is not the length but who the draw picks.** Real riders out on a short climb are weaker
  riders climbing as hard as the rest; the sim's drawn riders are average ones riding their own pace, which on short climbs
  is the group's. Capping their pace drops more on short climbs only by dropping too much on long ones. The drops by
  ability stay at 0.69–0.70 against 0.73–0.76. That is a question for the draw (whom it picks on the day's riders) and for
  TASK-72's late moves by ability.
- **For TASK-71 (comebacks):** with lengths, riders 2–5 s behind a group's tail are counted back once within 2 s of it,
  and the draft and catching are to the tail. Comebacks into the block foot → top rose 0.132 → 0.151 early (real 0.124),
  0.036 → 0.046 late (real 0.028), and the block 1 km out over all races 4.01 → 4.11 (real 3.21). The chasers' regroup and
  sit-up were tuned with head-to-head gaps; the long-climb final gaps (37 s against 27–30) say dropped riders on long
  climbs ride alone where real ones regroup.
- The spacing is each place's mean; real spacing spreads (p90 0.84 s), and riders strung out 1–2 s at a short climb's foot
  are three times as likely out. A spread drawn per rider would add about a sixth of the short climbs' outs; left for when
  the draw picks real riders.

Scratch (none in git): `t70/`.
- `len/` (`len.ts`, `out/realA|realB|simA-base|simA-L1`), `py/` (`lenload.py`, `len1–4.py`, `memb.py`): the lengths.
- `ab/` (`sel.ts` with the riders' own places, `sum70.py`, `traj.py`, `diag1–3.py`, `trace.ts`, `out/real*|base*|L1*|L2*|L3B|L4B`):
  selection against real. `mk.sh` (mirror with hooks; `DROP_AT`, `DROP_SHIFT` from env for the screens).
- `ys/` (`ys49.ts`, `out/y-base|y-L1|y-hm`), `fm/` (`sim.ts`, `out/fm-base|fm-L1`), `big/` (`A|B-L1`; base links to
  `t69/big/*-final`), `s69.py`, `run.sh`, `chain1–2.sh`, `search.log`: the yardsticks and the harness. `code.patch`.

## TASK-71: comebacks after drops on the new selection (13 Nov): on branch task-68-selection

**Outcome.** Comebacks were measured real against the branch through one piece of code (TASK-57's `cu.ts`, extended: riders'
own places, the gap to the block's last rider every 250 m to 2 km, the chasers' chain on the way, the sit-up draw and the
regroup's flags) on TASK-63's training folds (A to search, B to check; none of the 2,785, the 307 or the third sample). **The
branch brought riders back half again as often as real races do, after tops and on the flat alike** (2–5 s behind the block,
back 1 km on: after a top 0.58 / 0.57 against 0.42 / 0.40; at a 1 km mark 0.50 / 0.50 against 0.38 / 0.38, folds A / B).
Without the regroup the sim's own catching (the draft to the tail, the pace) already gives the real comebacks at 1 km marks,
but the block then falls apart on the flat: the regroup is how moves are caught. Split by why the gap opened, the excess is in
riders who lost the wheel on their legs (2–5 s at 1 km marks: 0.54 back against 0.43 for splits from a move). **Built: riders who
lose the wheel on their legs (couldn't pay the group's pace, or dropped on a climb) don't regroup by themselves**; the regroup
is for riders who let a move go, and the sit-up over a top brings the dropped back, its reach refitted to the gap to the last
rider (10 → 6 s). Comebacks now match real by gap after tops and from 2–5 s at 1 km marks, with real times to catch; the block
1 km out 4.11 → 3.56 (real 3.21; per rider 0.2079 → 0.1994). Riders leave the block on the flat more (0.181 → 0.205, real
0.165), mostly riders who crack following a move. The win Brier: fold A +0.0003, fold B +0.0008 (n.s.). Committed on
`task-68-selection` (f958131), not gated (TASK-73 gates the branch once).

### The comebacks, real against the branch (`cu/cu.ts`, `py/cu71.py`, `py/cuS.py`, `py/curve.py`; every rider's stream; the sim 4 runs per race, riders shuffled, ZwiftPower bests)

Events as TASK-57's: at every listed climb's top and every 1 km mark, the front block (2 s chain) and the next group 2–30 s
behind its last rider; back = the chasers' first rider in the block's chain. Time to catch: from the mark to the first 250 m
step back, if back within 2 km.

| back 500 m / 1 km / 2 km, fold A; fold B | real | head (b. 2373dc1) | built |
|---|---|---|---|
| after a top, 2–5 s | 0.37 / 0.42 / 0.44; 0.36 / 0.40 / 0.45 | 0.46 / 0.58 / 0.58; 0.46 / 0.57 / 0.58 | **0.34 / 0.40 / 0.43; 0.36 / 0.42 / 0.44** |
| after a top, 5–10 s | 0.05 / 0.12 / 0.21; 0.05 / 0.10 / 0.19 | 0.09 / 0.18 / 0.26; 0.09 / 0.17 / 0.24 | **0.05 / 0.10 / 0.19; 0.05 / 0.09 / 0.16** |
| after a top, 10–15 s | 0.006 / 0.021 / 0.070; 0.01 / 0.02 / 0.06 | 0.001 / 0.018 / 0.061; 0.00 / 0.02 / 0.05 | 0.002 / 0.015 / 0.043; 0.00 / 0.01 / 0.03 |
| 1 km mark, 2–5 s | 0.35 / 0.38 / 0.39; 0.35 / 0.38 / 0.40 | 0.46 / 0.50 / 0.51; 0.45 / 0.50 / 0.52 | **0.36 / 0.40 / 0.42; 0.35 / 0.39 / 0.41** |
| 1 km mark, 5–10 s | 0.09 / 0.14 / 0.19; 0.09 / 0.13 / 0.19 | 0.13 / 0.21 / 0.31; 0.12 / 0.21 / 0.30 | 0.10 / 0.16 / 0.24; 0.09 / 0.16 / 0.24 |
| 1 km mark, 10–15 s | 0.012 / 0.032 / 0.064; 0.01 / 0.03 / 0.06 | 0.018 / 0.054 / 0.112; 0.02 / 0.05 / 0.11 | 0.016 / 0.040 / 0.089; 0.01 / 0.04 / 0.08 |
| time to catch, 2–5 s: after a top / at a mark | 58 / 71 s; 62 / 74 s | 58 / 66 s | 60 / 70 s |
| power ÷ CP over 500 m after a top, 2–5 s: front / chasers | 0.84 / 0.85 | 0.81 / 0.90 | 0.80 / 0.84 |
| the chasers' W′ at a top, 2–5 s | 0.20; 0.21 | 0.30 | 0.32 |
| the chasers' chain 1 km on, not back: grown by, after a top / at a mark (2–5 s) | +0.22 / +0.01; +0.10 / +0.05 | +0.50 / +0.22 | +0.26 / +0.17 |

By the rest (fold A, under 15 s behind, back 1 km on; real / head / built):
- **The terrain after a top:** descending 0.24 / 0.28 / 0.18, −2 to −0.5 % 0.25 / 0.31 / 0.20, flat 0.21 / 0.33 / 0.23. The
  head's excess was on every terrain; the built sim is under real on descents pooled over gaps (it has more of its top events at 5–15 s).
- **The sit-up (the sim's draw):** the head 0.39 where the front sits up, 0.27 where it rides on; built 0.25 / 0.17 (real,
  pooled 0.24). At a top, the regroup drove the chasers 28 % of the seconds after a top where the front rode on (built 12 %).
- **The chasers' W′:** real comebacks are flat in W′ (0.20–0.23 at 1 km marks from empty to full); the head's 0.25–0.28, the built
  sim's 0.17–0.22. After tops the sim's chasers are fresher than real ones (0.32 against 0.20): they climbed at their own pace.
- **Group sizes, at 1 km marks:** lone chasers back 0.165 real, 0.169 head, **0.094 built**; chasers of 2–3 0.165 / 0.234 / 0.218;
  of 4+ 0.269 / 0.376 / 0.362. Fronts of 1 caught 0.281 / 0.363 / 0.331, of 7+ 0.104 / 0.122 / 0.056. The size effect is too
  strong in the sim either way (below).
- **Why the gap opened (the sim; the move hook):** on the head, 2–5 s behind at 1 km marks, groups split off by a move came back
  0.43 at 1 km, the others 0.54 (real all 0.38); after tops 0.44 / 0.64. Every drop traced (the built sim, 350 fold A races, 2 runs): on the flat
  6.0 riders per race-run lose the wheel on their legs behind a move's attacker (W′ 0.17; 37 % not back with any of that group
  2 min on), 0.4 on their legs without one, 20.5 let a move go (91 % back in 30 s).
- **Fronts against chasers by power** (1 km marks, < 15 s): real fronts of one team ride 0.95 × CP against their chasers' 0.89–0.91
  (a lone rider ahead of a group 0.97 against 0.90); the sim's 0.88–0.92 against 0.86–0.90. Real lone chasers ride 0.91, the
  sim's 0.85. Fronts of both teams ride as their chasers in both.

### What was built (on `task-68-selection`, f958131; `code.patch`)

- **`engine.ts`:** `Race.legs`: a rider who leaves a group because they couldn't pay its pace (their hold was their legs' capacity)
  or was dropped on a climb (W2's draw) is marked; whoever let a move go or waits is not. Cleared when their group catches one ahead.
- **`racing.ts` paceOf:** a group whose riders are all marked doesn't regroup (REGROUP_5's reach and closing speed). The sit-up's
  chase (a front of both teams sitting up over a top) still brings them back.
- **`options.ts` SIT_UP:** reachS 10 → 6, refitted with the gap read to the last rider (q 0.2–0.4 × reach 6–10 on fold A, checked
  on fold B: the top cells' mean relative error 0.25 / 0.29 head, 0.11 / 0.12 built). REGROUP_5's reach refitted under the change:
  4 s brings back too few over tops (0.38 at 1 km), 6 s too many everywhere (1 km marks 0.43); 5 s stays.
- Tests: the regroup test now holds a rider dropped on their legs out (TASK-24's "rides back up" goes); Race.legs set on a drop on
  the legs, not on letting go, and cleared on catching; the sit-up's reach. `npm test` and `tsc` pass. The committed bundle
  reproduces the built runs (28 of 28 races).

### The other yardsticks (TASK-49's ys49, 700 fold A races, 30 runs; sel.ts, 6 runs per race; fm, 700 races)

| | real | head | built |
|---|---|---|---|
| the block 1 km out, all races / per-rider Brier / AUC | 3.21 | 4.11 / 0.2079 / 0.796 | **3.56 / 0.1994** / 0.788 |
| back in the block foot → top, early / mid / late | 0.124 / 0.046 / 0.028 | 0.151 / 0.074 / 0.046 | **0.130 / 0.058 / 0.034** |
| leaving the block foot → top, early / mid / late | 0.151 / 0.172 / 0.183 | 0.110 / 0.130 / 0.155 | 0.107 / 0.124 / 0.144 |
| on the flat to a % mark, mid: leaving / back | 0.165 / 0.111 | 0.181 / 0.139 | 0.205 / **0.107** |
| the last segment to 1 km out, late: back | 0.041 | 0.073 | 0.055 |
| the block's share at tops, 50–75 / 75–90 / 90 %+ | 0.459 / 0.359 / 0.316 | 0.503 / 0.449 / 0.398 | **0.450 / 0.389 / 0.349** |
| last-km races: the block at the last climb's foot / out of it at the top / 1 km out | 5.99 / 0.324 / 3.19 | 4.59 / 0.269 / 4.01 | 3.91 / 0.234 / 3.47 |
| out at the top, all; fold B | 0.195; 0.192 | 0.164; 0.161 | 0.157; 0.157 |
| out, finale 1–3 min; fold B | 0.357; 0.439 | 0.323; 0.333 | 0.299; 0.314 |
| gap share of the final gap at ¼ / ½ | 0.11 / 0.28 | 0.17 / 0.40 | 0.17 / 0.40 |
| final gap 1–3 / 3+ min, s; fold B | 10.5 / 29.5; 10.9 / 27.1 | 14.5 / 36.3; 14.9 / 37.2 | 14.2 / 35.9; 14.6 / 36.7 |
| outs at a 3+ min top alone (their chain 1 rider); fold B | 0.39; 0.37 | 0.65; 0.66 | 0.67; 0.66 |
| drops by ability (AUC); drawn but kept, < 1 min | 0.731 | 0.696; 0.60 | 0.692; 0.63 |
| holders × CP / ÷ the attacker's watts | 1.04 / 0.80 | 1.09 / 0.82 | 1.10 / 0.82 |
| W′ at 25 / 50 / 75 % | 0.58 / 0.61 / 0.67 | 0.56 / 0.55 / 0.64 | 0.57 / 0.57 / 0.66 |

- **Comebacks and the block move towards real**: into the block on climbs, after tops, on the flat, the block 1 km out and its
  share at tops (the head's block was too big at every top from a quarter on; now within 0.01–0.03 of real), and who is in the
  block 1 km out is forecast better per rider.
- **What moves away:** riders leave the block on the flat more (0.205, real 0.165), and the block shrinks before the finale: on
  last-km races the last climb's foot holds 3.9 riders (head 4.6, real 6.0), so its climb drops a smaller share (0.27 → 0.23,
  real 0.32). These are riders who crack following a move (above): the regroup used to bring them back once the move was over.
- Long climbs are unchanged: the dropped lose 36 s against 27–30 and ride alone (0.67 against 0.39).

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ against the branch's head; `s69.py`)

| | fold A | last km / rest (476 / 924) | fold B | last km / rest (512 / 888) |
|---|---|---|---|---|
| built | +0.0003 [−0.0005, +0.0012] | +0.0005 / +0.0003 | +0.0008 [−0.0000, +0.0016] | +0.0014 / +0.0004 |

As counted +0.0002 / +0.0005. By checkpoint the change is early (fold B 25 % +0.0044; fold A start +0.0013), nothing from 75 % on.
The riders' order: place Spearman from the start −0.010 \* / −0.008 \* on last-km races (A / B), −0.002 / −0.007 \* on the rest;
from 90 % and 1.5 km within ±0.001; in the real front group (AUC) within ±0.004; the order within it n.s. The front group at the
line from the start moves towards real: last-km races 2.80 → 2.51 (real 2.43), 2.82 → 2.54 (2.19); the rest 3.92 → 3.45 (2.67),
3.94 → 3.48 (2.64).

**Tried and not built** (fold A; the rows with + on the built rule before the sit-up's refit; removed):

| | comebacks 1 km on, top / 1 km mark, 2–5 s | flat leaving (mid) | block 1 km out | other |
|---|---|---|---|---|
| real | 0.42 / 0.38 | 0.165 | 3.21 | |
| the regroup's reach refitted alone, 2.5 / 3 / 3.5 s | 0.38 / 0.37 / 0.41; 0.38 / 0.38 / 0.41 | 0.245 / 0.232 / 0.219 | 3.28 / 3.45 / 3.61 | |
| the regroup's reach 0 (the sit-up's chase kept) | 0.36; 0.35 | 0.281 | 2.80 | moves stay away |
| the built rule, not marking riders who crack behind a move's attacker | 0.42; 0.43 | 0.186 | 3.86 | Brier A +0.0005 (rest +0.0008 \*), B +0.0005 (last km +0.0012 \*); line front 3.71 |
| + dropped riders ride together (a group of the dropped only rides at their paces' mean, holding to their legs) | 0.40; 0.41 | 0.207 | 3.85 | alone at a 3+ min top 0.67 → 0.54 (real 0.39), gap 36 → 34 s; outs from halfway 3+ min 0.38 → 0.31 (real 0.43), finale 0.60 → 0.51 (0.59), drawn kept 0.39 → 0.49 |
| + a front defending: riders with only opponents in the group within 15 / 30 s behind ride 4–8 % harder | 0.41; 0.37 | | | 1 km marks 5–15 s at 2 km 0.25 → 0.22 (0.19); a lone front ahead of a group 0.91 → 0.92 × CP (real 0.97) |

The reach alone trades the flat against the comebacks. Dropped riders riding together tow the draw's
too-strong picks back up to the block (TASK-72). The defence moved the pooled cells but not the one it was for.

### What it means, and next

- **Riders who lost the wheel on their legs come back as real ones do only when the race brings them back**: the sim's own
  catching (the draft to the last rider, the pace) and a front sitting up over a top give the real rates by gap. The regroup, fitted
  when groups had no length and drops were rarer, brought them back on top of that.
- **The flat now shows what the regroup hid**: following a move, about six riders a race crack and stay out, where real blocks
  keep about six riders to the last climb's foot (the sim four). The moves' followers, how hard moves are and who follows them,
  are TASK-72's (late moves by ability).
- **For TASK-72:** lone fronts ahead of a group ride 0.91 × CP against a real 0.97 and are caught too often (0.33 against 0.28),
  lone chasers ride 0.85 against 0.91 and come back too rarely (0.09 against 0.17), chasing groups too often (0.36 against 0.27):
  the intensity of a rider near another group is the race's, not the pace table's. The draw's picks (drawn riders kept 0.63 on
  climbs under a minute; dropped riders arrive at tops fresher than real ones, W′ 0.32 against 0.20; on long climbs they lose 36 s
  against 27–30 and ride alone) are the draw's.

Scratch (none in git): `t71/`.
- `cu/` (`cu.ts`, `run.sh`, `scr.sh`, `out/real|base|E1|F1|F2*`, the screens `rg*`, `noRG`, `none`, `su5`, `E1q*`, `E1rg*`, `def*`),
  `py/` (`cu71.py`, `cuS.py`, `curve.py`, `bytype.py`, `mvsplit.py`, `outs.py`, `drawn.py`, `cu-*.txt`, `harness-*.txt`): the comebacks.
- `tr/` (`tr.ts`, `F1.jsonl`): every drop traced. `ab/` (`sel.ts`, `load68.py` with the chain at the top, `sum70.py`, `out/`), `ys/`
  (`ys49.ts`, `ysfin.py`, `out/y-*`), `fm/`, `big/` (`A|B-base` link to `t70/big/*-L1`, `A|B-E1|F1|F2`), `s69.py`, `run.sh`,
  `mk.sh` + `hooks71.py` (mirror with hooks), `chain*.sh`, `search.log`: the yardsticks and the harness.
- `E1.patch`, `D2.patch` (the dropped together), `code.patch` (the commit).

## TASK-72: late moves select by ability (13 Nov): on branch task-68-selection

**Outcome.** Moves off the listed climbs were measured real against the branch through one reading (`fm`: every move from a
launch group of 3+ to 1 km out, every rider of the group 30 s / 2 min on, real streams and sim runs alike) on TASK-63's
training folds (A to fit, B to check; none of the 2,785, the 307 or the third sample). **The branch's moves dropped the wrong
riders and too many of them:** out of the attacker's chain 30 s on 0.183 / 0.200 before / from halfway against a real 0.130 /
0.143, ranked by their place in the group at 0.54 (real 0.72–0.74) and dropping someone in a third of moves (real a quarter).
**Built: a move's own draw picks who can't hold it** (a random-intercept logistic like the climbs', one shock per move, on the
need to hold the attacker's wheel against the rider's best for the move's length, W′, place, bests, phase); everyone else goes
with it, glued, the reaction refitted. Four further steps on the same reading: blocks strung out 2 s at a foot drawn as one,
racing near another group (fitted), the climbs' dropped riders ridden as real outs ride, moves timed as real ones. Outs near
real by phase (0.138 / 0.165 / 0.153 against 0.139 / 0.161 / 0.166), by ability as real (0.61–0.63), by place 0.63 (0.72); the climbs' yardsticks'
error 25.3 → 17.0 (fold B 36.8 → 26.8); moves per tenth of a race now flat as real ones (they were front-loaded); the
forecast: fold A −0.0004 (n.s.), **fold B −0.0016 \***, TASK-71's loss in the riders' order from the start recovered.
Still off: real move outs come back more (2 min on 0.60 out, the sim 0.74), the block is too small at the last climb's foot on
last-km races (4.0 against 6.0) and too big 1 km out (3.70 against 3.21; TASK-71's 3.56). Committed on `task-68-selection`
(4128490), not gated (TASK-73 retunes and gates the branch once).

### Moves off the listed climbs, real against the branch (`fm`, fold A; fold B alike; mates of the attacker excluded)

| | real | head (TASK-71, f958131) | built |
|---|---|---|---|
| moves per race-run (launch group 3+) | 10.57 | 10.02 | 9.73 |
| out 30 s on, before / from halfway | 0.130 / 0.143 | 0.183 / 0.200 | **0.134 / 0.163** |
| the same 2 min on | 0.132 / 0.145 | 0.161 / 0.169 | 0.144 / 0.163 |
| out 30 s on, by phase (all riders): early / late / last 10 % | 0.139 / 0.161 / 0.166 | | **0.138 / 0.165 / 0.153** |
| AUC of the outs: ability for the move's length, early / late | 0.65 / 0.62 | 0.62 / 0.60 | 0.63 / 0.61 |
| AUC of the outs: place in the group (back), early / late | 0.72 / 0.74 | 0.54 / 0.56 | 0.63 / 0.63 |
| moves dropping no one / everyone | 0.769 / 0.073 | 0.663 / 0.090 | 0.704 / 0.057 |
| out at the move's end, still out 2 min on | 0.60 | 0.53 | 0.74 |
| out by the move's length < 15 / 15–30 / 30–60 / 60+ s | 0.043 / 0.106 / 0.173 / 0.301 | | 0.019 / 0.051 / 0.135 / 0.352 |
| holders × CP / ÷ the attacker's watts (median) | 1.04 / 0.76 | 1.07 / 0.80 | 1.06 / 0.80 |
| holders reacting / their lag | 0.85 / 4 s | 0.93 / 3 s | 0.90 / 5 s |
| moves per tenth of the race | 0.92 1.21 1.24 1.15 1.11 1.20 1.14 1.06 0.98 0.57 | 1.44 1.31 1.24 1.18 1.21 1.18 0.91 0.60 0.59 0.35 | **1.15 1.09 0.99 1.03 1.04 1.03 1.00 1.01 0.94 0.46** |
| moves on listed climbs: out 30 s on, before / from halfway | 0.197 / 0.252 | 0.139 / 0.159 | 0.103 / 0.152 |

- **Real moves select by place and ability, not by W′.** Of the real riders of a launch group, those out 30 s on are the back
  of the group (AUC 0.72) and the weaker for the move's length (0.62–0.66); W′ left hardly ranks them (0.50–0.56). Most moves
  drop no one (77 %), 7–8 % everyone; whoever is out stays out (0.12 → 0.13 two minutes on). The branch let a move go by a coin,
  fought for its wheel and cracked followers whose W′ couldn't pay it: by place 0.54, and the excess came back.
- **The draw** (`w2.ts` MOVE_DROP, fitted on fold A's real moves with the sim's own inputs at the launch: the need, holding the
  attacker's speed in their wheel ÷ the rider's best for the move's length; W′ left; the length; phase; place; the 60 s and
  5 min bests against the group's; a teammate of the attacker; launched within 500 m of a listed climb's foot; one normal shock
  per move, τ 6.1). On fold B its linear part ranks the outs at 0.78 and its draws drop 0.150 (real 0.139), none in 75 % of moves
  (77 %), everyone in 7.5 % (7.8 %), by ability 0.657 (0.661) and place 0.682 (0.699). MOVE_SHIFT puts the sim's realised outs at
  real by phase (−0.6 / −1.2 / −1.5, refitted last on the built sim).
- **Where the realised outs still differ from the draw's:** short moves drop too few (< 15 s 0.02 against 0.04; the reaction's lag
  lets them back on), place ranks at 0.63 not 0.72 (the sim's place in a group is its order, not who sits at the back), and none /
  everyone are 0.70 / 0.06.
- **Holders' cost:** glued, at the branch's reaction (LAG_S 6, REACT_S 6) the holders paid 1.19 × CP and 0.89 of the attacker's
  watts (real 1.08 / 0.80 by the same reading); a grid LEAD 0.4 / 0.7 / 1 × LAG_S 6 / 12 × REACT_S 6 / 12 put them at 1.08 / 0.81
  with 12 / 12 (LEAD 0.4 kept), by the move's length within 0.03. Medians in the table: 1.06 / 0.80 against 1.04 / 0.76.

### The climbs (sel.ts, 6 runs per race; `s72.py`, `sum70.py`; fold A, fold B in brackets)

| | real | head | built |
|---|---|---|---|
| out at the top, early < 1 / 1–3 / 3+ min | 0.086 / 0.180 / 0.493 | 0.053 / 0.161 / 0.430 | 0.060 / 0.181 / 0.425 |
| from halfway | 0.097 / 0.271 / 0.429 | 0.054 / 0.199 / 0.379 | 0.079 / 0.209 / 0.372 |
| finale | 0.191 / 0.357 / 0.590 | 0.174 / 0.299 / 0.600 | 0.201 / 0.294 / 0.536 |
| outs against the block's kept riders, log power ÷ CP by quarter, < 1 min | −0.21 / −0.24 / −0.26 / −0.16 | −0.12 / −0.20 / −0.20 / −0.12 | −0.11 / −0.27 / −0.29 / −0.19 |
| the same, 3+ min | −0.01 / −0.03 / −0.07 / −0.10 | −0.04 / −0.05 / −0.06 / −0.07 | −0.01 / −0.05 / −0.06 / −0.09 |
| gap share of the final gap at ¼ / ½ | 0.11 / 0.28 | 0.17 / 0.40 | **0.12 / 0.31** |
| final gap < 1 / 1–3 / 3+ min, s | 6.0 / 10.5 / 29.5 | 6.8 / 14.2 / 35.9 | 7.9 / 15.7 / 35.3 |
| outs at a 3+ min top alone | 0.39 | 0.67 | **0.46** |
| drops by ability (AUC) / place | 0.731 / 0.592 | 0.692 / 0.613 | 0.694 / 0.611 |
| drawn but kept, < 1 min | | 0.63 | 0.36 |
| the error against real (`s72.py`) | | 25.3 (36.8) | **17.0 (26.8)** |
| W′ at the feet: median / p10 / under 0.1 | 0.70 / 0.25 / 4.5 % | 0.72 / 0.31 / 2.7 % | 0.68 / 0.19 / 6.6 % |

- **Real outs on climbs are riders who didn't go as hard, not riders who couldn't.** Within their own block (the 2 s chain at the
  foot) real outs ride below its kept riders' power ÷ CP all the way up, most on short climbs (log ratio −0.22 / −0.115 / −0.054 on
  climbs under a minute / 1–3 min / longer), and they are only a little weaker for the climb's length (−0.055 to −0.073) with as
  much W′ on short climbs. TASK-70's "outs 20 % weaker" compared across groups. Dropped at their own pace the sim's ran 0.95 of
  the block's W/kg and 60 % of those drawn on a short climb topped out in the block (drawn but kept 0.63).
- **Built** (`w2.ts`): a dropped rider rides the block's pace factor (needPace's f) × OUT_EASE e^(−0.21 + 0.09 ln(S ÷ 60)) (at most
  1; S the climb's duration); with only dropped riders of the same block around they hold each other's wheel as their legs allow.
  Where they go (DROP_AT): the draw's uniform to the power 2.66 × (S ÷ 60)^−1 (a median 0.03 of the way up a 30 s climb, 0.16 of a
  minute's, 0.54 of 3 min; TASK-68's power 3 for all). Fitted together on fold A (a −0.15 / −0.21 / −0.27 × b 0.056 / 0.09 / 0.12 ×
  e 0.7 / 1, 2 runs each; the error 16.2 best, 18–28 the rest).
- **Blocks strung out at a foot** (`w2.ts` chainFrom): groups within 2 s behind the group reaching a foot (to its last rider) are
  drawn with it, one shock and one order. Drawn group by group, the sim's blocks of two groups or more (a fifth of its riders at
  a foot) ranked their drops by ability at 0.62–0.66, those of one group 0.68–0.76; the climbs' drop model on real inputs ranks
  at 0.68 / 0.73 / 0.77.
- Long climbs are still too slow for the dropped (35 s against 29.5); the climbs' outs on moves at a foot fell (0.10 / 0.15
  against a real 0.20 / 0.25), the climbs' draw now deciding those riders at the foot.

### Racing near another group (`fm` near cells: |grade| < 2 %, no move under way, 60 s in to 1.5 km out)

Real riders ride harder the nearer the group ahead (alone a minute+ behind it 0.72–0.82 × CP, within 15 s 0.88–0.94) and a front
harder with a group close behind (alone 0.92–0.96 × CP with one within 15 s); the branch rode 0.80–0.88 near a group or far from
one. Built (`racing.ts` NEAR): the pace × e^(ahead[size][gap ahead] + behind[size][gap behind]) by size (1, 2–3, 4+), the gap from
the group's head to the last rider ahead (none, < 5, 5–15, 15–30, 30–60, 60+ s) and from its last rider to the head of the
group behind (none, < 5, 5–15, 15–30, 30+ s), fitted on fold A (`nearfit.py`, two iterations), applied where it was read (grades
under 2 %, off the listed climbs: on a 4 % climb a defending front pulled away from its chasers, and `plan-behaviour`'s "keeps a
group closer on a climb" failed). The cells' weighted mean |log(real ÷ sim)|: head 0.037, **built 0.011 (fold B 0.012)**; the
0–5 s ahead row (the regroup's closing) is not fitted and overshoots for groups of 2+ (0.94–0.96 against 0.86–0.91).

### Comebacks and the block (cu.ts, folds A / B; ys49, 700 fold A races, 30 runs)

| | real | head | marked (W0) | built |
|---|---|---|---|---|
| after a top, 2–5 s: back 500 m / 1 km / 2 km (A) | 0.37 / 0.42 / 0.44 | 0.34 / 0.40 / 0.43 | 0.35 / 0.42 / 0.43 | 0.35 / 0.42 / 0.46 |
| 1 km marks, 2–5 s (A; B) | 0.35 / 0.38 / 0.39; 0.35 / 0.38 / 0.40 | 0.36 / 0.40 / 0.42; 0.35 / 0.39 / 0.41 | 0.29 / 0.33 / 0.36 | **0.33 / 0.37 / 0.40; 0.33 / 0.36 / 0.39** |
| 1 km marks, 5–10 s (A) | 0.09 / 0.14 / 0.19 | 0.10 / 0.16 / 0.24 | 0.07 / 0.13 / 0.21 | 0.09 / 0.16 / 0.23 |
| on the flat to a % mark, mid: leaving / back | 0.165 / 0.111 | 0.205 / 0.107 | 0.158 / 0.061 | 0.151 / 0.079 |
| back in the block foot → top, early | 0.124 | 0.130 | 0.061 | 0.074 |
| behind at a % mark, back by the next: < 5 / 5–15 s | 0.406 / 0.135 | 0.471 / 0.247 | 0.356 / 0.162 | 0.394 / 0.201 |
| the last segment to 1 km out, late: leaving / back | 0.173 / 0.041 | 0.123 / 0.055 | 0.086 / 0.036 | 0.116 / 0.051 |
| the block's share at tops 50–75 / 75–90 / 90 %+ | 0.459 / 0.359 / 0.316 | 0.450 / 0.389 / 0.349 | 0.434 / 0.380 / 0.337 | 0.483 / 0.412 / 0.351 |
| the block 1 km out / per-rider Brier / AUC | 3.21 | 3.56 / 0.1994 / 0.788 | 3.51 / 0.1963 / 0.805 | 3.70 / 0.1997 / 0.800 |
| last-km races: the block at the last climb's foot / out of it at the top / 1 km out | 5.99 / 0.324 / 3.19 | 3.91 / 0.234 / 3.47 | 3.88 / 0.235 / 3.46 | 4.03 / 0.241 / 3.71 |

- **The move's picks regroup.** Marked as dropped on their legs (TASK-71's rule), nobody let a move go any more and its picks
  stayed out (0.85 two minutes on, real 0.60): comebacks at 1 km marks fell to 0.33 (real 0.38), into the block on climbs halved.
  The draw picks who is out 30 s on, real riders who let a move go among them; not marked, they may regroup once it is over
  (`Intent.move`): out 2 min on 0.74, 1 km marks 0.37, and the forecast 0.001–0.002 better on both folds (below). The regroup's
  reach and the sit-up were not refitted: comebacks after tops and from 2–5 s are within the folds' noise of real, from 5–15 s
  the sim brings back too many (0.20 against 0.135 at % marks).
- **Away from real:** the block at tops from halfway is larger (0.48 / 0.41 against 0.46 / 0.36) and 1 km out (3.70 against 3.21;
  TASK-71 3.56), per rider as TASK-71 (0.1997 against 0.1994); the last climb's foot on last-km races still holds 4.0 riders (real
  6.0). Riders leave the block on the flat as real ones (0.151 against 0.165) but come back less (0.079 against 0.111).

### Moves timed as real ones (TASK-54's moveTiming, TASK-59's launch chance, retried; fold A)

| | moves / race-run | per tenth | timing error (Σ sq.) | climbs' error | the block 1 km out | Brier vs C (A / B) |
|---|---|---|---|---|---|---|
| real | 10.57 | 0.92 1.21 1.24 1.15 1.11 1.20 1.14 1.06 0.98 0.57 | | | 3.21 | |
| C (the steps above) | 9.92 | 1.41 1.24 1.19 1.12 1.18 1.18 0.94 0.64 0.63 0.40 | 0.62 | 20.1 | 3.74 | |
| T1: training shares, each part at its own length | 9.78 | 1.16 1.10 1.01 1.03 1.03 1.04 1.00 1.00 0.95 0.46 | **0.21** | 18.5 | 3.72 | +0.0001 / −0.0002 |
| T2: T1 + TASK-59's launch chance (W′, CP against the group), rate × 1.35 | 9.61 | 1.24 1.00 0.89 0.90 0.93 1.09 1.03 1.05 0.98 0.49 | 0.39 | 18.9 | 3.78 | |

`attackPlan` spread each part of a race over 0.3 of it, so the third part (to 90 %, 0.233 long) got too few moves and the first
too many. Built T1 (`racing.ts` PART_LEN, `options.ts` TYPICAL_67's attackWhere 0.286 / 0.345 / 0.268 / 0.101, TASK-54's
training shares; the W′ gate kept): the timing to real, the last segment to 1 km out leaves the block more (0.084 → 0.115, real
0.173), forecast-neutral. TASK-54 lost +0.0011 \* with it on the old following; on this base it doesn't.

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ against TASK-71's head; `s69.py`)

| | fold A | last km / rest (476 / 924) | fold B | last km / rest (512 / 888) |
|---|---|---|---|---|
| marked (W0: steps 1–5 with the picks on their legs) | −0.0000 [−0.0015, +0.0015] | +0.0012 / −0.0007 | −0.0013 [−0.0026, +0.0001] | −0.0022 / −0.0007 |
| C (the picks regroup) | −0.0011 [−0.0025, +0.0002] | −0.0002 / −0.0016 \* | −0.0020 [−0.0033, −0.0007] \* | −0.0026 \* / −0.0017 \* |
| **built** (C + T1, MOVE_SHIFT, OUT_EASE / DROP_AT refitted, NEAR on flats) | −0.0004 [−0.0018, +0.0011] | +0.0010 / −0.0011 | **−0.0016 [−0.0030, −0.0003] \*** | −0.0020 / −0.0014 |

As counted −0.0004 / −0.0015 \*. By checkpoint the gain is early to mid (fold B 25 % −0.0034, 50 % −0.0032; fold A 75 % −0.0017);
fold A's last-km races lose at the start and 25 % (+0.0040 / +0.0043). **The riders' order:** place Spearman from the start, last km
−0.001 / +0.003, the rest +0.013 \* / +0.002 (TASK-71 had lost −0.010 \* / −0.008 \* on last-km races; fold B at 25 % had lost
+0.0044, now −0.0034): recovered. In the real front group (AUC) from the start +0.008 \* on fold A's rest, the rest within ±0.004;
the order within it n.s. The front group at the line: last-km races 2.51 → 2.50 (real 2.43), 2.54 → 2.56 (2.19); the rest 3.45 →
3.39 (2.67), 3.48 → 3.39 (2.64).

### What was built (on `task-68-selection`, 4128490; `t72/code.patch`)

- **`w2.ts`:** MOVE_DROP, MOVE_TAU, MOVE_SHIFT, moveDrop, w2MoveOff (the move's draw); chainFrom (blocks strung out at a foot);
  dropF, OUT_EASE / outEase, DROP_AT / dropShare (the climbs' dropped riders); needPace returns its pace factor.
- **`racing.ts`:** react draws a move's picks off the listed climbs (mvDrop: dropped for the move's length, `move: true`);
  goesWith: with the models everyone else goes (the follow coin, fight and W′ rule only without them or under plan orders);
  glue no longer lifted while a move is under way (attackIn gone); NEAR / nearOf on the pace; a climb's dropped riders at the
  block's pace eased; PART_LEN. REACT_S 6 → 12.
- **`engine.ts`:** `Intent.move` (a move's pick isn't on their legs: Race.legs 0); LAG_S 6 → 12.
- **`options.ts`:** TYPICAL_67's attackWhere.
- Tests unchanged: `plan-moves`' followed count and `plan-behaviour`'s follow and fight tests pass as they are;
  `npm test` and `tsc` pass (five fixture-reading files need the main checkout's ignored replays, linked for the run). The
  committed code is the built bundle (`F2`).

**Tried and not built** (fold A): the picks marked as dropped on their legs (W0, above); T2 (above); OUT_EASE × DROP_AT's other
cells (above); the first DROP_AT form p0 1.5 / 3 × OUT_EASE a −0.1 to −0.3, b 0 / 0.08 on an earlier base (error 26.4 at best,
the branch 25.3); holders following by their capacity instead of glued (1.155 × CP / 0.857, outs 0.219) and the fight letters
(1.074 / 0.806 but outs 0.256 / 0.308).

### What it means, and next

- **Moves now drop who real moves drop, as often, and their timing is real**; who stays out after them doesn't yet match (the
  sim's place is its order in the group; short moves drop too few; the picks stay out 0.74 against 0.60).
- **For TASK-73 (the retune and the gate):** search the move's power and rate (attackPower, attackPerKm: 9.7 moves per race-run
  against 10.6; holders 1.06 × CP against 1.04, W′ at the feet low: 6.6 % under 0.1 against 4.5 %), MOVE_SHIFT with them, the
  regroup's reach (REGROUP_5) and SIT_UP against the 5–15 s comebacks (too many) and the move outs staying out (too many), and
  win temperature. Known gaps: the block at the last climb's foot on last-km races (4.0 against 6.0) and 1 km out (3.70 against
  3.21); long climbs' dropped lose 35 s against 29.5; the climbs' outs on moves at a foot (0.10 / 0.15 against 0.20 / 0.25);
  NEAR's 0–5 s-ahead row.

Scratch (none in git): `t72/`.
- `fm/` (`fm.ts`, `real.ts`, `sim.ts`, `out/real|base|M*|W0|C1|T1|T2|F1|F2*`), `mv/` (`lmv.py`, `cmp.py`, `cal.py`, `gm.py` / `gmf.py`
  (the GLMM), `hold*.py`, `picks.py`, `tim.py`, `near.py`, `nearfit.py`, `nearerr.py`, `near*.json`): moves, holders, near cells.
- `ab/` (`sel.ts`, `s72.py`, `sum70.py`, `wfoot.py`, `out/o2F1_*` the OUT_EASE × DROP_AT grid), `cu/` + `cuk.sh`, `ys/` + `ysk.sh`,
  `big/` (`A|B-base` link to `t71/big/*-F1`; `W0`, `C1`, `T1`, `F2`), `s69.py`, `mk.sh` + `hooks71.py` / `hooks72.py`, `chain.sh`,
  `oegrid2.sh`, `exp/mkT.py` (T1, T2), `search.log`; `wip.patch` (the half-way state), `code.patch` (the commit).

## TASK-73: the selection branch retuned and gated once (13 Nov): landed

**Outcome.** The branch `task-68-selection` (TASK-68 to 72: the measured selection, one selection in the last kilometre,
groups with a length, comebacks, late moves by ability) was retuned on TASK-63's training folds as TASK-65 and TASK-67 were
(fold A to search, fold B to check, common random numbers; none of the 2,785, the 307 or the third sample), then gated once
under TASK-62's revised rule. **The Brier surface is flat**: of 17 one-at-a-time variants on fold A only CP and W′ × 1.065
(−0.0010 \*), the moves at 1.36 × CP (−0.0007 \*) and the regroup's reach at 4 s (−0.0005 \*) read beyond the noise, and on
fold B all three tie (−0.0002, +0.0001, −0.0002). CP and W′ × 1.065 is the one that also moves the yardsticks towards real
(the holders of a move 1.06 → 1.04 × CP, real 1.04; W′ under 0.1 at climbs' feet 6.6 → 6.0 %, real 4.5 %; the climbs' error
17.0 → 14.8); the softer moves and the shorter reach overshoot (holders 1.01 × CP; comebacks from 2–5 s too few). letGo and the
follow rate no longer act (TASK-72: with the models everyone goes with a move, its draw picks who can't hold it). The temperature
was refitted (1.25 / 1.24 / 1.19 → 1.06 / 1.13 / 1.12). **On the 2,785 held races, against sim-w1-default (`t67/gbig/F`,
reproduced exactly with the live places, `t73/gbig/F0`): mean 0.11439 → 0.11435 (−0.00005 [−0.0010, +0.0008]) as shown,
−0.0002 [−0.0012, +0.0006] as counted; no course type worse after Holm.** The riders' order improves on who is in the front
group at the line (AUC +0.003 to +0.009 \* at every checkpoint) and loses on the order within it early (−0.03 \* from the
start to halfway). Under the revised rule it **landed**: merged into sim-w1-default and deployed.

### The retune (training harness, 100 + 70 runs, seed 1; Δ mean Brier as shown against the branch head, 4128490; `search.log`)

The branch head's runs reproduce TASK-72's `F2` exactly on fold A. Noise floor as TASK-65: under ~0.0005 is noise; fold B checks.

| variant | fold A | fold B |
|---|---|---|
| moves 0.07 / 0.09 / 0.10 per km (0.08) | −0.0006 / −0.0001 / +0.0003 | |
| moves at 1.36 / 1.55 × CP (1.45) | −0.0007 \* / −0.0006 | +0.0001 / – |
| MOVE_SHIFT +0.4 / −0.4 on every phase | −0.0001 / +0.0002 | |
| regroup's reach 4 / 6 s (5) | −0.0005 \* / −0.0003 | −0.0002 / – |
| sit-up chance 0.15 / 0.45 (0.3); reach 4 / 8 s (6) | −0.0000 / −0.0001; −0.0001 / −0.0000 | |
| **CP and W′ × 1.0 / 1.065 / 1.10 (1.03)** | −0.0004 / **−0.0010 \*** / −0.0006 | – / **−0.0002** / – |
| vELO's weight × 0.85 / 1.15 | +0.0000 / −0.0000 | |
| c1: × 1.065 + moves 1.36 | −0.0007 \* | −0.0003 |
| c2: × 1.065 + reach 4 | −0.0007 | −0.0001 |
| c3: × 1.065 + moves 1.36 + reach 4 | −0.0009 \* | −0.0002 |
| c4: c3 + 0.087 moves per km (the real count) | −0.0002 | −0.0001 (last km −0.0021 \*, rest +0.0010) |

- **Nothing combines**: c1–c3 are no better than × 1.065 alone on either fold; more moves (c4: 10.6 per race-run, real 10.6)
  give back what the others gained, as in TASK-65 and TASK-67.
- **Picked on the yardsticks among ties** (below): × 1.065 alone. With softer moves on top the holders pay 1.01 × CP (real 1.04)
  and the move's picks stay out more (0.79 two minutes on, real 0.60); with the 4 s reach riders 2–5 s behind at 1 km marks come
  back 0.33 (real 0.38), though from 5–15 s nearer real (0.152 against 0.135).
- **The temperature** (TASK-56's form on TASK-48's 3,200 training races, 300 + 200 runs, `gbig/tr-cp`): k 1.06 / 1.13 / 1.12
  (1 from 75 %); training mean 0.11557 under TASK-67's 1.25 / 1.24 / 1.19, 0.11554 with none, 0.11541 refitted (5-fold CV −0.0001
  against none). The branch's selection made the raw chance sharper; the old scale over-sharpened it.
- The final bundle reproduces the tuned runs exactly (14 of 14 fold B races, every checkpoint).

### The yardsticks against real (TASK-72's suite; fold A, fold B in brackets where it differs; the sim 2–30 runs per race, riders shuffled)

"Head" is the branch before the retune (TASK-72's built), "landed" with CP and W′ × 1.065.

| | real | head | landed |
|---|---|---|---|
| moves per race-run (launch group 3+) | 10.57 (10.78) | 9.73 (9.72) | 9.77 (9.72) |
| out 30 s on, before / from halfway | 0.130 / 0.143 | 0.134 / 0.163 | 0.131 / 0.155 |
| out at the move's end, still out 2 min on | 0.60 | 0.74 | 0.73 |
| outs by place in the group (AUC), early | 0.72 | 0.63 | 0.63 |
| **holders × CP / ÷ the attacker's watts** | **1.043 / 0.76** | 1.059 / 0.80 (1.060 / 0.81) | **1.042 / 0.81 (1.043 / 0.81)** |
| moves on listed climbs: out 30 s on, before / from halfway | 0.197 / 0.252 | 0.103 / 0.152 | 0.100 / 0.156 |
| moves per tenth of the race | 0.92 1.21 1.24 1.15 1.11 1.20 1.14 1.06 0.98 0.57 | 1.15 1.09 0.99 1.03 1.04 1.03 1.00 1.01 0.94 0.46 | 1.15 1.10 1.00 1.03 1.04 1.02 1.00 1.01 0.95 0.46 |
| climbs, out at the top: early < 1 / 1–3 / 3+ min | 0.086 / 0.180 / 0.493 | 0.060 / 0.181 / 0.425 | 0.064 / 0.188 / 0.430 |
| from halfway | 0.097 / 0.271 / 0.429 | 0.079 / 0.209 / 0.372 | 0.077 / 0.215 / 0.385 |
| finale | 0.191 / 0.357 / 0.590 | 0.201 / 0.294 / 0.536 | 0.200 / 0.314 / 0.550 |
| gap share at ¼ / ½; final gap < 1 / 1–3 / 3+ min, s | 0.11 / 0.28; 6.0 / 10.5 / 29.5 | 0.12 / 0.31; 7.9 / 15.7 / 35.3 | 0.12 / 0.32; 7.8 / 15.2 / 34.3 |
| drops by ability / place (AUC); outs at a 3+ min top alone | 0.731 / 0.592; 0.39 | 0.694 / 0.611; 0.46 | 0.695 / 0.614; 0.45 |
| the climbs' error (`s72.py`) | | 17.0 (26.6) | **14.8 (25.8)** |
| **W′ at the feet: median / p10 / under 0.1** | 0.70 / 0.25 / 4.5 % (4.9 %) | 0.68 / 0.19 / 6.6 % (6.8 %) | 0.68 / 0.21 / 6.0 % (6.3 %) |
| after a top, 2–5 s back 500 m / 1 km / 2 km | 0.37 / 0.42 / 0.44 | 0.35 / 0.42 / 0.46 | 0.32 / 0.41 / 0.45 |
| after a top, 5–10 s | 0.05 / 0.12 / 0.21 | 0.05 / 0.10 / 0.18 | 0.05 / 0.11 / 0.18 |
| 1 km marks, 2–5 s / 5–10 s / 10–15 s, back 1 km on | 0.38 / 0.14 / 0.032 | 0.37 / 0.16 / 0.046 | 0.37 / 0.15 / 0.044 |
| on the flat to a % mark, mid: leaving / back | 0.165 / 0.111 | 0.151 / 0.079 | 0.149 / 0.077 |
| into the block foot → top, early: leaving / back | 0.151 / 0.124 | 0.123 / 0.074 | 0.124 / 0.076 |
| the last segment to 1 km out, late: leaving / back | 0.173 / 0.041 | 0.116 / 0.051 | 0.113 / 0.050 |
| behind at a % mark, back by the next: < 5 / 5–15 s | 0.406 / 0.135 | 0.394 / 0.201 | 0.404 / 0.191 |
| the block's share at tops 50–75 / 75–90 / 90 %+ | 0.459 / 0.359 / 0.316 | 0.483 / 0.412 / 0.351 | 0.483 / 0.410 / 0.354 |
| **the block 1 km out** / per-rider Brier / AUC (700 races) | **3.21** | 3.70 / 0.1999 / 0.800 | **3.72** / 0.1993 / 0.804 |
| last-km races: the block at the last climb's foot / out at its top / 1 km out | 5.99 / 0.324 / 3.19 | 4.03 / 0.241 / 3.71 | 4.14 / 0.244 / 3.73 |
| front group at the line (the 2,785, from the start; last km / rest) | 2.20 / 2.79 | sim-w1-default 3.58 / 4.36 | 2.55 / 3.49 |

- **Nearer real:** the holders' cost (TASK-67's gap, now real), W′ at the feet, the finale's and long climbs' outs, the climbs'
  error; against sim-w1-default the front group at the line (3.58 → 2.55 on last-km races, real 2.20).
- **Unchanged, still off:** the block 1 km out (3.72, real 3.21) and at the last climb's foot on last-km races (4.1, real 6.0);
  the move's picks staying out (0.73, real 0.60) together with 5–15 s gaps closing too often (0.19, real 0.135): the regroup's
  reach moves both the same way, so neither is a tuning question; moves on listed climbs drop too few (0.10 / 0.16 against
  0.20 / 0.25); long climbs' dropped lose 34 s (real 29.5).
- Not re-run: TASK-38's plan yardstick and TASK-67's effort table (the CP scale only rescales the riders against their scouted
  numbers; the pace is the table's × CP).

### The deciding gate: the 2,785 held races (300 + 200 runs; against sim-w1-default, `t73/gbig/F0` = `t67/gbig/F`; `gate-held.txt`)

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown (new temperature) | −0.0002 | −0.0003 | +0.0006 | +0.0001 | −0.0003 | −0.0002 | **−0.00005 [−0.0010, +0.0008]** (0.11439 → 0.11435) |
| as counted | −0.0009 | −0.0006 | +0.0004 | +0.0001 | −0.0003 | −0.0002 | −0.0002 [−0.0012, +0.0006] (0.1148 → 0.1145) |

| | n | as shown (one-sided p) | as counted |
|---|---|---|---|
| hilly | 803 | −0.0000 (0.50) | −0.0001 |
| rolling | 737 | −0.0017 [−0.0034, +0.0000] (0.98) | −0.0017 \* |
| flat | 690 | +0.0015 [−0.0006, +0.0036] (0.079) | +0.0012 (0.12) |
| crit | 473 | +0.0004 (0.37) | −0.0000 |
| mountain | 82 | −0.0010 (0.78) | −0.0023 |
| **Holm over the five types** | | **none worse** (flat's 0.079 against 0.01) | none |
| flat / uphill finish | 2,516 / 269 | −0.0001 / +0.0001 | −0.0003 / +0.0002 |
| hilly / flat, hilly / uphill | 596, 207 | −0.0004, +0.0010 | −0.0006, +0.0013 |
| rolling / flat, rolling / uphill | 694, 43 | −0.0015, −0.0051 | −0.0014, −0.0058 |
| crit / flat, crit / uphill | 463, 10 | +0.0002, +0.0095 \* | −0.0002, +0.0082 |
| mountain / flat, mountain / uphill | 73, 9 | −0.0005, −0.0050 \* | −0.0017, −0.0071 \* |

- **The last-km split** (the last listed climb tops out inside the last km; 936 races): +0.0009 [−0.0008, +0.0025] as shown
  (start +0.0029, 25 % +0.0015, 50 % +0.0021, 90 % −0.0004, 1.5 km −0.0009); the rest −0.0005 [−0.0016, +0.0006] (start −0.0018,
  25 % −0.0012). Last-km races lose early and gain late: the selection on the last climb is now the sim's, read once (TASK-69).
- **The riders' order** (from the same runs):

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km |
|---|---|---|---|---|---|---|
| place Spearman | 0.530 → 0.530 | 0.595 → 0.594 | 0.677 → 0.679 | 0.772 → 0.773 | 0.825 → 0.825 | 0.838 → 0.840 \* |
| in the front group at the line (AUC) | 0.804 → 0.810 \* | 0.823 → 0.828 \* | 0.852 → 0.861 \* | 0.899 → 0.902 \* | 0.937 → 0.939 \* | 0.944 → 0.947 \* |
| the order within it (Spearman) | 0.166 → 0.140 \* | 0.254 → 0.217 \* | 0.299 → 0.272 \* | 0.379 → 0.380 | 0.407 → 0.407 | 0.407 → 0.408 |

  The losses within the front are on the rest (start −0.036 \*, 25 % −0.045 \*; last-km races −0.02 n.s.): with fewer riders in the
  sim's front, its order early in the race is drawn among riders the real race kept together.
- **courseBench** (1,081 current-epoch races): −0.0006 [−0.0020, +0.0007] as shown, −0.0009 as counted; flat +0.0026 (one-sided
  p 0.038, not after Holm), hilly −0.0014, rolling −0.0017, crit −0.0021, mountain −0.0016.
- **The 307 bench:** +0.0004 [−0.0018, +0.0024] as shown, +0.0000 as counted; uphill finishes +0.0051 (33, n.s.); no type worse
  after Holm.
- **TASK-52's third sample** (1,200, the start; LR = 0): +0.0006 [−0.0021, +0.0034] as shown, +0.0000 as counted; flat +0.0022,
  mountain +0.0113, rolling −0.0020.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

W/kg on the three ascents; P(in the block 1 km out); expected place (rank). CP is the sim's (× 1.065 now, × 1.03 in sim-w1-default).

| Real | Side | real W/kg | sim-w1-default | landed |
|---|---|---|---|---|
| 1 | home | 5.11 / 5.09 / 7.70 | 4.30 / 4.01 / 4.85; 0.21; 7.29 (9) | 4.35 / 3.96 / 5.01; 0.19; 7.54 (10) |
| 2 | home | 5.07 / 5.27 / 7.02 | 4.38 / 4.21 / 4.96; 0.40; 5.78 (6) | 4.42 / 4.36 / 4.97; 0.35; 6.15 (7) |
| 3 | away | 5.52 / 5.43 / 7.34 | 4.64 / 4.59 / 5.68; 0.66; 4.40 (2) | 4.70 / 4.64 / 5.63; 0.64; 4.46 (3) |
| 4 | away | 5.15 / 5.04 / 6.92 | 4.20 / 4.03 / 4.46; 0.41; 4.59 (4) | 4.28 / 4.22 / 4.55; 0.41; 4.21 (2) |
| 5 | away | 5.35 / 5.09 / 6.08 | 4.46 / 4.38 / 5.15; 0.58; 4.79 (5) | 4.54 / 4.54 / 5.16; 0.62; 4.65 (5) |
| 6 | home | 5.02 / 4.84 / 5.80 | 3.91 / 3.67 / 4.06; 0.19; 7.48 (10) | 4.11 / 3.95 / 4.14; 0.22; 7.30 (9) |
| 7 | home | 4.85 / 4.70 / 5.07 | 3.94 / 3.78 / 4.20; 0.32; 5.86 (7) | 4.11 / 3.98 / 4.30; 0.28; 5.76 (6) |
| 8 | away | 4.99 / 5.02 / 4.66 | 4.46 / 4.33 / 5.02; 0.47; 4.33 (1) | 4.49 / 4.43 / 5.07; 0.42; 4.54 (4) |
| 9 | home | 4.93 / 5.32 / 5.13 | 4.32 / 4.17 / 5.03; 0.39; 5.99 (8) | 4.36 / 4.28 / 5.06; 0.32; 6.37 (8) |
| 10 | away | 4.67 / 3.93 / 3.36 | 4.25 / 4.14 / 4.45; 0.55; 4.51 (3) | 4.40 / 4.43 / 4.57; 0.57; 4.05 (1) |

- The block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): sim-w1-default 8.47 / 6.01 / 5.51 /
  4.02 / 4.21; landed 8.71 / 6.66 / 5.83 / 4.21 / 4.03. Home win 7.0 % → 6.5 % (home won, 30:25).
- The winner is last again (CP 3.03, 7.54): the field rides lap 2 0.1–0.3 W/kg harder, still 15–20 % under real, and the race's
  own intensity on the Leg Snapper (TASK-39) is still what the sim lacks, not the selection.

### What landed

- The branch `task-68-selection` (TASK-68 to 72) merged into sim-w1-default, with `options.ts` W3 at CP and W′ × 1.065 and
  W3_WIN_SCALE 1.06 / 1.13 / 1.12 (a5d3dc2; merge ba8e929). Everything else searched stays (TYPICAL_67's 0.08 per km at 1.45 ×
  CP, MOVE_SHIFT, REGROUP_5, SIT_UP, the vELO weight).
- 364 tests pass (17 skipped); tsc passes. Deployed.

### What it means, and next

- **The measured selection ties the forecast and gets the front right.** Five steps that each brought a part of the race nearer
  real data (TASK-68 to 72), retuned, hold the 2,785's Brier (−0.00005) and improve who is in the front group at the line at
  every checkpoint; the order within that group, early in the race, is what they still cost.
- **The surface is flat; the rest are model questions, not knobs.** Every parameter moved the training Brier by less than the
  noise on fold B. What is still off needs mechanisms:
  1. **The move's picks and the 5–15 s comebacks** (out 2 min on 0.73 against 0.60; back from 5–15 s 0.19 against 0.135): real
     riders who let a move go come back by themselves more, riders 5–15 s behind a group come back less; the regroup treats both
     alike by gap. Fit who regroups on why the gap opened and how big it is (TASK-71's `cu.ts` split by cause).
  2. **The last climb of last-km races** (the block at its foot 4.1 against 6.0, 1 km out 3.7 against 3.2): the sim's block is
     too small before the finale and too big after it; moves on listed climbs drop half the real rate (0.10 / 0.16 against 0.20 /
     0.25). Measure the late moves before the last climb's foot and the climb's own moves.
  3. **The order within the front early** (−0.03 \*): which of the sim's front riders win; the sprint model reads the front at the
     finale's foot (TASK-69) but the early checkpoints draw the front's make-up.
  4. Flat courses (+0.0015 on the 2,785, +0.0026 on courseBench, both n.s.) and the Leg Snapper's intensity (TASK-39).

Scratch (none in git): `t73/`.
- `mk.sh` (the tune mirror on `wt`: MOVE_SHIFT, DROP_SHIFT, LAG_S, REACT_S from env, t72's hooks; bundles `yard-Z.mjs` and t72's
  yardsticks `-Z`), `opts73.py`, `run.sh`, `sweep.sh`, `r1.txt`, `r2*.txt`, `r3.txt`, `s73.py`, `sc.sh`, `big/`, `search.log`: the
  retune. `ych.sh`, `yk.sh` (t72's suite: outputs `t72/*/out/T73*`): the yardsticks.
- `runbig.sh`, `gate0.sh`, `gate.sh`, `g73.py` (the revised rule: Holm, the last-km split, the riders' order), `gbig/` (`F0`, `G`,
  `b307-*`, `c3-*`, `tr-cp`), `gate-held.txt`, `gate-cb.txt`, `gate-307.txt`, `gate-c3.txt`, `yard-base.mjs` (sim-w1-default with
  the live-places harness), `yard-final.mjs`, `rep14.txt`: the temperature and the gate. `inno/`: Innsbruckring.

## Generations bench, W0 to X5 (13 Nov)

**Outcome.** Every sim generation was run again as its own code at its own commit (a worktree each, nothing on today's
engine), through today's harness and TASK-73's gate runs: the same races, 300 + 200 runs, seed 1, riders shuffled,
ZwiftPower bests, the start for the riders who start, the same scorer (`g73.py`'s truth, checkpoints and riders' order).
All fifteen builds are faithful; none had to run as a preset on today's engine. **On the 2,785 held races the mean Brier
as shown falls from 0.1477 (W0) to 0.1143 (X5 today), and most of that is W1 (−0.0124 \*) and W2 (−0.0149 \*).** From
W2 on, the steps are small: **X1 to X3 each lost a little, and together they are worse than W2** (+0.0018 [+0.0005,
+0.0032] \*); X4 won it back and more (−0.0030 \*); X5 since 10 Nov is −0.0050 against X4, in steps of 0.0000–0.0015, of
which TASK-57 (−0.0015 \*) and TASK-64/65 (−0.0010 \*) are the only ones beyond the noise on their own. TASK-67 (X5g) and
TASK-68–73 (X5h, today) tie on the mean. The order of the generations holds on courseBench and the third sample; on the
307 bench W2 to X5 are all within the noise of each other and X5e (TASK-57's build) has its lowest score.

### The builds

| Name | Commit | What it adds | Run as |
|---|---|---|---|
| W0 | 0987031 (4 Nov) | the typical sim, a flat 0.06 race spread | `OPTS={"raceSpread":0.06}`, as doc-3 ran W0 (a5933d9: "setSimOptions({}) with a 0.06 spread rides W0") |
| W1 | 0987031 | the fitted pace table and form spread (a5933d9) | default |
| W2 | 4ffac44 (4 Nov) | the HUD's drop and sprint models, the vELO blend | default |
| X1 | 17cf775 (4 Nov) | R1, its own vELO weight | default |
| X2 | e61fc52 (4 Nov) | R2 and regroup (TASK-24, 25) | default |
| X3 | aba78aa (4 Nov) | CP and W′ × 1.065 (TASK-26) | default |
| X4 | 7006566 (6 Nov) | no side chase, regroup within 5 s (TASK-34) | default |
| X5a | d6b2829 (9 Nov) | TASK-37: the pace calibrated, drops by required power (and c1853cf, ZP bests in simOfRace) | default |
| X5b | b256eff (10 Nov) | TASK-42 (0de141a) and T1 (TASK-46) | default |
| X5c | 1651356 (10 Nov) | TASK-45 (c952e71), TASK-47 (e519cca), TASK-48's temperature | default |
| X5d | cc414d1 (10 Nov) | TASK-49: moves as real ones go | default |
| X5e | 584f729 (11 Nov) | TASK-50 (af61404), TASK-55 (2e2b1a8), TASK-57 | default |
| X5f | d0acb1e (11 Nov) | TASK-64 (bce6bb7) and TASK-65/56 | default |
| X5g | fe26c39 (12 Nov) | TASK-67 | reused: `t73/gbig/F0` |
| X5h | ba8e929 (13 Nov) | TASK-68 to 73 (today's build) | reused: `t73/gbig/G` |

W0 and W1 run on 0987031 rather than a5933d9 (W1's landing): it is the build doc-3 first benched them on, with the bench's
rule that Zwift's estimates and weight are dated the day before the race; between the two only the planner, the effort
battery (off) and Ladder Buddy's move model changed. X1 is 17cf775 (R1 with its own vELO weight, as the X1 preset has it).

### What was ported (harness only; `gen/setup.sh`, each build's `gen/<name>/port.diff`)

- **All but X5h:** `scripts/sim-yardstick.ts` as of today (live places and fronts from 1383fd8, every stream's seconds for
  the checkpoints, `raw` beside `pWin`). Its import of `../../zwiftLadderBuddy/src/fit/lost-rule.js` is today's file.
- **W0 to X4** (before c1853cf): `scripts/shuffle-riders.ts` and `scripts/zp-histories.ts` copied; in `live.ts`, `simOfRace`
  takes the ZwiftPower races and hands them to `withBests` (c1853cf's three lines; `withBests` already took them).
- **W0 to X5d** (before 2e2b1a8): `gunStart` added to `live.ts` verbatim (and `startRace` imported): the start checkpoint
  races only the riders who start.
- **W0 to X5b** (before 1651356): no temperature, so the shown chance is the counted one (a pass-through `winChance` in the
  yardstick); `shareOf` copied from 1651356 into the yardstick (only the output's `share` reads it).
- No sim file was touched. The builds' own `w2-models.json`, pace tables, vELO weights and course data are as committed.
- **Reuse, shown to be identical:** the fe26c39 and ba8e929 bundles built this way equal TASK-73's `yard-base.mjs` and
  `yard-final.mjs` byte for byte but for one path comment, and 56 held races each, run again, reproduce every field of
  `F0` and `G` (all but the timing). Same runner settings and race lists, so `F0`, `G`, `b307-F0/G` and `c3-F0/G` stand in.
- 8 slices instead of 14 (the runs are seeded per race, so slicing changes nothing). Every run: 0 errors, every race scored.

### The 2,785 held races (mean Brier as shown; paired race bootstrap, 4,000 draws)

| | mean | counted | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | Δ previous | Δ X5h |
|---|---|---|---|---|---|---|---|---|---|---|
| W0 | 0.1477 | 0.1477 | 0.1830 | 0.1772 | 0.1612 | 0.1318 | 0.1192 | 0.1141 | | +0.0334 \* |
| W1 | 0.1354 | 0.1354 | 0.1726 | 0.1624 | 0.1406 | 0.1172 | 0.1113 | 0.1080 | −0.0124 [−0.0142, −0.0106] \* | +0.0210 \* |
| W2 | 0.1205 | 0.1205 | 0.1697 | 0.1524 | 0.1280 | 0.1017 | 0.0870 | 0.0841 | −0.0149 [−0.0185, −0.0113] \* | +0.0062 \* |
| X1 | 0.1216 | 0.1216 | 0.1668 | 0.1543 | 0.1315 | 0.1043 | 0.0881 | 0.0843 | +0.0011 [−0.0001, +0.0022] | +0.0072 \* |
| X2 | 0.1221 | 0.1221 | 0.1648 | 0.1538 | 0.1329 | 0.1079 | 0.0878 | 0.0855 | +0.0005 [−0.0005, +0.0016] | +0.0078 \* |
| X3 | 0.1223 | 0.1223 | 0.1653 | 0.1542 | 0.1328 | 0.1080 | 0.0879 | 0.0858 | +0.0002 [−0.0002, +0.0006] | +0.0080 \* |
| X4 | 0.1193 | 0.1193 | 0.1660 | 0.1511 | 0.1273 | 0.1012 | 0.0861 | 0.0842 | −0.0030 [−0.0039, −0.0022] \* | +0.0050 \* |
| X5a | 0.1183 | 0.1183 | 0.1631 | 0.1491 | 0.1271 | 0.1000 | 0.0865 | 0.0841 | −0.0010 [−0.0026, +0.0006] | +0.0040 \* |
| X5b | 0.1179 | 0.1179 | 0.1632 | 0.1479 | 0.1262 | 0.0999 | 0.0860 | 0.0839 | −0.0005 [−0.0013, +0.0003] | +0.0035 \* |
| X5c | 0.1174 | 0.1175 | 0.1616 | 0.1466 | 0.1257 | 0.1001 | 0.0863 | 0.0841 | −0.0005 [−0.0010, +0.0001] | +0.0031 \* |
| X5d | 0.1174 | 0.1173 | 0.1608 | 0.1474 | 0.1261 | 0.0995 | 0.0863 | 0.0840 | −0.0001 [−0.0007, +0.0006] | +0.0030 \* |
| X5e | 0.1158 | 0.1158 | 0.1606 | 0.1466 | 0.1247 | 0.0979 | 0.0841 | 0.0813 | −0.0015 [−0.0029, −0.0002] \* | +0.0015 \* |
| X5f | 0.1148 | 0.1151 | 0.1595 | 0.1440 | 0.1227 | 0.0975 | 0.0837 | 0.0816 | −0.0010 [−0.0018, −0.0003] \* | +0.0005 [−0.0005, +0.0015] |
| X5g | 0.1144 | 0.1148 | 0.1583 | 0.1439 | 0.1222 | 0.0973 | 0.0836 | 0.0810 | −0.0004 [−0.0012, +0.0003] | +0.0000 [−0.0008, +0.0010] |
| X5h | 0.1143 | 0.1145 | 0.1581 | 0.1436 | 0.1228 | 0.0974 | 0.0834 | 0.0808 | −0.0000 [−0.0010, +0.0008] | |

- **By checkpoint:** W1 gains everywhere, most at 50 % (−0.0205 \*); W2 most late (90 % and 1.5 km −0.024 \*). X1 gains
  at the start (−0.0029 \*) and loses from 50 % to 90 % (+0.0035 \* at 50 %); X2 gains at the start (−0.0020 \*), loses at
  75 % (+0.0036 \*); X3 moves nothing; X4 gains from 25 % on (−0.0068 \* at 75 %), loses a little at the start (+0.0007 \*).
  X5a's gain is the start (−0.0029 \*), X5c's the start and 25 % (−0.0016 \*, −0.0014 \*), X5e's the last two (−0.0022 \*,
  −0.0027 \*), X5f's 25–50 % (−0.0026 \*, −0.0020 \*).
- **By course type** (hilly 803, rolling 737, flat 690, crit 473, mountain 82):

| | hilly | rolling | flat | crit | mountain | last km (936) | rest (1,849) |
|---|---|---|---|---|---|---|---|
| W0 | 0.1319 | 0.1496 | 0.1707 | 0.1501 | 0.0798 | 0.1545 | 0.1443 |
| W1 | 0.1242 | 0.1351 | 0.1534 | 0.1382 | 0.0792 | 0.1422 | 0.1319 |
| W2 | 0.1116 | 0.1213 | 0.1292 | 0.1292 | 0.0758 | 0.1238 | 0.1188 |
| X1 | 0.1119 | 0.1234 | 0.1322 | 0.1278 | 0.0745 | 0.1249 | 0.1199 |
| X2 | 0.1139 | 0.1233 | 0.1306 | 0.1298 | 0.0758 | 0.1252 | 0.1206 |
| X3 | 0.1140 | 0.1236 | 0.1306 | 0.1302 | 0.0777 | 0.1255 | 0.1207 |
| X4 | 0.1097 | 0.1211 | 0.1279 | 0.1278 | 0.0757 | 0.1221 | 0.1179 |
| X5a | 0.1097 | 0.1185 | 0.1255 | 0.1302 | 0.0725 | 0.1225 | 0.1162 |
| X5b | 0.1082 | 0.1183 | 0.1255 | 0.1313 | 0.0669 | 0.1209 | 0.1163 |
| X5c | 0.1075 | 0.1182 | 0.1250 | 0.1308 | 0.0656 | 0.1202 | 0.1160 |
| X5d | 0.1080 | 0.1184 | 0.1258 | 0.1282 | 0.0660 | 0.1203 | 0.1158 |
| X5e | 0.1073 | 0.1169 | 0.1241 | 0.1249 | 0.0673 | 0.1179 | 0.1148 |
| X5f | 0.1062 | 0.1160 | 0.1212 | 0.1269 | 0.0655 | 0.1166 | 0.1139 |
| X5g | 0.1059 | 0.1162 | 0.1213 | 0.1243 | 0.0655 | 0.1161 | 0.1135 |
| X5h | 0.1059 | 0.1145 | 0.1228 | 0.1248 | 0.0645 | 0.1170 | 0.1130 |

  Crits are the slow type: W2's 0.1292 is first beaten for good by X5e (0.1249); X5a and X5b were worse on crits than X4
  (TASK-41's crit cost of TASK-37). Flat is X5f/X5g's best (0.1212), today 0.1228. On last-km races X5g (0.1161) and X5f
  are a little ahead of today (X5h − X5g +0.0009 [−0.0008, +0.0025]); on the rest today is the best (0.1130).
- **The riders' order** (means over races; Δ previous significant where marked in `score-held.txt`):

| | in-front AUC start / 50 % / 1.5 km | place Spearman start / 50 % / 1.5 km | order within the front start / 50 % / 1.5 km |
|---|---|---|---|
| W0 | 0.767 / 0.810 / 0.925 | 0.418 / 0.537 / 0.760 | −0.016 / −0.001 / 0.120 |
| W1 | 0.772 / 0.832 / 0.929 | 0.436 / 0.590 / 0.770 | 0.007 / 0.079 / 0.131 |
| W2 | 0.778 / 0.845 / 0.944 | 0.448 / 0.640 / 0.831 | 0.033 / 0.204 / 0.399 |
| X1 | 0.795 / 0.847 / 0.942 | 0.487 / 0.638 / 0.831 | 0.059 / 0.168 / 0.406 |
| X2 | 0.793 / 0.838 / 0.938 | 0.490 / 0.635 / 0.825 | 0.095 / 0.235 / 0.401 |
| X3 | 0.792 / 0.835 / 0.937 | 0.487 / 0.632 / 0.824 | 0.088 / 0.240 / 0.399 |
| X4 | 0.795 / 0.852 / 0.944 | 0.490 / 0.653 / 0.829 | 0.080 / 0.216 / 0.395 |
| X5a | 0.798 / 0.858 / 0.946 | 0.497 / 0.660 / 0.831 | 0.091 / 0.233 / 0.394 |
| X5b | 0.799 / 0.857 / 0.946 | 0.498 / 0.664 / 0.831 | 0.090 / 0.250 / 0.400 |
| X5c | 0.802 / 0.858 / 0.947 | 0.507 / 0.668 / 0.832 | 0.109 / 0.252 / 0.401 |
| X5d | 0.803 / 0.858 / 0.946 | 0.513 / 0.668 / 0.833 | 0.136 / 0.250 / 0.401 |
| X5e | 0.804 / 0.859 / 0.948 | 0.515 / 0.671 / 0.839 | 0.134 / 0.266 / 0.405 |
| X5f | 0.807 / 0.855 / 0.947 | 0.526 / 0.677 / 0.838 | 0.151 / 0.292 / 0.404 |
| X5g | 0.804 / 0.852 / 0.944 | 0.530 / 0.677 / 0.838 | 0.166 / 0.299 / 0.407 |
| X5h | 0.810 / 0.861 / 0.947 | 0.530 / 0.679 / 0.840 | 0.140 / 0.272 / 0.408 |

  The order improves almost monotonically. X2 and X3 are the exceptions on who is in the front (AUC at 50 % −0.009 \*,
  −0.003 \*), as on the Brier; X5f and X5g lost a little of the front at 50 % (−0.004 \*, −0.003 \*) that X5h regained (+0.009 \*);
  the order within the front early peaked at X5g (0.166 at the start) and X5h gave 0.026 \* of it back.

### The other benches (mean Brier as shown; Δ previous / Δ X5h with 95 % CI)

| | courseBench (1,081) | Δ previous | 307 bench | Δ previous | third sample (1,200, start) | Δ previous |
|---|---|---|---|---|---|---|
| W0 | 0.1460 | | 0.1613 | | 0.1923 | |
| W1 | 0.1342 | −0.0118 \* | 0.1460 | −0.0153 \* | 0.1780 | −0.0143 \* |
| W2 | 0.1177 | −0.0165 \* | 0.1236 | −0.0224 \* | 0.1701 | −0.0079 \* |
| X1 | 0.1177 | +0.0000 | 0.1225 | −0.0011 | 0.1686 | −0.0015 |
| X2 | 0.1179 | +0.0002 | 0.1228 | +0.0003 | 0.1674 | −0.0012 |
| X3 | 0.1185 | +0.0006 [+0.0001, +0.0011] \* | 0.1226 | −0.0002 | 0.1691 | +0.0017 [+0.0008, +0.0026] \* |
| X4 | 0.1162 | −0.0023 \* | 0.1204 | −0.0022 [−0.0043, −0.0000] \* | 0.1682 | −0.0008 |
| X5a | 0.1166 | +0.0004 | 0.1215 | +0.0012 | 0.1632 | −0.0051 [−0.0090, −0.0010] \* |
| X5b | 0.1154 | −0.0012 | 0.1214 | −0.0001 | 0.1630 | −0.0002 |
| X5c | 0.1149 | −0.0005 | 0.1212 | −0.0002 | 0.1624 | −0.0006 |
| X5d | 0.1150 | +0.0000 | 0.1205 | −0.0007 | 0.1623 | −0.0001 |
| X5e | 0.1130 | −0.0020 | 0.1177 | −0.0027 | 0.1622 | −0.0000 |
| X5f | 0.1117 | −0.0013 [−0.0023, −0.0003] \* | 0.1180 | +0.0003 | 0.1607 | −0.0016 |
| X5g | 0.1112 | −0.0005 | 0.1189 | +0.0009 | 0.1600 | −0.0006 |
| X5h | 0.1106 | −0.0006 | 0.1193 | +0.0004 | 0.1607 | +0.0006 |

- Against X5h: courseBench W0 +0.0354 \*, W2 +0.0071 \*, X4 +0.0056 \*, X5d +0.0043 \*, X5e +0.0024 \*, X5f +0.0011 (n.s.);
  307: everything from W2 on is within the noise of today (W2 +0.0043 [−0.0013, +0.0101]; X5e −0.0015 [−0.0041, +0.0013]);
  third sample: W2 +0.0094 \*, X4 +0.0076 \*, X5a +0.0025 (n.s.), X5f +0.0000.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the yardstick as above on this one race, 400 + 200 runs, with the vELO runs)

Home won 30:25. Home win at the start (25 % … 1.5 km); place Spearman with the real order; the real winner's rank.

| | W0 | W1 | W2 | X1 | X2 | X3 | X4 | X5a | X5b | X5c | X5d | X5e | X5f | X5g | X5h |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| home win, start | 0.007 | 0.043 | 0.048 | 0.058 | 0.058 | 0.058 | 0.062 | 0.138 | 0.115 | 0.110 | 0.083 | 0.079 | 0.084 | 0.077 | 0.072 |
| 1.5 km | 0.01 | 0.03 | 0.12 | 0.12 | 0.14 | 0.11 | 0.10 | 0.14 | 0.13 | 0.15 | 0.17 | 0.20 | 0.18 | 0.23 | 0.17 |
| place ρ | −0.31 | −0.38 | −0.31 | −0.38 | −0.37 | −0.37 | −0.37 | −0.39 | −0.43 | −0.43 | −0.43 | −0.43 | −0.37 | −0.19 | −0.32 |
| winner's rank | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 9 | 9 | 10 |

No generation reads this race: every one has the winner last or next to last and the home side under 14 % at the start.
The miss is older than any of the models since (doc-1's baseline race already had it): the race's intensity, not the sim.

### What it means

- **The big steps were the first two:** riders from their race history (W1) and the HUD's drop and sprint models (W2) are
  0.027 of the 0.033 the sim has gained on the 2,785; everything since W2 is 0.006, of which 0.005 came after 6 Nov.
- **X1 to X3 were a detour on the win chance.** R1, R2 with regroup and CP × 1.065 were landed for realism (real moves
  ridden again, attack costs) at about level on the bench of the day (X2: 0.1227 against 0.1228, options.ts); on the 2,785
  only X1's and X2's starts gained, and the three together cost +0.0018 \* against W2 (X3's own step is also worse on
  courseBench, +0.0006 \*, and the third sample, +0.0017 \*). X4 is what took the line below W2.
  The 307 bench, the gate of those days, can't tell W2 from today (+0.0043, n.s.): it was too small to see any of them.
- **Since TASK-57 the mean has been flat:** X5e → X5h is −0.0015 on the 2,785 (TASK-64/65 −0.0010 \*, then two ties), with
  the gains moving to the riders' order (in-front AUC) and between types (today better on rolling, a little worse than X5g on flat and last-km races).
- Nothing here was fitted or tuned; it is the record against which TASK-76 will gate TASK-74 and 75.

Scratch (none in git): `gen/`. `setup.sh` (worktree per commit, the ports, the bundle; `<name>/port.diff`, `<name>/yard.mjs`),
`runbig.sh`, `chain.sh`, `chain.log`, `gbig/` (`H-*`, `b307-*`, `c3-*` for W0 to X5f; X5g and X5h are `t73/gbig/F0`, `G`),
`gscore.py` (`score-held.txt`, `score-cur.txt`, `score-b307.txt`, `score-c3.txt`), `pair.py`, `inno.sh`, `innoscore.py`, `inno/`.
The worktrees are removed.

## TASK-74: who comes back, by why the gap opened and how big it is (13 Nov): on branch task-74-comebacks

**Outcome.** Every gap between two groups was read real against the sim through one piece of code (`cb.ts`, TASK-71's `cu.ts`
extended: at every 1 km mark and listed top, every pair of consecutive 2 s chains 2–30 s apart, and for each chaser why they are
apart, traced back to the 250 m where they last rode in one chain with the group ahead) on TASK-63's training folds (A to fit, B to
check; none of the 2,785, the 307 or the third sample). **Real riders come back by how far they are behind, little by why, and as
often minutes after the gap opened as just after it:** 2–5 s behind, back 1 km on 0.44 / 0.46 / 0.40 / 0.35 when the gap opened on a
climb / in a move / easing / on their legs on the flat, 0.43 / 0.42 / 0.41 when it opened under a minute / 1–3 / 3+ min before; 5–15
s 0.13 / 0.12 / 0.12 / 0.09. The head's regroup within 5 s brought back gaps 3+ min old 0.74 of the time (real 0.41): the sim's paces
close an opened gap at a steady rate, and the reach snapped the closing groups in. **Built: the regroup decides by why and how far**
(`racing.ts` regroupOf, `options.ts` REGROUP_74): a group entering a gap band (≤ 5 s, 5–15 s) decides once whether to ride up, the
first time by why its riders are apart, later as "again"; one that doesn't holds the gap. Refitted with SIT_UP (q 0.3 → 0.5, reach 6
→ 8 s). Comebacks no longer grow with the gap's age (2–5 s: 0.38 / 0.47 / 0.64 against the head's 0.40 / 0.52 / 0.74), behind the
block they match real at 500 m to 2 km on both folds, 5–15 s gaps at % marks come back 0.174 (head 0.199, real 0.138), the block 1
km out 3.72 → 3.34 (real 3.21; per rider 0.1993 → 0.1954) and its share at tops to real. **The move's picks still stay out (0.76, real
0.61): not the regroup's doing** — by their gap at the move's end they come back as real ones do, but they end it twice as far back
(median 9.9 s, real 5.1 s), riding 0.85 × CP through it where real picks ride 1.02. Letting them ride as hard (tried) kept them in
the chain: the move's outs fell to 0.10–0.13 (real 0.14–0.16); removed. The forecast: fold A +0.0007 [−0.0001, +0.0016], fold B
+0.0001 (n.s.). Committed on `task-74-comebacks`, not gated (TASK-76 retunes and gates TASK-74 and 75 together).

### Real comebacks by why and how far (`cb.ts`, `py/tab1.py`, `py/cov.py`; 1,235 / 1,238 races with every rider's stream; back 1 km on with any rider of the group ahead)

Why, read the same way on real streams and sim runs: the 250 m where the chaser last shared a chain with the group ahead on a listed
climb (**climb**); else in a move launched from their chain with them in its launch group (real: the analysis's attacks and
counters; sim: the engine's launches; **move**); else **legs** (W′ under 0.25 at the split, or riding at least as hard as their chain
over it) or **eased** (W′ left, riding easier: W′ at the split median 0.24 against 0.67, power ÷ CP 0.07 under the chain's).

| back 500 m / 1 km / 2 km (n), 1 km marks | 2–5 s, fold A | 2–5 s, fold B | 5–15 s, fold A | 5–15 s, fold B | 15–30 s, A; B (1 km) |
|---|---|---|---|---|---|
| climb | 0.42 / 0.44 / 0.47 (2,097) | 0.42 / 0.45 / 0.47 (2,089) | 0.07 / 0.13 / 0.20 (4,276) | 0.08 / 0.13 / 0.20 (4,114) | 0.010; 0.015 |
| move | 0.40 / 0.46 / 0.48 (2,004) | 0.41 / 0.44 / 0.48 (1,927) | 0.07 / 0.12 / 0.18 (2,668) | 0.08 / 0.13 / 0.20 (2,519) | 0.015; 0.013 |
| eased | 0.38 / 0.40 / 0.44 (1,102) | 0.37 / 0.39 / 0.39 (1,109) | 0.08 / 0.12 / 0.17 (1,498) | 0.08 / 0.12 / 0.17 (1,477) | 0.011; 0.014 |
| legs | 0.35 / 0.35 / 0.37 (940) | 0.32 / 0.35 / 0.37 (996) | 0.06 / 0.09 / 0.11 (879) | 0.05 / 0.09 / 0.13 (951) | 0.006; 0.009 |
| after a top (all whys; climb 87–88 % / 70–71 %) | 0.40 / 0.45 / 0.49 (1,643) | 0.39 / 0.46 / 0.51 (1,772) | 0.05 / 0.10 / 0.19 (1,942) | 0.05 / 0.10 / 0.17 (2,010) | |

Per race: 1.7 / 1.7 / 0.9 / 0.8 gaps of 2–5 s, 3.6 / 2.2 / 1.3 / 0.7 of 5–15 s by climb / move / eased / legs (fold A).

- **The age of the gap does nothing** (back 1 km on, 2–5 s: under a minute / 1–3 / 3+ min 0.43 / 0.42 / 0.41; 5–15 s 0.11 / 0.11 /
  0.13), and the comebacks are early: of the riders 2–5 s back, 0.39 are in 500 m on, 0.47 2 km on; of those not back at 2 km, 31 %
  are still within 5 s, 36 % 5–15 s.
- **The rest, one logistic fit per fold** (15,640 / 15,393 events of 2–15 s; coefficient per unit, fold A; fold B): the gap (ln) −1.78;
  −1.80; easing or legs on the flat −0.27; −0.25 (climb +0.06; +0.10, n.s.); the group ahead's size (ln) −0.65; −0.51, the chasers'
  (ln) +0.28; +0.33; the race share −0.53; −0.67; the chasers' CP/kg against the front's (ratio − 1) +3.3; +3.1; the chasers' W′ less
  the front's −0.70; −0.67 (the chasers' own −0.24; −0.17); a teammate of the chasers' first rider in the group ahead +0.87; +0.78, an
  opponent +0.51; +0.39 (a teammate further up the road +0.05; +0.03, n.s.); behind a chasing group rather than the block +0.14; +0.21;
  the grade over the next 500 m n.s. By bins (fold A, 5–15 s): a lone front 0.145, of 8+ 0.050; lone chasers 0.111, of 4+ 0.143;
  chasers 8 %+ stronger than the front 0.167, 8 %+ weaker 0.091.
- **Real moves' picks** (`fm`, fold A; the follower out of the attacker's chain at the move's end): their gap then a median 5.1 s
  (q25 3.4, q75 8.8); still out 2 min on 0.42 of those 2–5 s back, 0.71 of 5–10 s, 0.94 of 10–20 s. Over the move they ride 1.02 × CP
  (the holders 1.01).

### The sim against real (fold A; the sim 4 runs per race, riders shuffled; `py/key.py`)

| back 1 km on, 1 km marks | real | head (sim-w1-default, eda66b8) | built |
|---|---|---|---|
| 2–5 s, gap opened < 1 / 1–3 / 3+ min before | 0.43 / 0.42 / 0.41 | 0.40 / 0.52 / 0.74 | **0.38 / 0.47 / 0.64** |
| 5–15 s, the same | 0.11 / 0.11 / 0.13 | 0.08 / 0.10 / 0.15 | 0.10 / 0.09 / 0.09 |
| 2–5 s by why: climb / move / eased / legs | 0.44 / 0.46 / 0.40 / 0.35 | 0.50 / 0.50 / 0.51 / 0.47 | 0.48 / 0.43 / 0.37 / 0.42 |
| 5–15 s by why | 0.13 / 0.12 / 0.12 / 0.09 | 0.12 / 0.14 / 0.08 / 0.06 | 0.08 / 0.10 / 0.07 / 0.07 |
| gaps per race-run 5–15 s: climb / move / eased / legs | 3.6 / 2.2 / 1.3 / 0.7 | 5.1 / 3.9 / 0.6 / 0.5 | 5.3 / 4.5 / 1.5 / 0.7 |

- **The head's comebacks were by the gap's age, not its size alone**: without the regroup the sim's own paces bring 2–5 s gaps 3+ min
  old back 0.54 of the time and fresh ones 0.25 (real 0.41 / 0.44; median gap change over the km −2.3 / +2.8 s, real −0.4 / 0.0): a
  group whose pace is above the group ahead's keeps closing, one whose pace is below keeps losing. The regroup within 5 s then caught
  all that drifted in. Held at the gap (a group that hasn't decided to ride up no faster than the group ahead), the sim's comebacks are
  0.10–0.13 at every age: everything else is the decision.
- **Why** moves the real rates by a few hundredths; in the sim it acts through the race itself (riders on their legs can't pay the
  ride up, a move under way isn't chased). Fitting p by why (legs / climb 0.7–0.85 against 1 for the first decision) cost the comebacks
  after tops (0.38 against 0.44) and gained nothing elsewhere: one value for every why.
- **Still off:** the sim has more gaps than real (5–15 s: 12.0 per race-run against 7.8), mostly climbs' and moves'; 5–15 s gaps come
  back too few within 1 km (0.09 against 0.11–0.13) and still a little too many over longer stretches (% marks below).

### The yardsticks (TASK-72's suite; fold A, fold B in brackets where read)

| | real | head | built |
|---|---|---|---|
| **the move's picks, out at its end: still out 2 min on** | **0.61** (0.60 by `cmp.py`) | 0.74 | 0.76 |
| … still out 30 / 60 s on | 0.76 / 0.69 | 0.88 / 0.80 | 0.87 / 0.81 |
| … their gap at the move's end, q25 / median / q75 (s); power ÷ CP over it | 3.4 / 5.1 / 8.8; 1.02 | 5.7 / 9.8 / 16.7; 0.85 | 5.7 / 9.9 / 16.5; 0.85 |
| out 30 s after the move's end, early / from halfway / last 10 % | 0.138 / 0.155 / 0.152 | 0.132 / 0.157 / 0.135 | 0.130 / 0.159 / 0.167 |
| **behind the block at a % mark, in it at the next: < 5 / 5–15 s** | 0.412 / **0.138** | 0.417 / 0.199 | 0.371 / **0.174** |
| … after a top: < 5 / 5–15 s | 0.437 / 0.139 | 0.451 / 0.136 | 0.421 / 0.136 |
| behind the block at 1 km marks, 2–5 s: back 500 m / 1 km / 2 km | 0.383 / 0.429 / 0.456 (0.387 / 0.420 / 0.447) | 0.389 / 0.446 / 0.500 (0.382 / 0.439 / 0.489) | **0.386 / 0.434 / 0.468 (0.377 / 0.424 / 0.455)** |
| … 5–15 s | 0.063 / 0.102 / 0.158 (0.065 / 0.105 / 0.164) | 0.068 / 0.127 / 0.215 (0.062 / 0.121 / 0.211) | **0.067 / 0.115 / 0.171 (0.067 / 0.112 / 0.165)** |
| after a top (`cu`), 2–5 s / 5–10 s: back 500 m / 1 km / 2 km | 0.37 / 0.42 / 0.44; 0.05 / 0.12 / 0.21 | 0.32 / 0.41 / 0.45; 0.05 / 0.11 / 0.18 | 0.39 / 0.45 / 0.44; 0.08 / 0.15 / 0.18 |
| on the flat to a % mark, mid: leaving / back in the block | 0.165 / 0.111 | 0.149 / 0.077 | 0.159 / 0.064 |
| the block's share at tops 50–75 / 75–90 / 90 %+ | 0.459 / 0.359 / 0.316 | 0.483 / 0.410 / 0.354 | **0.456 / 0.377 / 0.318** |
| **the block 1 km out** / per-rider Brier / AUC (700 races) | **3.21** | 3.72 / 0.1993 / 0.804 | **3.34 / 0.1954 / 0.805** |
| last-km races: the block at the last climb's foot / out of it at the top / 1 km out | 5.99 / 0.324 / 3.19 | 4.14 / 0.244 / 3.73 | 3.66 / 0.229 / 3.31 |
| the climbs' error (`s72.py`) | | 14.8 (25.8) | 16.5 (29.5) |
| W′ at the feet: median / p10 / under 0.1 | 0.70 / 0.25 / 4.5 % | 0.68 / 0.21 / 6.0 % | 0.69 / 0.21 / 6.2 % |

- **Nearer real:** comebacks by the gap's age and, behind the block, at 500 m to 2 km on both folds; 5–15 s gaps at % marks (0.199 →
  0.174); the block's share at tops from halfway and 1 km out, and who is in it (per rider 0.1993 → 0.1954).
- **Away from real:** riders 2–5 s behind at a % mark come back less (0.371, real 0.412); the last climb's foot on last-km races holds
  fewer riders (4.14 → 3.66, real 5.99: gaps that opened before it stay open) and the climbs' error rises with it (its final gaps: the
  dropped stay out longer); back in the block on the flat 0.064 (real 0.111).
- **The move's picks:** unchanged (0.74 → 0.76). By their gap at the move's end the sim's picks come back as real ones do (still out 2 min
  on from 2–5 s 0.38 against 0.42, from 5–10 s 0.65 against 0.71); they end the move twice as far back. That is the move, not the regroup.

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ against sim-w1-default's head; `s74.py`)

| | fold A | last km / rest (476 / 924) | fold B | last km / rest (512 / 888) |
|---|---|---|---|---|
| built | +0.0007 [−0.0001, +0.0016] | +0.0006 / +0.0008 | +0.0001 [−0.0007, +0.0009] | −0.0004 / +0.0004 |

As counted +0.0007 / +0.0002. By checkpoint fold A's loss is at 25 % (+0.0033), fold B's at 50 % (+0.0011); nothing from 75 % on.
**The riders' order:** place Spearman within ±0.004 everywhere (n.s.); in the real front group (AUC) on last-km races from the start
+0.004 / +0.006, at 1.5 km +0.002 / +0.003 \* (fold B); the order within it n.s. **The front group at the line from the start moves
to real:** last-km races 2.54 → 2.30 (real 2.43), 2.60 → 2.34 (2.19); the rest 3.43 → 3.08 (2.67), 3.42 → 3.08 (2.64).

### What was built (on `task-74-comebacks`)

- **`engine.ts`:** `Race.why` replaces `Race.legs` (TASK-71): why each rider left their group — WHY_MOVE (a move's pick, w2MoveOff),
  WHY_CLIMB (dropped on a climb), WHY_LEGS (couldn't pay the pace), WHY_CHOICE (let it go, waiting); 0 again once their group catches one.
- **`racing.ts` regroupOf** (replaces the reach-by-gap rule and TASK-71's "all on their legs don't regroup"): per group, the band of its
  gap to the last rider ahead (reachS; out to a farther band only 2 s past its edge, REGROUP_HYST_S); on entering a band, nearer or
  farther, one decision: ride up with chance p[why][band] the first time any of its riders decides in that band since they last
  caught a group, p.again[band] after (× the team's reaction level; a counter hash of the run's seed, the group's head and the second,
  so the run's other draws stay as they were); not while a move is under way ahead (letMovesGo). Riding up: the speed that closes the
  gap in closeS[band], now with the group ahead's draft near it (airOf, as the engine works it out). Not riding up, with hold: no
  faster than the group ahead. The sit-up's chase is its own branch (as before: within its reach of a mixed front over a top).
- **`options.ts`:** the regroup's options are per band (reachS, closeS, p by why and again, hold); REGROUP (X2) and REGROUP_5 (X4) in the
  new form (REGROUP_5 with TASK-71's rule as p legs / climb 0); **REGROUP_74** for X5: bands 5 / 15 s, closeS 30 / 60 s, p [1, 0.2] for
  every why, again [0.25, 0], hold; **SIT_UP** q 0.3 → 0.5, reachS 6 → 8 s.
- Fitted on fold A (`search.log`; one score over the comebacks behind the block at 1 km, after tops, at % marks and after tops to the
  next mark, and the block 1 km out: head 33.2, built 11.9). Steps on the way, each kept: the hold (without it no p flattens the age);
  the decision on entering only, with a 2 s margin at a band's edge (deciding again every second it sat at the edge brought old gaps
  back 0.62); the again class (by group it brought fragments of a chasing group back as fresh, 5–15 s at % marks 0.18–0.19); deciding on
  falling into 5–15 s too (the real early comebacks from there). The grid: p 0.55–1 × again 0–0.5 × p (5–15 s) 0–0.3 × closeS 15–40 s ×
  SIT_UP q 0.3–0.7, reach 6–8 s.
- Tests: the regroup by why (a rider dropped on their legs rides back with p.legs 1, not with 0), X5's regroup and sit-up, Race.why on
  a drop; the races-ridden baseline test's timeout 60 → 120 s (it takes ~60 s on the shared machine, sim-w1-default too). `npm test`
  (fixtures linked from the main checkout) and `tsc` pass.

**Tried and not built** (removed):

| | picks: gap at the move's end (median), still out 2 min on | out 30 s after the move, early / halfway / last 10 % | block 1 km out | forecast A / B |
|---|---|---|---|---|
| real | 5.1 s, 0.61 | 0.138 / 0.155 / 0.152 | 3.21 | |
| built | 9.9 s, 0.76 | 0.130 / 0.159 / 0.167 | 3.34 | +0.0007 / +0.0001 |
| + the picks ride after the move at 1 × CP from their reaction on (MOVE_CHASE) | 7.4 s, 0.71 | 0.100 / 0.127 / 0.128 | 3.60 | +0.0004 / +0.0006 |

At 1.05 × CP their power was real (1.02) and the gap 6.4 s, but they stayed in the chain (out 0.09); MOVE_SHIFT +0.4 to +1.2 moved the
draw's picks 0.22 → 0.27 and the outs only 0.09 → 0.10 (one shock per move, τ 6.1). Also: deciding again every 30 s (a hazard) —
5–15 s at % marks 0.23–0.28; holding in the 5–15 s band without deciding on falling into it — old gaps back 0.67–0.73.

### What it means, and next

- **Who comes back is how far, not why.** Real comebacks hardly depend on why the gap opened (legs on the flat a little less) or how long
  ago; the sim's depended on its age because a sim group's pace is steady. The regroup now is a decision per gap band and the rest hold;
  that set comebacks right by size and age behind the block, and the block to real at tops and 1 km out.
- **The move's picks are the move's question.** Real picks ride the move as hard as its holders and end it 5 s back; the sim's ride their
  own pace and end it 10 s back. Riding as hard, the sim's stay in the chain behind the group (its draft near the group ahead), so its
  moves drop fewer than real. For TASK-75 / 76: real picks lose the wheel at the start (the jump, the late reaction) and then ride
  parallel; draw the gap they lose there, not the power after, or let the draw's picks off the group ahead's draft.
- **For TASK-75:** the block at the last climb's foot on last-km races is smaller still (3.66, real 5.99): gaps that opened before it now
  stay open; the late moves' and the climb's own selection (TASK-75) should be measured on this base. The sim has half again as many
  5–15 s gaps as real ones (climbs' and moves'), and back in the block on the flat is low (0.064 against 0.111).
- **For TASK-76:** p (5–15 s) 0.2, again 0.25 and SIT_UP q / reach are on a flat score surface (11.9–20 for the neighbours); the forecast
  ties (+0.0007 / +0.0001, n.s.).

Scratch (none in git): `t74/`.
- `cb/` (`cb.ts`: the comebacks by why; `run.sh`; `out/real|h|B0|B1|F` A, B), `py/` (`cbl.py` the loader, `tab1.py` the cause table,
  `cov.py` + `cov.txt` the covariates, `key.py` the comebacks and yardsticks score, `fmk.py` the moves' picks, `ex*.py` the diagnostics).
- `fm/` (`fm.ts` + the gap at the move's end, `real.ts`, `sim.ts`, `runreal.sh`), `ab/`, `cu/`, `ys/` (t72's yardsticks on X5),
  `yrun.sh`, `ev.sh`, `rg.py`, `grid1.sh`, `grid2.sh`, `mk.sh` + `envs.pl` (the mirror), `head-src/` (sim-w1-default's src), `big/`
  (`A|B-head`, `B0`, `B1`, `F`), `run.sh`, `s74.py`, `search.log`; `code.patch` (the commit).

## TASK-75: the front before the last climb, and moves on listed climbs (13 Nov): on branch task-75-lastclimb

**Outcome.** The front of the race was read real against the sim through one new piece of code (`lc.ts`: every rider's crossing
time, power ÷ CP and W′ at every 250 m mark, the listed climbs, the moves; real streams and sim runs alike) on TASK-63's training
folds (A to fit, B to check; none of the 2,785, the 307 or the third sample), with TASK-72's `fm` extended (the picks' gap over the
move, where on a climb a move starts). **The yardstick that opened the ticket was misread:** "the block at the last climb's foot,
4.1 against 6.0" averages only the last-km races whose real block there held 3+ riders (111 of 224), i.e. it conditions on the real
outcome. Over all of them the block at the foot is 3.64 real against 3.52 (TASK-74's head); what is off is its shape: real fronts at
the foot are either a lone rider (block ≤ 1: 0.33, the sim 0.25) or a big group, the sim's in between. **Real races are a bunch with
a break up the road, the sim's a front without one and a field in pieces behind it:** at 1 km marks a lone leader 0.12 / 0.17 / 0.23
/ 0.29 / 0.35 of the time by fifth of the race (the sim 0.05 … 0.24), formed in a move (0.58 per race), on a climb (0.22) or by riding
off the front of the bunch on the flat (0.31; the sim 0.36 / 0.15 / 0.04); real lone leaders dangle (lead 2.8 s at the split, 4 s a
kilometre on, caught by then 0.24–0.38), the sim's fly (9–12 s, caught 0.16–0.21). **Moves on climbs:** real ones are long (median
33 / 52 / 61 s on climbs under a minute / 1–3 min / longer, 52 s launched within 500 m of a foot, 25 s off the climbs; the sim's 34 s
everywhere), take short climbs at the foot, and the climbs drop where they are raced: with a move on it a climb drops 0.15 / 0.26 /
0.48 of its block, without 0.07 / 0.11 / 0.32 (the sim: 0.07 / 0.15 / 0.41 with, 0.08 / 0.16 / 0.39 without). **Built:** moves as long
as real ones by where they are launched (MOVE_LEN), launched where real ones are on a climb (CLIMB_AT), and a climb's drops by its
moves (CLIMB_MOVE: the draw at the foot is the climb without a move, a move redraws the block at the foot's draw plus the move's
effect, fitted on real blocks with DROP_68 as an offset); MOVE_SHIFT and DROP_SHIFT recalibrated. The climbs' outs with and without a
move to real, the climbs' error 16.4 → 11.6 (fold B 29.5 → 22.4), the holders 1.04 → 0.99 × CP (real 1.01), moves per tenth and
their outs as real. **Tried and removed:** the move's picks riding the real picks' 1.0 × CP out of the draft (their power, gap and
comebacks nearer real, the forecast +0.0009 / +0.0004 on folds A / B); riding off the front (the flat lone leaders to real, the field
and the block 1 km out away from it). The forecast: fold A −0.0001 [−0.0009, +0.0006], fold B +0.0002 [−0.0006, +0.0011]: a tie.
Committed on `task-75-lastclimb` (from `task-74-comebacks`), not gated (TASK-76 retunes and gates TASK-74 and 75 together).

### The block at the last climb's foot: the yardstick conditioned on the real outcome (`ysfin.py` against all last-km races; ys49, 700 fold A races, 30 runs)

| last-km races (224 with a top) | n | real | head (TASK-74) | built |
|---|---|---|---|---|
| the block at the foot, races whose real block there was 3+ (TASK-69's yardstick) | 111 | 5.99 | 3.66 | 3.40 |
| … whose real block there was under 3 | 113 | 1.34 | 3.38 | 3.15 |
| **all** | 224 | **3.64** | 3.52 | 3.28 |
| block ≤ 1 at the foot (a lone rider up the road) | 224 | 0.33 | 0.25 | 0.28 |
| at its top / 1 km out (all) | 224 | 2.73 / 3.22 | 2.68 / 3.31 | 2.51 / 3.07 |

The sim can't know which real race had a big group at the foot; read on those races alone its mean regresses to its average (3.5),
so "4.1 against 6.0" (TASK-73), "3.66 against 5.99" (TASK-74) measured how well the sim foresees the race, not its bias. Unconditioned
the block at the foot was as real (3.52 against 3.64); its race-to-race correlation with real is 0.32. The same holds at every mark: the
mean block by mark kind is real (% marks, feet, tops within ±0.4), but a block of one is rarer in the sim (fold A, at 10 / 25 / 50 / 75 %
and 1 km out: real 0.10 / 0.15 / 0.21 / 0.29 / 0.39, the head 0.04 / 0.08 / 0.14 / 0.21 / 0.26). ysfin's conditioned row is kept for
continuity; the unconditioned mean and the share of lone leaders are the yardsticks from here.

### The front before the finale: a bunch and a break (`lc.ts`, `lc1`–`lc7.py`; 1,240 / 1,240 races with every rider's stream, folds A / B; the sim 4 runs per race)

| at 1 km marks, 10 % in to 1.5 km out (fold A; B in brackets) | real | head | built |
|---|---|---|---|
| a lone leader, by fifth of the race | 0.12 / 0.17 / 0.23 / 0.29 / 0.35 (0.13 / 0.17 / 0.23 / 0.29 / 0.37) | 0.05 / 0.09 / 0.14 / 0.20 / 0.24 | 0.06 / 0.10 / 0.16 / 0.23 / 0.27 |
| … their lead, median s (by fifth) | 6.1 / 8.4 / 11.8 / 15.8 / 19.1 | 10.8 / 13.1 / 14.7 / 16.3 / 17.6 | 11.2 / 12.9 / 14.7 / 17.0 / 18.5 |
| lone leaders formed per race-run: in a move / on a climb / on the flat | 0.58 / 0.22 / 0.31 (0.57 / 0.23 / 0.32) | 0.36 / 0.15 / 0.04 | 0.45 / 0.12 / 0.05 |
| … the lead at the split / 500 m on / 1 km on, s (move) | 2.8 / 4.3 / 4.0 (2.8 / 4.4 / 4.1) | 3.0 / 7.2 / 9.0 | 3.1 / 7.1 / 8.9 |
| … caught within 1 km: move / climb / flat | 0.38 / 0.24 / 0.32 (0.35 / 0.25 / 0.28) | 0.18 / 0.19 / 0.16 | 0.20 / 0.18 / 0.19 |
| last third: the largest chain's share of the riders / chains per rider | 0.600 / 0.414 (0.605 / 0.406) | 0.506 / 0.497 | 0.493 / 0.502 |
| … someone ahead of the largest chain: one rider / 2–3 / 4+ | 0.19 / 0.21 / 0.08 (0.19 / 0.22 / 0.08) | 0.12 / 0.14 / 0.08 | 0.13 / 0.16 / 0.10 |
| the block leaving / back from < 5 s in a flat kilometre, last third | 0.064 / 0.380 | 0.050 / 0.405 | 0.050 / 0.420 |

- **How real lone leaders form.** Traced back to the 250 m where they last rode in a chain with anyone: half in a move of theirs
  (1.32 × CP over the split against their chain's 0.97), a quarter on a listed climb or just over its top, a quarter on the flat
  without a move the analysis sees: the head of the chain (place 0.04 of the way back) riding 1.02 × CP while the chain behind
  eases to 0.80. After the split they ride 0.93–0.95 × CP alone and the chain 0.82–0.85 in its draft, the lead holds at 3–4 s for
  two kilometres and shrinks: a break dangling. The sim's lone leaders after a move keep riding the move (1.20 × CP 250 m on, real
  1.04) while the chain eases (0.86 against 0.91), and once 5 s and more back the chasers hold (TASK-74's regroup: 5–15 s decides 0.2,
  then no faster than the group ahead): the lead grows to 9 s and stays.
- **The field behind** breaks into more pieces in the sim (chains per rider 0.50 against 0.41 in the last third) — TASK-74's "half
  again as many 5–15 s gaps" — while the real block leaves a flat kilometre more often (0.064–0.078 against 0.048–0.056) and comes back
  about as often.
- **Late moves before the last climb's foot** (last-km races, the 5 km before the foot): the same as everywhere — the sim's outs of the
  moves are real by phase (below); what differs is what happens after (the lone attacker flies, the picks stay out).
- **Before the last climb's foot** (last-km races, 418 / 456 real, the 5 km before the last listed climb's foot): real races launch
  2.35 / 2.38 moves there per race (head 1.88, built 1.86); 30 s after them 0.21 / 0.22 of their launch groups are out of the
  attacker's chain (head 0.20, built 0.23), and 0.20 of those are back with the attacker at the foot (head 0.18, built 0.13). The block
  5 km / 2 km before the foot and at it (`lc`'s chain at the mark before it): real 4.58 / 4.14 / 3.75 (B 4.56 / 3.96 / 3.60), head
  4.22 / 3.77 / 3.57, built 3.96 / 3.59 / 3.33. The sim's front is smaller before the finale because fewer come back into it, not
  because its late moves drop more.

### Moves on listed climbs (`fm` with the start's place on the climb, `lc4` / `lc8`; fold A, the sim 2 / 4 runs per race)

| | real | head | built |
|---|---|---|---|
| moves per race-run (launch group 3+): all / on a listed climb | 10.57 / 2.55 | 9.43 / 2.01 | 9.37 / 1.80 |
| length, median s: off the climbs / within 500 m of a foot / on a climb < 1 / 1–3 / 3+ min | 25 / 52.5 / 33 / 52 / 61 | 34 / 32 / 37 / 33 / 33 | **25 / 59 / 33 / 51 / 61** |
| start on a short climb, by fifth of the way up | 0.51 / 0.32 / 0.09 / 0.06 / 0.02 | 0.17 / 0.23 / 0.22 / 0.22 / 0.16 | 0.43 / 0.31 / 0.11 / 0.08 / 0.06 |
| … on a long one | 0.26 / 0.19 / 0.22 / 0.15 / 0.17 | 0.33 / 0.24 / 0.18 / 0.15 / 0.10 | 0.27 / 0.20 / 0.22 / 0.16 / 0.16 |
| out 30 s after the move, before / from halfway | 0.197 / 0.252 (B 0.205 / 0.265) | 0.099 / 0.149 | 0.237 / 0.341 |
| … by its length < 15 / 15–30 / 30–60 / 60+ s | 0.046 / 0.092 / 0.205 / 0.322 | 0.085 / 0.106 / 0.124 / 0.146 | 0.160 / 0.238 / 0.261 / 0.342 |
| climbs with a move launched on them by a block rider: < 1 / 1–3 / 3+ min | 0.27 / 0.52 / 0.85 (B 0.30 / 0.51 / 0.81) | 0.31 / 0.46 / 0.67 | 0.28 / 0.46 / 0.67 |
| **out of the block at the top, a climb with a move** | **0.152 / 0.262 / 0.483** (B 0.164 / 0.270 / 0.467) | 0.067 / 0.148 / 0.408 | **0.148 / 0.254 / 0.499** |
| **… without** | **0.067 / 0.110 / 0.320** (B 0.076 / 0.118 / 0.374) | 0.079 / 0.163 / 0.389 | **0.064 / 0.100 / 0.330** |

- **Real moves on climbs are the climb raced:** they last to near the top of a short climb (0.64 end past it) and about half a long
  one, the outs grow with the move's length (0.05 → 0.32), and the climbs with one drop twice as many. Fitted as a random-intercept
  logistic on real blocks at the foot (DROP_68's linear part on the sim's inputs as an offset; 47,554 rider-climbs, 6,292 blocks):
  a move on the climb +1.55 on both folds (A 1.547, B 1.554), a climb without one −0.84 / −0.93, τ 3.4–3.6; the log-likelihood on B
  improves by 45 (the base model refit on the same rows: by 59, the move's interactions with the need and length by 5 more).
- **Where the head lost it.** TASK-68's w2Move redrew at the need of the rest of the climb with the move in it; for a move part way up
  that asked less than the climb from its foot, so its climbs with a move dropped as many as those without. The moves were a third too
  long off the climbs and half as long on them (each rider's own length is the median over all their moves), and on short climbs
  they came anywhere but at the foot.
- **Still off:** short moves on climbs drop too many (< 15 s 0.16 against 0.05: a move at the foot of a short climb redraws the whole
  climb), so the moves' outs on climbs overshoot (0.24 / 0.34 against 0.20 / 0.25); the sim launches fewer moves on climbs (1.80
  against 2.55: its moves there are long now and a rider's next waits for the last to end).

### The climbs (sel.ts, 6 runs per race; `s72.py`; fold A, fold B in brackets)

| | real | head | built |
|---|---|---|---|
| out at the top, early < 1 / 1–3 / 3+ min | 0.086 / 0.180 / 0.493 | 0.063 / 0.190 / 0.432 | 0.077 / 0.195 / 0.497 |
| from halfway | 0.097 / 0.271 / 0.429 | 0.075 / 0.218 / 0.381 | 0.090 / 0.251 / 0.427 |
| finale | 0.191 / 0.357 / 0.590 | 0.191 / 0.294 / 0.538 | 0.186 / 0.311 / 0.562 |
| final gap < 1 / 1–3 / 3+ min, s | 6.0 / 10.5 / 29.5 | 8.0 / 15.5 / 35.6 | 7.7 / 15.6 / 33.2 |
| drops by ability / place (AUC); outs at a 3+ min top alone | 0.731 / 0.592; 0.39 | 0.696 / 0.617; 0.47 | 0.687 / 0.629; 0.42 |
| **the climbs' error** | | 16.4 (29.5) | **11.6 (22.4)** |

### The yardsticks (TASK-72's suite and TASK-74's table; fold A, fold B in brackets where read; the sim 2–30 runs per race, riders shuffled)

| | real | head (TASK-74, b8b9424) | built |
|---|---|---|---|
| the move's picks, out at its end: still out 30 / 60 / 120 s on | 0.77 / 0.69 / 0.63 (`fmk`) | 0.87 / 0.81 / 0.76 | 0.83 / 0.77 / 0.72 |
| … their gap at the move's end q25 / median / q75, s; power ÷ CP over it | 3.4 / 5.1 / 8.8; 1.02 | 5.7 / 9.9 / 16.5; 0.85 | 5.2 / 8.7 / 14.4; 0.86 |
| out 30 s after the move's end (off the climbs), early / from halfway / last 10 % | 0.138 / 0.155 / 0.152 | 0.130 / 0.159 / 0.167 | 0.135 / 0.158 / 0.158 |
| holders × CP (`cmp`) | 1.009 (1.043) | 1.039 | **0.994 (0.997)** |
| moves per tenth of the race | 0.92 1.21 1.24 1.15 1.11 1.20 1.14 1.06 0.98 0.57 | 1.15 1.09 1.00 1.02 1.00 0.98 0.96 0.94 0.86 0.42 | 1.12 1.12 1.01 1.00 0.99 1.04 0.92 0.93 0.84 0.39 |
| behind the block at a % mark, in it at the next: < 5 / 5–15 s | 0.412 / 0.138 | 0.371 / 0.174 | 0.367 / 0.169 |
| … after a top: < 5 / 5–15 s | 0.437 / 0.139 | 0.421 / 0.136 | 0.384 / 0.131 |
| behind the block at 1 km marks, 2–5 s back 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.42 / 0.41 | 0.38 / 0.47 / 0.64 | 0.38 / 0.45 / 0.61 |
| the comebacks' score (`key.py`) | | 11.9 (10.7) | 9.7 (10.7) |
| **the block 1 km out** / per-rider Brier (700 races) | **3.21** | 3.34 / 0.1951 | **3.12** / 0.1981 |
| last-km races: the block at the last climb's foot, all races / TASK-69's conditioned | 3.64 / 5.99 | 3.52 / 3.66 | 3.28 / 3.40 |
| … out at its top (conditioned) / 1 km out | 0.324 / 3.19 | 0.229 / 3.31 | 0.222 / 3.05 |
| lone leaders at 1 km marks, by third (`sm.py`) | 0.142 / 0.229 / 0.328 | 0.069 / 0.142 / 0.226 | 0.079 / 0.161 / 0.253 |
| the climbs' error | | 16.4 (29.5) | **11.6 (22.4)** |

- **Nearer real:** the moves' lengths by terrain and where on a climb they start; the climbs' outs with and without a move, by class
  and phase (the error 16.4 → 11.6, B 29.5 → 22.4), long climbs' final gap (35.6 → 33.2 s, real 29.5); the holders' cost (1.04 → 0.99
  × CP, real 1.01; MOVE_SHIFT no longer holds back the draw of too-long moves); the move's picks a little (still out 2 min on 0.76 →
  0.72, their gap 9.9 → 8.7 s); lone leaders a little (0.23 → 0.25 in the last third, real 0.33).
- **Away from real:** the block before the last climb's foot (all last-km races 3.52 → 3.28, real 3.64) and 1 km out (3.34 → 3.12,
  real 3.21; per rider 0.1951 → 0.1981): the climbs' selection is now real but who is dropped on them comes back less (after a top
  from < 5 s 0.421 → 0.384, real 0.437); moves on climbs drop a little too many (above).

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown against TASK-74's head, `t74/big/*-F` reproduced exactly; `s75.py`)

| | fold A | last km / rest (476 / 924) | fold B | last km / rest (512 / 888) |
|---|---|---|---|---|
| V1: moves' lengths by terrain, MOVE_SHIFT refitted | −0.0001 [−0.0008, +0.0005] | +0.0015 \* / −0.0010 \* | −0.0000 [−0.0007, +0.0007] | −0.0002 / +0.0001 |
| V2: V1 + the picks at 1.0 × CP out of the draft | +0.0008 [−0.0000, +0.0015] | +0.0020 \* / +0.0001 | +0.0004 [−0.0004, +0.0011] | +0.0003 / +0.0004 |
| V3: V2 + climbs by moves (TASK-68's redraw, shifts by class) | +0.0006 [−0.0002, +0.0015] | +0.0024 \* / −0.0003 | +0.0006 [−0.0003, +0.0013] | +0.0006 / +0.0005 |
| V3 + CLIMB_AT | +0.0001 [−0.0008, +0.0009] | +0.0016 \* / −0.0007 | +0.0005 [−0.0004, +0.0015] | +0.0007 / +0.0005 |
| **built**: V1 + CLIMB_MOVE (the foot's draw redrawn) + CLIMB_AT, no picks change | **−0.0001 [−0.0009, +0.0006]** | +0.0005 / −0.0004 | **+0.0002 [−0.0006, +0.0011]** | +0.0001 / +0.0003 |
| built + riding off the front (ROLL, 0.15 per km) | +0.0007 [−0.0002, +0.0015] | +0.0013 / +0.0004 | not run | |

As counted −0.0001 / +0.0002. By checkpoint the built loses at the start (+0.0017 / +0.0008) and gains from 25 % to 50 % on fold A
(−0.0014 / −0.0012; fold B +0.0019 at 25 %). **The riders' order:** place Spearman from the start −0.011 \* (fold A, last km) / −0.003,
fold B −0.007 / −0.007 \*; from 90 % on within ±0.002; in the real front group (AUC) and the order within it n.s. everywhere. The front
group at the line from the start: last-km races 2.30 → 2.17 (real 2.43), 2.34 → 2.20 (2.19); the rest 3.08 → 2.94 (2.67), 3.08 → 2.94
(2.64). Every variant lost order from the start (−0.007 to −0.015): selection drawn by moves, which the sim places at random, is less
ordered by ability than selection drawn at a climb's foot. The picks change cost +0.0009 / +0.0004 (V2 against V1) and was removed.

### Tried and removed

**The move's picks ridden as real ones ride** (V2 above; `fm` with the picks' gap at t0 + 3 … 60 s and their power in the first 10 s and
after). Real picks don't lose the wheel at the jump: off the climbs they are in the attacker's chain 10 s in 0.91 of the time and leave
it a median 20 / 30 / 30 s into moves of 15–30 / 30–60 / 60+ s, riding 0.89 × CP over the first 10 s (holders 0.92) and 1.01 after
(holders 1.04); their gap at the move's end grows with the time since they left (3.4 / 4.3 / 6.5 s by length). The sim's picks are
dropped at the launch but leave the 2 s chain at the same times (in the draft the gap takes as long to open); they ride their own pace,
0.86 / 0.85 × CP, and end 4.1 / 6.9 / 12.0 s back. Built: a pick rides 1.0 × CP while the move lasts, out of the draft of the group
ahead (a group of picks only). Their power to real (0.99), the gap 9.9 → 7.0 s (real 5.1), still out 2 min on 0.76 → 0.67 (real 0.61),
the off-climb outs refitted (MOVE_SHIFT +0.7 to +1.0); with the draft they stayed nearer the group (6.2 s) and fewer were out 30 s on.
The forecast +0.0009 / +0.0004 on folds A / B against the same base without it, place Spearman from the start −0.010 \* on fold A's
last-km races: removed. What it shows: the picks' comebacks were not the forecast's problem; the picks coming back nearer real hurt
the order from the start. Instead: let the draw's picks hold the wheel to a drawn share of the move (real: 0.6–0.9 of it) and lose it
then, so who is out at the move's end is decided late, as in real moves.

**Riding off the front** (ROLL; `lc3` / `lc5` / `lc7`). Real lone leaders formed on the flat without a move (0.31 per race-run, the sim
0.04) are the chain's head riding 1.02 × CP while the chain eases to 0.80; their lead 2.6 s at the split, 4.0 s a kilometre on.
Built: per second the head of a group of 3+ off the listed climbs (10 % in to 1.5 km out, no move under way) rode off at 0.15 per km:
1.0 × CP for 30 s, the rest letting them go without a fight. Flat lone leaders 0.05 → 0.26 per race-run, lead 2.6 → 4.5 → 5.3 s,
caught within 1 km 0.23 (real 0.32): to real. But the chain behind dropped off rider by rider and broke up (the largest chain in the
last third 0.49 → 0.45, real 0.60), lone leaders in the last third overshot (0.37, real 0.33), the block 1 km out fell to 2.55 (real
3.21) and the comebacks' score rose 9.7 → 17.4; the forecast on fold A +0.0008 [+0.0002, +0.0014] \* against the built (start +0.0033): removed, fold B
not run. Instead: the chain behind a rider riding off lets them go as one group, easing (real 0.80 × CP), and the roll-off is decided per
group, not per second of its head.

**A constant shift on TASK-68's redraw** (as in V3, read without the picks change; the climbs' outs by move calibrated with CLIMB_SEL foot / move shifts of −1.6 to −2.2 / +4.4
to +5.2 on the rest of the climb's need): the outs with and without a move to real, but the drops' order by ability fell (0.696 →
0.673) and the climbs' error rose (15.9). The foot's draw redrawn (built) keeps the order (0.687) at the same outs.

### What was built (on `task-75-lastclimb`)

- **`racing.ts`:** MOVE_LEN / moveLenK (a move's length by where it is launched: × 0.735 off the listed climbs, × 1.64 within 500 m of a
  foot, × 0.89 / 1.58 / 1.85 on a climb by its class); CLIMB_AT / climbAt (attackPlan's bins on a listed climb weighted by fifth of the
  way up, by its class at a typical speed for its grade); react calls w2Move with the climb only.
- **`w2.ts`:** CLIMB_MOVE (base −0.884, mv +1.553 fitted on real blocks at the foot with DROP_68 as an offset; shift +2.947 the sim's
  own); decide draws the climb without a move (CLIMB_MOVE.base) and keeps each rider's log-odds (W2Run.lp) and the climb's pace
  factor (climbF); w2Move rewritten: a move on a climb redraws the block's riders at the foot's log-odds + mv + shift on the same
  uniform and shock (TASK-68's redraw at the rest of the climb's need removed); needDrop / needChances take an extra on the linear
  part; DROP_SHIFT recalibrated (the climbs without a move), MOVE_SHIFT 1.7 / 0.2 / −1.0 (was −0.6 / −1.2 / −1.5).
- Tests: `plan-w2` — a move's redraw (more go, those drawn for later go now, nothing off the climb), CLIMB_AT's placement on a short and
  a long climb, TASK-68's level test now on a climb with a move; `plan-behaviour` R2's two-minute move ÷ MOVE_LEN.off. `npm test`
  (fixtures linked from the main checkout for the run) and `tsc` pass. The committed code reproduces the built's forecast runs exactly.

### What it means, and next

- **The last climb's block was a reading, not a gap.** Unconditioned, the sim's block at the last climb's foot is near real; the real
  front is a bunch with a break, the sim's a front without one and a field in pieces. Yardsticks from here: the unconditioned block and
  the share of lone leaders (`lc1` / `lc7`), not TASK-69's conditioned row.
- **Climbs now select where they are raced, as real ones do**, with real moves' lengths and launch points; the forecast ties, the order
  from the start costs −0.007 to −0.011 (moves are placed at random; real moves come where the race is hard).
- **For TASK-76 (retune and gate TASK-74 + 75):** (1) the regroup after a climb's selection (REGROUP_74's p, SIT_UP): after tops from
  < 5 s 0.384 against 0.437, the block before the last foot 3.28 against 3.64, 1 km out 3.12 against 3.21; (2) the moves' rate
  (9.4 per race-run against 10.6, on climbs 1.80 against 2.55) with MOVE_SHIFT and CLIMB_MOVE.shift; (3) DROP_SHIFT with them.
- **Model questions left:** breaks dangle in real races and fly in the sim (the lone attacker keeps riding the move while his chain
  eases; 5 s+ back the chasers hold); short moves on climbs drop too many (< 15 s 0.16 against 0.05: CLIMB_MOVE by the move's length);
  riding off the front as one group easing; the picks losing the wheel late in the move; the field behind breaks into more pieces
  than real (chains per rider 0.50 against 0.41).

Scratch (none in git): `t75/`.
- `lc/` (`lc.ts`: the reading, `out/real|h|…|G|GR`), `py/` (`lcl.py` the loader, `lk1`–`lk3.py` the last foot's yardstick, `lc1`–`lc10.py`
  the front, lone leaders, climbs with moves, the field's shape, the late moves before the foot, `cmv.py` / `cmv2.py` the climbs' GLMM with
  moves, `fmx.py` / `fmy.py` / `cpos.py` / `mvl.py` the moves, `sm.py` the summary, `key.py` / `fmk.py` TASK-74's, `s75.py` the forecast).
- `fm/` (`fm.ts` + the picks' gap over the move and the climb's place, `real.ts`, `sim.ts`), `ab/`, `cu/`, `cb/`, `ys/` (TASK-72's suite on
  X5, `out/*G*`), `mk.sh` + `envs.pl` (the mirror), `lrun.sh`, `vrun.sh`, `ysuite.sh`, `brun.sh`, `env-*.sh` (the variants), `big/`
  (`A|B-h` link to `t74/big/*-F`; `V1`–`V3`, `D3`, `G`, `GR`), `search.log`; `code.patch` (the commit).

## TASK-76: TASK-74 and 75 retuned and gated once (14 Nov): landed

**Outcome.** The branch `task-75-lastclimb` (TASK-74: the regroup by why and how far; TASK-75: moves' lengths by terrain, their
launch points on climbs, a climb's drops redrawn by its moves) was retuned on TASK-63's training folds as TASK-73 was (fold A to
search, fold B to check, common random numbers; none of the 2,785, the 307 or the third sample), then gated once under TASK-62's
revised rule against sim-w1-default (X5 at ba8e929). **The Brier surface is flat again**: of 13 variants on fold A none reads beyond
the noise (−0.0006 to +0.0009); the two that are better on fold B too are the regroup's (R10: −0.0001 / −0.0001). **Retuned: SIT_UP
q 0.5 → 0.9, REGROUP_74's 5–15 s band 0.2 → 0.15 and its "again" 0.25 → 0.4**, picked on the yardsticks: riders under 5 s behind the
block at a top back by the next mark 0.384 → 0.429 (real 0.437), TASK-74's comebacks score 9.7 → 7.1 (fold B 10.7 → 8.2), the block 1
km out 3.12 → 3.16 (real 3.21), at the last climb's foot (all last-km races) 3.28 → 3.34 (real 3.64). **More moves (TASK-75's advice
2) don't pay:** at the real count (0.10 per km: 10.4 per race-run against 10.3) the block 1 km out falls to 2.80–2.88 and fold A
loses +0.0009; at 0.09 fold A gains −0.0005 and fold B loses +0.0003, the block 1 km out 3.00. DROP_SHIFT and CLIMB_MOVE.shift barely
move what they were to fix (long climbs without a move drop on legs and W′, not the draw). CP and W′ × 1.065, the moves' power, the
vELO weight stay. The temperature was refitted (1.06 / 1.13 / 1.12 → 1.10 / 1.15 / 1.14). **On the 2,785 held races: mean 0.11435 →
0.11428 (−0.00006 [−0.0006, +0.0004]) as shown, 0.11451 → 0.11451 (−0.00001) as counted; no course type worse after Holm.** The
last-km races gain (−0.0012 \*), the rest lose a little (+0.0005, as counted \*), the start loses (+0.0011 \*) and 50 % on gains.
courseBench −0.0002, the 307 bench −0.0009, the third sample +0.0007 (n.s.). Under the revised rule it **landed**: merged into
sim-w1-default and deployed.

### The retune (training harness, 100 + 70 runs, seed 1; Δ mean Brier as shown against the branch head, TASK-75's built = `t75/big/*-G`; `search.log`)

The branch head's runs are TASK-75's `G` (reproduced exactly on 12 fold A races, every field). Noise floor as TASK-65: under
~0.0005 is noise; fold B checks.

| variant | fold A | fold B |
|---|---|---|
| CP and W′ × 1.0 / 1.10 (1.065) | +0.0006 / +0.0001 | |
| moves at 1.36 / 1.55 × CP (1.45) | +0.0001 / +0.0002 | |
| moves 0.09 per km (0.08) | +0.0001 | |
| vELO's weight × 0.85 / 1.15 | −0.0000 / −0.0000 | |
| SIT_UP q 0.9 (0.5) | +0.0001 | |
| REGROUP_74 again 0.5 (0.25) | −0.0001 | |
| **R10: SIT_UP q 0.9, REGROUP_74 5–15 s 0.15, again 0.4** | **−0.0001 [−0.0005, +0.0003]** | **−0.0001 [−0.0005, +0.0003]** |
| M6: R10 + 0.09 moves per km | −0.0005 [−0.0017, +0.0006] | +0.0003 [−0.0010, +0.0016] |
| M4: M6 + long climbs' DROP_SHIFT −0.35 | −0.0004 | +0.0001 (as counted −0.0000) |
| M3: R10 + 0.10 per km, DROP_SHIFT −0.1 to −0.4, MOVE_SHIFT 1.9 / 0.0 / −1.4 | +0.0009 | |

- **The regroup first** (fold A yardsticks, `qv.sh`, `q-*.txt`): the sit-up's q moves the comebacks after tops (q 0.7 / 0.9 / 1.0:
  0.399 / 0.419 / 0.430, real 0.437) and nothing else; its reach (10–12 s) brings 5–15 s gaps back too often after tops (0.150–0.162,
  real 0.139); "again" 0.5 brings back old gaps (2–5 s, 3+ min old 0.66, real 0.41); 5–15 s at 0.1 sends the block 1 km out to 2.99.
  R10 is the one set nearer real on every row it touches. Riders 2–5 s behind at % marks stay low (0.367, real 0.412) whatever the
  regroup: that is the sim's own paces.
- **The move rate** (TASK-75's advice 2): 0.09 / 0.10 per km give 9.8 / 10.4 moves per race-run (real 10.3), lone leaders nearer real
  in the last third (0.27 / 0.30, real 0.33), but every added move splits the front further (the block 1 km out 2.95 / 2.80; a
  block of 6+ at 1 km marks in the last third 0.19 / 0.16 of the time, real 0.31). Long climbs' moves stay half the real (1.2 per climb against
  1.95: a rider's next move waits for the last, long one to end); the rate doesn't reach that.
- **The shifts:** DROP_SHIFT −0.4 on long climbs moved their outs without a move 0.371 → 0.362 (real 0.320); CLIMB_MOVE.shift 2.95 → 2.5
  took the moves' outs on climbs to 0.221 / 0.302 (real 0.197 / 0.252) but the climbs with a move under real (0.134 / 0.238). Kept.
- **The temperature** (TASK-56's form on TASK-48's 3,200 training races, 300 + 200 runs, `gbig/tr-fin`): k 1.10 / 1.15 / 1.14 (1 from
  75 %); training mean 0.11506 under 1.06 / 1.13 / 1.12, 0.11523 with none, 0.11505 refitted (5-fold CV −0.0001 against none).
- The final bundle reproduces the tuned runs exactly (12 of 12 fold A races, every checkpoint).

### The yardsticks against real (TASK-73's suite and TASK-74's and 75's rows; fold A, fold B in brackets; the sim 2–30 runs per race, riders shuffled)

"Head" is TASK-75's built (the branch before the retune), "landed" with R10; M6 for the move rate.

| | real | head | landed | M6 (0.09 per km) |
|---|---|---|---|---|
| behind the block at a top, back by the next mark: < 5 / 5–15 s | 0.437 / 0.139 | 0.384 / 0.131 | **0.429 / 0.141** | 0.420 / 0.140 |
| behind the block at a % mark, back by the next: < 5 / 5–15 s | 0.412 / 0.138 | 0.367 / 0.169 | 0.367 / 0.165 | 0.356 / 0.159 |
| 1 km marks, 2–5 s back 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.42 / 0.41 | 0.38 / 0.45 / 0.61 | 0.40 / 0.45 / 0.62 | 0.41 / 0.44 / 0.62 |
| … 5–15 s | 0.11 / 0.11 / 0.13 | 0.09 / 0.08 / 0.08 | 0.08 / 0.08 / 0.08 | 0.09 / 0.08 / 0.08 |
| the comebacks' score (`key.py`) | | 9.7 (10.7) | **7.1 (8.2)** | 7.3 (7.1) |
| **the block 1 km out** / per-rider Brier / AUC (700 races) | **3.21** | 3.12 / 0.1989 / 0.792 | **3.16** / 0.1979 / 0.793 | 3.00 / 0.1971 / 0.796 |
| last-km races: the block at the last climb's foot, all / P(≤ 1) | 3.64 / 0.33 | 3.28 / 0.28 | 3.34 / 0.28 | 3.17 / 0.30 |
| … TASK-69's conditioned row / at its top / 1 km out | 5.99 / 2.73 / 3.22 | 3.40 / 2.51 / 3.07 | 3.47 / 2.55 / 3.12 | 3.31 / 2.44 / 2.97 |
| lone leaders at 1 km marks, by third (`sm.py`) | 0.142 / 0.229 / 0.328 | 0.079 / 0.161 / 0.253 | 0.082 / 0.164 / 0.256 | 0.093 / 0.176 / 0.274 |
| a block of 6+ at 1 km marks, last third | 0.311 | 0.223 | 0.232 | 0.204 |
| moves per race-run (fm, launch group 3+) | 10.31 | 9.12 | 9.20 | 9.97 |
| moves per climb < 1 / 1–3 / 3+ min | 0.31 / 0.72 / 1.95 | 0.34 / 0.64 / 1.11 | 0.35 / 0.65 / 1.10 | 0.38 / 0.70 / 1.16 |
| out 30 s after a move off the climbs, early / from halfway / last 10 % | 0.130 / 0.145 / 0.132 | 0.122 / 0.146 / 0.132 | 0.120 / 0.141 / 0.136 | 0.118 / 0.142 / 0.127 |
| moves on listed climbs: out 30 s on, before / from halfway | 0.197 / 0.252 | 0.237 / 0.341 | 0.237 / 0.334 | 0.246 / 0.334 |
| the move's picks: still out 30 / 120 s on; gap at its end (median, s) | 0.75 / 0.62; 4.9 | 0.81 / 0.71; 8.4 | 0.80 / 0.71; 8.4 | 0.80 / 0.70; 8.0 |
| holders × CP (`fmk`) | 1.00 | 0.996 | 0.995 | 0.997 |
| climbs out w/o a move / with a move, < 1 / 1–3 / 3+ min | 0.067 / 0.110 / 0.320; 0.152 / 0.262 / 0.483 | 0.064 / 0.100 / 0.330; 0.148 / 0.254 / 0.499 | 0.063 / 0.101 / 0.332; 0.150 / 0.256 / 0.503 | 0.068 / 0.103 / 0.357; 0.149 / 0.256 / 0.519 |
| the climbs' error (`s72.py`) | | 11.6 (22.4) | 12.2 (21.7) | 12.1 (26.6) |
| drops by ability / place (AUC); final gap 3+ min (s) | 0.731 / 0.592; 29.5 | 0.687 / 0.629; 33.2 | 0.687 / 0.632; 33.1 | |

- **Nearer real:** the comebacks after tops (TASK-75's advice 1), the comebacks' score on both folds, the block 1 km out and at the last
  climb's foot (a little), who is in the block 1 km out (per rider 0.1989 → 0.1979).
- **Unchanged, still off:** riders 2–5 s behind at % marks come back too seldom (0.367, real 0.412) and gaps 3+ min old too often
  (0.62, real 0.41); lone leaders are two thirds of real and fly (median lead 12 s early, real 7 s); moves on long climbs half the real;
  the move's picks end it 8 s back (real 5 s).

### The deciding gate: the 2,785 held races (300 + 200 runs; against sim-w1-default, `t73/gbig/G`; `gate-held.txt`)

The base: TASK-73's gated run of the landed build. sim-w1-default's bundle at ba8e929 is byte-identical to TASK-73's `yard-final.mjs`,
and 28 races re-run today (14 held, 6 of the 307, 8 of the third sample) reproduce `G`, `b307-G` and `c3-G` exactly (the generations
bench reused them too, after 56).

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown (new temperature) | +0.0011 \* | +0.0003 | −0.0008 | −0.0002 | −0.0004 | −0.0004 | **−0.00006 [−0.0006, +0.0004]** (0.11435 → 0.11428) |
| as counted | +0.0013 \* | +0.0004 | −0.0007 | −0.0002 | −0.0004 | −0.0004 | −0.00001 [−0.0005, +0.0004] (0.11451 → 0.11451) |

| | n | as shown (one-sided p) | as counted |
|---|---|---|---|
| hilly | 803 | −0.0008 (0.93) | −0.0007 |
| rolling | 737 | +0.0000 (0.47) | +0.0000 |
| flat | 690 | +0.0006 [−0.0002, +0.0014] (0.071) | +0.0006 (0.057) |
| crit | 473 | −0.0001 (0.59) | +0.0000 |
| mountain | 82 | +0.0007 (0.31) | +0.0009 |
| **Holm over the five types** | | **none worse** (flat's 0.071 against 0.01) | none |
| flat / uphill finish | 2,516 / 269 | +0.0000 / −0.0009 | +0.0001 / −0.0009 |
| hilly / flat, hilly / uphill | 596, 207 | −0.0009, −0.0004 | −0.0008, −0.0005 |
| rolling / flat, rolling / uphill | 694, 43 | +0.0003, −0.0036 \* | +0.0002, −0.0034 |
| crit / flat, crit / uphill | 463, 10 | −0.0001, −0.0008 | +0.0000, −0.0001 |
| mountain / flat, mountain / uphill | 73, 9 | +0.0006, +0.0018 \* | +0.0008, +0.0023 \* |

- **The last-km split** (936 races): −0.0012 [−0.0021, −0.0003] \* as shown (25 % −0.0024, 50 % −0.0018, 1.5 km −0.0012); the rest
  +0.0005 [−0.0001, +0.0010] (as counted +0.0005 \*; start +0.0015, 25 % +0.0016, from 50 % on ±0.0002). Last-km races gain at every
  live checkpoint (the comebacks keep a bigger front to the last climb, whose selection the sim reads once); the rest lose at the start
  and a quarter in.
- **The riders' order** (from the same runs):

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km |
|---|---|---|---|---|---|---|
| place Spearman | 0.530 → 0.526 \* | 0.594 → 0.594 | 0.679 → 0.681 | 0.773 → 0.774 | 0.825 → 0.826 | 0.840 → 0.840 |
| in the front group at the line (AUC) | 0.810 → 0.810 | 0.828 → 0.828 | 0.861 → 0.863 | 0.902 → 0.904 \* | 0.939 → 0.939 | 0.947 → 0.948 \* |
| the order within it (Spearman) | 0.140 → 0.123 \* | 0.217 → 0.223 | 0.272 → 0.280 | 0.380 → 0.385 | 0.407 → 0.406 | 0.408 → 0.412 |

  The start loses order (place −0.004 \*, within the front −0.017 \*), as TASK-75 found on the folds (moves placed at random select less by
  ability than a climb's foot); from 50 % on the order is as good or better (last-km races, within the front at 1.5 km +0.020 \*). The
  front group at the line from the start moves to real: last-km races 2.55 → 2.23 (real 2.20), the rest 3.49 → 3.04 (real 2.79).
- **Block membership 1 km out** (a realism yardstick, not a veto; ys49, 700 fold A races): 3.12 → 3.16 riders (real 3.21), per-rider
  Brier 0.1989 → 0.1979 (against TASK-73's landed 3.72 / 0.1993: TASK-74 to 76 together 3.72 → 3.16).
- **courseBench** (1,081 current-epoch races): −0.0002 [−0.0009, +0.0005] as shown, −0.0001 as counted; no type worse after Holm
  (hilly −0.0002, rolling +0.0003, flat −0.0007, crit −0.0005, mountain +0.0007).
- **The 307 bench:** −0.0009 [−0.0020, +0.0001] as shown, −0.0008 as counted; hilly −0.0023 \*, last-km races −0.0020 \*; no type worse
  after Holm.
- **TASK-52's third sample** (1,200, the start; LR = 0): +0.0007 [−0.0008, +0.0021] as shown, +0.0008 as counted; flat +0.0034,
  mountain −0.0073, rolling −0.0004 (the start, where the held races lose too).

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

W/kg on the three ascents; P(in the block 1 km out); expected place (rank). sim-w1-default reproduced exactly (`inno-base.json` =
TASK-73's `inno-final.json`).

| Real | Side | real W/kg | sim-w1-default | landed |
|---|---|---|---|---|
| 1 | home | 5.11 / 5.09 / 7.70 | 4.35 / 3.96 / 5.01; 0.19; 7.54 (10) | 4.31 / 3.83 / 5.01; 0.19; 7.45 (10) |
| 2 | home | 5.07 / 5.27 / 7.02 | 4.42 / 4.36 / 4.97; 0.34; 6.15 (7) | 4.41 / 4.22 / 5.03; 0.29; 6.13 (7) |
| 3 | away | 5.52 / 5.43 / 7.34 | 4.70 / 4.64 / 5.63; 0.64; 4.46 (3) | 4.71 / 4.54 / 5.70; 0.60; 4.44 (3) |
| 4 | away | 5.15 / 5.04 / 6.92 | 4.28 / 4.22 / 4.55; 0.41; 4.21 (2) | 4.32 / 4.13 / 4.58; 0.34; 4.37 (2) |
| 5 | away | 5.35 / 5.09 / 6.08 | 4.54 / 4.54 / 5.16; 0.62; 4.65 (5) | 4.54 / 4.45 / 5.21; 0.57; 4.67 (5) |
| 6 | home | 5.02 / 4.84 / 5.80 | 4.11 / 3.95 / 4.14; 0.22; 7.30 (9) | 4.13 / 3.79 / 4.18; 0.20; 7.30 (9) |
| 7 | home | 4.85 / 4.70 / 5.07 | 4.11 / 3.98 / 4.30; 0.28; 5.76 (6) | 4.10 / 3.84 / 4.30; 0.26; 5.80 (6) |
| 8 | away | 4.99 / 5.02 / 4.66 | 4.49 / 4.43 / 5.07; 0.42; 4.54 (4) | 4.52 / 4.31 / 5.13; 0.35; 4.51 (4) |
| 9 | home | 4.93 / 5.32 / 5.13 | 4.36 / 4.28 / 5.06; 0.32; 6.37 (8) | 4.37 / 4.12 / 5.13; 0.31; 6.21 (8) |
| 10 | away | 4.67 / 3.93 / 3.36 | 4.40 / 4.43 / 4.57; 0.59; 4.05 (1) | 4.45 / 4.28 / 4.58; 0.51; 4.13 (1) |

- The block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): sim-w1-default 8.71 / 6.66 / 5.83 /
  4.21 / 4.03; landed 8.59 / 6.38 / 5.48 / 3.67 / 3.60. Home win 6.5 % → 6.6 % (home won, 30:25).
- The ranks are as before; lap 2 is ridden 0.1–0.15 W/kg easier and the field splits more on it (TASK-75's climbs drop where they are
  raced, and on a 70 s climb its moves come at the foot). The winner is still last; the race's own intensity (TASK-39) is still missing.

### What landed

- The branches `task-74-comebacks` and `task-75-lastclimb` and the retune `task-76-retune` merged into sim-w1-default: `options.ts`
  SIT_UP q 0.9, REGROUP_74 p [1, 0.15] and again [0.4, 0], X5_WIN_SCALE 1.10 / 1.15 / 1.14. Everything else searched stays
  (TYPICAL_67's 0.08 per km at 1.45 × CP, CP and W′ × 1.065, the vELO weight, MOVE_SHIFT, DROP_SHIFT, CLIMB_MOVE). Merges 84fc1c7 and
  989aca1.
- `watch.ts`: a watched run's track now runs to each rider's own line time. A group leaves the race when its head crosses; with
  TASK-70's lengths a rider at its back crosses a second or two later, and their trace stopped short (`plan-watch` failed under the
  retuned regroup: 691 seconds for a finish at 692.35). The sim is unchanged.
- 366 tests pass (17 skipped); tsc passes. Deployed.

### What it means, and next

- **The comebacks and the climbs raced hold the forecast and help the finale.** TASK-74 and 75 with the regroup retuned tie the 2,785's
  mean (−0.00006), gain on last-km races at every live checkpoint (−0.0012 \*) and on the 307 bench (−0.0009), and bring the front at the
  line from the start to real (2.55 → 2.23 on last-km races, real 2.20). They cost the start (+0.0011 \*; place Spearman −0.004 \*,
  the order within the front −0.017 \*): selection by moves placed at random is less ordered by ability than real selection.
- **The surface is flat; the rest are model questions:**
  1. **The start's order** (and the rest's +0.0005): moves come at random places from riders drawn by rate; real moves come where the
     race is hard and from the riders who can (TASK-75: real moves select by ability). Draw who attacks, and where, by ability and by
     the course (the attacker's bests against the group's, the climb's place), fitted on real moves (`fm`).
  2. **Breaks fly, the field fragments:** real lone leaders dangle 3–4 s ahead and are caught (0.24–0.38 within 1 km), the sim's lead
     9–12 s and stay; real fields are one bunch behind them (a block of 6+ at 1 km marks in the last third 0.31, the sim 0.23). More moves make
     both worse (M3, M6). TASK-75's next steps stand: the lone attacker eases once clear (real 0.93–0.95 × CP, the sim 1.20), the chain
     behind rides as one group, riding off the front as a group decision.
  3. **Comebacks by the sim's own paces:** riders 2–5 s behind at % marks come back too seldom (0.37 against 0.41) and 3+ min old gaps
     too often (0.62 against 0.41); no regroup setting moves the first without the second. The pace of a group just behind should be
     the group ahead's plus its decision, not its own table pace.
  4. Moves on long climbs (1.1 per climb against 1.95) and short moves on climbs that drop too many (TASK-75); the third sample's flat
     courses (+0.0034, n.s.) and the start.

Scratch (none in git): `t76/`.
- `qv.sh`, `qchain.sh`, `q1`–`q4.list`, `q-*.txt` (the fold A yardsticks per variant), `fchain.sh`, `f1`–`f4.list`, `brun.sh`, `big/`,
  `search.log`: the retune. `ysuite.sh`, `ysq.sh`, `lrun.sh`, `mk.sh` + `envs.pl` (the mirror), `py/` (TASK-74's and 75's `key.py`,
  `sm.py`, `fmk.py`, `lk2.py`, `s75.py`; `c3s.py`), `ab/`, `cb/`, `cu/`, `fm/`, `lc/`, `ys/` (real and the head linked from `t75`):
  the yardsticks.
- `runbig.sh`, `gate.sh`, `same.py`, `rep-*.txt`, `yard-base.mjs` (sim-w1-default), `yard-fin.mjs`, `gbig/` (`tr-fin`, `H`, `b307`,
  `c3`, `rep-*`), `gate-held.txt`, `gate-cb.txt`, `gate-307.txt`, `gate-c3.txt`: the temperature and the gate (TASK-73's `g73.py`
  against `t73/gbig/G`, `b307-G`, `c3-G`). `inno/`: Innsbruckring.

## TASK-77: breaks that dangle, and a field that fragments (14 Nov): on branch task-77-breaks

**Outcome.** Lone leaders, the chase behind them and riding off the front were read real against the sim on TASK-63's training
folds (A to fit, B to check; none of the 2,785, the 307 or the third sample) through TASK-75's `lc.ts` (every rider's crossing time,
power ÷ CP and W′ at 250 m marks), with two new readings (`br1.py`: every lone leader from the mark they first ride alone, ≥ 2 s
clear, followed 3 km; `br2.py`: the front chain on flat ground splitting without a move). **Real lone leaders dangle because they ease
and the chain behind stays one group:** after a move of theirs they ride 1.28 × CP over the split, then 1.00 / 0.97 / 0.95 × CP
500 m / 1 km / 2 km on, the chain behind 0.86–0.83, and their lead grows a median 1.6 s a km from 2–5 s (caught within 1 km 0.48);
the first chasing chain holds 0.68 of the riders behind. **The sim's fly for two reasons, one of them a fault:** the attacker rode
the whole drawn move at ~1.45 × CP once alone (1.06 × CP 500 m on, the lead +5 s a km from 2–5 s), and a move's picks (w2MoveOff)
splintered: each second every pick but the fastest left their group again (38 drop events per race-run for 9 picks), so they
rode on as riders alone, the chase behind a lone leader was 3.3 chains (real 2.5) and the field in the last third 0.49 chains per
rider (real 0.41). **Built:** the picks ride on as one group once only they are left, and a lone attacker 3 s clear of the group
behind rides the rest of the move at no more than 0.95 × CP (`racing.ts` EASE). The field's shape moves to real (chains per rider
0.49 → 0.43, real 0.41; a block of 6+ at 1 km marks in the last third 0.23 → 0.28, real 0.31), the chase at the split to real
(0.57 → 0.70 of the riders behind, real 0.68), the move's lone leaders' catches and leads halfway to real; lone leaders at 1 km
marks stay too few (0.26 → 0.24 in the last third, real 0.33). **Riding off the front as a group decision** (the front group lets
its head go, together, at the real rate) put the flat roll-offs at the real rate but lost on the forecast and the order within
the front: removed. The forecast: fold A −0.0007 [−0.0019, +0.0006], fold B −0.0007 [−0.0020, +0.0007] against sim-w1-default.
Committed on `task-77-breaks`, not gated (TASK-79 retunes and gates TASK-77 and 78).

### Real lone leaders, the chase and riding off the front (`br1.py`, `br2.py` on `lc`; 1,240 / 1,240 races, folds A / B; 250 m marks, 10 % in to 1.5 km out)

An episode starts at the first mark a rider is alone at the front, ≥ 2 s clear, having been in a chain of 2+ the mark before; kind as
TASK-75 (move: their move launched 120 s before to 5 s after; climb: within 250 m of a listed climb; else flat).

| fold A (B in brackets) | move | climb | flat |
|---|---|---|---|
| per race-run | 0.83 (0.81) | 0.31 (0.31) | 0.44 (0.41) |
| alone 500 m / 1 km / 3 km on | 0.57 / 0.45 / 0.31 (0.57 / 0.46 / 0.33) | 0.62 / 0.56 / 0.43 | 0.56 / 0.49 / 0.39 (0.61 / 0.52 / 0.39) |
| caught by then (in the chain behind) | 0.42 / 0.51 / 0.55 | 0.34 / 0.38 / 0.44 | 0.43 / 0.46 / 0.47 |
| lead if alone, median s: at the split / 500 m / 1 km / 3 km | 2.6 / 5.1 / 6.5 / 11.0 | 2.8 / 6.7 / 8.7 / 13.3 | 2.4 / 4.4 / 5.7 / 8.1 |
| the leader's P/CP: split / 500 m / 1 km / 2 km / 3 km | 1.28 / 1.00 / 0.97 / 0.95 / 0.92 | 1.12 / 1.01 / 0.95 / 0.89 / 0.89 | 1.00 / 0.96 / 0.93 / 0.94 / 0.92 |
| the first chasing chain's P/CP, same marks | 0.99 / 0.86 / 0.83 / 0.85 / 0.84 | 1.02 / 0.92 / 0.87 / 0.82 / 0.85 | 0.82 / 0.81 / 0.81 / 0.84 / 0.81 |
| at the split: chains behind / the first chasing chain's riders, its share of those behind | 2.5 / 5.6, 0.68 | 3.7 / 3.4, 0.42 | 2.8 / 4.8, 0.59 |
| the chain they left: riders, the leader's place (0 head), CP/kg ÷ its median | 7, 0.12, 1.014 | 3, 0.13, 1.028 | 6, 0.04, 1.017 |

- **The gap once clear, from any lone lead** (1 km on): 2–5 s caught 0.48 (B 0.46), else +1.6 s (q25 +0.1, q75 +4.8); 5–10 s 0.17,
  +1.8 s; 10–20 s 0.04, +2.5 s; 20 s+ 0.00, +4.7 s. With or without an opponent of the leader in the first chasing chain alike
  (2–5 s: 0.48 / 0.52; the chase is the chain, not the other team).
- **Riding off the front** (`br2.py`: the front chain of 3+ on flat ground, no move launched by its riders in the 120 s before; 5.0 km
  of it per race-run): its head alone ahead at the next mark 0.032 per km (B 0.029), 0.055 / 0.028 / 0.028 per km for chains of
  3–4 / 5–8 / 9+, even over the race; 2–3 riders off 0.018. It is the chain easing, not the head attacking: the chain 0.84 → 0.80 ×
  CP over the two marks before, 0.76 after (a chain that stays whole 0.76–0.77), the head 0.94 → 0.96; the rest stay one group (0.98
  of them in the largest piece); the head's teammates in the rest 0.48 (by chance 0.44). The sim: 0.002 per km.

### The sim against real (fold A, 4 runs per race, riders shuffled; fold B in brackets where read)

"Head" is sim-w1-default (df71087), P1 the picks together, "built" P1 + EASE (clearS 3 s, 0.95 × CP).

| | real | head | P1 | built |
|---|---|---|---|---|
| lone leaders at 1 km marks, by third | 0.142 / 0.229 / 0.328 (0.146 / 0.224 / 0.342) | 0.082 / 0.164 / 0.256 (0.081 / 0.165 / 0.258) | 0.096 / 0.181 / 0.273 | 0.079 / 0.155 / 0.243 (0.078 / 0.157 / 0.237) |
| … their lead, median s, by third | 7.3 / 11.8 / 17.8 | 12.2 / 14.7 / 18.1 | 12.4 / 15.0 / 18.1 | 9.8 / 14.0 / 16.8 (9.0 / 14.6 / 16.5) |
| **last third: largest chain's share / chains per rider** | **0.600 / 0.414** (0.605 / 0.406) | 0.503 / 0.492 (0.499 / 0.492) | 0.560 / 0.432 | **0.560 / 0.432** (0.555 / 0.431) |
| **a block of 6+ at 1 km marks, last third** | **0.311** (0.320) | 0.232 (0.225) | 0.272 | **0.279** (0.275) |
| lone leaders from a move per race-run; alone 500 m / 1 km on | 0.83; 0.57 / 0.45 | 0.51; 0.78 / 0.68 | 0.59; 0.79 / 0.67 | 0.60; 0.71 / 0.56 (B 0.73 / 0.56) |
| … caught 500 m / 1 km on; lead then, s | 0.42 / 0.51; 5.1 / 6.5 | 0.22 / 0.31; 7.6 / 10.6 | 0.21 / 0.32; 8.0 / 11.1 | 0.29 / 0.43; 6.1 / 8.0 (B 0.27 / 0.43; 5.9 / 7.8) |
| … the chase at the split: share of those behind / chains behind | **0.68 / 2.5** | 0.57 / 3.3 | 0.71 / 2.5 | **0.71 / 2.5** (0.70 / 2.5) |
| … P/CP 500 m on, leader / chase | 1.00 / 0.86 | 1.06 / 0.91 | 1.04 / 0.83 | 0.94 / 0.81 |
| from a lead of 2–5 s, 1 km on: caught; lead change if not | 0.48; +1.6 s | 0.44; +5.1 s | 0.47; +5.5 s | 0.53; +3.5 s (B 0.54; +3.4 s) |
| lone leaders on a climb / on the flat per race-run | 0.31 / 0.44 | 0.14 / 0.05 | 0.14 / 0.05 | 0.14 / 0.06 |
| … the chase at the split, share of those behind (climb / flat) | 0.42 / 0.59 | 0.22 / 0.22 | 0.25 / 0.31 | 0.25 / 0.36 |
| the front chain on the flat: head off / 2–3 off per km | 0.032 / 0.018 | 0.002 / 0.002 | 0.002 / 0.001 | 0.003 / 0.001 |

- **The picks splintered** (head: 38.4 pick drop events per race-run for 9.2 distinct pick-minutes, `drops` from TASK-72's hook): a pick
  was `hold 0, dropped` for the move's length, so in a group of picks every rider but the one setting its pace dropped again each
  second. Riding on together once only picks are left (P1) is most of the field's shape moving to real.
- **EASE's clearS and power** (fold A, `vs.py`): ending the move when 2 / 3 / 5 s clear (the attacker at their table pace, the move's
  picks let go) over-caught (caught 500 m on 0.63 / 0.57 / 0.24 at 2–3 s, real 0.42) and halved the lone leaders (last third 0.16 /
  0.19); eased to 1.0 / 0.95 × CP at 3 s or 1.0 at 2 s, 0.27–0.32 caught and leads 5.8–6.4 s, lone leaders 0.24–0.25. Built: 3 s, 0.95.
- **Still off:** lone leaders are three quarters of real (0.24 against 0.33 in the last third), because the sim has a third of the
  real climb and flat ones (0.14 / 0.06 against 0.31 / 0.44 per race-run): its climbs' drops leave the chase in pieces (0.25 of
  those behind in the first chain, real 0.42) and its front chains don't let their heads go; once clear the lead still grows twice
  the real rate (+3.5 s a km from 2–5 s, real +1.6).

### The yardsticks (TASK-72's suite and TASK-74/75's rows; fold A, fold B in brackets where read; the sim 2–30 runs per race, riders shuffled)

| | real | head | built |
|---|---|---|---|
| moves per race-run (fm, launch group 3+) | 10.31 | 9.20 | 10.50 |
| out 30 s after a move off the climbs, early / from halfway / last 10 % | 0.130 / 0.145 / 0.132 | 0.120 / 0.141 / 0.136 | 0.117 / 0.134 / 0.127 |
| moves on listed climbs: out 30 s on, before / from halfway | 0.197 / 0.252 | 0.237 / 0.334 | 0.214 / 0.313 |
| **the move's picks: gap at its end q25 / median / q75, s; still out 30 / 120 s on** | 3.4 / 4.9 / 7.9; 0.75 / 0.62 | 5.0 / 8.4 / 13.5; 0.80 / 0.71 | **4.4 / 6.3 / 9.6; 0.77 / 0.63** |
| … their P/CP over the first 10 s / after | 0.89 / 1.01 | 0.86 / 0.84 | 0.83 / 0.79 |
| holders × CP | 1.00 | 0.98 | 0.98 |
| climbs out w/o a move / with a move, < 1 / 1–3 / 3+ min | 0.067 / 0.110 / 0.320; 0.152 / 0.262 / 0.483 | 0.063 / 0.101 / 0.332; 0.150 / 0.256 / 0.503 | 0.058 / 0.088 / 0.347; 0.154 / 0.253 / 0.482 |
| 1 km marks, 2–5 s back 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.42 / 0.41 | 0.40 / 0.45 / 0.62 | 0.38 / 0.52 / 0.64 |
| … 5–15 s | 0.11 / 0.11 / 0.13 | 0.08 / 0.08 / 0.08 | 0.11 / 0.09 / 0.08 |
| behind the block at a % mark, back by the next: < 5 / 5–15 s | 0.412 / 0.138 | 0.367 / 0.165 | **0.439** / 0.182 |
| … at a top: < 5 / 5–15 s | 0.437 / 0.139 | 0.429 / 0.141 | 0.441 / 0.150 |
| **the block 1 km out** (700 races) / last-km races at the last climb's foot | **3.21** / 3.62 | 3.16 / 3.32 | **3.51** / 3.69 |
| the comebacks' score (`key.py`) | | 7.1 | 15.2 |

- **Nearer real:** the picks (their gap at the move's end 8.4 → 6.3 s, real 4.9; still out 2 min on 0.71 → 0.63, real 0.62: TASK-73's
  to 76's "the move's picks stay out" was the splintering); riders under 5 s behind at % marks back by the next (0.37 → 0.44, real
  0.41); the climbs with a move; the move rate (9.2 → 10.5 per race-run, real 10.3: groups of picks now launch moves of 3+).
- **Away from real:** the block 1 km out overshoots (3.16 → 3.51, real 3.21) and 5–15 s gaps come back a little too often at % marks
  (0.165 → 0.182, real 0.138): picks riding together come back as a group; 2–5 s gaps 1–3 min old come back 0.52 (real 0.42). The
  comebacks' score rises with these (7.1 → 15.2). REGROUP_74's 5–15 s chance and "again" were fitted on the splintered picks: TASK-79's
  retune.

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown; `s77.py`)

The head was re-run with today's temperature (TASK-76's `rg10` runs were made before it was refitted; the sim reproduces exactly:
places and raw chance identical on 12 of 12 races). The built's committed code reproduces its runs (12 of 12 fold A races, every
checkpoint).

| | fold A | last km / rest (476 / 924) | fold B | last km / rest (512 / 888) |
|---|---|---|---|---|
| P1 (picks together) against the head | −0.0006 [−0.0018, +0.0007] | −0.0021 \* / +0.0002 | −0.0002 [−0.0016, +0.0011] | −0.0011 / +0.0002 |
| + EASE against P1 | −0.0001 [−0.0005, +0.0003] | −0.0001 / −0.0001 | −0.0005 [−0.0009, −0.0000] \* | −0.0008 \* / −0.0003 |
| **built (P1 + EASE) against the head** | **−0.0007 [−0.0019, +0.0006]** | −0.0021 / +0.0001 | **−0.0007 [−0.0020, +0.0007]** | −0.0019 / −0.0000 |
| + riding off the front (ROLL) against the built | +0.0002 [−0.0001, +0.0005] | +0.0001 / +0.0002 | +0.0001 [−0.0003, +0.0004] | +0.0002 / −0.0001 |

As counted −0.0005 / −0.0006. By checkpoint the built gains at 25 % and 50 % (A −0.0022 / −0.0011, B −0.0030 / −0.0012; last-km races
−0.0033 / −0.0051, −0.0073 / −0.0032), nothing from 75 % on. **The riders' order:** the order within the real front group from the start
+0.05 to +0.06 \* on both folds and both halves (A last km 0.098 → 0.148, rest 0.155 → 0.218); place Spearman from the start on fold A's
last-km races +0.017 \*; in the front group (AUC) from the start on the rest −0.007 \* / −0.010 \*; from 90 % on everything within ±0.01.
The front group at the line from the start: last-km races 2.22 → 2.44 (real 2.43), 2.25 → 2.46 (2.19); the rest 2.98 → 3.31 (2.67),
2.98 → 3.30 (2.64): bigger fronts (the picks come back as a group).

### Tried and removed

**Riding off the front as a group decision** (ROLL, `rollOff` in racing.ts; fold A `lc`). Per second a front group of 3+ off the listed
climbs (and 250 m around them), 10 % in to 1.5 km out, no move under way, let its head ride off with a chance per km by its size, the
head at 0.95 × CP for 60 s (a "move" for letMovesGo: the regroup decides once it is over), the rest dropping together in that second as
one group at their pace (TASK-75's ROLL dropped them one by one and broke the chain up). At 0.055 / 0.028 / 0.028 per km the sim's roll-offs
were half the real (0.017 per km); at twice that (R3) real (0.029 against 0.032): flat lone leaders 0.06 → 0.23 per race-run (real 0.44),
the chase behind them one group (0.54 of those behind, real 0.59), lone leaders in the last third 0.24 → 0.31 (real 0.33), but the
field in the last third in more pieces (a block of 6+ 0.28 → 0.25, real 0.31), and the forecast +0.0002 / +0.0001 against the built,
the order within the front from the start −0.028 \* (A, last km) and −0.020 \* (B, the rest): removed. At 1.0 × CP for 30 s (R2, `lc` only)
the lone leaders came out as at 0.95 × CP for 60 s.
What it shows: real roll-offs are a chain easing, and its head is no better a pick than another rider (CP/kg × 1.017); the sim's
roll-off draws a lone leader at random, and the forecast reads it as noise in who leads. Its place is TASK-78 (who attacks and where):
the roll-off as the chain easing and someone of the head's ability staying on.

**EASE ending the move** (above): the lone attacker at their pace once 2–5 s clear, the picks let go with it: lone leaders halved,
over-caught; not run on the forecast.

### What was built (on `task-77-breaks`)

- **`racing.ts` policy:** a move's pick (w2MoveOff, TASK-72) still leaves the move's riders (`hold 0, dropped`) while any rider not
  dropped by a move is in their group; once only picks are left they ride on together at the group's pace (`groupPower`, hold as any
  group). **EASE** `{ clearS: 3, f: 0.95 }`: a natural move's attacker alone in their group and clearS ahead of the head of the group
  behind rides the rest of the move at no more than f × CP (fitted on fold A's lone leaders, checked on B).
- **`options.ts`:** X5's note. Tests: `plan-behaviour` — a lone attacker clear of the rivals rides a 4-minute move eased (EASE against
  none); R2's lead test with EASE off (it is about the rivals). `npm test` (fixtures linked from the main checkout) and `tsc` pass.

### What it means, and next

- **The fragmenting field was a fault in the picks, not the race:** a move's picks rode on as singletons. Together, the field's shape
  in the last third, the chase behind a lone leader and the picks' gaps and comebacks move to real, and the forecast gains (−0.0007 on
  both folds, n.s.; the order within the front from the start +0.05 \*). Lone attackers ease once clear and their breaks dangle more
  (caught 0.43 within 1 km, real 0.51; the lead 6 s, real 5).
- **For TASK-78 (who attacks and where):** lone leaders are still a third of the real on climbs and a tenth on the flat. Real flat
  roll-offs are the front chain easing (0.84 → 0.76 × CP) with its head staying on at 0.94–0.96; drawn at random (ROLL) they cost the
  order. Draw who rolls (and who attacks) by ability and by where the chain eases; the reading is `br2.py` (3–4 riders 0.055 per km,
  5+ 0.028). Climbs' lone leaders need the chase behind to be one group after a climb's selection (0.25 of those behind, real 0.42).
- **For TASK-79 (retune and gate):** REGROUP_74's 5–15 s chance (0.15) and "again" (0.4) and SIT_UP were fitted on the splintered
  picks: the block 1 km out now overshoots (3.51, real 3.21), 5–15 s gaps come back 0.18 at % marks (real 0.14) and 2–5 s gaps 1–3 min
  old 0.52 (real 0.42). EASE's clearS / f sit on a flat surface (1.0 / 0.95, 2 / 3 s within ±0.03 on the catches). The front at the
  line from the start rose on the rest (2.98 → 3.31, real 2.67).

Scratch (none in git): `t77/`.
- `lc/` (`lc.ts` from TASK-75; `out/real*`, `h` (= t76's R10), `hB`, `P0` (PICKS off: the head, 4,960 of 4,960 runs identical), `P1`,
  `F2` (= `fin`), `finB`, `R3`), `py/` (`br1.py` lone leaders, `br2.py` riding off the front, `vs.py` the summary, `s77.py` the forecast,
  t76's `key.py`, `sm.py`), `fm/`, `ab/`, `cb/`, `cu/`, `ys/` (TASK-72's suite, `*fin*`), `mk.sh` + `envs.pl` (the mirror: PICKS_TOGETHER,
  EASE, ROLL from env), `lrun.sh`, `lv.sh`, `brun.sh`, `fc.sh`, `ysuite.sh`, `big/` (`A|B-h`, `P1`, `F2`, `R3`), `search.log`.

## TASK-78: who attacks, and where, by ability and course (14 Nov): on branch task-78-movers

**Outcome.** Who launches real moves and where was read on TASK-63's training folds (A to fit, B to check; none of the 2,785, the
307 or the third sample) through TASK-75's `lc` (now with the moves from pairs and W′/kg), with a conditional logit over each move's
launch group (`mv1.py`), the moves per chain-km by place on the course and the chain's size (`mv2.py`, `mv3.py`) and the roll-offs'
riders (`ro1.py`). **Real movers are the punchy, not the strong:** within the launch group the 1-min and 5-min bests ÷ CP decide
(+0.71 / +1.33 per ln unit), CP/kg doesn't (+0.28 n.s.; by CP/kg alone the weaker move more, −1.0), and a move comes from the fresh
(W′ +0.40), from riders with fewer teammates around (−0.21) and from those who have moved already (+0.62 a move: half the riders never
move in a race, 15 % three times or more). The sim drew its movers by rate alone (every coefficient 0, the count per rider Poisson).
TASK-76's reading of the start's loss ("moves placed at random select less by ability") is not borne out: real moves don't come from
the strong. **Where:** real moves come at the foot of a race's short climbs and all the way up its long ones (0.6 per chain-km, the
sim 0.25–0.35), half as often from a pair as from a group of five and no more from ten than from five (the sim's rate grew with every
rider); and a fault: a plan's place a rider passed while dropped (on a climb, by a move) was kept and launched when they could again,
just past the top (after a long climb 0.54 moves per chain-km, real 0.30). **Roll-offs** (TASK-77's handover) are by the chain's
stronger riders (the roller's ln CP/kg against the chain's +5.9 on A, +1.4 n.s. on B), at its head and having worked (W′ −3.7), and
come where the chain rides hard (0.045 per km at 0.9 × CP+, 0.024 under 0.7), not where it eases. **Built:** a plan's place passed
while a rider couldn't move is gone; the move a plan puts at a place is launched by the group's mover, drawn by the fit (MOVERS); the
front lets a rider roll off at TASK-77's rate, drawn by CP/kg (MOVERS.roll). The movers read as real ones on the same logit, roll-offs
to the real rate and rider, lone leaders in the last third to real (0.24 → 0.32, real 0.33), the chase behind a flat lone leader one
group (0.36 → 0.57 of those behind, real 0.59), the block 1 km out to real (3.51 → 3.22, real 3.21). **Tried and removed:** moves
launched by the group with a hazard by place and size (their places and counts to real, the forecast +0.0006 / +0.0005 against the
fix, losing at 25–50 % and in who is in the front from the start), and the plans' places weighted to the real places. The forecast
against TASK-77's head: fold A +0.0005 [−0.0003, +0.0013], fold B −0.0002 [−0.0010, +0.0007]; against sim-w1-default −0.0002 / −0.0009.
Committed on `task-78-movers` (from `task-77-breaks`), not gated (TASK-79 retunes and gates TASK-77 and 78).

### Who moves (`mv1.py` on `lc`; conditional logit over each move's launch group of 3+, the attacker against the rest; fold A, B in brackets)

Features per rider: ln CP/kg, ln (1-min best ÷ CP), ln (5-min best ÷ CP) (each against the group's median; as scouted, the sim's
`bestFor`), W′ left at the 250 m mark before the launch, the share of teammates among the group's others, their own moves so far in the
race (to 3).

| | real (13,111 / 13,440 moves) | TASK-77's head (`bA`) | built |
|---|---|---|---|
| ability alone: ln CP/kg / 1-min ÷ CP / 5-min ÷ CP | +0.22 / +1.06 / +1.74 (+0.33 / +1.42 / +1.77) | +0.14 / +0.11 / −0.01 | +0.34 / +0.86 / +1.86 (+0.45 / +0.92 / +1.78) |
| **all: ln CP/kg / 1-min / 5-min / W′ / teammates / own moves so far** | **+0.28 / +0.71 / +1.33 / +0.40 / −0.21 / +0.62** (+0.40 / +0.96 / +1.50 / +0.42 / −0.28 / +0.65) | −0.05 / +0.08 / +0.01 / +0.34 / −0.00 / −0.05 | **+0.35 / +0.69 / +1.49 / +0.44 / −0.24 / +0.64** (+0.44 / +0.71 / +1.43 / +0.44 / −0.19 / +0.64) |
| ln CP/kg alone; the rider's rank in the field (0 strongest) alone | −1.04 / +0.19 (−0.92 / +0.28) | | |
| moves per rider and race: none / 1 / 2 / 3+ (mean, variance) | 0.49 / 0.24 / 0.12 / 0.15 (1.16, 3.18) | 0.33 / 0.35 / 0.21 / 0.12 (1.16, 1.22) | 0.47 / 0.26 / 0.12 / 0.14 (1.08, 2.14) |

- **Not the strong:** by CP/kg alone a rider 5 % weaker than their group moves 5 % more often; within ability it is the anaerobic
  side (the bests over CP). The rank in the field adds nothing over the group's (+0.12 n.s. with the rest).
- The place in the group's order (the analysis's, −1.75: movers launch from its front) has no counterpart in the engine's member order
  and is left out. The movers' power ÷ CP on the first 250 m after the launch grows with their CP/kg and 5-min best against the field's
  (`mp1.py`: +0.26 / +0.39 per ln unit on A, +0.15 / +0.20 on B; the sim ~0.03 / 0.01), a crude reading (the segment holds the
  launch's lead-in): not built.

### Where (`mv3.py` on `lc`; moves per chain-km of 2 s chains of 2+ at every 250 m mark; fold A)

| | real (B) | TASK-77's head | built | the hazard (removed) |
|---|---|---|---|---|
| moves per race-run (chains 2+) | 12.43 (12.71) | 12.05 | 11.18 | 12.64 |
| off the climbs, by tenth | 0.35 0.45 0.40 0.35 0.34 0.34 0.32 0.31 0.30 0.28 | 0.48 0.45 0.34 0.37 0.36 0.35 0.33 0.32 0.30 0.22 | 0.46 0.43 0.33 0.35 0.35 0.33 0.31 0.32 0.29 0.22 | 0.36 0.46 0.40 0.35 0.33 0.34 0.31 0.31 0.29 0.27 |
| the 500 m before a foot: climbs < 1 / 1–3 / 3+ min | 0.47 / 0.48 / 0.33 | 0.35 / 0.33 / 0.29 | 0.32 / 0.32 / 0.27 | 0.46 / 0.49 / 0.32 |
| on a climb < 1 min, by fifth of the way up | 1.16 1.07 0.65 0.35 0.17 | 1.02 0.90 0.64 0.40 0.23 | 1.00 0.86 0.58 0.35 0.17 | 1.05 1.10 0.77 0.40 0.25 |
| … 1–3 min | 1.32 0.70 0.58 0.60 0.34 | 0.88 0.70 0.38 0.39 0.52 | 0.86 0.67 0.36 0.38 0.37 | 1.29 0.75 0.55 0.59 0.38 |
| … 3+ min | 0.63 0.49 0.62 0.55 0.61 | 0.35 0.25 0.30 0.24 0.48 | 0.32 0.24 0.30 0.24 0.29 | 0.62 0.48 0.59 0.52 0.54 |
| **the 500 m past a top: < 1 / 1–3 / 3+ min** | 0.36 / 0.35 / **0.30** | 0.26 / 0.33 / **0.54** | 0.24 / 0.25 / **0.18** | 0.35 / 0.33 / 0.31 |
| by the chain's size: 2 / 3 / 4 / 5 / 6 / 7 / 8 / 9 / 10 | 0.26 0.32 0.32 0.44 0.50 0.47 0.48 0.53 0.50 | 0.15 0.23 0.30 0.37 0.43 0.51 0.53 0.62 0.63 | 0.14 0.21 0.26 0.34 0.40 0.46 0.50 0.58 0.61 | 0.26 0.32 0.33 0.45 0.50 0.47 0.49 0.54 0.51 |

- **The saved-up plans:** a rider's planned place passed while they rode dropped (W2's climb draw, a move's pick) waited in the plan
  and was launched the moment they could, just past the top: the 0.54 past a long top. Dropping them takes the moves per race-run
  from 12.05 to 11.29 (the built 11.18; fm, launch groups of 3+: 10.50 → 9.87, real 10.31), the long climbs' fifths stay at half the real: a rider's plan can't place a move where the rider rides alone or dropped,
  and real moves there come from whoever is still in the chain.
- **The hazard** (removed, below) put every place and size at the real rate; the plans' places weighted to the real places
  (removed) moved the long climbs only to 0.42 / 0.31 / 0.37 / 0.32 / 0.32.

### Riding off the front (`ro1.py`: TASK-77's `br2.py` roll-offs; conditional logit of the roller against the front chain)

| | real A (B) | TASK-77's head | built |
|---|---|---|---|
| roll-offs per front-chain km on the flat | 0.032 (0.029) | 0.003 | 0.032 (B 0.033) |
| the roller: ln CP/kg against the chain's; + W′, teammates | +5.9 (1.3); W′ −3.7, +1.5 (+1.4 (1.2); −3.8, +1.1) | | +6.2 (0.6) |
| per km by the chain's P/CP the mark before: < 0.7 / 0.7–0.8 / 0.8–0.9 / 0.9+ | 0.024 / 0.028 / 0.040 / 0.045 (0.017 / 0.029 / 0.038 / 0.037) | | |
| per km by its change over the mark: < −0.1 / … / > +0.1 | 0.047 / 0.024 / 0.023 / 0.026 / 0.047 | | |

The roller is the head of the chain (its place −9.7) and has spent more (W′ −3.7: the work at the front), and is its stronger rider;
roll-offs come where the chain rides hard or changes pace, not where it has eased (TASK-77's 0.84 → 0.76 was the chain after the
split). Built at TASK-77's R3 rate (0.11 / 0.056 / 0.056 per km by the front's size 3–4, 5–8, 9+), the roller drawn by e^(2.6 · ln
CP/kg) (2.6 reads +6.2 on the same logit; 5.85 read +9.1).

### The sim against real (fold A, `lc` 4 runs per race, riders shuffled; fold B in brackets where read)

"TASK-77" is its head (e90a866), "built" this branch's head.

| | real | TASK-77 | built |
|---|---|---|---|
| **lone leaders at 1 km marks, by third** | 0.142 / 0.229 / 0.328 (0.146 / 0.224 / 0.342) | 0.079 / 0.155 / 0.243 (0.078 / 0.157 / 0.237) | **0.102 / 0.211 / 0.323** (0.095 / 0.212 / 0.337) |
| … their lead, median s | 7.3 / 11.8 / 17.8 | 9.8 / 14.0 / 16.8 | 9.8 / 14.2 / 16.5 |
| lone leaders per race-run: move / climb / flat | 0.83 / 0.31 / 0.44 (0.81 / 0.31 / 0.41) | 0.60 / 0.14 / 0.06 | 0.61 / 0.16 / **0.25** (0.61 / 0.16 / 0.25) |
| the chase at the split, share of those behind: move / climb / flat | 0.68 / 0.42 / 0.59 | 0.71 / 0.25 / 0.36 | 0.71 / 0.31 / **0.57** (B 0.55, real 0.59) |
| from a lead of 2–5 s, 1 km on: caught; lead change if not | 0.48; +1.6 s | 0.53; +3.5 s | 0.49; +3.5 s |
| last third: largest chain's share / chains per rider | 0.600 / 0.414 | 0.560 / 0.432 | 0.566 / 0.430 |
| a block of 6+ at 1 km marks, last third | 0.311 (0.320) | 0.279 (0.275) | **0.253** (0.251) |
| climbs out of the block, w/o a move: < 1 / 1–3 / 3+ min | 0.067 / 0.110 / 0.320 | 0.058 / 0.088 / 0.347 | 0.060 / 0.089 / 0.373 |
| … with a move | 0.152 / 0.262 / 0.483 | 0.154 / 0.253 / 0.482 | 0.162 / 0.259 / 0.492 |
| climbs with a move / moves per climb, by class | 0.27 / 0.52 / 0.85; 0.31 / 0.72 / 1.95 | 0.29 / 0.47 / 0.69; 0.36 / 0.67 / 1.18 | 0.29 / 0.47 / 0.68; 0.35 / 0.63 / 0.94 |

### The yardsticks (TASK-72's suite and TASK-74/75's rows; fold A, fold B in brackets where read; the sim 2–30 runs per race, riders shuffled)

| | real | sim-w1-default | TASK-77 | built |
|---|---|---|---|---|
| moves per race-run (fm, launch group 3+) | 10.31 | 9.20 | 10.50 | 9.87 |
| out 30 s after a move off the climbs, early / from halfway / last 10 % | 0.130 / 0.145 / 0.132 | 0.120 / 0.141 / 0.136 | 0.117 / 0.134 / 0.127 | 0.124 / 0.133 / 0.145 |
| moves on listed climbs: out 30 s on, before / from halfway | 0.197 / 0.252 | 0.237 / 0.334 | 0.214 / 0.313 | 0.232 / 0.320 |
| the move's picks: gap at its end q25 / median / q75, s; still out 30 / 120 s on | 3.4 / 4.9 / 7.9; 0.75 / 0.62 | 5.0 / 8.4 / 13.5; 0.80 / 0.71 | 4.4 / 6.3 / 9.6; 0.77 / 0.63 | 4.3 / 6.1 / 9.1; 0.80 / 0.66 |
| holders × CP | 1.00 | 0.98 | 0.98 | 0.97 |
| 1 km marks, 2–5 s back 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.42 / 0.41 | 0.40 / 0.45 / 0.62 | 0.38 / 0.52 / 0.64 | 0.37 / 0.49 / 0.63 |
| behind the block at a % mark, back by the next: < 5 / 5–15 s | 0.412 / 0.138 | 0.367 / 0.165 | 0.439 / 0.182 | 0.422 / 0.172 |
| … at a top: < 5 / 5–15 s | 0.437 / 0.139 | 0.429 / 0.141 | 0.441 / 0.150 | 0.406 / 0.126 |
| **the block 1 km out** (700 races) / last-km races at the last climb's foot | **3.21** / 3.62 | 3.16 / 3.32 | 3.51 / 3.69 | **3.22** / 3.34 |
| the comebacks' score (`key.py`) | | 7.1 (8.2) | 15.2 (16.8) | 12.4 (10.5) |
| the climbs' error (`s72.py`); drops by ability (AUC) | ; 0.731 | 12.2 (21.7); 0.687 | 11.5 (20.9); 0.696 | 10.6 (20.6); 0.693 |

- **Nearer real:** the movers (every coefficient of the logit, the moves per rider); roll-offs (rate and rider) and with them lone
  leaders in the last third and on the flat, and the chase behind a flat lone leader; the block 1 km out (3.51 → 3.22, real 3.21) and
  the comebacks' score; the moves past a long climb's top (0.54 → 0.18, real 0.30: now under).
- **Away from real:** a block of 6+ in the last third (0.279 → 0.253, real 0.311: the roll-offs split the front more often, as TASK-77's
  R3 did); the moves per race-run (10.50 → 9.87, real 10.31: the saved-up plans are gone); moves on long climbs (1.18 → 0.94 per climb,
  real 1.95); riders under 5 s behind at a top back by the next mark (0.441 → 0.406, real 0.437).
- **Unchanged:** short moves on climbs drop too many (out 30 s on before / from halfway 0.232 / 0.320, real 0.197 / 0.252); a lone
  leader's lead still grows +3.5 s a km from 2–5 s (real +1.6); the chase behind a climb's lone leader in pieces (0.31, real 0.42).

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown; `s77.py`)

TASK-77's head (`F2`) reproduces on this branch's bundle with the movers off and the saved-up plans kept (12 of 12 fold A races, every
field). The built's committed code reproduces its runs (12 of 12 fold A races, every field).

| | against | fold A | last km / rest | fold B | last km / rest |
|---|---|---|---|---|---|
| D: the saved-up plans dropped | TASK-77 | +0.0001 [−0.0003, +0.0005] | +0.0000 / +0.0001 | +0.0001 [−0.0003, +0.0005] | −0.0001 / +0.0003 |
| + the movers (MOVERS) | D | +0.0005 [−0.0004, +0.0013] | +0.0011 / +0.0002 | −0.0004 [−0.0012, +0.0004] | −0.0007 / −0.0001 |
| + roll-offs by CP/kg (beta 5.85) | + the movers | −0.0001 [−0.0005, +0.0004] | −0.0004 / +0.0001 | +0.0001 [−0.0004, +0.0005] | +0.0003 / −0.0001 |
| **built** (D + movers + roll-offs, beta 2.6) | **TASK-77** | **+0.0005 [−0.0003, +0.0013]** | +0.0009 / +0.0003 | **−0.0002 [−0.0010, +0.0007]** | −0.0007 / +0.0001 |
| **built** | **sim-w1-default** | **−0.0002 [−0.0016, +0.0013]** | −0.0012 / +0.0004 | **−0.0009 [−0.0023, +0.0006]** | −0.0025 \* / +0.0001 |
| the hazard: movers + where by place and size (removed) | TASK-77 | +0.0006 [−0.0003, +0.0016] | +0.0012 / +0.0003 | +0.0006 [−0.0004, +0.0016] | +0.0011 / +0.0003 |
| … the hazard with the mover at random | TASK-77 | +0.0012 [+0.0001, +0.0021] \* | +0.0023 \* / +0.0006 | +0.0007 [−0.0004, +0.0017] | +0.0007 / +0.0006 |
| … the hazard without "own moves so far" | the hazard | +0.0006 [−0.0000, +0.0011] | +0.0008 / +0.0004 | −0.0001 [−0.0007, +0.0005] | −0.0005 / +0.0001 |
| the plans' places weighted to the real places (removed) | + the movers | −0.0001 [−0.0009, +0.0007] | −0.0001 / −0.0001 | +0.0006 [−0.0003, +0.0014] | +0.0015 \* / +0.0000 |

As counted the built +0.0004 / −0.0001 against TASK-77. By checkpoint against TASK-77: A start −0.0004, 25 % +0.0025, 50 % +0.0008;
B start +0.0006, 25 % −0.0009, 50 % +0.0004; nothing from 75 % on. **The riders' order from the start** against TASK-77: place
Spearman A −0.001 / −0.000, B +0.006 / +0.006 (last km / rest; n.s.); in the front group (AUC) −0.001 / −0.002, −0.002 / +0.000;
the order within it −0.010 / −0.006, +0.018 / +0.023 (n.s.). Against sim-w1-default (the loss TASK-76 left at the start): place
Spearman +0.016 \* (A, last km), +0.011 \* (B, the rest); the order within the front +0.04 / +0.06 \* (A), +0.08 \* / +0.09 \* (B); in
the front group (AUC) on the rest −0.009 \* / −0.010 \*. **The front at the line from the start** to real: last-km races 2.44 → 2.33
(real 2.43), 2.46 → 2.35 (2.19); the rest 3.31 → 3.03 (2.67), 3.30 → 3.04 (2.64) (the roll-offs; the movers alone moved nothing).

- **The movers** tie (A +0.0005, B −0.0004; the start +0.0006 on both folds, n.s.); in the hazard they gained at the start (−0.0020
  on both folds against the hazard with the mover at random) and "own moves so far" with them (−0.0018 / −0.0010 at the start).
- **The hazard** brought the moves' places and counts to real and lost at 25–50 % on both folds (A +0.0014 / +0.0030, B +0.0025 /
  +0.0011) and in who is in the front from the start on the rest (−0.010 \* / −0.007 \*), the front at the line from the start bigger
  (3.31 → 3.46, real 2.67): more moves on the climbs where CLIMB_MOVE's shift (the sim's own, set when its climbs had half the real
  moves) redraws the block, long climbs out of the block 0.50 against a real 0.46 (DROP_SHIFT −0.5 on long climbs moved that
  0.502 → 0.495), and fewer moves in the big groups. Removed; its place is TASK-79's retune with CLIMB_MOVE.shift.

### Tried and removed

- **Moves launched by the group** (the hazard; MOVERS.where / size / behind and `groupMove` in racing.ts). Per second each group of 2+
  launched a move with a hazard per km by where it was (off the climbs by tenth, the 500 m before a foot and past a top by class, on a
  climb by class × fifth), its size (2 … 10) and front or not, raked on fold A's real chains and calibrated in three steps on the sim's
  own reading; the mover drawn by the logit. Every place and size to real (above), lone leaders in the last third 0.24 → 0.28, climbs
  with a move to real (0.30 / 0.54 / 0.86 against 0.27 / 0.52 / 0.85); the forecast +0.0006 / +0.0006 against TASK-77, +0.0012 \* /
  +0.0007 with the mover at random.
- **The plans' places weighted to the real places** (MOVERS.place on attackPlan's bins, two steps of real ÷ sim): the long climbs'
  rate barely moved (a rider's plan can't place a move where they ride dropped or alone) and fold B lost on last-km races (+0.0015 \*).

### What was built (on `task-78-movers`)

- **`racing.ts` naturalAttack:** a plan's place passed while the rider couldn't move (more than 2 s of their group's travel before
  this second) is gone. With MOVERS the move is launched by `mover`: drawn from the group's riders who could go (not ordered otherwise,
  not in a move, not dropped, clear of their sprint) by e^(β·x) × their scouted rate and where they move against the field's (1 with
  the field's typical racing); a counter hash of the run's seed, the plan's rider and the second. `launch` is the move itself (as
  before). **`rollOff`**: the front group of 3+ off the listed climbs (and 250 m around them), 10 % in to 1.5 km out, no move under way,
  lets one rider ride off at f × CP for durS (TASK-77's ROLL), drawn by e^(beta · ln CP/kg); the rest let them go together.
- **`options.ts`:** `movers` (the Movers type) in X5: MOVERS β (an 0.63, b3 1.36, cp 0.33, w 0.05, mates −0.21, again 0.75 to 3:
  set so the sim's movers read as the real ones; the fit's own +0.71 / +1.33 / +0.28 / +0.40 / −0.21 / +0.62), roll (0.11 / 0.056 /
  0.056 per km, 0.95 × CP for 60 s, beta 2.6). X5's note.
- Tests: `plan-behaviour` — the punchy riders of a group launch its moves more often with the movers (0.74 against 0.50 of the first
  breaks); the front lets its stronger rider roll off (none without roll); TASK-77's EASE test rides rider 0's own move (movers off).
  `npm test` (fixtures linked from the main checkout) and `tsc` pass.

### What it means, and next

- **Who moves is not who is strong.** Real movers are the punchy riders of their group, fresh, with few teammates around, and the same
  riders again; the sim's now are. It neither costs nor buys the forecast (a tie on both folds) and doesn't give back TASK-76's
  start: the order lost at the start since TASK-75 is not who attacks. With roll-offs by the stronger rider the front at the line
  from the start, lone leaders and the block 1 km out move to real at no cost.
- **Where moves come is a structure question.** A rider's plan places moves by where they are on the course, not by whether they are
  in a chain then; real moves on long climbs come from whoever is still in the chain (0.6 per chain-km, the sim's 0.3). The group's
  hazard gets that right but loses until the climbs' redraw on a move (CLIMB_MOVE.shift, the sim's own, set on half the real moves)
  is recalibrated with it.
- **For TASK-79 (retune and gate TASK-77 + 78):** (1) the move rate (TYPICAL_67's 0.08 per km: 9.87 per race-run now, real 10.31,
  the saved-up plans gone); (2) roll-offs' rate and power (a block of 6+ in the last third 0.253, real 0.311; flat lone leaders 0.25,
  real 0.44); (3) TASK-77's list (REGROUP_74's 5–15 s chance and "again", SIT_UP, EASE); (4) if the group's hazard is to come back,
  CLIMB_MOVE.shift and DROP_SHIFT with it. Model questions left: short moves on climbs drop too many (0.23 / 0.32 against 0.20 /
  0.25); a lone leader's lead grows +3.5 s a km (real +1.6); the chase behind a climb's lone leader in pieces (0.31, real 0.42).

Scratch (none in git): `t78/`.
- `lc/` (`lc.ts` with the moves from pairs and W′/kg; `out/rlA|rlB` the real readings, `fin8`, `fin8B` the built, `h`, `fin`
  linked from t77; the variants' readings deleted, their summaries `vs-*.json`), `py/`
  (`mv1.py` who moves, `mv2.py` / `mv3.py` where (`mv3.py fit|cal|show`: the hazard's raking and calibration), `pl.py` the places'
  weights, `ro1.py` the rollers, `mp1.py` the movers' power, `cl.py` the climbs, t77's `vs.py`, `key.py`, `sm.py`, `s77.py`), `fm/`,
  `ab/`, `cb/`, `cu/`, `ys/` (TASK-72's suite: `y-fin8` kept, the rest deleted after reading), `mk.sh` + `envs.pl` (the mirror: MOVERS, NO_MOVERS, ROLL, LATE_PLANS from env),
  `lrun.sh`, `brun.sh`, `fc.sh`, `ysuite.sh`, `chain1`–`4.sh`, `mv-*.json` (the variants' MOVERS), `variants.patch` (the hazard and the
  places' code), `big/` (`A|B-mv`, `b0`, `na`, `who`, `d`, `dw`, `dwp`, `dR`, `fin8`; `F2`, `h` linked), `search.log`.

## TASK-79: TASK-77 and 78 retuned and gated once (14 Nov): landed

**Outcome.** The branch `task-78-movers` (TASK-77: a move's picks ride on as one group, a lone attacker clear eases; TASK-78: a move
launched by its group's mover, roll-offs by the stronger rider, plan places passed while dropped gone) was retuned on TASK-63's
training folds as TASK-76 was (fold A to search, fold B to check, common random numbers; none of the 2,785, the 307 or the third
sample), then gated once under TASK-62's rule against sim-w1-default (X5 at 989aca1). **The Brier surface is flat again, with one
exception: the roll-offs' rate.** × 1.5 (0.165 / 0.084 / 0.084 per km by the front's size) gains on both folds (A −0.0004 \*, B −0.0002);
× 2 gains as much and overshoots the lone leaders. The move rate, REGROUP_74's 5–15 s chance and "again", SIT_UP, EASE and moves by
the whole group (with CLIMB_MOVE.shift and DROP_SHIFT recalibrated) don't agree on both folds: kept as they were / not built. The
temperature was refitted (1.10 / 1.15 / 1.14 → 1.26 / 1.24 / 1.19: the retuned sim is more timid). **On the 2,785 held races: mean
0.11428 → 0.11385 (−0.00043 [−0.0013, +0.0004]) as shown, 0.11451 → 0.11424 (−0.00027) as counted; no course type worse after Holm**
(crit +0.0018, p 0.055). The order within the real front group from the start +0.058 \* (TASK-76's loss there, −0.017 \*, given back
three times over), place Spearman from the start +0.009 \*; who is in the front group from the start −0.006 \*. courseBench −0.0003
(crit +0.0045 \*, Holm-worse there: reported, not a veto), the 307 bench +0.0007, the third sample −0.0015 (all n.s.). Under the rule it
**landed**: merged into sim-w1-default and deployed.

### The retune (training harness, 100 + 70 runs, seed 1; Δ mean Brier as shown against the branch head, TASK-78's built = `t78/big/*-fin8`; `search.log`)

The branch head's runs are TASK-78's `fin8` (the bundle is TASK-78's code for code; its `lc` reading reproduced every summary row).
First every knob on fold A's yardsticks (`qv.sh`: `lc`, `fm`, `cb` 4 / 2 / 4 runs, `ys49` 30 runs; `qs.py`), then the forecasts.

| variant | moves per race-run | block 6+, last third | lone leaders at 1 km marks, by third | flat lone leaders per race-run | block 1 km out | comebacks' score | fold A | fold B |
|---|---|---|---|---|---|---|---|---|
| real | 10.31 | 0.311 | 0.142 / 0.229 / 0.328 | 0.444 | 3.21 | | | |
| head (TASK-78) | 9.87 | 0.253 | 0.102 / 0.211 / 0.323 | 0.252 | 3.22 | 12.4 | | |
| moves 0.085 / 0.09 per km (0.08) | 10.37 / 10.89 | 0.239 / 0.222 | 0.330 / 0.340 last third | 0.259 / 0.246 | 3.15 / 3.07 | 13.1 / 12.9 | +0.0001 (0.085) | −0.0000 |
| **roll-offs × 1.5 (RL15)** | 9.82 | 0.239 | 0.106 / 0.227 / 0.352 | **0.332** | 3.09 | **11.8** | **−0.0004 [−0.0007, −0.0001] \*** | **−0.0002 [−0.0005, +0.0001]** |
| roll-offs × 2 | 9.76 | 0.225 | 0.110 / 0.246 / 0.376 | 0.404 | 2.98 | 11.8 | −0.0004 \* (against RL15 −0.0000) | −0.0001 (+0.0001) |
| roll-offs at 0.9 × CP / at 1.0 × CP for 30 s | 9.87 | 0.259 / 0.258 | 0.306 / 0.305 last third | 0.204 / 0.201 | 3.24 / 3.27 | 13.2 / 13.7 | | |
| REGROUP_74 5–15 s 0.10 / 0.20 (0.15) | 9.81 / 9.90 | 0.243 / 0.264 | 0.332 / 0.312 last third | 0.254 / 0.251 | 3.15 / 3.29 | 13.6 / 15.3 | | |
| REGROUP_74 again 0.25 (0.4) | 9.80 | 0.235 | 0.337 last third | 0.264 | 3.10 | 10.8 | −0.0002 | +0.0002 |
| SIT_UP q 0.7 (0.9) / EASE 2 s, 1.0 × CP (3 s, 0.95) | 9.83 / 9.87 | 0.250 / 0.251 | 0.323 / 0.324 | 0.252 / 0.265 | 3.18 / 3.24 | 14.2 / 11.6 | | |
| K6: 5–15 s 0.2, again 0.25 | 9.84 | 0.244 | 0.328 | 0.264 | 3.17 | 10.7 | +0.0001 | +0.0003 |
| K3: K6 + RL15 | 9.77 | 0.232 | 0.357 | 0.347 | 3.04 | 10.2 | −0.0002 | +0.0001 |
| K1: K3 + 0.085 per km | 10.30 | 0.221 | 0.368 | 0.345 | 2.99 | 12.8 | +0.0001 | +0.0002 |
| moves by the group (TASK-78's hazard), shift 2.2, long climbs' DROP_SHIFT −0.5 (HZcd) | 10.25 | 0.277 | 0.340 | 0.269 | 3.37 | 13.1 | −0.0000 | +0.0008 (last km +0.0017 \*) |

- **Roll-offs:** at × 1.5 flat lone leaders 0.25 → 0.33 per race-run (fold B 0.25 → 0.31; real 0.44 / 0.41), the chase behind them one
  group (0.57 → 0.58 of those behind, real 0.59), climbs' lone leaders 0.16 → 0.17 (real 0.31), the comebacks' score 12.4 → 11.8. The
  front's heads now go 0.045 per km of flat front chain (real 0.032): the flat lone leaders are still short because they are caught as
  often as real ones but are fewer at the split, not because the front lets too few go. The cost: the field in the last third in more
  pieces (a block of 6+ 0.253 → 0.239, real 0.311) and the block 1 km out 3.22 → 3.09 (real 3.21). Slower roll-offs (0.9 × CP, or 1.0 ×
  CP for 30 s) keep the block and lose the lone leaders (0.20 per race-run).
- **The move rate** (TASK-78's advice 1): 0.085 per km is the real count (10.37 per race-run against 10.31) and splits the front further
  (block 6+ 0.239, 1 km out 3.15); on the forecast a tie with a wide interval (A +0.0001 [−0.0009, +0.0011], B −0.0000), as TASK-76's M6.
- **The regroup** (TASK-77's advice): no setting moves the gaps 5–15 s at % marks (0.172, real 0.138) without the block 1 km out; "again"
  0.25 is the comebacks' best single knob (11.8 → 10.8) and splits the folds. SIT_UP and EASE sit on flat surfaces.
- **Moves by the group** (option 4; TASK-78's hazard ported onto the head with Movers.group, the plans' places replaced): with
  CLIMB_MOVE.shift 2.95 → 2.2 and long climbs' DROP_SHIFT −0.5 it is the most realistic set read (moves per race-run 10.25, a block of 6+
  0.277, the block at the last climb's foot 3.46 (real 3.62), short moves on climbs out 30 s on 0.210 / 0.281 (real 0.197 / 0.252), moves
  per long climb 0.94 → 1.58 (real 1.95)) and loses fold B (+0.0008, last-km races +0.0017 \*; A ±0): not built (scratch worktree only).
- **The temperature** (TASK-56's form on TASK-48's 3,200 training races, 300 + 200 runs, `gbig/tr-fin`): k 1.26 / 1.24 / 1.19 (1 from 75
  %); training mean 0.11380 under 1.10 / 1.15 / 1.14, 0.11421 with none, 0.11369 refitted (5-fold CV −0.0005 [−0.0010, −0.0001] \*
  against none). The training races' mean as counted moved 0.11523 → 0.11421 from TASK-76's build to this one.
- Against sim-w1-default on the folds: A −0.0005 [−0.0019, +0.0008], B −0.0011 [−0.0025, +0.0003] (last-km races −0.0018 / −0.0027 \*).
- The final bundle reproduces the tuned runs exactly (12 of 12 fold A races, every checkpoint's places and raw chance).

### The yardsticks against real (fold A, fold B in brackets; the sim 2–30 runs per race, riders shuffled)

"sim-w1-default" from TASK-77's and 78's tables; "TASK-78" the branch head.

| | real | sim-w1-default | TASK-78 | landed |
|---|---|---|---|---|
| lone leaders at 1 km marks, by third | 0.142 / 0.229 / 0.328 (0.146 / 0.224 / 0.342) | 0.082 / 0.164 / 0.256 | 0.102 / 0.211 / 0.323 | 0.106 / 0.227 / 0.352 (0.099 / 0.230 / 0.362) |
| … their lead, median s | 7.3 / 11.8 / 17.8 | 12.2 / 14.7 / 18.1 | 9.8 / 14.2 / 16.5 | 9.7 / 14.2 / 16.5 |
| lone leaders per race-run: move / climb / flat | 0.83 / 0.31 / 0.44 (0.81 / 0.31 / 0.41) | 0.51 / 0.14 / 0.05 | 0.61 / 0.16 / 0.25 | 0.61 / 0.17 / **0.33** (0.59 / 0.18 / 0.31) |
| the chase at the split, share of those behind: move / climb / flat | 0.68 / 0.42 / 0.59 | 0.57 / 0.22 / 0.22 | 0.71 / 0.31 / 0.57 | 0.71 / 0.33 / 0.58 (0.71 / 0.33 / 0.57) |
| from a lead of 2–5 s, 1 km on: caught; lead change if not | 0.48; +1.6 s | 0.44; +5.1 s | 0.49; +3.5 s | 0.49; +3.5 s (0.47; +3.5 s) |
| the front chain on the flat: head off per km | 0.032 (0.029) | 0.002 | 0.032 | 0.045 (0.044) |
| **a block of 6+ at 1 km marks, last third** | **0.311** (0.320) | 0.232 | 0.253 | **0.239** (0.238) |
| last third: largest chain's share / chains per rider | 0.600 / 0.414 | 0.503 / 0.492 | 0.566 / 0.430 | 0.561 / 0.436 |
| moves per race-run (fm, launch group 3+) | 10.31 | 9.20 | 9.87 | 9.82 |
| moves per climb < 1 / 1–3 / 3+ min | 0.31 / 0.72 / 1.95 | 0.35 / 0.65 / 1.10 | 0.35 / 0.63 / 0.94 | 0.35 / 0.63 / 0.94 |
| moves on listed climbs: out 30 s on, before / from halfway | 0.197 / 0.252 | 0.237 / 0.334 | 0.232 / 0.320 | 0.231 / 0.322 |
| climbs out w/o a move / with a move, < 1 / 1–3 / 3+ min | 0.067 / 0.110 / 0.320; 0.152 / 0.262 / 0.483 | 0.063 / 0.101 / 0.332; 0.150 / 0.256 / 0.503 | 0.060 / 0.089 / 0.373; 0.162 / 0.259 / 0.492 | 0.062 / 0.089 / 0.378; 0.161 / 0.260 / 0.500 |
| the move's picks: gap at its end, median s; still out 30 / 120 s on | 4.9; 0.75 / 0.62 | 8.4; 0.80 / 0.71 | 6.1; 0.80 / 0.66 | 6.1; 0.80 / 0.66 |
| 1 km marks, 2–5 s back 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.42 / 0.41 | 0.40 / 0.45 / 0.62 | 0.37 / 0.49 / 0.63 | 0.37 / 0.49 / 0.62 |
| behind the block at a % mark / at a top, back by the next: < 5 / 5–15 s | 0.412 / 0.138; 0.437 / 0.139 | 0.367 / 0.165; 0.429 / 0.141 | 0.422 / 0.172; 0.406 / 0.126 | 0.414 / 0.167; 0.401 / 0.124 |
| the comebacks' score (`key.py`) | | 7.1 | 12.4 | 11.8 |
| **the block 1 km out** (700 races) / per-rider Brier of P(in it) | **3.21** | 3.16 / 0.1979 | 3.22 / 0.1987 | 3.09 / 0.1991 |
| last-km races: the block at the last climb's foot | 3.62 | 3.32 | 3.34 | 3.19 |

- **Nearer real:** lone leaders on the flat (0.25 → 0.33, real 0.44) and the chase behind them; the comebacks' score.
- **Away from real:** the field in the last third (a block of 6+ 0.253 → 0.239, real 0.311; chains per rider 0.430 → 0.436), the block 1 km
  out (3.22 → 3.09) and at the last climb's foot (3.34 → 3.19, real 3.62), lone leaders in the last third a little over (0.352, real 0.328).
- **Unchanged, still off:** moves on long climbs (0.94 per climb, real 1.95), short moves on climbs drop too many (0.23 / 0.32), a lone
  leader's lead grows +3.5 s a km from 2–5 s (real +1.6), 3+ min old gaps come back too often (0.62, real 0.41).

### The deciding gate: the 2,785 held races (300 + 200 runs; against sim-w1-default, `t76/gbig/H`; `gate-held.txt`)

The base: TASK-76's gated run of the landed build (sim-w1-default at 989aca1; the sim at df71087 is the same code).

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown (new temperature) | −0.0005 | −0.0001 | −0.0011 | −0.0003 | −0.0003 | −0.0003 | **−0.00043 [−0.0013, +0.0004]** (0.11428 → 0.11385) |
| as counted | −0.0001 | +0.0001 | −0.0008 | −0.0003 | −0.0003 | −0.0003 | −0.00027 [−0.0010, +0.0005] (0.11451 → 0.11424) |

| | n | as shown (one-sided p) | as counted |
|---|---|---|---|
| hilly | 803 | −0.0000 (0.50) | +0.0000 |
| rolling | 737 | −0.0008 (0.86) | −0.0006 |
| flat | 690 | −0.0020 [−0.0042, +0.0003] (0.96) | −0.0016 |
| crit | 473 | +0.0018 [−0.0005, +0.0040] (0.055) | +0.0019 (0.037) |
| mountain | 82 | −0.0014 (0.94) | −0.0005 |
| **Holm over the five types** | | **none worse** (crit's 0.055 against 0.01) | none (0.037 against 0.01) |
| flat / uphill finish | 2,516 / 269 | −0.0004 / −0.0009 | −0.0002 / −0.0008 |
| hilly / flat, hilly / uphill | 596, 207 | +0.0002, −0.0005 | +0.0002, −0.0007 |
| rolling / flat, rolling / uphill | 694, 43 | −0.0006, −0.0043 | −0.0005, −0.0032 |
| crit / flat, crit / uphill | 463, 10 | +0.0017, +0.0051 | +0.0018, +0.0047 |
| mountain / flat, mountain / uphill | 73, 9 | −0.0015, −0.0011 | −0.0006, +0.0002 |

- **The last-km split** (936 races): −0.0009 [−0.0024, +0.0005] as shown (start −0.0021, 50 % −0.0019, 75 % −0.0010); the rest −0.0002
  [−0.0012, +0.0009] (as counted +0.0000; start +0.0003, 50 % −0.0007).
- **The riders' order** (from the same runs):

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km |
|---|---|---|---|---|---|---|
| place Spearman | 0.526 → 0.536 \* | 0.594 → 0.601 \* | 0.681 → 0.684 | 0.774 → 0.775 | 0.826 → 0.825 | 0.840 → 0.840 |
| in the front group at the line (AUC) | 0.810 → 0.803 \* | 0.828 → 0.822 \* | 0.863 → 0.857 \* | 0.904 → 0.902 \* | 0.939 → 0.939 | 0.948 → 0.949 |
| the order within it (Spearman) | 0.123 → 0.181 \* | 0.223 → 0.283 \* | 0.280 → 0.314 \* | 0.385 → 0.393 | 0.406 → 0.405 | 0.412 → 0.408 |

  The order within the real front group gains from the start to halfway on both halves (the rest +0.065 \* at the start; last-km races
  +0.057 \* at 25 %, −0.012 \* at 1.5 km); who is in it loses on the rest (−0.010 \* at the start, −0.008 \* at 50 %), as on the folds
  since TASK-77. The front group at the line from the start: last-km races 2.23 → 2.29 (real 2.20), the rest 3.04 → 3.00 (real 2.79).
- **Block membership 1 km out** (realism, not a veto; ys49, 700 fold A races): 3.16 → 3.09 riders (real 3.21), per-rider Brier 0.1979 →
  0.1991.
- **courseBench** (1,081 current-epoch races): −0.0003 [−0.0014, +0.0008] as shown, −0.0001 as counted; **crit +0.0045 [+0.0015, +0.0077]
  \*, worse after Holm (p 0.002)** (hilly −0.0005, rolling −0.0009, flat −0.0023, mountain −0.0006): the crits of the current epoch
  carry the 2,785's crit loss. Reported, not a veto under the rule.
- **The 307 bench:** +0.0007 [−0.0009, +0.0024] as shown, +0.0008 as counted; no type worse after Holm (crit +0.0031, flat +0.0016);
  last-km races +0.0016, the rest +0.0002.
- **TASK-52's third sample** (1,200, the start; LR = 0): −0.0015 [−0.0042, +0.0012] as shown, −0.0010 as counted; flat −0.0056, crit
  +0.0014, mountain +0.0047, rolling −0.0007, hilly −0.0009.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

W/kg on the three ascents; P(in the block 1 km out); expected place (rank). sim-w1-default = TASK-76's `inno-76.json`.

| Real | Side | real W/kg | sim-w1-default | landed |
|---|---|---|---|---|
| 1 | home | 5.11 / 5.09 / 7.70 | 4.31 / 3.83 / 5.01; 0.19; 7.45 (10) | 4.44 / 4.15 / 4.99; 0.19; 6.99 (9) |
| 2 | home | 5.07 / 5.27 / 7.02 | 4.41 / 4.22 / 5.03; 0.29; 6.13 (7) | 4.40 / 4.24 / 5.11; 0.24; 6.02 (7) |
| 3 | away | 5.52 / 5.43 / 7.34 | 4.71 / 4.54 / 5.70; 0.60; 4.44 (3) | 4.67 / 4.55 / 5.81; 0.51; 4.52 (3) |
| 4 | away | 5.15 / 5.04 / 6.92 | 4.32 / 4.13 / 4.58; 0.34; 4.37 (2) | 4.27 / 4.11 / 4.61; 0.23; 4.63 (5) |
| 5 | away | 5.35 / 5.09 / 6.08 | 4.54 / 4.45 / 5.21; 0.57; 4.67 (5) | 4.51 / 4.41 / 5.31; 0.43; 4.62 (4) |
| 6 | home | 5.02 / 4.84 / 5.80 | 4.13 / 3.79 / 4.18; 0.20; 7.30 (9) | 4.11 / 3.84 / 4.19; 0.14; 7.32 (10) |
| 7 | home | 4.85 / 4.70 / 5.07 | 4.10 / 3.84 / 4.30; 0.26; 5.80 (6) | 4.14 / 3.89 / 4.34; 0.19; 5.97 (6) |
| 8 | away | 4.99 / 5.02 / 4.66 | 4.52 / 4.31 / 5.13; 0.35; 4.51 (4) | 4.51 / 4.33 / 5.17; 0.26; 4.49 (2) |
| 9 | home | 4.93 / 5.32 / 5.13 | 4.37 / 4.12 / 5.13; 0.31; 6.21 (8) | 4.40 / 4.19 / 5.22; 0.27; 6.06 (8) |
| 10 | away | 4.67 / 3.93 / 3.36 | 4.45 / 4.28 / 4.58; 0.51; 4.13 (1) | 4.40 / 4.27 / 4.60; 0.40; 4.40 (1) |

- The block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): sim-w1-default 8.59 / 6.38 / 5.48 / 3.67 /
  3.60; landed 8.45 / 6.29 / 4.59 / 3.31 / 2.85. Home win 6.6 % → 6.1 % (home won, 30:25).
- The winner rides lap 2 harder (3.83 → 4.15 W/kg, real 5.09) and moves up one place (rank 10 → 9); the field splits more before
  the second ascent (its foot 5.48 → 4.59 riders, real 8): this race stays the sim's blind spot (its own intensity).

### What landed

- The branches `task-77-breaks`, `task-78-movers` and the retune `task-79-retune` merged into sim-w1-default: `options.ts` MOVERS.roll
  perKm 0.11 / 0.056 / 0.056 → 0.165 / 0.084 / 0.084, X5_WIN_SCALE 1.26 / 1.24 / 1.19. Everything else searched stays (TYPICAL_67's
  0.08 per km, REGROUP_74, SIT_UP, EASE, CLIMB_MOVE, DROP_SHIFT); moves by the whole group not built.
- 362 tests pass; tsc passes. Deployed.

### What it means, and next

- **TASK-77 and 78 with the roll-offs retuned win the 2,785's mean (−0.0004, n.s.) and give back the start's order** (the order within
  the front +0.058 \*, place +0.009 \*), on both folds and the third sample; they cost who is in the front group on the rest (−0.006 to
  −0.010 \* to 75 %) and the crits (+0.0018 on the 2,785, +0.0045 \* on courseBench). The temperature rose: the sim's chances are more
  timid now (the fronts stay bigger early, the order within them carries more).
- **Next:**
  1. **The crits** (+0.0018, courseBench +0.0045 \*): a crit has no listed climbs and is where roll-offs and EASE act most (flat front
     chains all race). Read crits' lone leaders and the front at the line real against sim (TASK-77's `br1`/`br2` by type) before any
     knob; the roll-off's rate by course type (crits' real rate may be lower) is the first candidate.
  2. **The field in pieces in the last third** (a block of 6+ 0.239, real 0.311; the block 1 km out 3.09, real 3.21): every knob that
     adds lone leaders splits the front; the sim has too many fronts of 2–5 (fronts of 2–3 and 4–5 riders 0.24 + 0.17 of the last third's marks against 0.22 + 0.14). Who is in the front group
     at the line (AUC −0.006 \*) is the same fault. A chase that brings small fronts back as the real one does (their lead grows
     +3.5 s a km from 2–5 s, real +1.6) — the chase's power behind a small front, not the regroup's chances.
  3. **Moves on long climbs** (0.94 per climb, real 1.95): the group's hazard got them right with CLIMB_MOVE.shift 2.2 and lost fold B's
     last-km races; the climbs' redraw on a move needs refitting on the hazard's own moves before it can come back.

Scratch (none in git): `t79/`.
- `qv.sh`, `qs.py`, `q-*.txt` (the fold A yardsticks per variant), `chain1`–`6.sh`, `w2o-*.json`, `brun.sh`, `fc.sh`, `big/` (`A|B-` K6,
  K3, K1, T85, A25, RL15, RL2, HZcd; `f8` = TASK-78's `fin8`, `h` = sim-w1-default), `search.log`: the retune. `mirror-hz/` and the
  scratch worktree `wt-t79-hz` (removed): the group's hazard on the head.
- `runbig.sh`, `gate.sh`, `yard-fin.mjs`, `gbig/` (`tr-fin`, `H`, `b307`, `c3`), `gate-held.txt`, `gate-cb.txt`, `gate-307.txt`,
  `gate-c3.txt`: the temperature and the gate (`py/g73.py`, `py/c3s.py`, `py/fitcal.py` against `t76/gbig/H`, `b307`, `c3`); `py/yb.py`
  the block 1 km out. `inno/`: Innsbruckring.

## TASK-80: crits, roll-offs and the front on courses without climbs (14 Nov): on branch task-80-crits

**Outcome.** TASK-79's crit loss on the held races (+0.0018, courseBench +0.0045 \*) was the motivation only; everything here was read,
built and measured on TASK-63's training folds (A 232 crits of 1,400 races, B 216; 202 / 189 of them with every rider's stream for
`lc`), split by courseBench's course type, real against X5 at 7e51fdf. **The first candidate is refuted: crits don't want fewer
roll-offs.** A crit's front lets its head go at the real rate already (the sim 0.041 per km of flat front chain, real 0.037 over both
folds, by the front's size 0.074 / 0.038 / 0.024 against 0.078 / 0.040 / 0.019); the other types are where the sim rolls off too often
(0.045 against 0.030: TASK-79's × 1.5). The crit-specific real rate doesn't replicate (A 0.046, B 0.027), and splitting the rate by type
loses on the forecast either way. **What the sim lacks on every type is the front letting a small group go:** 2–3 riders off the front
chain together 0.018–0.022 per km on both folds (crits 0.022), the sim 0.003. Built on crits only, at the real rate: crits' roll-offs
to real (solo 0.036, 2–3 riders 0.021 per km), the front at the line nearer real, crits on the forecast −0.0005 (A) / −0.0011 \* (B),
fold A −0.0001 [−0.0002, +0.0000], fold B −0.0002 [−0.0003, −0.0001] \* against the head. Small groups on the other types lost on
fold B (+0.0004 \*); a chain that eases behind its roll-off (more roll-offs get clear) lost on both folds: removed. Committed on
`task-80-crits` (from sim-w1-default), not gated (TASK-82 retunes and gates TASK-80 and 81).

### Crits by type on the training folds (real against the head; `t80/py/bt.py`, `ro2.py`, `ro3.py`, `fin.py`, `mvt.py`; `lc` 4 runs per race)

Fold A, fold B in brackets; the non-crit column pools flat, rolling, hilly and mountain races.

| | crit, real | crit, sim | non-crit, real | non-crit, sim |
|---|---|---|---|---|
| races (with streams) | 202 (189) | | 1,033 (1,049) | |
| lone leaders at 1 km marks, by third | 0.144 / 0.235 / 0.285 (0.160 / 0.193 / 0.358) | 0.103 / 0.231 / 0.339 (0.095 / 0.217 / 0.354) | 0.141 / 0.227 / 0.335 | 0.106 / 0.227 / 0.354 |
| … their lead, median s, by third | 4.8 / 8.7 / 16.4 (6.4 / 11.0 / 15.4) | 9.3 / 14.3 / 16.4 | 7.7 / 12.4 / 18.1 | 9.8 / 14.2 / 16.5 |
| **a block of 6+ at 1 km marks, last third** | **0.420 (0.345)** | 0.298 (0.306) | 0.293 (0.316) | 0.229 (0.227) |
| the front's mean size at 1 km marks, last third | 4.47 (4.02) | 3.84 (3.74) | 3.77 (3.85) | 3.41 (3.40) |
| lone leaders per race-run: move / climb / flat | 1.02 / 0.24 / 0.47 (0.94 / 0.15 / 0.31) | 0.61 / 0.13 / 0.29 (0.54 / 0.14 / 0.26) | 0.79 / 0.32 / 0.44 | 0.61 / 0.18 / 0.34 |
| … after a move, caught 1 km on; lead then, s | 0.55; 5.3 (0.50; 7.6) | 0.37; 8.0 (0.37; 7.9) | 0.49; 6.9 | 0.40; 7.8 |
| from a lead of 2–5 s, 1 km on: caught; lead change if not | 0.51; +0.8 s (0.44; +1.8 s) | 0.49; +3.9 s (0.48; +3.6 s) | 0.48; +1.8 s | 0.49; +3.4 s |
| P/CP 500 m on, flat lone leader / the chase | 0.96 / 0.81 (1.03 / 0.84) | 0.89 / 0.71 (0.89 / 0.80) | 0.96 / 0.81 | 0.88 / 0.74 |
| **flat front chain: solo roll-offs per km** | **0.046 (0.027)**; both 0.037 | 0.043 (0.039); 0.041 | 0.030 (0.029) | 0.046 (0.045) |
| … by the front's size 3–4 / 5–8 / 9+ (both folds; events / km) | 0.078 / 0.040 / 0.019 (16 / 205, 31 / 780, 11 / 590) | 0.074 / 0.038 / 0.024 | 0.045 / 0.026 / 0.027 (81 / 1,790, 138 / 5,352, 96 / 3,520) | 0.076 / 0.040 / 0.027 |
| **… 2–3 riders off together per km** | **0.027 (0.017)** | 0.004 (0.002) | 0.017 (0.020) | 0.003 (0.002) |
| … the front splitting otherwise (4+ off, or in pieces) per km | 0.085 (both) | 0.005 | 0.063 | 0.007 |
| the front at the line (`lc`, the last 250 m mark's first chain) | 3.22 (2.91) | 3.49 (3.39) | 2.68 (2.53) | 2.88 (2.86) |
| … one rider / 2–3 / 4–6 / 7+ | 0.43 / 0.23 / 0.17 / 0.17 (0.48 / 0.24 / 0.15 / 0.13) | 0.36 / 0.24 / 0.22 / 0.18 (0.38 / 0.22 / 0.25 / 0.15) | 0.49 / 0.26 / 0.17 / 0.09 | 0.40 / 0.29 / 0.22 / 0.09 |
| a lone leader 3 km out; they win | 0.28; 0.24 (0.37; 0.33) | 0.34; 0.31 (0.36; 0.32) | 0.36; 0.31 | 0.36; 0.32 |
| moves per race-run (`lc`, launch group 3+) | 12.0 (11.6) | 10.3 (10.5) | 10.4 (10.7) | 9.8 (9.8) |
| who moves (TASK-78's logit): ln 1-min / 5-min ÷ CP, W′, own moves | +0.78 / +1.75 / +0.12 / +0.64 (+0.80 / +1.80 / +0.48 / +0.61) | +0.65 / +1.32 / +0.41 / +0.63 | +0.70 / +1.22 / +0.47 / +0.62 | +0.68 / +1.64 / +0.43 / +0.65 |

- **Crits are not where roll-offs are off.** Their solo rate and its gradient by the front's size are the real ones within the counts
  (58 real roll-offs on crits over both folds). The other types roll off half again too often in fronts of 3–8 (TASK-79's × 1.5 put
  0.032 at 0.045; per type real flat 0.032, rolling 0.030, hilly 0.028). Counting every way the front lets riders go (alone, 2–3,
  4+), the sim's flat fronts split 0.050–0.055 per km against a real 0.111 (crits 0.144): real fronts open and close all the time,
  the sim's hardly open, and when they do the gap holds.
- **Crits' real fronts stay together and their breaks dangle.** The block of 6+ in the last third is 0.42 / 0.35 real, the sim's 0.30
  (the other types 0.29–0.32 against 0.23: the same gap, slightly larger on crits); moves give crits twice the sim's lone leaders
  (1.0 against 0.6 per race-run), caught more often (0.52 against 0.37 a kilometre on) and with a smaller lead; a lead of 2–5 s grows
  +0.8 / +1.8 s a km real, +3.9 / +3.6 in the sim. That is the chase (TASK-81), not who attacks: crits' movers read as the other
  types' on TASK-78's logit, in real and sim alike.
- **The roll-offs' timing.** The sim's realised roll-offs climb over the race (fronts of 9+: 0.014 per km in the first fifth, 0.054 in
  the last; real 0.023–0.030 throughout), because an attempt gets clear (2 s at the second mark on) 0.19 of the time in the first
  fifth and 0.39 in the last (the hook `__t80r`, `ra.py`): the attempts that fail are those where the rest ride on at 0.81–0.85 × CP
  (cleared ones 0.75–0.78); real rests ease to 0.76 at the split. Its fix was tried (below, E) and lost.
- **Where the crits' loss came from on the folds** (the head against sim-w1-default, each step of TASK-77 to 79, `s80.py`): crits
  +0.0012 (A) / +0.0007 (B) against −0.0009 / −0.0014 elsewhere (n.s.); TASK-77 +0.0003 / +0.0005, TASK-78's saved-up plans dropped
  +0.0013 \* (A) / −0.0001, the movers +0.0003 / +0.0005 (the start +0.0068 / +0.0040), the roll-offs by CP/kg +0.0002 / −0.0000 (each against
  the step before), TASK-79's × 1.5 −0.0009 \* / −0.0001 (× 2: −0.0015 \* / −0.0001). More roll-offs helped crits; nothing in the
  roll-offs explains their loss.

### What was tried (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown against the head at 7e51fdf, `s80.py`)

| variant | fold A | crit / rest | fold B | crit / rest |
|---|---|---|---|---|
| V1o: roll-offs at the real rate off the crits (× 1 there, × 1.5 on crits)¹ | +0.0002 [−0.0000, +0.0005] | ±0 / +0.0003 | +0.0002 [−0.0001, +0.0005] | ±0 / +0.0002 |
| V1r: crits at × 2, the rest × 1.5¹ | −0.0001 [−0.0002, +0.0000] | −0.0006 / ±0 | +0.0000 [−0.0001, +0.0001] | +0.0000 / ±0 |
| E1: the chain eases behind a roll-off (0.95 × its pace while it runs; the attempt rate set to the head's realised) | +0.0001 [−0.0003, +0.0005] | −0.0001 / +0.0002 | +0.0001 [−0.0003, +0.0005] | +0.0001 / +0.0001 |
| E2: E1 at the real realised rate | +0.0002 [−0.0002, +0.0007] | +0.0003 / +0.0002 | +0.0002 [−0.0002, +0.0006] | +0.0002 / +0.0002 |
| S1: small groups on every type (2–3 riders 0.37 of the roll-offs; solo and 2–3 at the real rates) | −0.0001 [−0.0004, +0.0002] | −0.0005 / +0.0000 | +0.0002 [−0.0001, +0.0005] | −0.0009 \* / **+0.0004 \*** |
| S2: S1 with the solo rate kept (2–3 riders added) | −0.0002 [−0.0006, +0.0002] | −0.0009 / −0.0000 | +0.0004 [−0.0001, +0.0008] | −0.0010 / **+0.0006 \*** |
| **C1: small groups on crits only (built)** | **−0.0001 [−0.0002, +0.0000]** | **−0.0005 [−0.0013, +0.0003]** / −0.0000 | **−0.0002 [−0.0003, −0.0001] \*** | **−0.0011 [−0.0019, −0.0004] \*** / −0.0000 |

¹ Exact without new runs: a race's sim reads only its own type's rate, so a per-type variant is TASK-79's runs spliced by type
(`splice.py`; `t79/big` RL15, RL2 and TASK-78's `fin8`, scored against RL15).

- C1 as counted: −0.0001 / −0.0002 \*. Crits by checkpoint: A start −0.0007, 25 % −0.0021; B start −0.0039, 50 % −0.0015; nothing
  from 75 % on. Crits' last-km races −0.0008 / −0.0003, the rest of the crits −0.0003 / −0.0017 \*. The riders' order on crits from
  the start: place Spearman −0.000 / +0.005, in the front group (AUC) −0.003 / +0.005, the order within it −0.008 / −0.005 (all
  n.s.). The 12 races the engine types differently from courseBench's route majority (8 crits not flagged, 4 flagged) carry the
  ±0.0001 elsewhere.
- **E (the chain eases)** raised the attempts that get clear (0.31 → 0.42 at 0.95, 0.58 at 0.90) without flattening them over the
  race and lost at both rates; the rest chasing is TASK-81's. Removed.
- **S (small groups everywhere)** gained on crits on both folds and lost elsewhere on fold B (hilly +0.0007 \*): off the crits the
  field already ends in too many small fronts (TASK-79: fronts of 2–5 in the last third over real), and each small group off the
  front adds one. Kept on crits only.
- **V (the rate by type)** brought nothing: the real rate says lower off the crits and the forecast says no; crits want the same rate.
  No code was built for it.

### The yardsticks against real (crits; fold A, fold B in brackets; `lc` 4 runs, ys49 30 runs)

| | real | head | built (C1) |
|---|---|---|---|
| flat front chain: solo / 2–3 riders off per km | 0.037 / 0.022 (both folds) | 0.043 / 0.004 (0.039 / 0.002) | **0.038 / 0.022 (0.035 / 0.019)** |
| … by the front's size, solo: 3–4 / 5–8 / 9+ | 0.078 / 0.040 / 0.019 | 0.072 / 0.041 / 0.025 | 0.074 / 0.033 / 0.015 |
| **the front at the line (`lc`)** | **3.22 (2.91)** | 3.49 (3.39) | **3.37 (3.31)** |
| … the harness's front group at the line from the start (real 3.07 / 2.83) | | 3.17 (3.21) | 3.07 (3.13) |
| a block of 6+ at 1 km marks, last third | 0.420 (0.345) | 0.298 (0.306) | 0.283 (0.277) |
| lone leaders at 1 km marks, last third | 0.285 (0.358) | 0.339 (0.354) | 0.339 (0.349) |
| lone leaders per race-run: move / flat | 1.02 / 0.47 (0.94 / 0.31) | 0.61 / 0.29 (0.54 / 0.26) | 0.58 / 0.25 (0.53 / 0.25) |
| from a lead of 2–5 s, 1 km on: caught; lead change | 0.51; +0.8 s (0.44; +1.8 s) | 0.49; +3.9 s (0.48; +3.6 s) | 0.47; +3.8 s (0.48; +3.6 s) |
| the block 1 km out (ys49, 124 crits of fold A's 700) / per-rider Brier of P(in it) | 3.73 | 3.56 / 0.2238 | 3.43 / 0.2220 |
| the front at the line from the start, last-km races / the rest (all types, harness) | 2.43 / 2.67 (2.19 / 2.64) | 2.28 / 2.93 (2.30 / 2.94) | 2.27 / 2.91 (2.29 / 2.92) |

- **Nearer real:** crits' roll-offs (solo and 2–3 riders), the front at the line on crits, who is in the block 1 km out on crits
  (per-rider Brier 0.2238 → 0.2220).
- **Away from real:** crits' field in the last third (a block of 6+ 0.298 → 0.283, real 0.42 / 0.35) and the block 1 km out (3.56 →
  3.43, real 3.73); flat lone leaders (0.29 → 0.25, real 0.47 / 0.31): the small groups go off and stay off, as the sim's small
  fronts do everywhere (TASK-81).
- Off the crits nothing changed (block 1 km out 2.99, per-rider Brier 0.1937; all 700: 3.09 → 3.07, 0.1991 → 0.1988).

### What was built (on `task-80-crits`)

- **`course.ts`:** `SimCourse.crit`, set by `simCourse` as courseBench types a race (laps of 4.5 km or less, 3+, no climb of 60 m+,
  under 18 m per km); it agrees with courseBench's route majority on 2,468 of the folds' 2,480 races with streams.
- **`racing.ts` rollOff:** on a crit the rate is `roll.crit.perKm`, and with chance `small` one more rider of the front goes with the
  roller (two more with chance `third`), drawn the same way (e^(beta · ln CP/kg) over the rest); they all ride f × CP for durS, the
  rest let them go together. Off the crits nothing changes (every draw as before: the extra draws are counter hashes, taken only on
  a crit).
- **`options.ts`:** MOVERS.roll.crit { perKm 0.185 / 0.094 / 0.094, small 0.35, third 0.3 }, set so crits' roll-offs read as the real
  ones; X5's note. Tests: `plan-behaviour` — on a crit the front lets small groups go (none off a crit). 370 tests and tsc pass.
- The committed code reproduces C1's runs (12 of 12 fold A races, 8 of them crits, every checkpoint).

### What it means, and next

- **Crits' loss is not their roll-off rate.** It is right there, and more roll-offs on crits helped the forecast. What crits had too
  little of is the front opening up: small groups going off the front at the real rate move crits to real at the line and gain on both
  folds. Whether that is enough for the held races' crit loss is TASK-82's gate.
- **For TASK-81 (the chase behind small fronts):** (1) a small front's lead grows +3.4 to +3.9 s a km from 2–5 s on every type (real
  +0.8 to +1.8), the chase behind a flat lone leader rides 0.71–0.80 × CP (real 0.81–0.84) and the leader 0.89 (real 0.96–1.03): the
  chase is too soft, the leader too; (2) real fronts open and close 0.11–0.14 times per flat km in every form, the sim's 0.05: real
  gaps of 2 s are transient, the sim's stay; crits' last third is a block of 6+ 0.42 / 0.35 real, the sim's 0.28 now; (3) roll-off
  attempts get clear 0.19 → 0.39 of the time over the race because the rest chase at once (0.81–0.85 × CP): a chain that eased
  behind its roll-off lost (E), the chase decides; (4) small groups off the front lost off the crits (fold B +0.0004 \*): try them
  again everywhere once small fronts come back as real ones do; (5) off the crits the solo roll-offs run 1.5 × the real rate
  (0.045 against 0.030) and the forecast still prefers it (V1o +0.0002 on both folds): extra lone leaders stand in for the transient
  splits the sim lacks; with a chase that closes them, the real rate may win.
- **For TASK-82:** retune MOVERS.roll.crit with the rest (its small share and rate sit at the real rates); report crits (and crit /
  uphill) on the training folds with every gate.

Scratch (none in git): `t80/`.
- `lc/` (`lc.ts` + the course's crit flag and the roll-off hook `rolls`; `out/realA|B`, `rlA|B` linked, `h`, `hB`, `h1` (the hook),
  `C1`, `C1B`, `S1`; the other variants' readings deleted; `bt-*.json` the summaries), `py/` (`meta.py` the types, `bt.py` TASK-77's
  readings by type, `ro2.py` / `ro3.py` / `ro4.py` roll-offs by type, size, fifth, `ra.py` / `rb.py` / `rc.py` the attempts, `fin.py`
  the finish, `mvt.py` the movers by type, `s80.py` the forecast with types, `splice.py`, `ybt.py` the block 1 km out by type; t79's
  `br1.py`, `br2.py`, `vs.py`, `lcl.py`, `mv1.py`), `mk.sh` (+ the `__t80r` hook), `mvj.sh`, `lrun.sh`, `brun.sh`, `fc.sh`,
  `chain1`–`3.sh`, `ys/out` (`y-h`, `y-fin`), `big/` (`A|B-` h, E1, E2, S1, S2, C1, V1o, V1r), `search.log`.

## TASK-81: the chase behind small fronts (14 Nov): on branch task-81-chase

**Outcome.** The chase behind fronts of 1–5 riders was read on TASK-63's training folds (A to fit, B to check; none of the 2,785, the
307 or the third sample) through TASK-75's `lc` (250 m marks, every rider's stream; 4 sim runs per race, riders shuffled), real against
TASK-80's head (4f9c4ea) and sim-w1-default (X5 at 7e51fdf). **Real chases dangle:** behind an established lone leader the chain rides
0.84–0.87 × CP and the gap grows +0.2–0.5 s a km (at the split +2.9–4.4); behind any chain the gap wanders (sd 1.3–2.2 s per 250 m,
drift +0.5–0.7) and a gap of 2–5 s closes by the next mark a quarter of the time. **The sim's chase was held, not ridden:** TASK-74's
regroup (REGROUP_74) held every group that didn't ride up at the speed of the group ahead (`Math.min(q, need)`), so chains 5–15 s
behind rode 0.73–0.79 × CP (real 0.85), a chain sat 10–15 s behind another past the front 3.4 marks a race-run (gap sd 1.0; real
1.3, sd 2.0), and a small front's lead kept growing +1.2 to +2.8 s a km after the split (the hold caps the chase, it doesn't keep
it up). **Built:** no hold and no drawn ride-ups (REGROUP_81): the chase is the group's pace near the group ahead (NEAR),
the gap opening or closing as the paces make it; the roll-offs off the crits back at the real rate (MOVERS.roll.perKm 0.11 / 0.056 /
0.056: TASK-80's fifth handover item). A small front's lead from 2–5 s grows +1.7 s a km (real +1.6; head +3.5), chains per rider in
the last third 0.412 (real 0.414; 0.437), the front apart by 2–5 s 3.8 marks a race-run (real 4.2; 2.3), the flat front's head off
0.032 per km (real 0.032; 0.045). **Away from real:** fresh splits close half as often (a flat lone leader caught 1 km on 0.29, real
0.46, head 0.44), lone leaders in the last third 0.29 (real 0.33, head 0.35), fronts of 4–5 more (12.2 marks a race-run, real 7.5,
9.7), the block 1 km out 3.41 (real 3.21, head 3.07) and the front at the line from the start larger. **The forecast ties:** fold A
−0.0004 [−0.0016, +0.0008], fold B +0.0003 [−0.0009, +0.0015] against the head (last-km races B +0.0022 \*); against sim-w1-default
−0.0005 / +0.0001. Tried and not built: the regroup's ride-ups kept for fresh gaps (a tie, transient splits nearer, lone leaders and
the block 1 km out further), NEAR for chasers with only opponents up the road (a bug: lost, +0.0004 / +0.0006 \*; refitted with the
rest +0.0005 / +0.0012 \*), riders with only teammates up the road not sitting in (+0.0007 \* / +0.0004), the move's picks riding ≥ CP
(−0.0003 / +0.0008 \*), small groups off every front (a tie with the build). Committed on `task-81-chase` (from `task-80-crits`), not
gated (TASK-82 retunes and gates TASK-80 and 81).

### Real chases behind small fronts (`ch1.py`; flat: off the listed climbs ± 250 m, |grade| < 2 %; 10 % in to 1.5 km out; fold A, B in brackets)

The front chain (2 s chains) of 1–5 riders with a chain behind it at a 250 m mark; the chase is the first chain behind; "caught" 1 km
on its head in the front chain; the change if not; P/CP over the next 250 m.

| | real | head | built |
|---|---|---|---|
| flat, front alone: first chase riders / share of those behind / chains behind | 5.0 / 0.62 / 2.6 (5.0 / 0.61 / 2.6) | 4.8 / 0.60 / 2.7 | 5.0 / 0.62 / 2.5 |
| … gap 2–5 s: caught 1 km on; change; P/CP front / chase | 0.45; +0.9 s; 0.93 / 0.85 (0.46; +1.3; 0.95 / 0.87) | 0.45; +3.2; 0.88 / 0.80 (0.44; +3.3) | 0.45; +1.6; 0.88 / 0.79 (0.44; +1.9) |
| … gap 5–10 s | 0.15; +1.7; 0.96 / 0.84 (0.15; +1.6) | 0.16; +3.1; 0.90 / 0.77 (0.15; +3.3) | 0.12; +1.9; 0.91 / 0.79 (0.13; +2.3) |
| flat, front of 2–3, gap 2–5 s / 5–10 s: caught; change | 0.46; +2.3 / 0.15; +2.6 (0.40; +1.2 / 0.17; +2.7) | 0.38; +3.9 / 0.15; +3.0 | 0.31; +1.4 / 0.09; +1.4 |
| climb, front alone, gap 2–5 s / 5–10 s: caught; change; P/CP front / chase | 0.50; +2.7; 1.01 / 0.98 / 0.22; +2.4 (0.47; +2.2 / 0.20; +1.7) | 0.54; +4.9; 0.96 / 0.95 / 0.24; +4.0 | 0.54; +2.6 / 0.27; +1.3 |
| a front just split off (flat), gap < 10 s: caught 1 km on; change; chase P/CP | 0.46; +4.0; 0.87 (0.44; +4.1) | 0.33; +5.8; 0.81 | 0.20; +4.3; 0.79 |
| … an established one (flat) | 0.27; +1.6; 0.85 (0.27; +1.5) | 0.24; +2.9; 0.80 | 0.21; +1.4; 0.81 |
| a front just split off on a climb: caught; change; chase share of those behind | 0.40; +4.7; 0.51 (0.39; +4.5; 0.53) | 0.27; +7.7; 0.46 | 0.26; +5.2; 0.45 |

- **The lead by time since the split** (`lk.py`, lone leaders from 2–5 s, 1 km on; at the split / 0.25–1 km on / 1.25–2 km on): real
  move +3.4 / +1.6 / +0.5, climb +4.4 / +1.0 / +0.2, flat +2.9 / +0.5 / +0.2; head +4.4 / +2.1 / +1.9, +6.9 / +3.8 / +1.2, +5.2 / +3.1 /
  +2.8; without the hold and ride-ups +2.9 / +0.6 / +0.5, +4.4 / +1.5 / +0.7, +3.1 / +1.6 / +0.9. Real breaks open at the split and then
  dangle; the head's kept growing.
- **Power by place in the field** (`ch2.py`, medians of the chain means; fold A): the second chain 2–5 / 5–15 / 15–30 / 30+ s behind
  real 0.875 / 0.852 / 0.827 / 0.785 × CP, head 0.849 / 0.792 / 0.810 / 0.772; later chains 0.860 / 0.850 / 0.827 / 0.760 against
  0.825 / 0.765 / 0.820 / 0.760; small fronts with a chase 5–15 s behind 0.91 against 0.87. The deficit is where the hold acts (2–15 s).
- **Gaps step by step** (`ch3.py`, neighbouring chains, the gap 250 m on): behind a front of 1–5, 2–5 s gaps real 1.83 marks a
  race-run (B 1.74), closed by the next mark 0.23, else +0.61 s (sd 1.28); head 0.92, 0.23, +1.01 (1.39). Between later chains 10–15 s
  apart real 1.29 a race-run, +0.53 s (sd 2.05), head 3.42, +0.09 (sd 0.98): held.
- **Who chases** (`ch4.py`): real riders with only teammates up the road ride about as hard as those with only opponents there (a
  chain of 4+ 5–15 s back 0.81 against 0.85 × CP; a rider alone 0.88–0.95 against 0.86–0.92); the sim's sit in at 0.85 × their pace
  (alone 0.71–0.85). TASK-34's reading holds: a chase is a chase whoever is up the road.
- **The physics** (`phys.py`, stable chains on flat ground: the air share their power implies at the engine's physics and their
  CdA): real 1.03 / 0.96 / 0.89–0.91 / 0.86–0.88 / 0.87 for 1 / 2–3 / 4–5 / 6–9 / 10+ riders, the sim's 0.96–0.97 / 0.89 / 0.83–0.85 /
  0.81–0.83 / 0.80: the
  draft's ratios agree (a chain of 6–9 pays 0.84 of a rider alone, sim 0.83); real riders need ~7 % more power for a speed, in every
  size. Matching the real P/CP keeps the relative speeds; it doesn't make the sim's gaps behave.
- **W′ in split states** (`th.py`): real chasers have 0.53–0.64 of W′ left, lone leaders 0.40–0.54; the sim's 0.67–0.83 / 0.61–0.77
  (big fronts alike: 0.65–0.70 against 0.68–0.78). Real riders who end up apart are spent; the sim's are fresh.
- **The sim's regimes** (`dg/`, a hook on the policy: who rides what, rider-seconds on flat ground, fold A, head): behind a front of
  1–5 at 5–15 s the first chase is held 56 % of the time (0.73 × CP), sits in 25 % (0.72), a move's picks 11 %; at 2–5 s it rides up
  23 % (1.16), is held 17 %, rides behind a move under way 13 % (letMovesGo, 0.77) or as picks 25 % (0.77).

### What was tried (fold A yardsticks, then the training harness: 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown against the head)

| variant | block 6+ last third | lone leaders 1 km marks, last third | 2–5 s lead: caught; change | flat lone leaders caught 1 km on | block 1 km out | fold A | fold B |
|---|---|---|---|---|---|---|---|
| real | 0.311 | 0.328 | 0.48; +1.6 | 0.46 | 3.21 | | |
| head | 0.237 | 0.351 | 0.48; +3.5 | 0.44 | 3.07 | | |
| N0: no hold, no ride-ups | 0.237 | 0.313 | 0.48; +1.7 | 0.30 | 3.36 | −0.0004 [−0.0016, +0.0008] | +0.0005 [−0.0007, +0.0017] |
| **R1: N0 + roll-offs at the real rate off the crits (built)** | **0.247** | **0.291** | **0.48; +1.7** | **0.29** | **3.41** | **−0.0004 [−0.0016, +0.0008]** | **+0.0003 [−0.0009, +0.0015]** |
| … against N0 | | | | | | −0.0000 [−0.0003, +0.0002] | −0.0002 [−0.0004, +0.0001] |
| S2: R1's chase + small groups off every front (0.35, 0.3) | 0.232 | 0.302 | 0.48; +1.7 | 0.28 | 3.32 | −0.0003 (N0 +0.0001) | +0.0006 (N0 +0.0001) |
| L3R: R1 + a ride-up for gaps that have just opened (2–5 s, once) | 0.286 | 0.259 | 0.55; +2.1 | 0.42 | 3.64 | −0.0002 [−0.0011, +0.0007] | +0.0007 [−0.0002, +0.0016] |
| N3: no hold, ride-ups 0.5 / 0.15, again 0.2 | 0.284 | 0.270 | 0.54; +1.7 | 0.42 | 3.68 | +0.0000 | +0.0009 |
| G4: the hold kept, NEAR refitted and for opponents-only chasers | 0.264 | 0.310 | 0.50; +3.2 | 0.45 | 3.26 | +0.0002 | +0.0008 |
| G0: N0 + NEAR refitted, for opponents-only chasers | 0.261 | 0.277 | 0.53; +1.7 | 0.32 | 3.55 | −0.0000 | +0.0002 |
| B2: L3R + NEAR refitted, for opponents-only chasers | 0.309 | 0.231 | 0.58; +1.9 | 0.42 | 3.78 | +0.0005 [−0.0005, +0.0015] | **+0.0012 [+0.0003, +0.0022] \*** |
| O1: NEAR for opponents-only chasers (on the head) | 0.228 | 0.359 | 0.49; +3.2 | 0.43 | 3.06 | +0.0004 [−0.0001, +0.0010] | **+0.0006 [+0.0000, +0.0011] \*** |
| S1: no sitting in behind teammates (on the head) | 0.229 | 0.348 | 0.47; +3.2 | 0.45 | 3.08 | **+0.0007 [+0.0001, +0.0012] \*** | +0.0004 [−0.0001, +0.0009] |
| P1: a move's picks ride ≥ 1.0 × CP (on the head) | 0.314 | 0.262 | 0.50; +3.4 | 0.44 | 3.57 | −0.0003 [−0.0010, +0.0004] | **+0.0008 [+0.0001, +0.0015] \*** |

- **The hold** is what froze the gaps; without it (N0, R1) the chase behind lone leaders, the lead's growth, the field's chains and the
  gaps' wander move to real. What it gave: fresh gaps closing (its ride-up into 2–5 s with p 1 caught a front that had just gone 0.44
  of the time within 1 km; without, 0.29). Keeping that ride-up without the hold (L3R) brings the fresh catches back (0.42) and puts
  the field's blocks nearer real (6+ 0.286), and loses lone leaders and the block 1 km out further (3.64): a tie against R1 on the
  forecast (+0.0002 / +0.0003, n.s.), not built.
- **NEAR for chasers with only opponents up the road** (O1): R3's `chase: 0` replaced the chase's pace × NEAR by the bare pace, so
  NEAR (TASK-72's racing near another group, fitted on every group) never reached the commonest chase. Fixed, a lone leader's chase of
  three equal riders goes from losing 1.3 s a minute to holding the gap; refitted on today's sim (`fitnear.py`: the fm near cells to
  real, two iterations, rms log residual 0.03 → 0.01) with the hold gone, the chase rides real power. It loses on both folds (O1 +0.0004
  / +0.0006 \*, B2 +0.0012 \*) and brings more riders back to the finale (the harness's front at the line from the start 2.91 → 3.59,
  real 2.67). Not built; it is TASK-82's (below).
- **Sitting in behind teammates** (S1) and **the picks' power** (P1) are measured off (real riders behind their teammates ride as
  hard; real picks ride 1.0 × CP through the move, the sim's 0.79) and lose: each brings riders back the finale doesn't sort out again.
- **The real roll-off rate off the crits** (TASK-80's handover 5): a tie against × 1.5 once the chase holds nothing (−0.0000 / −0.0002;
  with the hold V1o +0.0002 on both folds), and the flat front's head off 0.032 per km (real 0.032). Built. **Small groups off every
  front** (handover 4) tie (+0.0001 / +0.0001 against N0): not built.

### The yardsticks against real (fold A, fold B in brackets; `lc` 4 runs, ys49 30 runs, cb 4, fm 2)

| | real | sim-w1-default | head (TASK-80) | built |
|---|---|---|---|---|
| a small front's lead from 2–5 s, 1 km on: caught; change | 0.48; +1.6 s (0.46; +1.5) | 0.49; +3.5 (0.47; +3.5) | 0.48; +3.5 (0.47; +3.5) | **0.48; +1.7 (0.48; +1.8)** |
| **a block of 6+ at 1 km marks, last third** | **0.311 (0.320)** | 0.239 (0.238) | 0.237 (0.234) | 0.247 (0.241) |
| last third: largest chain's share / chains per rider | 0.600 / 0.414 (0.605 / 0.406) | 0.561 / 0.436 | 0.560 / 0.437 (0.557 / 0.435) | 0.560 / **0.412** (0.555 / 0.413) |
| fronts of 1 / 2–3 / 4–5 riders, marks a race-run | 17.5 / 11.6 / 7.5 (17.6 / 11.3 / 7.0) | 17.3 / 12.7 / 9.7 | 17.3 / 12.9 / 9.7 (17.2 / 12.4 / 9.3) | 15.7 / 13.3 / 12.2 (15.8 / 12.5 / 12.1) |
| the front's mean size at 1 km marks, last third | 3.87 (3.87) | | 3.46 (3.43) | 3.65 (3.62) |
| lone leaders at 1 km marks, by third | 0.142 / 0.229 / 0.328 (0.146 / 0.224 / 0.342) | 0.106 / 0.227 / 0.352 | 0.105 / 0.226 / 0.351 (0.098 / 0.228 / 0.362) | 0.115 / 0.214 / 0.291 (0.109 / 0.218 / 0.301) |
| lone leaders per race-run: move / climb / flat | 0.83 / 0.31 / 0.44 (0.81 / 0.31 / 0.41) | 0.61 / 0.17 / 0.33 | 0.60 / 0.17 / 0.33 | 0.61 / 0.16 / 0.27 (0.59 / 0.16 / 0.27) |
| … caught 1 km on: move / climb / flat | 0.51 / 0.38 / 0.46 | 0.40 / 0.33 / 0.44 | 0.40 / 0.32 / 0.44 | 0.38 / 0.28 / 0.29 |
| the chase at the split, share of those behind: move / climb / flat | 0.68 / 0.42 / 0.59 (0.71 / 0.45 / 0.59) | 0.71 / 0.32 / 0.58 | 0.71 / 0.31 / 0.57 | 0.68 / 0.33 / 0.53 (0.67 / 0.32 / 0.52) |
| … P/CP 500 m on, flat leader / chase | 0.96 / 0.81 | 0.88 / 0.74 | 0.88 / 0.74 | 0.88 / 0.77 |
| **transient splits:** the flat front of 3+ splitting, per km; the front 2–5 s apart, marks a race-run; closed by the next mark | 0.208; 4.2; 0.24 (0.215; 4.2; 0.23) | 0.154; 2.3; 0.24 | 0.155; 2.3; 0.24 (0.159; 2.2; 0.24) | 0.160; **3.8**; 0.13 (0.164; 3.7; 0.13) |
| gaps between later chains 10–15 s apart: marks a race-run; sd of the step | 1.29; 2.0 (1.08; 4.7) | 3.43; 1.0 | 3.42; 1.0 | **1.55; 1.3** |
| P/CP: the second chain 2–5 / 5–15 s behind; later chains 5–15 s | 0.875 / 0.852; 0.850 | 0.847 / 0.792; 0.765 | 0.849 / 0.792; 0.765 | 0.822 / **0.823**; **0.840** |
| flat front: head off / 2–3 riders off per km | 0.032 / 0.018 (0.029 / 0.020) | 0.045 / 0.003 | 0.045 / 0.005 | **0.032** / 0.006 (0.033 / 0.006) |
| **the block 1 km out** (ys49, 700 races) / per-rider Brier of P(in it) | **3.21** | 3.09 / 0.1991 | 3.07 / 0.1988 | 3.41 / 0.2005 |
| … crits / the rest | 3.73 / 3.10 | | 3.43 / 2.99 | 3.67 / 3.36 |
| comebacks 2–5 s, 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`); 5–15 s | 0.43 / 0.42 / 0.41; 0.11 / 0.11 / 0.13 | 0.37 / 0.49 / 0.62 | 0.37 / 0.48 / 0.62; 0.10 / 0.09 / 0.09 | 0.31 / 0.47 / 0.58; 0.09 / 0.10 / 0.13 |
| behind the block at a % mark, back by the next: < 5 / 5–15 s; at a top | 0.412 / 0.138; 0.437 / 0.139 | 0.414 / 0.167; 0.401 / 0.124 | 0.413 / 0.165; 0.403 / 0.125 | 0.392 / 0.167; 0.416 / 0.135 |
| the move's picks: gap at its end, median s; still out 30 / 120 s on | 4.9; 0.75 / 0.62 | 6.1; 0.80 / 0.66 | 6.0; 0.81 / 0.67 | 6.1; 0.95 / 0.73 |
| the front at the line (`lc`): crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.49 / 2.88 | 3.37 / 2.88 (3.31 / 2.86) | 3.61 / 3.21 (3.66 / 3.13) |

- **Nearer real:** the chase behind a small front (its lead +1.7 s a km, real +1.6, head +3.5; caught as often), the chase's power
  5–15 s back (0.79 → 0.82–0.84, real 0.85), the gaps behind wandering instead of frozen (10–15 s chains past the front 3.4 → 1.5 a
  race-run, real 1.3), the field's chains per rider, the front apart 2–5 s (2.3 → 3.8 marks, real 4.2), the 5–15 s comebacks by age,
  a block of 6+ a little (0.237 → 0.247), the flat roll-offs' rate.
- **Away from real:** fresh splits close half as often as real ones (a front just split off, caught within 1 km 0.33 → 0.20, real
  0.46; by the next mark 0.24 → 0.13), the move's picks stay out (0.81 → 0.95 at 30 s, real 0.75), fronts of 4–5 more often (9.7 →
  12.2, real 7.5), lone leaders in the last third fewer (0.351 → 0.291, real 0.328), the block 1 km out larger (3.07 → 3.41, real 3.21)
  and the front at the line larger (crits 3.37 → 3.61, the rest 2.88 → 3.21; real 3.22 / 2.68).
- **Crits** (fold A, 232; B 216): the block of 6+ in the last third 0.283 → 0.295 (real 0.420; B 0.277 → 0.289, real 0.345), a small
  front's lead from 2–5 s +3.8 → +2.2 s a km (real +0.8; B +3.6 → +2.0, real +1.8), the block 1 km out 3.43 → 3.67 (real 3.73), the
  front at the line 3.37 → 3.61 (real 3.22); on the forecast A −0.0027 [−0.0063, +0.0008], B +0.0004.

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; `s80.py`)

The committed code reproduces R1's runs (12 of 12 fold A races, every checkpoint's places and raw chance; the options differ in form
only: a regroup with no bands rides as one with every chance 0 and no hold).

| | against | fold A | last km / rest | fold B | last km / rest |
|---|---|---|---|---|---|
| **built** | **TASK-80's head** | **−0.0004 [−0.0016, +0.0008]** | +0.0008 / −0.0010 | **+0.0003 [−0.0009, +0.0015]** | **+0.0022 \*** / −0.0007 |
| built | sim-w1-default | −0.0005 [−0.0017, +0.0007] | +0.0006 / −0.0011 | +0.0001 [−0.0011, +0.0013] | +0.0021 \* / −0.0010 |
| TASK-80's head | sim-w1-default | −0.0001 [−0.0002, +0.0000] | −0.0001 / −0.0001 | −0.0002 [−0.0003, −0.0001] \* | −0.0000 / −0.0003 \* |

As counted −0.0006 / −0.0000 against the head. By checkpoint (A; B): start −0.0010 / +0.0011, 25 % −0.0008 / +0.0018, 50 % +0.0017 /
−0.0003, 75 % −0.0012 / −0.0015, 90 % −0.0009 / +0.0008, 1.5 km −0.0003 / +0.0000. By type: crits −0.0027 / +0.0004, flat −0.0006 /
+0.0019, rolling −0.0002 / −0.0005, hilly +0.0007 / +0.0003, mountain +0.0000 / −0.0029 (all n.s.). **The riders' order from the start:**
who is in the real front group (AUC) on the rest +0.010 \* (A) / +0.004 (B) — TASK-79's gate lost −0.006 \* there; place Spearman ±0.01
(B last km −0.013 \*); the order within the front −0.03 / −0.02 (A non-crit −0.031 \*). From 90 % on place Spearman +0.003 \* on the rest
of both folds. **The front at the line from the start:** last-km races 2.27 → 2.55 (real 2.43), 2.29 → 2.57 (2.19); the rest 2.91 →
3.22 (2.67), 2.92 → 3.23 (2.64).

### What was built (on `task-81-chase`)

- **`racing.ts` paceOf / regroupOf:** the regroup's hold is gone (a group within its bands that didn't ride up rode no faster than the
  group ahead); a group not riding up rides its own pace near the group ahead (NEAR), riding up as before at the speed that closes the
  gap in closeS. `engine.ts`: the memo's regroup type.
- **`options.ts`:** REGROUP_81 `{ reachS: [], closeS: [], letMovesGo: true, sitters: true }` in X5 (no bands: no drawn ride-up; the
  flags stay for SIT_UP's chasers over a top), replacing REGROUP_74; the `hold` option removed; MOVERS.roll.perKm 0.165 / 0.084 / 0.084
  → 0.11 / 0.056 / 0.056 (crits unchanged); X5's note.
- Tests: `plan-behaviour` — a lone leader's chase is its own pace (the same runs as without any regroup; the gap moves with the paces,
  a stronger chase closing it); TASK-80's crit test reads fronts of two off a crit as far fewer than fronts of one (a rider left in the
  roller's draft may bridge to it); X5's regroup. 371 tests and tsc pass.

### What it means, and next

- **The hold was the sim's chase.** A group behind rode the speed of the group ahead or its own pace, whichever was slower, so gaps
  froze and small fronts drew away from chases that never rode; without it the chase behind a small front, its power 5–15 s back and
  the field's chains read as real. What it hid: the sim's paces, ridden, bring the field back (bigger fronts at the line, the block 1
  km out over) while fresh gaps close too slowly (no ride-up). Real races do both: small gaps close fast, established ones dangle, and
  the finale still splits.
- **For TASK-82 (retune and gate TASK-80 and 81):** (1) NEAR for every chase (the bug: chasers with only opponents up the road ride the
  bare pace) refitted to the fm near cells (`fitnear.py`, `near3b.json`), with (2) a ride-up for gaps that have just opened (L3R's: a
  group falling 2–5 s back rides up once) — together they bring the chase's power and fresh catches to real and the field back too
  much (B2: the front at the line from the start 3.6, real 2.7), so (3) the finale's selection must be retuned with them (SIT_UP, the
  last kilometre's drops, the sprint's groups); (4) the temperature. Model questions left: real riders apart have 0.15–0.25 less W′
  than the sim's (the drops by ability, not by W′); real picks ride 1.0 × CP through the move (the sim's 0.79); riders behind
  teammates ride as hard as chasers (the sim sits them in); real riders need 7 % more power for a speed than the engine's physics.

Scratch (none in git): `t81/`.
- `py/` (`ch1.py` the chase behind small fronts, `ch2.py` P/CP by chain place and gap, `ch3.py` gap steps, `ch4.py` by who is up the
  road, `phys.py` the implied air share (+ `rd/` the riders' kg and CdA), `th.py` by third with W′, `ab.py` ability behind against
  ahead, `lk.py` the lead by time since the split, `near.py` / `fitnear.py` TASK-72's near cells and NEAR's refit, `dg.py` the regimes,
  `cmp.py` the side-by-side; t77–80's `br1.py`, `br2.py`, `vs.py`, `bt.py`, `key.py`, `sm.py`, `s80.py`), `dg/` (the regime hook),
  `xp.py` (the knobs: nearOpp, pick, noSit, small, match; NEAR from env), `mk.sh` (+ DIAG, XP), `q81.sh`, `qv.sh`, `fc.sh`, `fs.sh`,
  `chainA`–`K.sh`, `q-*.txt`, `fc-all.txt`, `cmpA.txt`, `cmpB.txt`, `near1.json`, `near2.json`, `near3b.json`, `big/` (`A|B-` N0, N3,
  G0, G4, O1, S1, P1, R1 = built, S2, L3R, B2; `h` = TASK-80's C1, `w` = sim-w1-default), `lc/out` (`R1`, `R1B` the built; `h0`, `hB`
  the head; the variants' readings deleted after their summaries), `search.log`.

## TASK-82: TASK-80 and 81 retuned and gated once (15 Nov): landed

**Outcome.** The branch `task-81-chase` (TASK-80: crits let small groups roll off; TASK-81: no hold, the chase its pace near the group
ahead) was fixed, retuned on TASK-63's training folds (fold A to search, fold B to check, common random numbers; none of the 2,785, the
307 or the third sample) and gated once under TASK-62's rule against X5 at 7e51fdf. **The bug first** (fix-foundations-first): R3's
`chase: 0` replaced a chase's pace × NEAR by the bare pace for riders with only rivals up the road, so NEAR never reached the commonest
chase; fixed, NEAR as TASK-81 refitted it with every chase on it (`near3b.json`; on the retuned sim the near cells' residual stays
0.006–0.016 and a further step moves no cell more than 0.014, so it stays). With the fix and TASK-81's ride-up for fresh gaps (B2)
the field came back to the finale too often (the block 1 km out 3.78, real 3.21) and lost on both folds (+0.0009 / +0.0009 against
TASK-81). **The finale's selection retuned with them:** the sit-up over tops off (SIT_UP removed), the fresh gap's ride-up at 0.6, the
roll-offs × 1.5 again and moves 0.09 per km: the block 1 km out 3.34, the front at the line (`lc`) on crits / the rest 3.60 / 3.10
(TASK-81 3.61 / 3.21; real 3.22 / 2.68), against B2 −0.0005 (A) / −0.0010 (B), against sim-w1-default −0.0000 / +0.0000. The sprint's
own knobs (luck, launch spread) and the finale climbs' drops (DROP_SHIFT) move nothing that matters: within a block the line order is
the sprint model's, and the block is decided before the last 250 m. MOVERS.roll.crit × 0.5 to × 1.5: flat on both folds, kept. The
temperature was refitted (1.26 / 1.24 / 1.19 → 1.15 / 1.19 / 1.15). **On the 2,785 held races: mean 0.11385 → 0.11378 (−0.00006
[−0.0008, +0.0007]) as shown, 0.11424 → 0.11402 (−0.00022) as counted; no course type worse after Holm** (crit −0.0012; TASK-79's
+0.0018 gone). Who is in the real front group from the start +0.004 \* (rest +0.007 \*: TASK-79's −0.006 \* given back), the order
within it −0.023 \* to halfway. courseBench +0.0002 (crit −0.0010), the 307 bench −0.0014, the third sample −0.0011 (all n.s.). Under
the rule it **landed**: merged into sim-w1-default and deployed.

### The retune (training harness, 100 + 70 runs, seed 1; Δ mean Brier as shown; `t82/search.log`, `fs.sh`)

First the finale on fold A's yardsticks (`qf.sh`: `lc` 4 runs, ys49 30 runs; the block 1 km out, the front at the line by crit / not),
then the forecasts. B2 (TASK-81's: the fix, NEAR refitted, the ride-up into 2–5 s once at p 1) reproduced exactly on the fixed code.

| variant (on B2) | block 1 km out | front at the line, crit / rest (`lc`) | against TASK-81, A | B | against B2, A | B |
|---|---|---|---|---|---|---|
| real | 3.21 | 3.22 / 2.68 | | | | |
| TASK-81 (R1) | 3.41 | 3.61 / 3.21 | | | | |
| B2 | 3.78 | 4.25 / 3.46 | +0.0009 [−0.0001, +0.0020] | +0.0009 [−0.0002, +0.0020] | | |
| sprint luck 0.15 / 0.3, launch spread 200 m, at 400 m | 3.78 | 4.24–4.26 / 3.46–3.48 | | | | |
| finale climbs' DROP_SHIFT +0.5 | 3.78 | 4.24 / 3.46 | | | | |
| SIT_UP q 0.5 / 0 | 3.73 / 3.64 | 4.19 / 3.40; 4.00 / 3.38 | SU0: +0.0006 | +0.0007 | | |
| ride-up p 0.6; closeS 60; reach 4 s | 3.66; 3.79; 3.73 | 3.99 / 3.39; 4.11 / 3.47; 4.12 / 3.45 | | | | |
| roll-offs × 1.5; moves 0.09 per km | 3.71; 3.61 | 4.25 / 3.41; 4.00 / 3.35 | | | | |
| C1: SIT_UP off, ride-up 0.6 | 3.53 | 3.74 / 3.26 | +0.0003 [−0.0006, +0.0012] | +0.0000 [−0.0009, +0.0009] | −0.0006 [−0.0014, +0.0000] | **−0.0009 [−0.0016, −0.0002] \*** |
| … ride-up 0.4 / 0.8 | | | +0.0005 / +0.0007 | −0.0003 / +0.0002 | | |
| **C3: C1 + moves 0.09 per km + roll-offs × 1.5 (landed)** | **3.34** | **3.60 / 3.10** | **+0.0005 [−0.0009, +0.0018]** | **−0.0001 [−0.0014, +0.0012]** | **−0.0005** | **−0.0010** |
| C3 + MOVERS.roll.crit × 0.5 / 0.75 / 1.5 (crits only¹) | | | crits ±0.0000 / −0.0001 / −0.0002 | −0.0005 / −0.0006 / −0.0002 | | |

¹ A race's sim reads only its own type's crit rate: the crits re-run and spliced into C3's runs (`splice.py`).

- **C3 against sim-w1-default** (the folds' `w`): A −0.0000 [−0.0016, +0.0014], B +0.0000 [−0.0015, +0.0015]; last-km races +0.0003 /
  +0.0007 (TASK-81 +0.0006 / +0.0021 \*; C1 −0.0006 / +0.0018 \*). Against C1 a tie (+0.0002 / −0.0001), the yardsticks nearer real.
  Against TASK-81 fold A hilly +0.0025 \* (B +0.0010).
- **The temperature** (TASK-56's form on TASK-48's 3,200 training races, 300 + 200 runs, `gbig/tr-fin`): k 1.15 / 1.19 / 1.15 (1 from
  75 %); training mean 0.11381 under 1.26 / 1.24 / 1.19, 0.11403 with none, 0.11376 refitted (5-fold CV −0.0002 against none).
- The committed code reproduces C3's runs (12 of 12 fold A races, every checkpoint).

### The yardsticks against real (fold A, fold B in brackets; `lc` 4 runs, ys49 30 runs, cb 4, fm 2; riders shuffled)

| | real | TASK-80 (head) | TASK-81 | landed |
|---|---|---|---|---|
| fronts of 1 / 2–3 / 4–5 riders, marks a race-run | 17.5 / 11.6 / 7.5 | 17.3 / 12.9 / 9.7 | 15.7 / 13.3 / 12.2 | 14.1 / 12.5 / 13.4 |
| a small front's lead from 2–5 s, 1 km on: caught; change | 0.48; +1.6 s | 0.48; +3.5 | 0.48; +1.7 | 0.56; +1.8 |
| flat lone front 2–5 s ahead: caught; change; P/CP front / chase | 0.45; +0.9; 0.93 / 0.85 | 0.45; +3.2; 0.88 / 0.80 | 0.45; +1.6; 0.88 / 0.79 | 0.52; +1.7; 0.89 / 0.82 |
| **fresh splits** (flat): caught 1 km on; the front 2–5 s apart closed by the next mark | 0.46; 0.24 | 0.33; 0.24 | 0.20; 0.13 | **0.28; 0.15** |
| a block of 6+ at 1 km marks, last third | 0.311 (0.320) | 0.237 | 0.247 | 0.233 |
| lone leaders at 1 km marks, by third | 0.142 / 0.229 / 0.328 | 0.105 / 0.226 / 0.351 | 0.115 / 0.214 / 0.291 | 0.098 / 0.183 / 0.275 |
| lone leaders per race-run: move / climb / flat; caught 1 km on | 0.83 / 0.31 / 0.44; 0.51 / 0.38 / 0.46 | 0.60 / 0.17 / 0.33; 0.40 / 0.32 / 0.44 | 0.61 / 0.16 / 0.27; 0.38 / 0.28 / 0.29 | 0.68 / 0.16 / 0.28; 0.47 / 0.35 / 0.38 |
| comebacks 2–5 s, 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`); 5–15 s | 0.43 / 0.42 / 0.41; 0.11 / 0.11 / 0.13 | 0.37 / 0.48 / 0.62; 0.10 / 0.09 / 0.09 | 0.31 / 0.47 / 0.58; 0.09 / 0.10 / 0.13 | 0.31 / 0.48 / 0.58; 0.07 / 0.10 / 0.13 |
| flat front: head off / 2–3 riders off per km (roll-offs) | 0.032 / 0.018 | 0.045 / 0.005 | 0.032 / 0.006 | 0.035 / 0.005 |
| gaps between later chains 10–15 s apart: marks a race-run; sd of the step | 1.29; 2.0 | 3.42; 1.0 | 1.55; 1.3 | 1.59; 1.3 |
| moves per race-run (launch group 3+) | 10.31 | 9.81 | 9.83 | 10.73 |
| **the block 1 km out** (700 races) / per-rider Brier; crits / the rest | **3.21**; 3.73 / 3.10 | 3.07 / 0.1988; 3.43 / 2.99 | 3.41 / 0.2005; 3.67 / 3.36 | **3.34 / 0.1979**; 3.77 / 3.25 |
| **the front at the line** (`lc`): crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.37 / 2.88 | 3.61 / 3.21 | 3.60 / 3.10 (3.53 / 3.07) |
| … one rider at the line: crits / the rest | 0.43 / 0.49 (0.48 / 0.51) | | 0.29 / 0.30 | 0.25 / 0.30 (0.25 / 0.31) |

- **Nearer real:** fresh splits closing (caught 1 km on 0.20 → 0.28, real 0.46), the block 1 km out (3.41 → 3.34) and who is in it
  (per rider 0.2005 → 0.1979, the best of the line), the front at the line on the rest (3.21 → 3.10), the chase's power behind small
  fronts (0.82, real 0.85), lone leaders after a move caught as real ones are (0.47, real 0.51).
- **Away from real:** fronts of 4–5 (13.4 marks a race-run, real 7.5) and lone leaders (fewer in every third: 0.275 last third,
  real 0.328), a block of 6+ in the last third (0.233, real 0.311): the field still ends in too many mid-sized pieces; one rider alone
  at the line a quarter to a third of the time against a real half (crits 0.25 against 0.43–0.48).
- **Crits:** the block 1 km out at real (3.77 against 3.73), the front at the line 3.60 (real 3.22 / 2.91).

### The deciding gate: the 2,785 held races (300 + 200 runs; against sim-w1-default, `t79/gbig/H`; `gate-held.txt`)

The base: TASK-79's gated run of the landed build. sim-w1-default's bundle at 7e51fdf is TASK-79's `yard-fin.mjs` code for code (one
path comment differs), and 12 held races re-run today reproduce `H` exactly (every checkpoint).

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown (new temperature) | −0.0005 | −0.0005 | +0.0009 | +0.0002 | −0.0003 | −0.0002 | **−0.00006 [−0.0008, +0.0007]** (0.11385 → 0.11378) |
| as counted | −0.0009 | −0.0008 | +0.0006 | +0.0002 | −0.0003 | −0.0002 | −0.00022 [−0.0009, +0.0004] (0.11424 → 0.11402) |

| | n | as shown (one-sided p) | as counted |
|---|---|---|---|
| hilly | 803 | +0.0005 (0.25) | +0.0003 |
| rolling | 737 | +0.0003 (0.33) | +0.0002 |
| flat | 690 | −0.0004 (0.73) | −0.0006 |
| crit | 473 | −0.0012 [−0.0030, +0.0006] (0.90) | −0.0013 |
| mountain | 82 | +0.0007 (0.34) | +0.0002 |
| **Holm over the five types** | | **none worse** | none |
| flat / uphill finish | 2,516 / 269 | −0.0001 / +0.0007 | −0.0003 / +0.0005 |
| hilly / flat, hilly / uphill | 596, 207 | +0.0005, +0.0004 | +0.0003, +0.0004 |
| rolling / flat, rolling / uphill | 694, 43 | +0.0001, +0.0043 | +0.0000, +0.0034 |
| crit / flat, crit / uphill | 463, 10 | −0.0010, −0.0078 \* | −0.0011, −0.0077 \* |
| mountain / flat, mountain / uphill | 73, 9 | +0.0008, −0.0004 | +0.0004, −0.0015 |

- **The last-km split** (936 races): +0.0009 [−0.0004, +0.0022] as shown (75 % +0.0030); the rest −0.0005 [−0.0014, +0.0004] (as
  counted −0.0007; start −0.0009, 25 % −0.0010, 75 % −0.0012).
- **The riders' order** (from the same runs):

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km |
|---|---|---|---|---|---|---|
| place Spearman | 0.536 → 0.533 | 0.601 → 0.603 | 0.684 → 0.683 | 0.775 → 0.777 | 0.825 → 0.828 \* | 0.840 → 0.841 |
| in the front group at the line (AUC) | 0.803 → 0.808 \* | 0.822 → 0.826 \* | 0.857 → 0.858 | 0.902 → 0.901 | 0.939 → 0.941 \* | 0.949 → 0.949 |
| the order within it (Spearman) | 0.181 → 0.158 \* | 0.283 → 0.257 \* | 0.314 → 0.298 \* | 0.393 → 0.384 | 0.405 → 0.410 | 0.408 → 0.407 |

  Who is in the front group gains on the rest from the start to halfway (+0.007 / +0.005 / +0.005 \*), last-km races lose it a little
  at 50 % (−0.005 \*); the order within it loses to halfway on both halves (−0.023 \* from the start; last-km races' place Spearman
  from the start −0.008 \*): bigger fronts with the sprint model's order inside them are less ordered than TASK-79's. The front group at
  the line from the start: last-km races 2.29 → 2.46 (real 2.20), the rest 3.00 → 3.28 (real 2.79).
- **Block membership 1 km out** (realism, not a veto; ys49, 700 fold A races): 3.09 → 3.34 riders (real 3.21), per-rider Brier 0.1991 →
  0.1979.
- **courseBench** (1,081 current-epoch races): +0.0002 [−0.0009, +0.0013] as shown, −0.0000 as counted; no type worse after Holm (hilly
  +0.0013, p 0.08; rolling +0.0000, flat −0.0003, **crit −0.0010** (TASK-79 +0.0045 \*), mountain +0.0004); last-km races +0.0019 \*,
  the rest −0.0007.
- **The 307 bench:** −0.0014 [−0.0035, +0.0008] as shown, −0.0014 as counted; no type worse after Holm (flat −0.0032, crit +0.0006);
  last-km races −0.0014, the rest −0.0014.
- **TASK-52's third sample** (1,200, the start; LR = 0): −0.0011 [−0.0033, +0.0010] as shown, −0.0013 as counted; rolling −0.0019,
  flat +0.0001, hilly −0.0006, crit −0.0024, mountain −0.0018.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

W/kg on the three ascents; P(in the block 1 km out); expected place (rank). sim-w1-default = TASK-79's `inno-79.json`.

| Real | Side | real W/kg | sim-w1-default | landed |
|---|---|---|---|---|
| 1 | home | 5.11 / 5.09 / 7.70 | 4.44 / 4.15 / 4.99; 0.18; 6.99 (9) | 4.46 / 4.15 / 5.12; 0.14; 7.07 (9) |
| 2 | home | 5.07 / 5.27 / 7.02 | 4.40 / 4.24 / 5.11; 0.24; 6.02 (7) | 4.45 / 4.35 / 5.17; 0.30; 6.06 (7) |
| 3 | away | 5.52 / 5.43 / 7.34 | 4.67 / 4.55 / 5.81; 0.50; 4.52 (3) | 4.71 / 4.65 / 5.87; 0.51; 4.27 (2) |
| 4 | away | 5.15 / 5.04 / 6.92 | 4.27 / 4.11 / 4.61; 0.22; 4.63 (5) | 4.31 / 4.19 / 4.68; 0.25; 4.56 (4) |
| 5 | away | 5.35 / 5.09 / 6.08 | 4.51 / 4.41 / 5.31; 0.43; 4.62 (4) | 4.54 / 4.52 / 5.34; 0.46; 4.78 (5) |
| 6 | home | 5.02 / 4.84 / 5.80 | 4.11 / 3.84 / 4.19; 0.14; 7.32 (10) | 4.17 / 3.91 / 4.27; 0.18; 7.22 (10) |
| 7 | home | 4.85 / 4.70 / 5.07 | 4.14 / 3.89 / 4.34; 0.19; 5.97 (6) | 4.15 / 4.03 / 4.40; 0.29; 6.06 (6) |
| 8 | away | 4.99 / 5.02 / 4.66 | 4.51 / 4.33 / 5.17; 0.26; 4.49 (2) | 4.56 / 4.44 / 5.24; 0.33; 4.51 (3) |
| 9 | home | 4.93 / 5.32 / 5.13 | 4.40 / 4.19 / 5.22; 0.26; 6.06 (8) | 4.40 / 4.32 / 5.27; 0.31; 6.22 (8) |
| 10 | away | 4.67 / 3.93 / 3.36 | 4.40 / 4.27 / 4.60; 0.40; 4.40 (1) | 4.42 / 4.34 / 4.64; 0.53; 4.26 (1) |

- The block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): sim-w1-default 8.45 / 6.29 / 4.59 / 3.31 /
  2.85; landed 8.04 / 6.33 / 4.82 / 3.69 / 3.26. Home win 6.1 % → 9.0 % (home won, 30:25).
- Lap 2 is ridden a little harder (the chases ride NEAR) and the front holds more riders to the finale (3.26 1 km out, real 8); the
  winner is still ninth; the race's own intensity (TASK-39) is still the blind spot.

### What landed

- `racing.ts` paceOf: a chase with only rivals up the road rides its pace × NEAR (the bug: R3's `chase: 0` dropped NEAR there); NEAR
  refitted (TASK-81's `near3b`); the sit-up over tops removed (TASK-57's sitUp option, SIT_UP, its draw). `options.ts`: REGROUP_82 (a
  group falling within 5 s of the one ahead for the first time rides up in 30 s with chance 0.6) replacing REGROUP_81, MOVERS.roll.perKm
  0.165 / 0.084 / 0.084, TYPICAL_67 0.09 per km, X5_WIN_SCALE 1.15 / 1.19 / 1.15. TASK-80's crits and TASK-81's no-hold chase as built.
- Tests: `plan-behaviour` — a rivals-only chase rides NEAR (a NEAR cell raised closes the gap; before the fix it did nothing),
  REGROUP_82's ride-up, TASK-74's regroup test with every reason at 0 (roll-offs at × 1.5 are a "move" apart); the sit-up test removed.
  372 tests pass; tsc passes.

### What it means, and next

- **TASK-80 and 81 with the chase fixed hold the forecast** (−0.00006 on the 2,785, −0.0002 as counted) and fix TASK-79's two losses:
  crits (+0.0018 → −0.0012; courseBench +0.0045 \* → −0.0010) and who is in the front group (TASK-79 −0.006 \* → +0.004 \* from the
  start). They cost the order within the front to halfway (−0.023 \*) and last-km races a little (+0.0009, courseBench +0.0019 \*).
- **The finale is still the gap.** Real races end with one rider alone half the time and the block 1 km out at 3.2; the sim ends with
  a quarter to a third alone and too many fronts of 4–5. No sprint or finale-climb knob moves it: the block is decided before the
  sprint, by how small fronts form and fail in the last 3 km. **Next:**
  1. **Late splits of the front** (real fronts split 0.21 times per flat km, the sim 0.17; real lone riders 1.5 km out 0.39, the sim
     0.29): the front's last kilometres as real ones ride them — late attacks clear of the group's pace (TYPICAL's last-10 % share),
     read on `lc` from 3 km out, before any knob.
  2. **The order within the front** (−0.023 \* from the start): bigger fronts reach the sprint model; its order inside a group of 4–6
     is weaker than the selection that made smaller ones. Read the sprint model's within-group AUC by group size, real against sim.
  3. Fresh splits still close half as often as real ones (0.28 against 0.46) and old gaps come back too often (3+ min 0.58, real
     0.41): the ride-up is a draw on the gap's age, not on the chasers' state; TASK-81's W′ finding (real riders apart are spent) is the
     model question behind both.

Scratch (none in git): `t82/`.
- `qf.sh` (the finale screen), `f-*.txt`, `o-*.json` (the variants' options), `xp.py` (K82: sprint luck, spread, launch; NEAR from env),
  `chain1`–`5.sh`, `crit{A,B}.txt` + `splice.py`, `big/` (`A|B-` C1, C3, P4, P8, SU0, CR50/75/15; TASK-81's linked), `near4.json`
  (the further NEAR step, not used), `search.log`: the retune. `qv.sh`, `q-F.txt`, `cmpF.txt`, `lc/out/F`, `FB`: the yardsticks.
- `trf.sh`, `gate.sh`, `runbig.sh`, `yard-fin.mjs`, `yard-base.mjs` (7e51fdf), `gbig/` (`tr-fin`, `H`, `b307`, `c3`, `rep-base`),
  `gate-held.txt`, `gate-cb.txt`, `gate-307.txt`, `gate-c3.txt`: the temperature and the gate (`py/g73.py`, `py/c3s.py`, `py/fitcal.py`
  against `t79/gbig/H`, `b307`, `c3`). `inno/`: Innsbruckring.

## TASK-83: late splits of the front (15 Nov): on branch task-83-late

**Outcome.** The last kilometres were read real against the sim on TASK-63's training folds (A to fit, B to check; none of the 2,785,
the 307 or the third sample) through TASK-75's `lc` (every rider's crossing time, power ÷ CP and W′ at 250 m marks; the sim 4 runs a
race, riders shuffled) against X5 at 251183c (sim-w1-default 9b70bf6, reproduced exactly), before any knob. **The finale isn't decided
in the last kilometre but on the way to it, and two things are missing there.** (1) **The run-in:** real riders ride by the line
ahead. A lone front 2–8 s clear rides 0.91 → 0.96 × CP from 5 km to 1 km out and holds its lead (+0.0 to +0.24 s per 250 m), the
front group eases to 0.80 at 3–2 km and rises to 0.90, the chase rises 0.80 → 0.87; the sim's were flat (lone 0.89 → 0.85, front
0.84, chase 0.80: the pace table's last race-share bin averages the whole last tenth) and its late lone leaders were reeled in
(−0.15 to −0.42 s per 250 m). (2) **Small fronts come apart:** real fronts lose a rider off the front without a move 0.07 times per
front-km all race long, the sim's 0.03; the gap is the **front pair** (off the listed climbs 0.092 per km, the sim 0.011: glued, a pair
splits only by a move): the stronger (CP/kg rank 0.62) at the head rides away at 1.06 × CP while the other stays at 0.95. Late moves
were not the gap: their share in the last 10 % is real (0.069 against 0.070), those in the last 3 km a few too many (1.32 against 1.09
per race-run), and real late solos come mostly without one (a move in 0.19–0.54 of them 3 to 1 km out, the sim's 0.66–0.75). **Built:** LATE (racing.ts:
the pace by role, front alone / front 2+ / the chase, × km to the line 5 … 1, fitted to real power on fold A, B the same) and
MOVERS.roll.pair (a front pair splits at the real rate, the stronger riding off at 1.05 × CP). One rider alone 1.5 km out 0.285 →
0.349 (real 0.388), at the line 0.30 → 0.35 (real 0.49), the front at the line 3.10 → 3.02 (real 2.68). **Tried and not built:**
roll-offs on into the last 1.5 km (nothing moved: the front's roll-offs are rare there and late solos are pairs and moves). The
training forecast: fold A −0.0000 [−0.0005, +0.0005], fold B +0.0003 [−0.0002, +0.0008] against the head: a tie (B's rolling courses
+0.0013 \*). Committed on `task-83-late` (from sim-w1-default), not gated (TASK-86 retunes and gates TASK-83 to 85).

### The last 3 km, real against the sim (`lt1`–`lt6.py` on `lc`; fold A, fold B in brackets; the sim 4 runs a race)

| | real | head (251183c) | built |
|---|---|---|---|
| the front (2 s chain) 3 / 2 / 1.5 / 1 / 0.5 km out / at the line, not crits | 3.60 / 3.42 / 3.30 / 3.21 / 3.01 / 2.68 | 3.44 / 3.36 / 3.35 / 3.32 / 3.28 / 3.10 | 3.35 / 3.26 / 3.25 / 3.25 / 3.21 / 3.02 |
| … one rider, not crits | 0.356 / 0.379 / 0.388 / 0.399 / 0.424 / 0.486 | 0.290 / 0.292 / 0.285 / 0.284 / 0.278 / 0.298 | 0.340 / 0.356 / 0.349 / 0.341 / 0.333 / 0.352 |
| one rider at the line, crits / the rest | 0.426 / 0.486 (0.476 / 0.509) | 0.246 / 0.298 (0.254 / 0.308) | 0.293 / 0.352 (0.307 / 0.351) |
| one rider 1.5 km out, crits / the rest | 0.342 / 0.388 (0.407 / 0.390) | 0.263 / 0.285 (0.243 / 0.286) | 0.316 / 0.349 (0.303 / 0.347) |
| the front at the line, crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.60 / 3.10 (3.53 / 3.07) | 3.57 / 3.02 (3.45 / 3.04) |
| a lone front, by km out 9 / 5 / 3 / 2 / 1 | 0.242 / 0.303 / 0.337 / 0.357 / 0.381 | 0.202 / 0.261 / 0.286 / 0.286 / 0.281 | 0.223 / 0.291 / 0.332 / 0.344 / 0.343 |
| solos off the front chain per front-km, 3–2 / 2–1 / 1–0 km out (not crits) | 0.117 / 0.141 / 0.251 | 0.089 / 0.092 / 0.125 | 0.116 / 0.099 / 0.132 |
| … of them with a move, 3 … 1 km out | 0.19–0.54 | 0.66–0.75 | 0.55–0.82 |
| … still alone at the 1 km mark (3–1.5 km out) | 0.48–0.93 | 0.38–0.91 | 0.45–0.93 |
| solos without a move per front-km (10 % in to 1 km out): front of 2 / 3–4 / 5–8 / 9+ | 0.145 / 0.069 / 0.046 / 0.032 | 0.044 / 0.043 / 0.018 / 0.015 | 0.116 / 0.047 / 0.020 / 0.015 |
| … front of 2 off the listed climbs (±250 m) | 0.092 | 0.011 | 0.116¹ |
| a lone front 2–8 s clear: P/CP 5 / 3 / 1 km out; its chase | 0.92 / 0.91 / 0.96; 0.87 / 0.87 / 0.90 | 0.87 / 0.86 / 0.84; 0.85 / 0.85 / 0.85 | 0.87 / 0.88 / 0.89; 0.85 / 0.85 / 0.88 |
| … its lead, s per 250 m, 3 / 2 / 1 km out | −0.00 / +0.22 / +0.24 | −0.14 / −0.26 / −0.42 | +0.04 / −0.01 / −0.28 |
| … its W′ / the chase's, 5 … 1 km out | 0.34–0.39 / 0.44–0.50 | 0.55–0.61 / 0.62–0.65 | 0.56–0.59 / 0.63–0.65 |
| the front 3 km out: P/CP by 500 m to the line (those in the line's front) | 0.83 0.85 0.89 0.88 0.96 1.38 | 0.84 0.86 0.88 0.85 0.87 1.44 | 0.82 0.84 0.88 0.86 0.91 1.46 |
| … their W′ | 0.61 0.61 0.59 0.57 0.52 0.33 | 0.63 0.63 0.62 0.63 0.63 0.40 | 0.64 0.66 0.64 0.64 0.62 0.38 |
| moves (2+) per race-run; in the last 10 %; in the last 3 km | 10.73; 0.070; 1.09 (10.98; 0.073; 1.18) | 12.73; 0.069; 1.32 | 12.65; 0.068; 1.30 |

¹ the sim's own roll-off of a pair counted (real ones carry no flag): without a move and without a roll-off 0.012.

- **How real late solos form** (3–1 km out, a solo off the front chain): the chain rides 1.01–1.06 × CP at the split, the soloist is at its
  head (place 0.11) and the stronger (b60 / CP/kg rank 0.58–0.63), with less W′ than the rest (rank 0.42: they have worked), riding
  1.11 → 1.28–1.33 × CP over it; 0.69 stay ahead of everyone to the line (the sim's 0.55). The sim's solos there are its moves (two
  thirds) at 1.13–1.17 × CP with the chain at 0.82–0.84 behind. W′ in the run-in is not modelled yet: real fronts spend from 0.61 to 0.52
  between 3 and 0.5 km out, the sim's keep 0.62–0.66 for the sprint.
- **Pairs.** A real front pair splits without a move 0.15 times per front-km (0.29 on and around the listed climbs, 0.09 off them),
  the one ahead the stronger (CP/kg rank 0.62, b60 0.56, W′ equal), at its head, 1.01 → 1.06 × CP, the other on at 0.95, the gap 2.6 s
  → 3.8 s a km on, 0.56 stay apart. The sim's front pairs were glued (off the climbs 0.011 per km, a move's).

### The run-in's power (`lp.py`: |grade| < 2 %, off the listed climbs, marks 5 km to 500 m out; rider-marks' mean P/CP; fold A, fold B in brackets)

| km to the line | 5–4 | 4–3 | 3–2 | 2–1 | 1–0.5 |
|---|---|---|---|---|---|
| lone front, real | 0.912 (0.930) | 0.915 (0.916) | 0.933 (0.927) | 0.942 (0.953) | 0.962 (0.964) |
| … head / built | 0.891 / 0.909 (0.907) | 0.885 / 0.914 (0.905) | 0.880 / 0.931 (0.930) | 0.861 / 0.943 (0.940) | 0.854 / 0.963 (0.958) |
| front 2+, real | 0.825 (0.817) | 0.814 (0.813) | 0.797 (0.809) | 0.851 (0.860) | 0.904 (0.900) |
| … head / built | 0.841 / 0.826 (0.827) | 0.844 / 0.818 (0.818) | 0.834 / 0.801 (0.798) | 0.846 / 0.851 (0.849) | 0.846 / 0.899 (0.902) |
| the chase, real | 0.800 (0.805) | 0.801 (0.813) | 0.802 (0.809) | 0.835 (0.837) | 0.874 (0.889) |
| … head / built | 0.800 / 0.801 (0.798) | 0.803 / 0.801 (0.802) | 0.795 / 0.804 (0.802) | 0.804 / 0.834 (0.832) | 0.807 / 0.871 (0.866) |

LATE fitted in three iterations of + ln(real ÷ sim) on fold A (L1 → L3; the cells' residual after the third under 0.005); fold B
reproduces the real profile within 0.02 everywhere.

### The yardsticks against real (fold A, fold B in brackets; `lc` 4 runs, ys49 30 runs, cb 4, fm 2; riders shuffled)

| | real | head (251183c) | built |
|---|---|---|---|
| fronts of 1 / 2–3 / 4–5 riders, marks a race-run (`ch1`) | 17.5 / 11.6 / 7.5 | 14.1 / 12.5 / 13.4 | 15.7 / 11.1 / 13.4 |
| flat front chain 3+: splits per km | 0.21 | 0.17 | 0.17 |
| a small front's lead from 2–5 s, 1 km on: caught; change | 0.48; +1.6 s | 0.56; +1.8 | 0.53; +1.9 |
| lone leaders at 1 km marks, by third | 0.142 / 0.229 / 0.328 | 0.098 / 0.183 / 0.275 | 0.102 / 0.200 / 0.317 |
| lone leaders per race-run: move / climb / flat; caught 1 km on | 0.83 / 0.31 / 0.44; 0.51 / 0.38 / 0.46 | 0.68 / 0.16 / 0.28; 0.47 / 0.35 / 0.38 | 0.68 / 0.16 / 0.37; 0.46 / 0.34 / 0.34 |
| a block of 6+ at 1 km marks, last third | 0.311 | 0.233 | 0.231 |
| comebacks 2–5 s, 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.42 / 0.41 | 0.31 / 0.48 / 0.58 | 0.32 / 0.47 / 0.58 |
| **the block 1 km out** (700 races) / per-rider Brier; crits / the rest | **3.21**; 3.73 / 3.10 | 3.34 / 0.1979; 3.77 / 3.25 | 3.30 / 0.1993; 3.70 / 3.21 |
| **the front at the line** (`lc`): crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.60 / 3.10 (3.53 / 3.07) | 3.57 / 3.02 (3.45 / 3.04) |
| … one rider at the line: crits / the rest | 0.43 / 0.49 (0.48 / 0.51) | 0.25 / 0.30 (0.25 / 0.31) | 0.29 / 0.35 (0.31 / 0.35) |

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown against the head, `big/*-hx`; `s80.py`)

| | fold A | last km / rest (476 / 924) | fold B | last km / rest (512 / 888) |
|---|---|---|---|---|
| L3: LATE alone | −0.0001 [−0.0006, +0.0003] | −0.0002 / −0.0001 | +0.0004 [−0.0001, +0.0008] | +0.0000 / +0.0006 \* |
| **built (P2): LATE + front pairs split (pair 0.2 per km, 1.05 × CP)** | **−0.0000 [−0.0005, +0.0005]** | −0.0002 / +0.0001 | **+0.0003 [−0.0002, +0.0008]** | +0.0001 / +0.0005 |
| P3: pair 0.3 per km | +0.0000 [−0.0005, +0.0005]² | −0.0005 / +0.0002 | +0.0003 [−0.0002, +0.0008]² | +0.0000 / +0.0005 |
| R5 (lc only): roll-offs on to 500 m from the line | the yardsticks unmoved (one rider 1.5 km out 0.305 → 0.305, at the line 0.320 → 0.328) | | | |

² as counted, against the head's own runs (`t82/big/*-C3`: the same sim, TASK-79's temperature).

By type the built is crits +0.0014 \* on fold A (B −0.0004) and rolling +0.0013 \* on fold B (A +0.0002); by checkpoint nothing beyond
±0.0019 (B 50 % +0.0019). The riders' order: who is in the front group at the line and the order within it within ±0.013 everywhere,
none significant. The front group at the line from the start: the rest 3.19 → 3.13 (real 2.67; B 3.20 → 3.14, real 2.64), last-km
races 2.46 → 2.44 (real 2.43). The block 1 km out's membership loses a little (per rider 0.1979 → 0.1993).

### Tried and not built

**Roll-offs on into the last 1.5 km** (R5: MOVERS.roll.toM 1500 → 500). Real solos without a move keep coming to the line and more
often near it, and the sim's roll-offs stop 1.5 km out (TASK-77's reading window, not a real boundary). Moving nothing: the sim's
roll-offs come from fronts of 3+ at a realized 0.035 per km, and the solos missing late are pairs' and the run-in's (above). Left at
1.5 km. **A front pair at 0.3 per km** (P3): pairs split more than real ones (0.162 per km off the climbs against 0.092), the forecast
the same as P2's: P2 is the real rate.

### What was built (on `task-83-late`)

- **`racing.ts`:** LATE / lateOf: the pace × e^(LATE.role[role][band]) for the front alone (with a group behind), the front group of 2+ and
  the group right behind the front, km bands 5–4 … 1–0 to the line, on NEAR's ground (off the listed climbs, grades under 2 %); paceOf
  multiplies it in with NEAR. rollOff: a front of two (R.pair) rolls off at its own rate and power (no crit small groups from a pair).
- **`options.ts`:** Movers.roll.pair; MOVERS.roll.pair { perKm 0.2, f 1.05 }; X5's doc.
- Tests: `plan-behaviour` — a front pair splits with `pair` and not without, the stronger ahead more; a lone leader 4 km out rides
  harder with LATE than without (> 4 %). `plan-moves`: the climber's split share 0.85 → 0.8 (50 of 60 runs: a front pair now splits at
  times on the way to the climb). `npm test` (fixtures linked from the main checkout) and `tsc` pass. The committed code reproduces the
  built's forecast runs exactly (12 of 12 fold A races, every checkpoint).

### What it means, and next

- **The run-in is real now, the field before it still isn't.** The lone front's share 1.5 km out rises toward real (0.285 → 0.349,
  real 0.388) and grows from 9 km on as real ones do, but half the gap at the line is left (0.35 against 0.49), and it was there 9 km
  out already (0.22 against 0.24) — the lone leaders by third are still too few early.
- **W′ in the run-in:** real fronts spend W′ from 3 km out (0.61 → 0.52 at 0.5 km), the sim's don't (0.62–0.66): with LATE the power is
  real but its riders reach the run-in fresher (the lone leaders' W′ 0.56–0.59 against 0.34–0.39). That is the same finding as TASK-81's
  (real riders apart are spent) and the model question for TASK-84.
- **For TASK-84 (ride-ups by the chasers' state):** the late lone leader's lead from 2–8 s still shrinks 1 km out (−0.28 s per 250 m,
  real +0.24) at real power on both sides: the chase behind is fresher than real (W′ 0.65 against 0.44–0.50) and still rides up by a
  draw on the gap's age (REGROUP_82). The chase's W′ and power in `lt4.py` and the solos' stick in `lt1.py` / `lt2.py` are the
  readings to start from; fresh splits still close half as often as real ones (`ch1`: 0.53 caught from 2–5 s, real 0.48, but new flat
  fronts 0.28 against 0.46).
- **For TASK-86:** fold B's rolling courses (+0.0013 \*) and fold A's crits (+0.0014 \*) are where the built leans; the pair's rate and
  power and LATE's chase row are the new knobs; X5_WIN_SCALE wants a refit after the retune.

Scratch (none in git): `t83/`.
- `py/lt1.py` – `lt6.py`, `lt5c.py` (the last 3 km, pairs and small fronts), `lp.py` (the run-in's power and LATE's fit), `P` (the
  niced python); `q.sh` (the finale screen: `lc` ∥ ys49 → `q-*.txt`), `qv.sh`, `env-L3.sh`, `c1`–`c5.sh` (the chains), `lt*-*.txt`,
  `q-*.txt`, `qv-P2.txt`; `big/` (`A|B-hx` the head on today's bundle, `L3`, `P2`, `P3`; `A|B-h` link to `t82/big/*-C3`); `lc/out/`
  (`L3`, `P2`, `P2B`, `P3`, `P6`; `h`, `hB` link to `t82/lc/out/F`, `FB`).

## TASK-84: ride-ups by the chasers' state (15 Nov): on branch task-84-rideup

**Outcome.** Every gap of 2–15 s between consecutive 2 s chains was read at every 250 m mark (10 % in to 1.5 km out) on TASK-63's
training folds (A to fit, B to check; none of the 2,785, the 307 or the third sample) through TASK-75's `lc`, real against TASK-83's
head (86c87d2, `P2`) and sim-w1-default (X5 at 251183c), with everything known at the mark: the gap and its age, the riders ahead and
behind, their CP/kg, their W′ and power over the 250 m before, W′ and power at and before the split, teammates and rivals of the
chase's head ahead, race share, climbs. **Real chasers don't come back by their state the way the sim's do.** Their W′ doesn't
matter (−0.08 per sd; the sim +0.40, the group ahead's −0.40), the effort before the split little (−0.07 to −0.11 per sd), the gap's
age not at all (0.42 / 0.42 / 0.41 under a minute / 1–3 / 3+ min old), a teammate or rival of the head up the road more (+0.9 / +0.6;
the sim −0.3 / −0.2: it sits in), and most of it within 250 m (0.36 of 0.43). **The sim's riders are not too fresh overall:** W′ by
race tenth is real's within 0.03 (mean 0.58–0.60 against 0.57–0.59 from 20 % on); what differs is who is spent (real lone fronts 0.46,
the sim's 0.66; real riders far back 0.83, the sim's 0.72): a selection question, not W′ accounting or effort costs, so no foundation fix
there. **The age profile is not the draw's:** fresh gaps are in held-apart states in the sim (a fresh 2–5 s gap's rider-seconds: a
move's outs riding together till the move ends 0.32, dropped on a climb to its top 0.25, riding up 0.04), old ones close by the sim's
paces (they did without any ride-up too, TASK-81's 0.58), and real gaps change 1.5 times as much per 250 m by the same mean drift.
**Built:** REGROUP_84 (racing.ts `rideUp`): a group within 5 s of the group ahead decides every 20 s whether to ride up, by the gap,
the riders ahead and in it, its CP/kg against theirs, a teammate or rival of its head ahead, the race share and climbs (real's signs),
instead of REGROUP_82's one draw at 0.6 the first time it falls within 5 s. The comebacks by age stay where they were (0.29 / 0.46 /
0.57, real 0.42 / 0.42 / 0.41), who is in the block 1 km out gains (per rider 0.1993 → 0.1962), the forecast ties (fold A +0.0002
[−0.0004, +0.0009], B −0.0001 [−0.0009, +0.0006]). **Tried and removed:** a group's speed surging with its head (gaps' noise to real:
lost on both folds, flat races +0.0021 \* / +0.0028 \*), the move's outs free after 10 s (nothing moved). Committed on `task-84-rideup`
(from `task-83-late`), not gated (TASK-86 retunes and gates TASK-83 to 85).

### Real ride-ups against the chasers' state (`t84/py/rp1.py` events, `rp2.py`, `rp4.py`; fold A, fold B in brackets; the sim 4 runs a race)

Events: the chase chain 2–15 s behind the last rider of the chain ahead at a 250 m mark; back = the chase's head in a chain with any
rider of the one ahead 1 km on. 61,675 (60,343) real events, 294,576 head.

| back 1 km on, 2–5 s gaps | real | head (86c87d2) | sim-w1-default |
|---|---|---|---|
| gap < 1 / 1–3 / 3+ min old | 0.42 / 0.42 / 0.41 (0.40 / 0.42 / 0.40) | 0.29 / 0.45 / 0.55 (0.29 / 0.44 / 0.56) | 0.29 / 0.45 / 0.55 |
| 5–15 s gaps, the same | 0.08 / 0.09 / 0.10 (0.10 / 0.09 / 0.11) | 0.06 / 0.07 / 0.10 | 0.06 / 0.07 / 0.10 |
| W′ of the chase 0–0.3 / … / 0.9–1 | 0.42 0.43 0.43 0.40 0.35 | 0.33 0.42 0.44 0.43 0.39 | |
| the chase's W′ less the front's, −0.2 … +0.2 | 0.43 0.40 0.39 0.43 0.42 | 0.36 0.38 0.37 0.40 0.51 | |
| the chase's power ÷ CP over the 250 m before, < 0.7 … > 1.2 | 0.36 0.36 0.42 0.45 0.52 | 0.34 0.38 0.41 0.46 0.60 | |
| W′ at the split < 0.3 … > 0.9; P ÷ CP the km before < 0.8 … > 1.1 | 0.37 … 0.45; 0.46 … 0.37 | 0.35 … 0.50; 0.41 … 0.40 | |
| riders ahead 1 / 2–3 / 4–7 / 8+ | 0.42 0.47 0.36 0.29 | 0.52 0.38 0.25 0.20 | |
| riders in the chase 1 / 2–3 / 4–7 / 8+ | 0.38 0.42 0.48 0.49 | 0.33 0.44 0.51 0.60 | |
| a teammate of the chase's head ahead: no / yes | 0.41 / 0.42 | 0.51 / 0.36 | |
| the gap over the last 250 m: −1 s+ / −1–0 / 0–1 / +1 s+ | 0.66 0.45 0.39 0.33 | 0.81 0.59 0.27 0.23 | |
| race share by third | 0.43 0.43 0.39 | 0.39 0.40 0.43 | |

- **One logistic fit** (2–15 s, the state at the mark; per unit, fold A; B): ln gap −2.06; −1.96 (head −2.79), ln age +0.20; +0.21
  (+0.62), ln riders ahead −0.64; −0.49 (−0.29), ln riders in the chase +0.20; +0.25 (+0.68), CP/kg against the group ahead +2.1; +1.7
  (+3.3), a teammate of the head ahead +0.88; +0.72 (−0.29), a rival +0.56; +0.41 (−0.22), race share −0.45; −0.61 (+0.05), a listed
  climb +0.10; +0.11 (+0.68). With power and W′ in (standardized): the chase's W′ −0.08; −0.04 (+0.40), the front's −0.01; −0.02
  (−0.40), the chase's power +0.34; +0.33 (+0.38), the front's −0.32; −0.28 (−0.36), the gap's last change −0.46; −0.46 (−0.75).
- **Gap dynamics** (`rp5.py`, `rp6.py`): the next 250 m's mean change by CP/kg ratio, riders behind and climbs is real's within ±0.3 s
  (2–5 s: +0.81 … −0.23 s by CP/kg, the sim +0.83 … −0.20); its spread isn't: the same two riders' gap changes by a median 1.1 s (q90
  3.6) per 250 m, the sim's 0.7 (2.8), both chains intact; the gap's change follows the last one at 0.33 (the sim 0.61). Real comebacks
  are early: 0.36 of the 2–5 s gaps are closed 250 m on, 0.43 1 km on, at every age (the sim 0.19 / 0.32 fresh, 0.42 / 0.58 old); of
  real 3+ min gaps not closed, half still hang at 2–5 s (the sim's old 2–3 s gaps come back 0.77, real 0.44).
- **W′ by role** (`w0.py`, `w1.py`; 50 % to 1.5 km out, mean): real the front alone 0.46, 2–5 0.55, 6+ 0.61, chasers < 5 s behind near
  the front 0.45–0.54, 5–15 s 0.48–0.58, riders alone 15 s+ and far back 0.83; head 0.66, 0.56, 0.62, 0.51–0.67, 0.55–0.70, 0.72. By
  race tenth the field's mean W′ is real's (0.57–0.59 from 20 %; the sim 0.60–0.61) and its power ÷ CP spread too (sd 0.24–0.26 per
  250 m both). The sim's split riders are fresh and its riders far back spent: who ends up apart, not how W′ is counted.
- **Where the sim's chasers are** (`dg2.ts` with TASK-81's regime hook, 2 runs, all ground; share of rider-seconds 2–5 s behind):
  gaps under a minute old: a move's outs riding together till it ends 0.32, near the group ahead 0.28, dropped on a climb to its top
  0.25, sitting in behind teammates 0.09, riding up 0.04; 1–3 min: near 0.54, riding up 0.08; 3+ min: near 0.70, riding up 0.09.

### What was tried (fold A yardsticks: `lc` 4 runs; `it.sh` → `rp4.py`, `rp6.py`)

| variant (on the head) | 2–5 s back 1 km on, < 1 / 1–3 / 3+ min | 5–15 s, all | teammate ahead: no / yes | gap change, the same riders, median / q90 |
|---|---|---|---|---|
| real | 0.42 / 0.42 / 0.41 | 0.09 | 0.41 / 0.42 | 1.1 / 3.6 s |
| head (REGROUP_82) | 0.29 / 0.45 / 0.55 | 0.09 | 0.51 / 0.36 | 0.7 / 2.8 |
| V1, V2: a state ride-up in both bands, every 20 s (b0 −1, −2) | 0.35 / 0.55 / 0.65; 0.30 / 0.48 / 0.58 | 0.14; 0.11 | 0.55 / 0.45; 0.51 / 0.39 | |
| H1: within 5 s only, the teammate terms ×2.7 | 0.28 / 0.43 / 0.54 | 0.08 | 0.48 / 0.36 | 0.7 / 2.8 |
| S1, S2: the group's speed surging with its head (amp 0.1, 0.2) | 0.32 / 0.48 / 0.59; 0.37 / 0.52 / 0.61 | 0.11; 0.16 | | 0.9 / 3.2; 1.3 / 4.2 |
| H3 / H4: the ride-up (b0 −1.5 / 0, every 20 / 60 s) + surge 0.14 | 0.33 / 0.50 / 0.59; 0.34 / 0.51 / 0.60 | 0.13 | 0.52 / 0.40 | 1.0 / 3.5 |
| M1 / M2: a move's outs free after 10 s (riding up to it / not) | 0.28 / 0.44 / 0.55; 0.30 / 0.45 / 0.55 | 0.09 | 0.50 / 0.36 | 0.7 / 2.8 |
| **F1: the ride-up within 5 s (b0 −1.5, every 20 s; built)** | **0.29 / 0.46 / 0.57** (B 0.28 / 0.46 / 0.57) | 0.08 | 0.51 / 0.37 | 0.7 / 2.8 |

- A ride-up by state, however its weights are set, moves the comebacks by age a few hundredths: fresh gaps are held apart by the move
  or the climb that opened them, and old ones close by the paces with no ride-up at all. Freeing the move's outs early moved nothing.
- The surge (a group rides at its pace × (1 + 0.14 · y), y an AR(1) of 15 s per rider, its head's; who can't pay the smooth pace drops)
  gives the gaps real's spread, and riders apart a little less W′ (the lone front 0.66 → 0.60), and loses on the forecast (below).

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown; `s80.py`, `fs.sh`)

| | against | fold A | last km / rest | fold B | last km / rest |
|---|---|---|---|---|---|
| **F1 (built)** | **TASK-83's head** | **+0.0002 [−0.0004, +0.0009]** | +0.0003 / +0.0002 | **−0.0001 [−0.0009, +0.0006]** | +0.0000 / −0.0002 |
| F1 | sim-w1-default | +0.0002 [−0.0005, +0.0010] | +0.0001 / +0.0003 | +0.0002 [−0.0006, +0.0010] | +0.0001 / +0.0003 |
| F2: surge 0.14 alone | the head | +0.0004 [−0.0005, +0.0013] | +0.0013 / −0.0001 | +0.0008 [−0.0001, +0.0016] (as counted \*) | +0.0011 / +0.0006 |
| F3: F1 + surge | the head | +0.0001 [−0.0008, +0.0010] | +0.0005 / −0.0001 | +0.0003 [−0.0006, +0.0011] | +0.0008 / −0.0000 |

By type F1 is crits −0.0015 (A; B +0.0005), flat +0.0012 / +0.0008, rolling +0.0006 / −0.0014 (none significant). F2 loses on flat
races on both folds (+0.0021 \* / +0.0028 \*): removed, with F3. The committed code reproduces F1's runs (6 of 6 fold A races checked,
every checkpoint).

### The yardsticks against real (fold A, fold B in brackets; `lc` 4 runs, ys49 30 runs, cb 4; riders shuffled)

| | real | sim-w1-default | TASK-83 (head) | built |
|---|---|---|---|---|
| fresh flat lone fronts caught 1 km on (`ch1`); lone leaders by third | 0.46; 0.142 / 0.229 / 0.328 | 0.38; 0.098 / 0.183 / 0.275 | 0.34; 0.102 / 0.200 / 0.317 | 0.33; 0.110 / 0.212 / 0.326 |
| comebacks 2–5 s, 1 km on, gap < 1 / 1–3 / 3+ min (`cb`) | 0.43 / 0.42 / 0.41 | 0.31 / 0.48 / 0.58 | 0.32 / 0.47 / 0.58 | 0.31 / 0.49 / 0.60 |
| a small front's lead from 2–5 s, 1 km on: caught; change | 0.48; +1.6 s | 0.56; +1.8 | 0.53; +1.9 | 0.52; +1.9 |
| W′ in the run-in 5 … 1 km out: lone front 2–8 s clear / its chase | 0.34–0.39 / 0.44–0.50 | 0.55–0.61 / 0.62–0.65 | 0.56–0.59 / 0.63–0.65 | 0.56–0.58 / 0.63–0.67 |
| that lone leader's lead 1 km out, s per 250 m | +0.24 | −0.42 | −0.28 | −0.30 |
| **the block 1 km out** (700 races) / per-rider Brier | **3.21** | 3.34 / 0.1979 | 3.30 / 0.1993 | **3.26 / 0.1962** |
| the front at the line (`lc`): crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.60 / 3.10 | 3.57 / 3.02 (3.45 / 3.04) | 3.58 / 3.01 (3.49 / 2.99) |
| one rider at the line: crits / the rest | 0.43 / 0.49 (0.48 / 0.51) | 0.25 / 0.30 | 0.29 / 0.35 (0.31 / 0.35) | 0.31 / 0.36 (0.30 / 0.36) |

### What was built (on `task-84-rideup`)

- **`racing.ts`:** `rideUp` (regroup.state): a group within the last band decides every everyS s, chance σ(b · [1, ln gap, ln riders
  ahead, ln riders in it, CP/kg against the group ahead's − 1, a teammate / a rival of its head ahead, race share, a listed climb]), a
  counter hash of the run's seed, the head and the second; a ride-up (closing the gap in closeS) lasts till caught or maxS s.
- **`options.ts`:** `regroup.state`; RIDE_UP_84 { everyS 20, maxS 60, b −1.5, −1.0, −0.6, 0, 1.0, 0.5, 0.3, −0.6, −0.3 } and REGROUP_84 {
  reachS [5], closeS [30], letMovesGo, sitters, state } in X5 in place of REGROUP_82 (kept exported, its test reads it); X5's doc.
- Tests: `plan-behaviour` — REGROUP_84 in X5; a chase 4 s back caught within a minute with a large intercept, not with a small one,
  and with a small one by a teammate of its head ahead (the state decides); REGROUP_82's test on REGROUP_82. 375 tests and tsc pass.

### What it means, and next

- **The ride-up isn't what keeps fresh gaps open or closes old ones.** Real riders apart come back by the gap, the field's shape and
  ability, as often soon as late, mostly within seconds; in the sim fresh gaps are held apart by the event that opened them (a move's
  outs ride together till it ends, a climb's drops to its top) and old ones close by the paces. The drawn ride-up is replaced by the
  chasers' state (a tie; the block's membership better), but the age profile needs those states and the chase's pace, not a draw.
- **W′:** the sim isn't too fresh overall; its riders apart are, and its riders far back too spent. Real lone fronts and chases are
  spent because the effort made the split; the sim's splits come from draws (moves' outs, roll-offs, pairs) that cost the riders apart
  nothing. Making them cost it is the selection's question, not the W′ model's.
- **For TASK-85 (the order within fronts):** the front at the line is unchanged (3.58 / 3.01, real 3.22 / 2.68), so the sprint model
  still orders groups of 4–6 that real races don't have; one rider alone at the line 0.31 / 0.36 (real 0.43 / 0.49). The block 1 km out
  is nearer real (3.26) and its members better forecast, so fronts form a little more as real ones do before the order inside them.
- **For TASK-86:** RIDE_UP_84's b is set to real's signs, not fitted (the comebacks barely respond to it); the gap's spread (real 1.5×)
  and the held-apart states (moves' outs till the move ends) are the open model questions behind fresh splits (0.33, real 0.46).

Scratch (none in git): `t84/`.
- `py/rp1.py` (the events), `rp2.py` – `rp7.py` (by state, the fit, gap dynamics and noise, trajectories), `w0.py`, `w1.py` (W′ by tenth
  and role), `cb1.py` (by why × age), `dg2.py` + `dg/dg2.ts`, `dg/patch2.py`, `dgrun.sh` (the regimes); `it.sh` (lc → rp4 / rp6 →
  `it-*.txt`), `chainF.sh`, `q.sh`, `brun.sh`, `fs.sh`, `envs.pl` (RIDE_UP, SURGE, OUTS from env), `search.log`; `big/` (`A|B-` F1, F2,
  F3; `h` TASK-83's P2, `w` sim-w1-default), `lc/out` (F1, F1B; variants deleted after their summaries).

## TASK-85: the order within bigger fronts (15 Nov): on branch task-85-order, no sim change

**Outcome.** The sprint model's order was read group by group size on TASK-63's training folds (A to fit, B to check; none of the
2,785, the 307 or the third sample): real groups at the sim's sprint point (TASK-69's rows: the finale climb's foot where the sim reads
it, else 1 km out; real line order) against the sim's sprint blocks (`sp.ts`, 4 runs a race, riders shuffled) on TASK-84's head
(7c2b922). **Two findings.** (1) **The sprint model is too sharp for small groups.** Its Plackett–Luce scale on the real line order,
as the sim sees the score (no place in the group: the model's strongest state input, −0.50 per sd, which the sim has as 0 / 1 for
everyone), is 0.36 in pairs, 0.58 in threes, 0.69–0.72 at 4–6 and 0.76–0.86 at 7–12 (both folds; front groups 0.39–0.48 / 0.71–0.72 /
0.73–0.74 / 0.77–0.86); with the real place in it still 0.46–0.59 in pairs. It was fitted on clear pairs (0.3 s+ apart) pooled over
sizes, so big groups set its sharpness. The sim's small blocks are sorted by sprint ability far more than real groups: the front pair's
15 s best orders it at 0.31 (A) / 0.21 (B), real 0.15 / 0.21; threes 0.30 / 0.29, real 0.23 / 0.32. (2) **The order within the real
front isn't the sprint's to lose: it is the selection's.** The real front group at the line was together at the sprint point in 98 % of
its pairs; in the sim's runs from the start 35 % of those pairs share a sprint block (the rest are in different blocks, 2 % of them in a
2 s chain). Inside a block the sim has them in the real order 0.555–0.560 of the time, across blocks 0.517–0.528: two thirds of the
order within the real front is the selection's, and it ranks those riders little better than a coin. At real's share together, the
sim's pair order would be 0.554–0.559 instead of 0.532–0.537. **Tried and removed:** the sprint at its real sharpness by block size
(S1: the score × (0.121 + 0.356 ln n), at most 1, fitted on fold A's groups by Plackett–Luce, +0.039 / +0.041 log-likelihood a group
on A / B; S2: fitted on front groups, 0.339 + 0.247 ln n). It brings the blocks' order to real (fronts of 2 / 3 / 4–6 / 7–12 by the 15 s
best 0.14 / 0.19 / 0.26 / 0.32, real 0.15 / 0.23 / 0.26 / 0.32) and **loses on fold A** (S1 +0.0012 \*, S2 +0.0009 \*; B +0.0000), the
same recalibrated (discrimination, not calibration). The sharp sprint makes up for the selection's misses: with most of the real front
apart in the sim, ordering whoever reaches a block by sprint ability is right more often than real sprint luck allows. The code was
removed (no switch); the branch's sim is TASK-84's head.

### Real groups and the sim's blocks at the sprint point, by size (`r1.py`, `s1.py`; front groups; fold A, B in brackets; within-group Spearman with average ranks, riders shuffled)

| | 2 | 3 | 4–6 | 7–12 |
|---|---|---|---|---|
| real front groups | 412 (398) | 222 (223) | 437 (470) | 311 (295) |
| the shipped score, real state and place | 0.240 (0.234) | 0.391 (0.416) | 0.448 (0.430) | 0.540 (0.516) |
| … as the sim sees it (no place) | 0.148 (0.188) | 0.351 (0.307) | 0.341 (0.356) | 0.457 (0.426) |
| place in the group over the 30 s before (front first) | 0.254 | 0.293 | 0.283 | 0.268 |
| 15 s best, 90-day / 365-day | 0.147 / 0.122 (0.206 / 0.124) | 0.231 / 0.227 (0.324 / 0.280) | 0.259 / 0.259 (0.273 / 0.273) | 0.320 / 0.325 (0.333 / 0.321) |
| 30 s / 60 s best, 90-day | 0.129 / 0.060 | 0.207 / 0.141 | 0.273 / 0.238 | 0.323 / 0.298 |
| 40 s best (the sim's curve) | 0.180 (0.126) | 0.174 (0.307) | 0.312 (0.291) | 0.356 (0.335) |
| CP/kg | −0.016 (−0.059) | −0.135 (−0.152) | −0.056 (−0.067) | −0.039 (−0.016) |
| W′ left | 0.034 (0.029) | 0.062 (−0.036) | 0.050 (0.043) | 0.103 (0.064) |
| teammates in the group | −0.013 (−0.003) | −0.030 (−0.042) | −0.013 (0.006) | −0.057 (−0.057) |
| vELO | −0.017 (0.055) | 0.438 (0.113) | 0.220 (0.326) | 0.332 (0.272) |
| **the sim's front blocks (head)**: n | 640 (627) | 724 (693) | 1,538 (1,548) | 515 (536) |
| … its score (the order is score + Gumbel) | 0.361 (0.308) | 0.351 (0.411) | 0.442 (0.421) | 0.446 (0.440) |
| … 15 s best, 90-day / 365-day | 0.311 / 0.341 (0.212 / 0.295) | 0.297 / 0.299 (0.292 / 0.276) | 0.335 / 0.334 (0.321 / 0.323) | 0.358 / 0.335 (0.333 / 0.319) |
| … 40 s best; CP/kg; W′ left | 0.245; 0.021; −0.003 | 0.256; −0.060; 0.063 | 0.304; −0.089; −0.006 | 0.327; −0.062; 0.069 |
| … vELO | 0.250 (0.247) | 0.094 (0.256) | 0.200 (0.240) | 0.322 (0.267) |
| S1 (removed): 15 s best, 90-day; 40 s best | 0.139 (0.088); 0.102 (0.094) | 0.185 (0.174); 0.168 (0.197) | 0.255 (0.232); 0.228 (0.205) | 0.316 (0.299); 0.284 (0.268) |

- **What sorts real fronts:** short bests (15–30 s, the 90-day as good as or better than the 365-day, as TASK-45 found for finales),
  more the bigger the group; the place in the group just before (not known ahead, nor to the sim); not CP/kg (slightly negative: the
  stronger rider of a selected group is no better a sprinter), not W′ left, not teammates. Winners' percentile follows Spearman.
- **The score's parts** (`dc.py`, front groups, within-group sd; real / sim): ability 0.36–0.58 / 0.39–0.58, state 0.20–0.29 /
  0.23–0.34, place 0.25–0.43 / 0. The sim's scores are spread as real ones are; real order is noisier for that spread in small groups.
- **The scale** (`r2.py`, `r3.py`; Plackett–Luce on the whole line order): the shipped score is too sharp at every size, most in pairs;
  the short finale's 40 s term is better left unscaled (on races with one, +0.0011 / +0.0023 log-likelihood a group on A / B against scaling it too; finales keep their short-best sort).

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown; `s80.py`, `rc.py`)

| | against | fold A | fold B |
|---|---|---|---|
| S1: 0.121 + 0.356 ln n (all groups) | TASK-84's head | **+0.0012 [+0.0005, +0.0019] \*** (recalibrated +0.0011 \*) | +0.0000 [−0.0008, +0.0008] |
| S1 | sim-w1-default | +0.0014 [+0.0004, +0.0024] \* | +0.0002 [−0.0010, +0.0014] |
| S2: 0.339 + 0.247 ln n (front groups) | TASK-84's head | **+0.0009 [+0.0003, +0.0015] \*** (recalibrated +0.0009 \*) | +0.0000 [−0.0007, +0.0007] |
| S2 | sim-w1-default | +0.0012 [+0.0002, +0.0021] \* | +0.0002 [−0.0009, +0.0013] |
| **the branch (TASK-84's head, unchanged)** | sim-w1-default | **+0.0002 [−0.0005, +0.0010]** | **+0.0002 [−0.0005, +0.0010]** |

S1 by type on A: flat +0.0017 \*, crit +0.0012, rolling +0.0010, hilly +0.0009; the riders' order from the start: place Spearman
−0.002 to −0.006, in-front AUC ±0.003, the order within the real front −0.005 to −0.012 (none significant; B's last-km races at 90 % /
1.5 km +0.027 \* / +0.036). A flatter sprint loses in proportion (S2 less than S1): the sharpness is worth Brier through the selection,
not through the sprint.

### The yardsticks against real (fold A, fold B in brackets; the branch's sim is TASK-84's head, so TASK-84's runs stand)

| | real | sim-w1-default | the branch (= TASK-84) |
|---|---|---|---|
| the order within the real front, from the start (harness; last km / rest) | | 0.115 / 0.171 (0.162 / 0.196) | 0.116 / 0.173 (0.178 / 0.196) |
| in the real front at the line, AUC from the start (last km / rest) | | 0.815 / 0.806 (0.800 / 0.798) | 0.815 / 0.807 (0.804 / 0.796) |
| place Spearman from the start (last km / rest) | | 0.533 / 0.527 (0.540 / 0.527) | 0.530 / 0.524 (0.543 / 0.524) |
| real front pairs in one sim sprint block; their order in it / across blocks (`pp.py`) | 0.98 together | | 0.35 (0.35); 0.560 / 0.517 (0.555 / 0.528) |
| the front at the line (`lc`): crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.60 / 3.10 | 3.58 / 3.01 (3.49 / 2.99) |
| … one rider at the line: crits / the rest | 0.43 / 0.49 (0.48 / 0.51) | 0.25 / 0.30 | 0.31 / 0.36 (0.30 / 0.36) |
| the block 1 km out (700 races) / per-rider Brier | 3.21 | 3.34 / 0.1979 | 3.26 / 0.1962 |

The sprint's order changes who takes a block's times, not the times: S1 and S2 left the fronts at the line as they were (harness
front 3.29 / 2.80 from the start on A, both).

### What it means, and next

- **The sprint model's order is too sharp for small groups, and the forecast leans on that.** Real pairs and threes at the sprint point
  are ordered by sprint ability at half the sim's rate; making the sim's real costs 0.0009–0.0012 on fold A, because the sim reaches
  the sprint with the wrong riders together: two thirds of the real front's pairs are in different sim blocks, ordered by a selection
  that ranks them near chance (0.52). Under fix-foundations-first the realistic sharpness (S1) is the foundation to come back to once
  the selection is right; under this ticket's rule it was removed. The user decides whether it returns for TASK-86's retune.
- **For TASK-86 (retune and gate TASK-83 to 85):** TASK-85 adds no knob. The knobs to retune are TASK-83's LATE (pace by role × km to
  the line, the chase row in particular) and MOVERS.roll.pair (perKm 0.2, f 1.05), TASK-84's RIDE_UP_84 (everyS 20, maxS 60, b: set to
  real's signs, not fitted) with REGROUP_84's reach / closeS, then X5_WIN_SCALE refitted. TASK-82's flat sprint knobs (luck, launch
  spread) still do nothing to the block; the sprint scale (S1 / S2) would be the one to add back if the selection's fix lets it win.
- **The order within the real front is the selection's question:** which of the strong riders reach the front block together. Read the
  sim's front blocks against the real front's riders (`pp.py`) as the next selection ticket's yardstick.

Scratch (none in git): `t85/`.
- `sp/sp.ts` (the sprint blocks: members, scores, rows, the line before / after w2Finish, ids, timing), `hooks85.py`, `envs85.pl`
  (SPRINT_SCALE from env), `mk.sh`, `lrun.sh`, `brun.sh`; `py/rl.py`, `r1.py` (real order by size), `s1.py` (the sim's), `r2.py`,
  `r3.py` (the scale), `dc.py` (the score's parts), `pp.py` (the real front's pairs in the sim), `ch.py` (chained blocks), `rc.py`
  (recalibrated Δ), `s80.py`; `big/` (`A|B-` S1, S2; `h` TASK-84's F1, `w` sim-w1-default), `sp/out/` (hA, hB, S1A, S1B, hAc, hBc).

## TASK-86: TASK-83 to 85 retuned and gated once (15 Nov): not landed

**Outcome.** The branch `task-85-order` (TASK-83: the run-in's pace by role and km to the line, LATE, and front pairs that split,
MOVERS.roll.pair; TASK-84: ride-ups by the chasers' state, REGROUP_84; TASK-85: no sim change) was retuned on TASK-63's training folds
(A and B, common random numbers, 100 + 70 runs, seed 1; none of the 2,785, the 307 or the third sample; a knob kept only where both folds
agree), once with TASK-85's sprint scale S1 off and once with it on, then gated once under TASK-62's rule against X5 at 251183c.
**The surface is flat:** LATE's chase row (× 0, × 1.5), RIDE_UP_84's intercept (−1.0, −2.0), its cadence (every 40 s, up to 120 s),
REGROUP_84's reach (8 s), the roll-offs (× 1.0 against × 1.5) and the move rate (0.08 against 0.09 per km) all move the folds by
±0.0002 or less and don't agree; the only knob both folds agree on is **the front pair's rate 0.2 → 0.1 per km** (−0.0001 / −0.0001).
× 1.5 roll-offs and 0.09 moves per km still hold. **S1 stays out:** retuned with it, the build is +0.0012 \* on fold A against the
retuned build without it (B −0.0000), as on the untuned base; no knob gives that back. The temperature was refitted (1.15 / 1.19 /
1.15 → 1.15 / 1.17 / 1.13). **On the 2,785 held races: mean 0.11378 → 0.11390 (+0.00012 [−0.0003, +0.0005]) as shown, 0.11402 →
0.11409 (+0.00008) as counted**; no course type worse after Holm (rolling +0.0007, p 0.051); **last-km races +0.0008 [+0.0002, +0.0015]
\***, the rest −0.0002. The order within the real front from the start −0.011 \*, everything else in the riders' order within ±0.004.
courseBench +0.0001 (last km +0.0011 \*), the 307 bench +0.0011 (mountain, 9 races, worse after Holm), the third sample +0.0002 (all
n.s. on the mean). **Under the rule (Δ ≤ 0 as shown) it did not land:** not merged, not deployed. TASK-84's ride-up was removed from
the branch (its weights were never fitted and it left the comebacks by age where they were: not a foundation); LATE and the front
pair's split stay on the branch as foundational fixes (each fitted to real power and real rates, both folds), with the retuned rate.

### The retune (training harness; Δ mean Brier as shown; `t86/search.log`, `fs.sh`)

The branch head's runs are TASK-84's `F1` (the bundle with S1 off reproduces them, 6 of 6 fold A races; with S1 on it reproduces
TASK-85's `S1`, 6 of 6). "h": TASK-84's head; "S1": h with the sprint scale.

| variant | against | fold A | fold B |
|---|---|---|---|
| LC0: LATE's chase row 0 | h | +0.0002 [−0.0001, +0.0004] | −0.0000 [−0.0003, +0.0002] |
| LC15: LATE's chase row × 1.5 | h | +0.0001 [−0.0001, +0.0004] | +0.0001 [−0.0001, +0.0004] (hilly +0.0005 \*) |
| RUb10 / RUb20: RIDE_UP_84 b0 −1.0 / −2.0 (−1.5) | h | −0.0001 / +0.0002 | −0.0000 / −0.0000 |
| RUe40: every 40 s, up to 120 s (20 s, 60 s) | h | +0.0002 [−0.0001, +0.0005] | +0.0001 (last km +0.0005) |
| RC8: REGROUP_84 reach 8 s (5 s) | h | +0.0000 | +0.0003 [−0.0001, +0.0006] (last km +0.0006) |
| RL10: roll-offs × 1.0 (× 1.5) | h | +0.0000 | +0.0001 |
| MV08: moves 0.08 per km (0.09) | h | −0.0001 [−0.0012, +0.0011] | −0.0002 [−0.0015, +0.0011] |
| **PR1: front pairs 0.1 per km (0.2)** | h | **−0.0001 [−0.0003, +0.0000]** (rest −0.0002 \*) | **−0.0001 [−0.0002, +0.0001]** (crits −0.0004 \*) |
| PR05: front pairs 0.05 per km | PR1 | +0.0000 | −0.0001 |
| K1: PR1 + moves 0.08 | PR1 | −0.0000 [−0.0012, +0.0012] | −0.0001 [−0.0014, +0.0012] |
| S1: the sprint scale | h | **+0.0012 [+0.0005, +0.0019] \*** | +0.0000 [−0.0008, +0.0008] |
| sLC0 / sRUb10 (S1 on) | S1 | +0.0001 / +0.0000 | −0.0001 / +0.0000 |
| **sPR1: the retuned build + S1** | PR1 | **+0.0012 [+0.0005, +0.0019] \*** (flat +0.0018 \*) | −0.0000 [−0.0008, +0.0007] |
| sK1: K1 + S1 | K1 | +0.0011 [+0.0004, +0.0018] \* | +0.0004 [−0.0005, +0.0012] |

- **Retuned without S1 (PR1) against sim-w1-default:** A +0.0001 [−0.0006, +0.0009], B +0.0001 [−0.0007, +0.0009]: a tie on the folds.
- **S1:** with or without the retune it loses fold A by 0.0011–0.0012 \* and ties fold B, and no knob changes that by more than 0.0001.
  It is right against real data (TASK-85: the blocks' order at real sharpness) and waits for the selection: two thirds of the real
  front's pairs are apart in the sim (TASK-85's `pp.py`), and a sharp sprint is what orders the wrong riders reaching a block. Deferred,
  not built; it comes back with the selection's fix.
- MV08's wide interval is the moves' draw (a different move count breaks the common random numbers); K1 against PR1 shows it adds nothing.
- **The temperature** (TASK-56's form on TASK-48's 3,200 training races, 300 + 200 runs, `gbig/tr-fin`): k 1.15 / 1.17 / 1.13 (1 from
  75 %); training mean 0.11390 under 1.15 / 1.19 / 1.15, 0.11389 refitted, 0.11412 with none (5-fold CV −0.0002 against none).
- The gated bundle reproduces PR1's runs (6 of 6 fold A races, every checkpoint).

### The deciding gate: the 2,785 held races (300 + 200 runs; against X5 at 251183c, `t82/gbig/H`; `gate-held.txt`)

The base: TASK-82's gated run; sim-w1-default's bundle at 9b70bf6 re-ran 12 held races today and reproduced `H` exactly (every checkpoint).

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown (new temperature) | −0.0000 | +0.0004 | +0.0000 | −0.0001 | +0.0003 | +0.0001 | **+0.00012 [−0.0003, +0.0005]** (0.11378 → 0.11390) |
| as counted | −0.0001 | +0.0003 | −0.0000 | −0.0001 | +0.0003 | +0.0001 | +0.00008 [−0.0003, +0.0004] (0.11402 → 0.11409) |

| | n | as shown (one-sided p) | as counted |
|---|---|---|---|
| hilly | 803 | +0.0002 (0.26) | +0.0002 |
| rolling | 737 | +0.0007 [−0.0001, +0.0015] (0.051) | +0.0006 (0.067) |
| flat | 690 | −0.0002 (0.71) | −0.0002 |
| crit | 473 | −0.0004 (0.78) | −0.0004 |
| mountain | 82 | −0.0004 (0.72) | −0.0005 |
| **Holm over the five types** | | **none worse** | none |
| flat / uphill finish | 2,516 / 269 | +0.0001 / +0.0001 | +0.0001 / +0.0001 |
| hilly / flat, hilly / uphill | 596, 207 | +0.0002, +0.0001 | +0.0002, +0.0001 |
| rolling / flat, rolling / uphill | 694, 43 | +0.0007, +0.0011 | +0.0006, +0.0007 |
| crit / flat, crit / uphill | 463, 10 | −0.0003, −0.0021 | −0.0004, −0.0020 |
| mountain / flat, mountain / uphill | 73, 9 | −0.0003, −0.0011 | −0.0003, −0.0013 |

- **The last-km split** (936 races): **+0.0008 [+0.0002, +0.0015] \*** as shown (start +0.0009, 25 % +0.0011, 50 % +0.0018); the rest
  −0.0002 [−0.0007, +0.0002] (start −0.0005, 50 % −0.0009). As counted +0.0007 \* / −0.0003.
- **The riders' order** (from the same runs):

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km |
|---|---|---|---|---|---|---|
| place Spearman | 0.533 → 0.533 | 0.603 → 0.601 | 0.683 → 0.683 | 0.777 → 0.778 | 0.828 → 0.829 \* | 0.841 → 0.842 \* |
| in the front group at the line (AUC) | 0.808 → 0.808 | 0.826 → 0.825 | 0.858 → 0.858 | 0.901 → 0.903 | 0.941 → 0.941 | 0.949 → 0.950 |
| the order within it (Spearman) | 0.158 → 0.147 \* | 0.257 → 0.260 | 0.298 → 0.301 | 0.384 → 0.380 | 0.410 → 0.412 | 0.407 → 0.409 |

  Last-km races lose place and who is in front at 25 % (−0.004 \* each) and gain both at 1.5 km (+0.002 \*). The front group at the
  line from the start: last-km races 2.46 → 2.42 (real 2.20), the rest 3.28 → 3.23 (real 2.79).
- **Block membership 1 km out** (realism, not a veto; ys49, 700 fold A races): 3.34 → 3.27 riders (real 3.21), per-rider Brier 0.1979 →
  0.1959 (the best of the line; crits 3.66, real 3.73; the rest 3.19, real 3.10).
- **courseBench** (1,081 current-epoch races): +0.0001 [−0.0004, +0.0007] as shown, +0.0001 as counted; no type worse after Holm (hilly
  −0.0003, rolling +0.0011 (p 0.07), flat +0.0005, **crit −0.0012** [−0.0030, +0.0003], mountain −0.0001); last-km races +0.0011
  [+0.0000, +0.0024] \*, the rest −0.0004.
- **The 307 bench:** +0.0011 [−0.0001, +0.0027] as shown, +0.0010 as counted (start +0.0015 \*); mountain (9 races) +0.0055 \*, worse
  after Holm (reported, not a veto); crit +0.0013, rolling +0.0020, hilly +0.0010, flat −0.0004; last-km races +0.0026, the rest +0.0003.
- **TASK-52's third sample** (1,200, the start; LR = 0): +0.0002 [−0.0009, +0.0013] as shown, +0.0001 as counted; rolling +0.0010,
  flat −0.0000, hilly −0.0005, crit −0.0003, mountain +0.0027.

### The yardsticks against real (fold A, fold B in brackets; `lc` 4 runs, ys49 30 runs, cb 4, fm 2; riders shuffled)

| | real | sim-w1-default | TASK-84 (head) | gated |
|---|---|---|---|---|
| one rider at the line: crits / the rest | 0.43 / 0.49 (0.48 / 0.51) | 0.25 / 0.30 | 0.31 / 0.36 (0.30 / 0.36) | 0.30 / 0.34 (0.30 / 0.35) |
| one rider 1.5 km out: crits / the rest | 0.34 / 0.39 (0.41 / 0.39) | 0.26 / 0.29 | | 0.31 / 0.34 (0.29 / 0.34) |
| the front at the line (`lc`): crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.60 / 3.10 | 3.58 / 3.01 (3.49 / 2.99) | 3.61 / 3.03 (3.49 / 3.01) |
| solos off the front per front-km, 3 / 2 / 1 km out (with a move) | 0.117 / 0.141 / 0.251 | 0.089 / 0.092 / 0.125 | | 0.107 / 0.112 / 0.100 (0.064 / 0.066 / 0.062) |
| run-in power ÷ CP, lone front 5 … 1 km out | 0.91 / 0.92 / 0.93 / 0.94 / 0.96 | 0.89 … 0.85 | | 0.91 / 0.92 / 0.93 / 0.94 / 0.95 |
| a late lone leader 2–8 s clear: lead per 250 m, 3 / 2 / 1 km out | −0.00 / +0.22 / +0.24 | −0.14 / −0.26 / −0.42 | | −0.01 / −0.05 / −0.28 |
| W′ in the run-in 5 … 1 km out: that lone front / its chase | 0.34–0.39 / 0.44–0.50 | 0.55–0.61 / 0.62–0.65 | 0.56–0.58 / 0.63–0.67 | 0.56–0.58 / 0.62–0.66 |
| fresh flat splits caught 1 km on; the front apart < 5 s closed by the next mark | 0.46; 0.24 | 0.28; 0.15 | 0.33 | 0.27; 0.14 |
| comebacks 2–5 s, 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.42 / 0.41 | 0.31 / 0.48 / 0.58 | 0.31 / 0.49 / 0.60 | 0.31 / 0.49 / 0.60 |
| fronts of 1 / 2–3 / 4–5 riders, marks a race-run | 17.5 / 11.6 / 7.5 | 14.1 / 12.5 / 13.4 | | 15.7 / 12.1 / 13.4 |
| lone leaders at 1 km marks, by third | 0.142 / 0.229 / 0.328 | 0.098 / 0.183 / 0.275 | 0.110 / 0.212 / 0.326 | 0.108 / 0.202 / 0.310 |
| a block of 6+ at 1 km marks, last third | 0.311 | 0.233 | | 0.226 |
| moves per race-run (launch group 3+) | 10.31 | 10.73 | | 10.65 |
| **the block 1 km out** (700 races) / per-rider Brier | **3.21** | 3.34 / 0.1979 | 3.26 / 0.1962 | **3.27 / 0.1959** |

- **Nearer real than sim-w1-default:** the run-in's power (within 0.01 of real at every band), one rider alone at the line and 1.5 km
  out (+0.05), lone leaders in every third, the block 1 km out and who is in it.
- **Still off:** the late lone leader is still reeled in from 1 km out (−0.28 s per 250 m, real +0.24) with W′ to spare (0.56–0.58,
  real 0.34–0.39); fresh splits close at half the real rate and old gaps come back too often; fronts of 4–5 nearly twice too many; one
  rider at the line a third of the time, real a half.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

W/kg on the three ascents; P(in the block 1 km out); expected place (rank). sim-w1-default = TASK-82's `inno-82.json`.

| Real | Side | real W/kg | sim-w1-default | gated |
|---|---|---|---|---|
| 1 | home | 5.11 / 5.09 / 7.70 | 4.46 / 4.15 / 5.12; 0.14; 7.07 (9) | 4.45 / 4.17 / 5.02; 0.15; 7.18 (9) |
| 2 | home | 5.07 / 5.27 / 7.02 | 4.45 / 4.35 / 5.17; 0.30; 6.06 (7) | 4.44 / 4.33 / 5.08; 0.29; 6.29 (8) |
| 3 | away | 5.52 / 5.43 / 7.34 | 4.71 / 4.65 / 5.87; 0.51; 4.27 (2) | 4.70 / 4.65 / 5.75; 0.53; 4.28 (2) |
| 4 | away | 5.15 / 5.04 / 6.92 | 4.31 / 4.19 / 4.68; 0.25; 4.56 (4) | 4.30 / 4.20 / 4.61; 0.32; 4.55 (4) |
| 5 | away | 5.35 / 5.09 / 6.08 | 4.54 / 4.52 / 5.34; 0.46; 4.78 (5) | 4.54 / 4.50 / 5.21; 0.51; 4.88 (5) |
| 6 | home | 5.02 / 4.84 / 5.80 | 4.17 / 3.91 / 4.27; 0.18; 7.22 (10) | 4.16 / 3.90 / 4.22; 0.18; 7.20 (10) |
| 7 | home | 4.85 / 4.70 / 5.07 | 4.15 / 4.03 / 4.40; 0.29; 6.06 (6) | 4.15 / 4.03 / 4.34; 0.28; 5.93 (6) |
| 8 | away | 4.99 / 5.02 / 4.66 | 4.56 / 4.44 / 5.24; 0.33; 4.51 (3) | 4.55 / 4.46 / 5.17; 0.33; 4.45 (3) |
| 9 | home | 4.93 / 5.32 / 5.13 | 4.40 / 4.32 / 5.27; 0.31; 6.22 (8) | 4.40 / 4.30 / 5.19; 0.31; 6.12 (7) |
| 10 | away | 4.67 / 3.93 / 3.36 | 4.42 / 4.34 / 4.64; 0.53; 4.26 (1) | 4.42 / 4.33 / 4.55; 0.50; 4.12 (1) |

- The block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): sim-w1-default 8.04 / 6.33 / 4.82 / 3.69 /
  3.26; gated 7.90 / 6.12 / 4.93 / 3.71 / 3.39. Home win 9.0 % → 7.8 % (home won, 30:25). The race's own intensity stays the blind spot.

### What it means, and next

- **TASK-83 and 84 retuned tie the folds and lose the 2,785 by a hair** (+0.0001 as shown, n.s.), all of it on races whose last climb
  tops out inside the last kilometre (+0.0008 \*; courseBench +0.0011 \*, the 307's +0.0026): **TASK-62's double count again.** LATE
  makes the run-in real (lone fronts ride 0.91 → 0.95 × CP and hold longer, one rider alone 1.5 km out 0.29 → 0.34), so more of the
  finale's selection is made by the sim before the sprint point, and on last-km races the sprint model's learned order already holds
  that selection. Elsewhere it gains (−0.0002; start −0.0005, 50 % −0.0009).
- **What stays on the branch** (`task-86-retune`, not merged): LATE and the front pair's split at 0.1 per km (foundational: fitted to
  real power and rates on both folds; under fix-foundations-first they are judged with what is built on them). TASK-84's ride-up by
  state was removed (b set by sign, never fitted; the comebacks by age didn't move). S1 is deferred (above). The gated build is
  b5d7dd4 on the branch.
- **Next, a better plan:**
  1. **The finale's one selection, refitted** (TASK-62's open item 1, now concrete): refit TASK-50's sprint model on real groups at
     the sim's sprint point *given the run-in* (rows from the real state 1 km out or at the finale climb's foot, as TASK-69's), or
     let LATE stop where a listed climb tops out inside the last kilometre. Measure on the folds' last-km races; LATE's gain on the
     rest (−0.0002 to −0.0009 by checkpoint) is what to keep.
  2. **The selection's riders** (TASK-85): real front pairs are in one sim block 0.35 of the time (real 0.98). The next selection
     ticket reads which strong riders reach the front block together (`pp.py` as its yardstick); S1 returns with it.
  3. **Riders apart spent** (TASK-81, 83, 84): the late lone leader has W′ to spare and is reeled in; splits made by draws cost the
     riders nothing. Making the split's effort cost W′ (the roll-off's and pair's power over its first seconds from the rider's own
     state) is the model question behind fresh splits (0.27, real 0.46) and old gaps (0.60, real 0.41).

Scratch (none in git): `t86/`.
- `knobs.sh`, `chain1`–`3.sh`, `big/` (`A|B-` LC0, LC15, RUb10, RUb20, RUe40, RC8, RL10, MV08, PR1, PR05, K1, sLC0, sRUb10, sPR1, sK1;
  `h` TASK-84's F1, `S1` TASK-85's, `w` sim-w1-default), `search.log`: the retune (`fs.sh` → `py/s80.py`).
- `trf.sh`, `gate.sh`, `runbig.sh`, `yard-fin.mjs` (b5d7dd4), `yard-base.mjs` (9b70bf6), `gbig/` (`tr-fin`, `H`, `b307`, `c3`,
  `rep-base`), `gate-held.txt`, `gate-cb.txt`, `gate-307.txt`, `gate-c3.txt`: the temperature and the gate (`py/g73.py`, `py/c3s.py`,
  `py/fitcal.py` against `t82/gbig/H`, `b307`, `c3`). `yq.sh`, `q-fin.txt`, `q-finq.txt`, `lc/out/fin*`: the yardsticks. `inno/`.

## TASK-87: splits made by draws cost the riders W′ (15 Nov): on branch task-87-wcost

**Outcome.** Every split of a 2 s chain was read at the 250 m marks on TASK-63's training folds (A to fit, B to check; none of the
2,785, the 307, courseBench or the third sample) through TASK-75's `lc`, real against the branch head (`task-86-retune` 95457e0: LATE,
front pairs at 0.1 per km, REGROUP_82; its harness runs are new here, `base`: none of TASK-86's runs is this build, its `PR1` had
REGROUP_84) and sim-w1-default (X5 at 251183c), with what each side spent: P/CP over the 250 m before each mark from three marks before
the split to four after, and W′ four marks before to four after (≈ 90 s each way), by kind (a move launched by a rider of the piece
ahead, a roll-off, a front pair, a listed climb ±250 m, a tail let go). **Two findings.** (1) **The sim's W′ was read in other units
than real W′.** Real W′ is Skiba's balance over each stream with the scouted CP and W′ and no floor (a rider can run below empty and
must pay it back); the sim's was its engine's, on CP and W′ × 1.065 and floored at 0. Read the real way from the sim's own 1 s power
(`lc` `wr`), the sim's lone fronts are as spent as real ones (second half: 0.46, real 0.46; read the engine's way 0.66) and its lone
leaders in the run-in hold 0.44–0.47 (real 0.34–0.39; the engine's way 0.56–0.59): most of TASK-81 to 86's "riders apart are fresh"
was that, not the selection. Riders alone far back 0.77 (real 0.83). What is left is the chase (0.57–0.59, real 0.44–0.50) and the run-in's lone leader by 0.05–0.08. (2) **The
drawn splits' cost:** a real move's riders left behind fight (0.90 / 0.94 / 0.92 × CP over the split, 0.05 of their W′ spent; the
move's outs 0.89 × CP over its first 10 s and 1.01 over the rest, a quarter back within 30 s); the sim's rode their own pace (0.84 /
0.83 × CP, nothing spent, none back before the move was over: out 0.86 at 30 s, real 0.76). Roll-offs and pairs: real rollers ride
1.05 / 1.02 × CP over the split and spend 0.13 (most of it before, in a group riding 0.92 × CP), those left ease to 0.84–0.87; the
sim's roll at 0.97–0.98 and spend 0.06 out of groups at 0.84. **Built:** OUT_FIGHT (options.ts outFight, racing.ts): a move's outs ride
at least CP from 10 s after the launch to the move's end and are in again once they ride back up to a group; MOVE_DROP's shift
recalibrated as MOVE_SHIFT was (the share of the launch group out 30 s on, to real). The move's split is then real's: the left 0.91 /
0.95 / 0.92 × CP spending 0.07, outs 0.86 / 1.01 × CP, out 0.78 / 0.68 / 0.60 at 30 s / 1 / 2 min (real 0.76 / 0.69 / 0.61), apart
1 km on 0.48 (real 0.49, before 0.64), the block 1 km out 3.17 (real 3.21, before 3.32) and who is in it better (per-rider Brier
0.1989 → 0.1958). **Tried and removed:** the roll-off's and pair's cost (a roller's jump at 1.1 × CP for 30 s, those left riding at
least 0.87 × CP for 60 s, the rates × 1.4 / × 1.75 to keep the realized splits): the rollers' spend rose only half way (0.06 → 0.08,
real 0.13), the pairs' left still recovered twice real's, and it lost on both folds alone (+0.0003 / +0.0003; B's crits +0.0014 \*).
**The forecast** (against the head): fold A +0.0003 [−0.0006, +0.0012], fold B +0.0003 [−0.0005, +0.0011], n.s., mostly at the start
checkpoint (A +0.0012, B +0.0033); against sim-w1-default +0.0002 / +0.0006. A foundation fix (fitted to real data on both folds):
kept on the branch, judged after TASK-90's retune; not gated, not merged.

### What a split costs, real against the sim (`py/sc1.py`, real-style W′ `sc1w.py`; front chain, fold A; fold B real in brackets)

P/CP at the marks q−3 … q+4 (the split between q−1 and q); W′ at q−4 → q+4 and spent (q−4 less q+4); per race-run.

| kind | | real | head (95457e0) | built (OUT_FIGHT) |
|---|---|---|---|---|
| move (0.71 / run; B 0.68) | made it: P/CP | .85 .93 1.18 1.27 .98 .94 .92 .91 | .85 .87 1.08 1.23 1.00 .91 .90 .89 | .85 .89 1.12 1.26 1.00 .91 .89 .89 |
| | … W′ q−4 → q+4; spent | 0.63 → 0.37; 0.27 (B 0.27) | 0.66 → 0.46; 0.20 | 0.64 → 0.43; 0.22 (B 0.22) |
| | left: P/CP | .86 .89 .90 .94 .92 .88 .87 .87 | .84 .84 .84 .83 .84 .84 .85 .85 | .84 .85 .91 .95 .92 .89 .87 .86 |
| | … W′ spent | 0.054 (B 0.060) | 0.001 | 0.075 (B 0.072) |
| | apart 1 km on; per run | 0.49 (B 0.51); 0.71 | 0.64; 0.65 | 0.48 (B 0.49); 0.65 |
| roll-off (0.53 / run; sim 0.28) | made it: P/CP; spent | .94 .97 1.05 1.02 .91 .91; 0.130 (B 0.119) | .87 .91 .97 .98 .93 .89; 0.059 | .87 .91 .98 .98 .93 .89; 0.050 |
| | left: P/CP; spent | .92 .91 .87 .84 .87 .86; 0.020 (B 0.007) | .84 .83 .80 .78 .82 .83; −0.052 | .84 .82 .80 .79 .82 .84; −0.061 |
| front pair (0.14 / run; sim 0.07) | ahead: P/CP; spent | .90 .85 .95 .96 .88 .88; 0.014 (B 0.086) | .88 .90 .99 1.03 1.00 .92; 0.029 | .89 .90 .98 1.03 1.01 .94; 0.035 |
| | left: P/CP; spent | .91 .91 .86 .83 .88 .84; −0.060 (B −0.032) | .87 .84 .80 .78 .81 .83; −0.120 | .87 .84 .81 .78 .80 .84; −0.130 |
| listed climb (0.70 / run; sim 0.54) | made it; left: spent | 0.355; 0.224 (B 0.359; 0.211) | 0.222; 0.105 | (unchanged) |
| tail let go, off the climbs (0.54 / run) | per run; P/CP of the chain q−2 | 0.54 (B 0.59); 1.01 | 0.15; 0.93 | 0.22 (moves' outs fighting) |

- **Moves:** the made-it side is near real (they start a little fresher, 0.64–0.66 against 0.63, and spend 0.20–0.22 against 0.27); the
  difference was the left. Real outs (`fm`, 1 s; fold A): 0.89 × CP over the move's first 10 s, 1.01 over the rest; out of the
  attacker's chain 30 s / 1 / 2 min on 0.76 / 0.69 / 0.61. Head: 0.84 / 0.82, 0.87 / 0.76 / 0.64. Built: 0.86 / 1.01, 0.78 / 0.68 /
  0.60. The share of the launch group out 30 s on (before halfway / from halfway / last 10 %): real 0.130 / 0.145 / 0.132, head 0.132 /
  0.156 / 0.136, built 0.127 / 0.142 / 0.145 (MOVE_SHIFT 1.7 / 0.2 / −1.0 → 6.0 / 3.3 / 1.8: outs who fight come back, so more are drawn).
- **Roll-offs and pairs** split out of groups riding hard (real chains 0.91–0.94 × CP the marks before, the sim's 0.84–0.88): the
  roller's spend is most of it from before the split, which a cost at the split can't give (TASK-88's question: who rides hard together).
- **Climbs:** both sides spend about two thirds of real's (made it 0.22 against 0.36, left 0.11 against 0.22); not drawn splits (the
  climb's pace and drop draw), left to TASK-88 / 89.
- **Tails:** real fronts shed riders off the back off the climbs 0.54 times a race (chain at 0.98–1.03 × CP the marks before); the sim's
  front groups ride 0.84–0.88 and rarely do (0.15). The front's pace, not a draw.

### W′ by role, read two ways (fold A; `w1w.py`, `lt4w.py`, `sc2w.py`)

"Engine": the sim's own balance (CP and W′ × 1.065, floored at 0), as TASK-81 to 86 read it. "Real-style": the same Skiba balance as
real streams get (scouted CP and W′, no floor) over the sim's 1 s power.

| | real | head, engine | head, real-style | built, engine | built, real-style |
|---|---|---|---|---|---|
| field by race tenth, mean (20 % on) | 0.57–0.66 | 0.60–0.67 | 0.58–0.65 | | |
| second half: lone front / front 2–5 / 6+ | 0.46 / 0.55 / 0.61 | 0.66 / 0.57 / 0.62 | 0.46 / 0.51 / 0.60 | 0.67 / 0.57 / 0.60 | 0.45 / 0.50 / 0.58 |
| … chasers < 5 s near the front, alone / 2–5 | 0.45 / 0.47 | 0.51 / 0.60 | 0.47 / 0.57 | | 0.46 / 0.55 |
| … alone 15 s+ and far back | 0.83 | 0.72 | 0.77 | 0.73 | 0.78 |
| a lone front by marks since it formed 0–1 … 14–15 | 0.35 0.30 0.30 0.32 0.35 0.37 0.38 0.40 | 0.48 → 0.65 | 0.40 0.39 0.40 0.41 0.42 0.43 0.44 0.44 | | 0.37 0.37 0.39 0.40 0.41 0.42 0.42 0.43 |
| run-in 5 … 1 km out: lone front 2–8 s clear / its chase | 0.34–0.39 / 0.44–0.50 (B 0.31–0.39 / 0.41–0.45) | 0.56–0.59 / 0.63–0.65 | 0.44–0.47 / 0.57–0.59 (B 0.46–0.48 / 0.57–0.60) | 0.56–0.61 / 0.59–0.66 | 0.41–0.47 / 0.53–0.57 (B 0.42–0.45 / 0.55–0.58) |

At the same power (lone fronts 0.89–0.91 × CP, real 0.91–0.94) the engine's balance refills from 0.48 to 0.65 within 15 marks and the
real-style one stays at 0.40–0.44, as real's: the engine rides on CP × 1.065, so 0.91 of the scouted CP is 0.85 of its own and refills.
The sim's W′ yardsticks (TASK-81, 83, 84, 86) compared the engine's balance with real's; read the same way the lone front is real's,
and the gap left is the chase's (0.53–0.59 against 0.44–0.50) and the run-in's (lone 0.41–0.47 against 0.34–0.39).

### The yardsticks against real (fold A, fold B in brackets; `lc` 4 runs, ys49 30 runs, cb 4, fm 2; riders shuffled)

| | real | sim-w1-default | head (95457e0) | built |
|---|---|---|---|---|
| W′ in the run-in 5 … 1 km out, lone front / its chase (real-style) | 0.34–0.39 / 0.44–0.50 (B 0.31–0.39 / 0.41–0.45) | | 0.44–0.47 / 0.57–0.59 (B 0.46–0.48 / 0.57–0.60) | 0.41–0.47 / 0.53–0.57 (B 0.42–0.45 / 0.55–0.58) |
| … the engine's balance | | 0.55–0.61 / 0.62–0.65 | 0.56–0.59 / 0.63–0.65 | 0.56–0.61 / 0.59–0.66 |
| fresh flat splits caught 1 km on (`ch1`) | 0.46 | 0.28 | 0.28 | 0.34 |
| the front apart < 5 s on the flat closed by the next mark | 0.24 | 0.15 | 0.15 | 0.13 |
| comebacks 2–5 s, 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.42 / 0.41 | 0.31 / 0.48 / 0.58 | 0.32 / 0.47 / 0.57 | 0.33 / 0.43 / 0.56 |
| a late lone leader 2–8 s clear: lead per 250 m 2 / 1 km out | +0.22 / +0.24 | −0.26 / −0.42 | −0.02 / −0.27 (B +0.09 / −0.19) | −0.07 / −0.25 (B +0.03 / −0.18) |
| one rider at the line: crits / the rest (`lc`) | 0.43 / 0.49 (0.48 / 0.51) | 0.25 / 0.30 | 0.28 / 0.34 (0.30 / 0.34) | 0.28 / 0.33 (0.27 / 0.34) |
| one rider 1.5 km out: crits / the rest | 0.34 / 0.39 (0.41 / 0.39) | 0.26 / 0.29 | 0.31 / 0.33 (0.30 / 0.33) | 0.31 / 0.33 (0.28 / 0.32) |
| the front at the line: crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.60 / 3.10 | 3.60 / 3.05 (3.47 / 3.05) | 3.44 / 2.99 (3.48 / 2.97) |
| **the block 1 km out** (700 races) / per-rider Brier | **3.21** | 3.34 / 0.1979 | 3.32 / 0.1989 | **3.17 / 0.1958** |
| fronts of 1 / 2–3 / 4–5 riders, marks a race-run (`ch1`) | 17.5 / 11.6 / 7.5 | 14.1 / 12.5 / 13.4 | 15.0 / 11.7 / 13.3 | 14.4 / 12.1 / 14.4 |
| lone leaders at 1 km marks, by third | 0.142 / 0.229 / 0.328 | 0.098 / 0.183 / 0.275 | 0.100 / 0.192 / 0.303 | 0.082 / 0.187 / 0.300 |
| a block of 6+ at 1 km marks, last third | 0.311 | 0.233 | 0.232 | 0.218 |
| moves per race-run (launch group 3+) | 10.31 | 10.73 | 10.73 | 10.26 |
| a move's outs: P/CP first 10 s / rest; out 30 s / 1 / 2 min | 0.89 / 1.01; 0.76 / 0.69 / 0.61 | | 0.84 / 0.82; 0.86 / 0.76 / 0.64 | 0.86 / 1.01; 0.78 / 0.68 / 0.60 |
| the front at the line from the start (harness): last-km races / the rest | 2.43 / 2.67 (2.19 / 2.64) | 2.46 / 3.19 | 2.45 / 3.16 (2.48 / 3.16) | 2.36 / 3.05 (2.41 / 3.04) |

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown; `s80.py`)

The head's runs are new (`big/*-base`: 95457e0; none of TASK-86's is this build: its `PR1` is b5d7dd4 with REGROUP_84). Head against
sim-w1-default: A −0.0001 [−0.0006, +0.0003], B +0.0004 [−0.0001, +0.0008] (B rolling +0.0013 \*). The committed code reproduces C0's
runs (6 of 6 fold A races, every checkpoint).

| variant | against | fold A | last km / rest | fold B | last km / rest |
|---|---|---|---|---|---|
| **C0: OUT_FIGHT (built)** | head | **+0.0003 [−0.0006, +0.0012]** | −0.0000 / +0.0004 | **+0.0003 [−0.0005, +0.0011]** | +0.0010 / −0.0001 |
| C0 | sim-w1-default | +0.0002 [−0.0007, +0.0010] | −0.0003 / +0.0004 | +0.0006 [−0.0002, +0.0015] | +0.0010 / +0.0004 |
| R1: the roll-off's and pair's cost, rates × 1.4 / × 1.75 (removed) | head | +0.0003 [−0.0002, +0.0008] | +0.0002 / +0.0003 | +0.0003 [−0.0002, +0.0008] | +0.0006 / +0.0002 (crits +0.0014 \*) |
| C1: C0 + R1 (removed) | head | +0.0002 [−0.0007, +0.0012] | +0.0001 / +0.0003 | +0.0005 [−0.0003, +0.0014] | +0.0010 / +0.0003 |
| C1 | C0 | −0.0001 [−0.0005, +0.0004] | | +0.0003 [−0.0002, +0.0008] | |

C0 by checkpoint (A; B): start +0.0012; +0.0033, 25 % +0.0010; −0.0010, 50 % +0.0003; −0.0004, 75 % −0.0008; +0.0001, 90 % −0.0002;
−0.0003, 1.5 km +0.0002; −0.0001. By type nothing significant (A flat +0.0014, hilly −0.0004; B flat +0.0007, rolling −0.0005). The
intervals are wide: a move's outs coming back change the runs' later draws (common random numbers hold less).

### Tried and removed

**The roll-off's and the pair's cost** (R1): the roller jumps at 1.1 × CP (a pair's at 1.0) for 30 s before roll.f, those left ride at
least 0.87 × CP for 60 s, perKm × 1.4 (pairs × 1.75) so the realized splits stay the head's (with the cost the left stay closer: 0.28 →
0.20 roll-offs, 0.07 → 0.04 pairs a race-run). The roller rides real's power over the split (1.03 / 1.03 × CP) but spends 0.08 (real
0.13: most of a real roller's spend comes before, in a group riding 0.92 × CP), the left 0.86 (real 0.84–0.87) and the pair's left
still refills 0.12 (real 0.03–0.06). Short of real on what it set out to fix and worse on both folds alone (above): removed (no switch).
**Outs fighting from the move's start** (X1, at 1.0 × CP for 40 s, no coming back): the move's splits fell to 0.41 a race-run (real
0.71) and the block 1 km out grew to 3.56; the delay of 10 s (real outs ride 0.89 × CP over the first 10 s) and coming back are what
make it real. **f 0.95** (O2): the same as 1.0 within the noise; 1.0 is real's 1.01.

### What was built (on `task-87-wcost`)

- **`options.ts`:** SimOptions.outFight { f, d, shift }; OUT_FIGHT { f 1.0, d 10, shift [6.0, 3.3, 1.8] } in X5; X5's doc.
- **`racing.ts`:** react: a move's outs (w2MoveOff) get their floor (f × CP from d s on, to the move's end); the policy: while out (and
  after, if dropped again before the move's end) they ride at least it, and an out back in a group (Race.why 0 again) is in.
- **`w2.ts`:** moveDrop takes outFight.shift in place of MOVE_SHIFT when set.
- Tests: `plan-w2` — a move's outs ride harder 15–30 s after their drop with OUT_FIGHT than without. 375 tests and tsc pass.

### What it means, and next

- **The W′ yardsticks were read in two units.** The sim's balance is its engine's (CP and W′ × 1.065, floored at 0); real's is
  Skiba's on the scouted CP and W′, unfloored. Read the same way (`lc`'s `wr` on the sim), lone fronts are as spent as real ones and
  the "riders apart are fresh" of TASK-81 to 86 shrinks to the chase (0.53–0.57 against 0.44–0.50) and the run-in's lone leader
  (0.41–0.47 against 0.34–0.39). Future W′ yardsticks: `wr` (`lc.ts` in `t87/lc`), not `w`.
- **The move's split is real now:** its left fight and spend as real ones do, outs come back as real ones do, and the move's splits
  hold 1 km on as real ones (0.48 against 0.49). Fresh flat splits close a little more (0.28 → 0.34, real 0.46), the comebacks of
  1–3 min gaps are real's (0.43), fresh and old ones are not (0.33 / 0.56 against 0.43 / 0.41), and the late lone leader is still
  reeled in from 1 km out (−0.25 s per 250 m, real +0.24).
- **For TASK-88 (which riders the selection puts together):** real splits come out of hard riding. Roll-offs, pairs and tails come
  from chains at 0.91–1.03 × CP the marks before; the sim's front groups ride 0.84–0.88 when they split and rarely shed riders off the
  back (tails 0.15 a race against 0.54). The roller's and the climbers' spend before the split is that, and so is the chase's W′
  (0.53–0.57 against 0.44–0.50). The front's pace when it splits, and who it sheds, is the next foundation; `sc1.py` (`front` / all
  chains, `WR=1` for the real-style W′) is the reading.
- **For TASK-90:** OUT_FIGHT's f, d and shift are its knobs (shift recalibrated with them: the launch group's share out 30 s on); the
  forecast leans at the start checkpoint (+0.0012 / +0.0033). X5_WIN_SCALE wants a refit after the retune.

Scratch (none in git): `t87/`.
- `py/sc1.py`, `sc2.py` (the split's cost by kind, a lone front by age), `*w.py` + `lclw.py` (`WR=1`: the real-style W′), `st.py`
  (outs still out), `lc/lc.ts` (adds `wr`), `scr.sh` (the screen → `s-*.txt`), `ql.sh`, `ql2.sh` (lc ∥ fm → `l-*.txt`), `c0`–`c9.sh`,
  `env-C.sh`, `envs.pl` (SPLIT_COST, MOVE_SHIFT from env); `big/` (`A|B-` base, C0, C1, R1; `w`, `PR1` linked from `t86`), `lc/out`
  (`baseW`, `baseB`, C0, C0B, C1, R1W; real and `w` linked from `t86`), `search.log`.

## TASK-88: which riders the selection puts together (15 Nov): on branch task-88-together

**Outcome.** Who rides together was read pair by pair on TASK-63's training folds (A to fit, B to check; none of the 2,785, the 307,
courseBench or the third sample) through TASK-75's `lc` (2 s chains at the 250 m marks, the sprint point as the sim reads it: the finale
climb's foot or 1 km out; the sim 4 runs a race, riders shuffled, ties at random) and TASK-85's `sp.ts` / `pp.py` (the sim's sprint
blocks), real against TASK-87's head (fd9a794, `C0`) and sim-w1-default (X5 at 251183c, `w`). **The sim's field comes apart too early,
by moves out of big groups.** Real riders stay in bigger groups all race (a rider's chain at halfway 5.93 riders, the sim's 4.85; any two
riders together 0.60 against 0.47; at the sprint point 0.346 against 0.274), and real groups of 9+ hold: a pair in a front chain of 9+ 5 km
out is together at the sprint point 0.76–0.79 of the time, the sim's 0.56–0.59. Real chains lose as many riders as the sim's (11.8
against 10.5 a race, 5 % in to 1 km out) but by other ways and heal more: off the back by the pace (tail 2.1 a race, the sim 0.8) and off
the front without a move (1.3, the sim 0.5), and fewer by moves (2.8, the sim 3.9); a third of real lost riders are back 1 km on (move
0.37, tail 0.34, off the front 0.40, climb 0.26; the sim 0.24 / 0.11 / 0.31 / 0.16; chains merging 6.0 a race against 4.3). **The
moves:** real chains of 3 / 4–8 / 9+ launch 0.25 / 0.38 / 0.46 moves per chain-km in either half and the run-in; the sim's riders each
pass their own attack places, so a group's moves grow with its size: 0.17–0.22 / 0.38–0.40 / 0.57–0.82, and its big groups' moves drop
more (out 30 s on 0.15–0.18 against 0.10–0.15). Ability is not where it differs: real pairs are together by the pair's CP/kg as the sim's
are (weak 0.34 / strong 0.40, the sim 0.24 / 0.34: the same slope, lower), the front at the sprint point is a little more by CP/kg
(AUC 0.744, the sim 0.710), and the riders real chains shed off the back are picked by the pace, place and W′ more than ability (per sd:
the chain's P/CP +1.12, place +1.75, W′ −0.53, CP/kg −0.31; the sim +0.84 / +1.84 / −0.11 / −0.31). **Built:** MOVE_SIZE (options.ts
moveSize, racing.ts naturalAttack): the attack places × 1.3, and a place passed in a group of n launches a move with chance min(1, (3 /
n)^0.5): 0.25–0.28 / 0.36–0.41 / 0.45–0.58 moves per chain-km (fold B 0.24–0.28 / 0.35–0.41 / 0.44–0.62, real 0.26–0.28 / 0.37–0.39 /
0.44–0.52), the field at halfway 5.29 riders a chain, pairs together at the sprint point 0.300 (B 0.295), the real front's pairs in one
sim chain 0.345 → 0.380 (B 0.348 → 0.379), in one sprint block (`pp.py`) 0.312 → 0.347 (B 0.315 → 0.347). **It costs the front at the
line** (3.11 riders, real 2.68; head 2.99) **and the block 1 km out** (3.36, real 3.21; head 3.17; per-rider Brier 0.1958 → 0.1985):
real big groups shed riders off the back by the pace, which the sim's don't (its groups ride their members' mean pace, glued), and its
moves had been doing that work. **Tried and removed:** S1 on top (TASK-85's sprint scale; still loses fold A, +0.0015 \* against the
built), roll-offs out of every group of 3+ (more splits that don't heal: pairs together 0.300 → 0.285 / 0.269). **The forecast** (against
the head): fold A +0.0009 [−0.0004, +0.0022], fold B +0.0006 [−0.0007, +0.0020], n.s.; against sim-w1-default +0.0010 / +0.0012. A
foundation fix (the move rate by group size fitted to real on fold A, B the same): kept on the branch, judged after TASK-90's retune;
not gated, not merged.

### Who is together at the sprint point (`co1.py`, `co2.py`, `sh1.py` on `lc`; fold A, fold B in brackets; the sim 4 runs a race)

| | real | sim-w1-default | head (fd9a794) | built |
|---|---|---|---|---|
| any two riders in one chain at the sprint point | 0.346 (0.340) | 0.299 | 0.274 (0.276) | 0.300 (0.295) |
| … crits / the rest | 0.420 / 0.331 (0.413 / 0.327) | 0.341 / 0.291 | 0.313 / 0.266 | 0.342 / 0.292 |
| … pair Brier of the sim's share (4-run noise taken out; the base rate 0.2262 / 0.2245); its AUC | | 0.2081; 0.585 | 0.2128 (0.2115); 0.577 (0.577) | 0.2043 (0.2051); 0.593 (0.587) |
| … real together when the sim's share is 0 / ¼ / ½ / ¾ / 1 | | | 0.27 / 0.35 / 0.41 / 0.46 / 0.52 | 0.25 / 0.33 / 0.42 / 0.47 / 0.49 |
| … by the pair's CP/kg thirds, weak–weak / mid–mid / strong–strong | 0.336 / 0.377 / 0.397 | 0.262 / 0.305 / 0.360 | 0.236 / 0.278 / 0.339 | 0.256 / 0.311 / 0.372 |
| the real front's pairs at the line: in one chain at the sprint point | 0.967 (0.959) | 0.362 | 0.345 (0.348) | 0.380 (0.379) |
| … both in the front chain there | 0.922 (0.913) | 0.225 | 0.227 (0.226) | 0.262 (0.261) |
| … in one sim sprint block (`pp.py`); their order in it / across blocks | 0.98 together | | 0.312 (0.315); 0.554 / 0.524 (0.561 / 0.522) | 0.347 (0.347); 0.555 / 0.523 (0.558 / 0.520) |
| … the order of the real front's pairs overall (`pp.py`) | | | 0.533 (0.534) | 0.535 (0.533) |
| the front chain at the sprint point, not crits: size; in it by CP/kg (AUC) | 3.24; 0.744 (3.15; 0.737) | 3.34; 0.697 | 3.22; 0.710 (3.26; 0.715) | 3.40; 0.710 (3.38; 0.722) |
| a rider's chain, riders, at 20 / 50 / 85 / 95 % of the race | 7.69 / 5.93 / 4.30 / 3.75 | 7.34 / 5.25 / 3.64 / 3.42 | 7.14 / 4.85 / 3.42 / 3.21 | 7.47 / 5.29 / 3.63 / 3.42 |
| any two riders together, same marks | 0.82 / 0.60 / 0.40 / 0.34 | 0.78 / 0.52 / 0.33 / 0.30 | 0.75 / 0.47 / 0.30 / 0.27 | 0.79 / 0.53 / 0.32 / 0.30 |
| a pair in a front chain of 9+ 5 / 3 / 2 km out still together at the sprint point | 0.76–0.79 / 0.85–0.88 / 0.90–0.91 | 0.62 / 0.78–0.80 / 0.86–0.88 | 0.56–0.59 / 0.71–0.73 / 0.77–0.79 | |
| … in a chain of ≤ 3 behind the front, 5 km out | 0.65–0.69 | 0.79–0.82 | 0.78–0.80 | |

- **By ability the sim's co-membership has real's slope**, lower everywhere: what is missing is not which riders but how long groups
  last. The sim's share hardly predicts real co-membership (real 0.27 when the sim never has the pair together in 4 runs, 0.52 when
  always); the built's is a little better on the pair Brier (0.2128 → 0.2043) and AUC (0.577 → 0.593).

### How chains come apart, real against the sim (`sc3.py`, `sc4.py`, `mv4.py`, `ts1.py`; fold A; 5 % in to 1 km out)

| | real | sim-w1-default | head | built |
|---|---|---|---|---|
| riders lost from a chain per race-run: move / tail (off the back) / off the front / climb; all | 2.78 / 2.13 / 1.27 / 5.57; 11.75 | 3.65 / 0.54 / 0.42 / 5.15; 9.76 | 3.94 / 0.84 / 0.51 / 5.19; 10.48 | 3.77 / 0.79 / 0.47 / 5.12; 10.15 |
| … back with the kept 1 km on, the same kinds | 0.37 / 0.34 / 0.40 / 0.26 | 0.19 / 0.12 / 0.34 / 0.15 | 0.24 / 0.11 / 0.31 / 0.16 | 0.24 / 0.13 / 0.32 / 0.16 |
| … still out: their CP/kg rank in the chain (0 weakest) | 0.51 / 0.39 / 0.65 / 0.47 | 0.48 / 0.42 / 0.62 / 0.42 | 0.47 / 0.43 / 0.62 / 0.42 | 0.47 / 0.43 / 0.63 / 0.42 |
| chains merging per race-run | 6.03 | 3.92 | 4.31 | 4.17 |
| moves per chain-km, chains of 3 / 4–8 / 9+: first half | 0.25 / 0.39 / 0.46 (0.26 / 0.39 / 0.50) | 0.19 / 0.39 / 0.59 | 0.17 / 0.38 / 0.57 (0.20 / 0.38 / 0.57) | 0.25 / 0.36 / 0.45 (0.24 / 0.35 / 0.44) |
| … from halfway | 0.25 / 0.38 / 0.45 (0.27 / 0.37 / 0.52) | 0.22 / 0.42 / 0.73 | 0.21 / 0.40 / 0.71 (0.21 / 0.40 / 0.72) | 0.28 / 0.41 / 0.58 (0.27 / 0.41 / 0.56) |
| … the run-in, 5–1 km out | 0.26 / 0.36 / 0.48 (0.28 / 0.38 / 0.44) | 0.20 / 0.42 / 0.81 | 0.21 / 0.39 / 0.71 (0.23 / 0.40 / 0.82) | 0.28 / 0.41 / 0.56 (0.28 / 0.40 / 0.62) |
| … the chain out of the attacker's 30 s on, 9+: first half / from halfway / run-in | 0.15 / 0.12 / 0.10 | 0.16 / 0.17 / 0.20 | 0.16 / 0.17 / 0.18 | 0.15 / 0.16 / 0.18 |
| moves per race-run (launch group 3+) | 10.73 (10.98) | | 10.62 | 9.95 (9.92) |
| the front chain's P/CP the 3 marks before a split: tail; roll-off | 0.98 1.01 1.03; 0.94 0.97 1.05 | | | 0.96 0.95 0.94; 0.87 0.91 0.97 |
| front tails (riders shed off the back off the climbs) per race-run; apart 1 km on | 0.54; 0.84 | 0.15 | 0.22; 0.94 | 0.19; 0.93 |

- **Who a chain sheds off its back** (off the listed climbs; shed and still apart 1 km on, per rider-mark; logistic per sd): real 0.0038
  (the head 0.0062, its moves' outs behind included): the chain's P/CP +1.12 (+0.84), the rider's own −0.73 (−0.58), CP/kg against the
  chain's median −0.31 (−0.31), W′ −0.53 (−0.11), place +1.75 (+1.84). By the chain's P/CP < 0.7 … > 1.1: real 0.0009 → 0.0147, the
  head 0.0013 → 0.0155. Real sheds follow W′; the sim's glued groups shed by its draws.

### The yardsticks against real (fold A, fold B in brackets; `lc` 4 runs, ys49 30 runs, cb 4, fm 2; W′ real-style, `wr`; riders shuffled)

| | real | sim-w1-default | head (fd9a794) | built |
|---|---|---|---|---|
| **the block 1 km out** (700 races) / per-rider Brier | **3.21** | 3.34 / 0.1979 | 3.17 / 0.1958 | **3.36 / 0.1985** |
| the front at the line (`lc`): crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.60 / 3.10 | 3.44 / 2.99 (3.48 / 2.97) | 3.59 / 3.11 (3.66 / 3.04) |
| one rider at the line: crits / the rest | 0.43 / 0.49 (0.48 / 0.51) | 0.25 / 0.30 | 0.28 / 0.33 (0.27 / 0.34) | 0.28 / 0.33 (0.27 / 0.35) |
| one rider 1.5 km out: crits / the rest | 0.34 / 0.39 (0.41 / 0.39) | 0.26 / 0.29 | 0.31 / 0.33 | 0.30 / 0.32 (0.28 / 0.33) |
| W′, second half: lone front / front 2–5 / 6+ | 0.46 / 0.55 / 0.61 | | 0.45 / 0.50 / 0.58 | 0.46 / 0.49 / 0.59 |
| … chasers < 5 s near the front, alone / 2–5; alone far back | 0.45 / 0.47; 0.83 | | 0.46 / 0.55; 0.78 | 0.47 / 0.54; 0.77 |
| W′ in the run-in 5 … 1 km out: lone front 2–8 s clear / its chase | 0.34–0.39 / 0.44–0.50 | | 0.41–0.47 / 0.53–0.57 | 0.41–0.44 / 0.53–0.57 |
| a late lone leader's lead, s per 250 m, 2 / 1 km out | +0.22 / +0.24 | −0.26 / −0.42 | −0.07 / −0.25 | −0.04 / −0.24 |
| comebacks 2–5 s, 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.42 / 0.41 | 0.31 / 0.48 / 0.58 | 0.33 / 0.43 / 0.56 | 0.34 / 0.45 / 0.55 |
| a move's outs: out of the chain 30 s / 1 / 2 min | 0.76 / 0.69 / 0.61 | | 0.78 / 0.68 / 0.60 | 0.78 / 0.68 / 0.60 |
| the front at the line from the start (harness): last-km races / the rest | 2.43 / 2.67 (2.19 / 2.64) | 2.46 / 3.19 | 2.36 / 3.05 (2.41 / 3.04) | 2.47 / 3.21 (2.49 / 3.21) |

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown; `s80.py`)

The head's runs are TASK-87's (`t87/big/*-C0`; today's bundle of fd9a794 reproduces them, 6 of 6 fold A races, every checkpoint).

| variant | against | fold A | last km / rest | fold B | last km / rest |
|---|---|---|---|---|---|
| **M1: MOVE_SIZE (built)** | head | **+0.0009 [−0.0004, +0.0022]** | +0.0015 / +0.0005 | **+0.0006 [−0.0007, +0.0020]** | +0.0016 / +0.0001 |
| M1 | sim-w1-default | +0.0010 [−0.0003, +0.0024] | +0.0012 / +0.0009 | +0.0012 [−0.0002, +0.0026] | +0.0026 \* / +0.0005 |
| sM1: M1 + S1 (removed) | M1 | +0.0015 [+0.0008, +0.0021] \* | +0.0008 / +0.0018 \* | +0.0003 [−0.0005, +0.0011] | +0.0001 / +0.0005 |
| sM1 | head | +0.0023 [+0.0010, +0.0037] \* | | +0.0010 [−0.0005, +0.0024] | |

M1 by checkpoint (A; B): start −0.0000; −0.0019, 25 % +0.0003; −0.0006, 50 % +0.0003; +0.0031, 75 % +0.0024; +0.0020, 90 % +0.0008;
+0.0007, 1.5 km +0.0014; +0.0005; by type nothing significant (A crits +0.0019, B flat +0.0025). The riders' order from the start
(rest / crits): place Spearman ±0.007; in the real front at the line (AUC) ±0.005 (B rest 1.5 km −0.003 \*); the order within the real
front A −0.009 / −0.054 \*, B +0.030 \* / +0.019. sM1 by type on A: flat +0.0019 \*, rolling +0.0012 \*. The committed code reproduces M1's
runs (6 of 6 fold A races, every checkpoint).

### Tried and removed

**S1 on top** (TASK-85's sprint scale, the score × (0.121 + 0.356 ln n) at most 1, the short finale's 40 s term unscaled): with the
groups together a little more as real ones are, the realistic sprint still loses fold A (+0.0015 \*, flat and rolling \*) and ties B:
the sim's blocks still hold two thirds of the real front's pairs apart (0.347), so a sharp sprint is still what orders the wrong riders
reaching a block. Not built (it waits for groups that last as real ones do). **Roll-offs out of every group of 3+** (RA1 / RA2: groups
behind the front at × 1 / × 2 the front's rate; `lc` only): riders off the front 0.47 → 0.72 / 0.91 a race (real 1.27) by the stronger
(rank 0.64), but they don't heal (back 1 km on 0.31, real 0.40): pairs together at the sprint point 0.300 → 0.285 / 0.269, the real
front's pairs 0.380 → 0.358 / 0.342 (the front at the line 3.11 → 3.02 / 2.94). Removed (no switch). **A steeper size term** (M2: × 1.5,
(3 / n)^0.7): chains of 3 at 0.27–0.33 a km (real 0.25) for big groups' 0.42–0.54; M1 is nearer real across sizes.

### What was built (on `task-88-together`)

- **`options.ts`:** SimOptions.moveSize { k, n0, e }; MOVE_SIZE { k 1.3, n0 3, e 0.5 } in X5; X5's doc.
- **`racing.ts`:** attackPlan: the attack places × moveSize.k; naturalAttack: a place passed in a group of n launches with chance
  min(1, (n0 / n)^e) (a counter hash of the run's seed, the rider and the second; the place is used up either way).
- Tests: `plan-behaviour` — twelve riders on the flat attacking often split far less with a steep size term than without. 376 tests and
  tsc pass.

### What it means, and next

- **Which riders end up together is not the sim's ability question but its groups' lifetimes.** Real co-membership follows CP/kg with the
  sim's slope; real groups just last longer, especially big ones, and their splits heal. The sim's big groups came apart by moves, as many
  as their riders' attack places, and stayed apart. MOVE_SIZE gives moves by group size as real ones are (both folds) and the field at
  halfway a rider's chain of 5.3 (real 5.9, head 4.9); the real front's pairs in one sim block 0.31 → 0.35. The real 0.98 can't be
  reached ex ante; what is left of the gap in what real races share (pairs together 0.300 against 0.346) goes with the heals the
  sim lacks (chains merging 4.2 a race against 6.0; lost riders back 1 km on a half to a third as often).
- **What it costs:** with fewer moves out of big groups the fronts at the line and 1 km out grow (3.11, 3.36 against real 2.68, 3.21):
  the sim's moves had been standing in for what real big groups do near the line — shed riders off the back by the pace (0.54 tails a
  race, chains at 0.98–1.03 × CP; the sim's 0.19, its chains at 0.94–0.96) and let riders roll off the front (1.3 a race, the sim's 0.5).
  Those, with W′ deciding who goes (real −0.53 per sd, the sim −0.11), are the selection's remaining foundation: a shed off the back by
  the group's pace against each rider's W′ and place, which needs the group's pace set by those who drive it, not its members' mean.
- **For TASK-89 (the finale's selection given the run-in):** the front at the line from the start is bigger (the rest 3.05 → 3.21, real
  2.67); last-km races lean worse (+0.0015 / +0.0016), mostly from 50 % on. The finale's selection should read the run-in's groups as
  they now are (bigger, more of the strong ones together: the real front's pairs both in the sim front 0.23 → 0.26).
- **For TASK-90:** MOVE_SIZE's k and e are knobs (the moves per race-run 9.95, real 10.73: k 1.4 would restore the total); OUT_FIGHT's
  shift may want a recalibration with fewer big-group moves (their outs 30 s on 0.15–0.18, real 0.10–0.15). S1 stays out until groups
  last as real ones do. X5_WIN_SCALE wants a refit after the retune.

Scratch (none in git): `t88/`.
- `py/cx.py` (chain membership caches), `co1.py`, `co2.py` (pairs together, by ability, persistence), `sh1.py` (the field's shape by race
  share), `sc3.py`, `sc4.py` (how chains come apart, heals, who), `mv4.py` (moves by chain size), `ts1.py` (who is shed off the back),
  `pp.py` + `rl.py` (TASK-85's, on today's blocks); `q88.sh` (the screen → `q-*.txt`), `mksp.sh` (`sp.ts` on the branch), `yrun.sh`,
  `xp88.py` (S1 from env in the mirror), `envs.pl`; `big/` (`A|B-` M1, sM1; `C0`, `w` linked from `t87`), `lc/out` (M1, M1B; real, C0,
  C0B, `w` linked), `sp/out` (hA, hB, fA, fB), `yw-M1.txt`, `search.log`.

## TASK-89: who sets a group's pace, sheds off the back, and the run-in to a last-km climb (16 Nov): on branch task-89-finale

**Outcome.** Scope widened on TASK-88's evidence (the user's call): first the remaining foundation, riders shed off the back of a
group by its pace, then the ticket's finale on races whose last listed climb tops out inside the last km. All read on TASK-63's
training folds (A to fit, B to check; none of the 2,785, the 307, courseBench or the third sample) through TASK-75's `lc` (now also
writing each rider's kg and CdA; W′ real-style, `wr`, for every W′ yardstick), real against TASK-88's head (3a95c17, `M1`/`hA`; the
bundle reproduces `t88/big/*-M1` exactly, 6 of 6 races) and sim-w1-default (X5 at 251183c, `w`). **(1) Who sets a real group's pace:
not its strongest, nor its members' mean as such — the chain moves as one.** In steady flat chains of 3+ the chain's intensity (Σ P ÷
Σ CP) doesn't follow its members' power mean of CP/CdA at any exponent (fold A −1.65 … +0.12, B −1.29 … +0.00 per unit), but follows
who is at its head (+0.18 / +0.28 per unit ln(y_head ÷ H), the sim's +0.02 / +0.03), and the head changes (the same head 250 m on
0.72, the sim's 0.99; the head barely stronger than the chain, CP/CdA rank 0.53 / 0.52). Its riders ride together: their P/CP over
250 m spreads 0.21 (the sim's 0.35: each rider's own variation), the chain's changes from one 250 m to the next by sd 0.151 in ln (the
sim's 0.112), and it rides over CP 5.8–6.0 % of the time (2.5 %). **(2) Real sheds off the back are surges let go, and a third heal:**
without a move 1.23 / 1.31 riders a race-run (the head 0.57 / 0.54) are shed out of chains riding 1.01 / 1.00 × CP whose kept riders
ride 1.04 / 1.02 (the sim's 0.90 / 0.94), the shed at 0.95, **their W′ as the kept's** (0.49 against 0.47; only 13 % under 0.1),
weaker by a little (CP/kg rank 0.43); 0.35 / 0.31 are back with the chain 1 km on (the sim 0.12 / 0.09) and their gap holds at a median
3.5–4.1 s (the sim's drifts out 1 s per 250 m). **Built and removed:** a group's pace surging with its head's slow variation and
riders holding its wheel off the climbs only up to a margin by W′ (SHED, 13 variants on fold A): the sheds' count, the chains' pace
variation and who goes came to real, but not where (chains at 0.92 × CP, real 1.01) and not the heal (back 0.13–0.20, real 0.33):
riders apart 1 km on 2.47 → 3.21 a race-run (real 1.73), and fold A +0.0013 [−0.0001, +0.0027] (flat +0.0036 \*), B +0.0004.
Not right against real data on the net (the field fragments further from real): removed, no switch. **(3) The finale on last-km races
(fold A; B in brackets):** real fronts select on the way to the climb's foot (3 km out 3.97 → the sprint point 3.48 [3.95 → 3.44]),
by punch (60 s best ÷ CP/kg +0.19 per sd, CP/kg +0.26, place −0.33); the sim's barely (3.75 → 3.65 [3.74 → 3.51]; punch +0.04); from
the foot to the line the sim's selection is real's (the sprint point's front kept 0.78 against 0.77 [0.76 against 0.74]). LATE, fitted
on all races, rode those run-ins too hard: the front of 2+ 2–1 km out 0.88 × CP (real 0.82), the chase 0.85 (0.80; B the same).
**Built (kept):** LATE.lk, LATE's front and chase rows refitted on fold A's last-km races (two iterations; fold B within 0.02; the lone
front's row kept: 117–335 real rider-marks a band and the folds disagree). The forecast: **fold A −0.0001 [−0.0004, +0.0002]** (last km
−0.0002 [−0.0011, +0.0006]), **fold B +0.0001 [−0.0002, +0.0004]** (last km +0.0003 [−0.0005, +0.0011]) against the head: a tie; it
doesn't explain the head's last-km loss against sim-w1-default (A +0.0012, B +0.0026 \*; with LATE.lk +0.0010 / +0.0029 \*). Confining
LATE to nothing there isn't what the data say (real run-ins there sit below LATE's role rows, not at the pace table's). The sprint
model at the foot (TASK-69) was not refitted: what the sim misses is who reaches the foot (punch, 3 km → foot), which its rows don't
carry. Committed on `task-89-finale` (from `task-88-together`), not gated (TASK-90 retunes and gates TASK-83 to 89).

### Who sets a chain's pace (`pc1.py`, `pc2.py` on `lc` with kg and CdA; steady chains of 3+, the same riders at the marks, |grade| < 1 %, off the listed climbs ±250 m, 5 % in to 1 km out, no move by a member in the 60 s before)

| | real A (B) | head A (B) |
|---|---|---|
| steady flat chain-marks | 24,969 (24,161) | 107,094 (105,092) |
| ln I on ln(M_q(y) ÷ H), within race: q 1 / 2 / 4 / 8 / max | −1.65 / −0.60 / +0.20 / +0.18 / +0.12 ±0.06 (−1.29 / −1.03 / −0.70 / −0.33 / +0.00) | +0.15 / +0.42 / +0.23 / +0.07 / +0.00 (+0.74 / +0.76 / +0.55 / +0.27 / +0.05) |
| … on the head's ln(y ÷ H) | **+0.18 ±0.02 (+0.28)** | +0.02 (+0.03) |
| the head's CP/CdA rank in the chain (n 3–4 / 5–8 / 9+) | 0.53 / 0.54 / 0.55 (0.52) | 0.47 / 0.48 / 0.47 (0.43–0.48) |
| the same head 250 m on | 0.72 (0.72) | 0.99 (0.99) |
| members' P/CP range in the chain (median) | 0.21 (0.21) | 0.35 (0.35) |
| Δ ln I to the next 250 m: sd; I q50 / q90; I over 1.0 × CP | 0.151; 0.755 / 0.935; 0.058 (0.151; 0.754 / 0.935; 0.060) | 0.112; 0.766 / 0.892; 0.025 (the same) |
| weakest / strongest member's P/CP by the chain's spread ln(y max ÷ min) < 0.1 … 0.45+ | 0.78 → 1.01 / 0.76 → 0.62 | 0.79 → 0.80 / 0.78 → 0.73 |

y = CP ÷ CdA, H = Σ CP ÷ Σ CdA: on the flat a chain whose speed is set by its members' pace M(y) rides I ≈ f · M(y) ÷ H, so the right
exponent would show a coefficient of 1. None does on real chains (scouting error in CP biases the max and the weakest the other way:
a real positive slope would be conservative); the head's term does, at a fifth to a quarter. The weakest member's P/CP rising with the
spread in real chains is partly that same error.

### Sheds off the back (`sh2.py`, `sh3.py`, `sh4.py`, `ts1.py`; TASK-88's tail split: at q not in the chain's leading piece while it is its biggest, off the listed climbs ±250 m, 5 % in to 1 km out; per race-run)

| | real A (B) | head A (B) | SHED W2 (removed) | the branch (LATE.lk) |
|---|---|---|---|---|
| tail splits; riders shed; still apart 1 km on | 1.77; 2.54; 1.73 (1.78; 2.63; 1.81) | 1.72; 2.86; 2.47 (1.64; 2.69; 2.36) | 2.49; 3.98; 3.21 | 1.71; 2.86; 2.47 (1.63; 2.68; 2.35) |
| without a move: shed; back 1 km on | **1.23; 0.35** (1.31; 0.31) | 0.57; 0.12 (0.54; 0.09) | 1.34; 0.18 | 0.58; 0.11 (0.54; 0.10) |
| … P/CP the 250 m before: the shed / the kept / the chain | 0.95 / 1.04 / 1.01 (0.94 / 1.02 / 1.00) | 0.84 / 0.94 / 0.90 | 0.87 / 0.95 / 0.92 | 0.84 / 0.94 / 0.90 |
| … W′ (real-style) the shed / the kept | 0.49 / 0.47 (0.47 / 0.46) | 0.55 / 0.51 | 0.46 / 0.49 | 0.55 / 0.51 |
| … the shed's CP/kg rank in the chain; on grades ≥ 2 % | 0.43; 0.15 | 0.44; 0.10 | 0.40; 0.16 | |
| … their gap behind the kept q / q+1 / q+4 (median); within 2 s at q+1 / q+4 | 2.7 / 3.5 / 4.1 s; 0.19 / 0.37 | 2.8 / 3.7 / 6.1; 0.03 / 0.13 | 2.9 / 3.9 / 6.2; 0.07 / 0.20 | |
| logistic per sd: chain P/CP, own P/CP, CP/kg rel, W′, place | +1.12 −0.73 −0.31 −0.53 +1.75 (+0.97 −0.63 −0.10 −0.61 +1.75) | +0.86 −0.59 −0.33 −0.13 +1.81 | +0.89 −0.68 −0.38 −0.30 +1.71 (K1) | +0.86 −0.59 −0.32 −0.13 +1.81 (B +0.86 −0.61 −0.29 −0.14 +1.81) |
| lost riders back 1 km on (`sc4`): move / tail / off-front / climb | 0.37 / 0.34 / 0.40 / 0.26 | 0.24 / 0.13 / 0.32 / 0.16 | | 0.24 / 0.13 / 0.32 / 0.16 |
| merges of chains | 6.03 | 4.17 | | 4.18 |

- **The hazard** (shed and still apart per 1,000 rider-marks, W′ rows × the chain's P/CP columns < 0.85 / 0.85–0.95 / 0.95–1.05 /
  1.05+): real 5.9 / 8.7 / 14.5 / 22.2 at W′ < 0.2 down to 0.7 / 2.6 / 4.7 / 9.4 at W′ 0.8+ — by the pace, and at a pace by W′; the
  head's 3.5 / 7.6 / 15.0 / 11.9 → 1.8 / 9.1 / 20.6 / 26.0, by the pace only (its sheds are its moves' draws, the fresh among them).

### SHED, tried and removed (fold A `lc` 4 runs; `cal.sh`; `t89/shed-code.patch`)

A group of 3+ off the listed climbs (±250 m, 5 % in to 1 km out, no move under way in it) rides its pace × (1 + amp · y), y its head's
own variation (engine.ts NOISE; from S3 on its slow part), and its riders hold the wheel only up to a limit instead of whatever it
costs (w2Glued): first h0 + h1 × W′ share of CP (S, T), then their smooth cost × (1 + h0 + h1 × W′ share) (U on), the regroup not
deciding while the group ahead surges (V on), again within 5 s at 0.6 (W2), shed riders fighting at f × CP for fightS (F).

| variant | shed w/o a move; back | chain / kept P/CP | apart 1 km on, all | shed rank | Δ ln I sd; I > 1.0 | gap q+4 |
|---|---|---|---|---|---|---|
| real | 1.23; 0.35 | 1.01 / 1.04 | 1.73 | 0.43 | 0.151; 0.058 | 4.1 s |
| S1 (h0 1.0 × CP, no surge; stopped) | 1.39; 0.09 | 0.89 / 0.91 | | | | |
| T1–T4 (h0 1.1 / 1.2 × CP, amp 0.12 / 0.2) | 1.55–2.56; 0.10–0.11 | 0.90–0.91 / 0.93–0.94 | 3.68–4.74 | 0.35 | | |
| U1–U4 (margin 0.15–0.35 + 0.3 W′, amp 0.15 / 0.25) | 2.56–3.35; 0.09–0.14 | 0.87–0.90 | 4.76–5.43 | 0.34 | 0.175–0.221; 0.074–0.099 | |
| V2 (slow surge amp 0.08, margin 0.2 + 0.3 W′) | 1.43; 0.12 | 0.90 / 0.92 | 3.59 | 0.40 | 0.147; 0.044 | 6.7 |
| **W2 (V2, the regroup's again 0.6 within 5 s; harnessed as K with LATE.lk)** | **1.34; 0.18** | 0.92 / 0.95 | 3.21 | 0.40 | 0.146; 0.043 | 6.2 |
| F1–F3 (W2, shed riders at 0.9–1.0 × CP for 60–120 s) | 1.84–1.98; 0.13–0.14 | 0.95–0.99 / 0.97–1.02 | 3.42–3.69 | 0.38 | 0.140; 0.08–0.15 | 6.7–7.5 |

- The forecast of K (W2 + LATE.lk; LATE.lk alone ties, so K is the shed's): **fold A +0.0013 [−0.0001, +0.0027]** (last km +0.0021,
  rest +0.0009; flat +0.0036 \*; 25–75 % +0.0019 to +0.0042), **fold B +0.0004 [−0.0011, +0.0018]**; against sim-w1-default +0.0023 \* /
  +0.0016. The front at the line from the start: the rest 3.21 → 3.13 (real 2.67), last-km races 2.47 → 2.44 (real 2.43).
- **Why it isn't right yet:** a real shed is a surge of the whole chain let go by those at its back with less W′ to spare, and a third
  of them close the gap when the chain eases; the sim's shed riders ride their own pace alone and drift away at a second per 250 m
  (fighting at CP doesn't stop it: a group in the draft is faster), so every shed is a split that stays, and the field fragments
  further from real than the head (apart 1 km on 3.2 a race-run against 1.7; the head 2.5). Until a shed rider can stay near and come
  back as real ones do, sheds by the pace are not the foundation the moves stood in for. The surge alone (TASK-84's S1/S2) lost before.

### The finale on last-km races (`fk1.py`, `fk2.py`, `lpk.py`; races whose last listed climb tops out inside the last km; fold A, B in brackets; not crits)

| | real | sim-w1-default | head (3a95c17) | the branch (LATE.lk) |
|---|---|---|---|---|
| races (race-runs) | 349 (378) | 1,404 | 1,404 (1,512) | 1,404 (1,512) |
| the front 3 km / 2 km / the sprint point / the line | 3.97 / 3.73 / 3.48 / 2.52 (3.95 / 3.66 / 3.44 / 2.25) | 3.59 / 3.52 / 3.51 / 2.84 | 3.75 / 3.67 / 3.65 / 2.84 (3.74 / 3.55 / 3.51 / 2.65) | 3.62 / 3.49 / 3.46 / 2.77 (3.61 / 3.40 / 3.42 / 2.62) |
| one rider at the line | 0.521 (0.545) | 0.333 | 0.349 (0.383) | 0.372 (0.400) |
| the sprint point's front kept at the line; the line's front from it | 0.766 / 0.937 (0.744 / 0.933) | 0.790 / 0.924 | 0.782 / 0.926 | 0.786 / 0.907 |
| the front of 2+, 5–4 … 1–0.5 km out, P/CP | 0.826 0.797 0.765 0.818 0.882 (0.832 0.796 0.766 0.838 0.849) | 0.849 0.845 0.817 0.867 0.871 | 0.839 0.828 0.785 0.879 0.912 | 0.824 0.802 0.768 0.836 0.893 (0.823 0.792 0.773 0.813 0.884) |
| the chase, the same | 0.791 0.785 0.754 0.803 0.835 (0.816 0.811 0.772 0.808 0.852) | 0.812 0.810 0.785 0.819 0.817 | 0.814 0.817 0.802 0.850 0.884 | 0.789 0.785 0.771 0.808 0.845 (0.798 0.787 0.760 0.804 0.844) |
| the front 3 km out still in front at the sprint point; at the line | 0.818; 0.539 | | 0.865; 0.608 | 0.842; 0.598 |
| … by CP/kg, punch (60 s ÷ CP), W′, place (per sd), to the sprint point | +0.26 +0.19 +0.11 −0.33 | | +0.20 +0.04 +0.04 −0.26 | +0.21 +0.08 +0.02 −0.29 |
| … to the line | +0.36 +0.28 +0.09 −0.19 | | +0.33 +0.15 −0.06 −0.15 | +0.37 +0.17 −0.12 −0.20 |
| the rest (not crits): the front 3 km / sp / line; one at the line | 3.39 / 3.11 / 2.76; 0.467 | 3.36 / 3.26 / 3.24; 0.280 | 3.33 / 3.26 / 3.25; 0.316 | 3.33 / 3.26 / 3.25; 0.316 |
| … the run-in, front 2+ / chase (LATE's role rows) | 0.814 0.818 0.802 0.849 0.911 / 0.804 0.800 0.827 0.845 0.885 | | 0.827 0.818 0.813 0.850 0.896 / 0.811 0.805 0.817 0.840 0.882 | unchanged |

- **How the real sprint point's groups are formed:** on last-km races the real front loses a riders' worth between 3 km out and the
  climb's foot (on the rest 0.28), the punchy and those at its head staying; the sim's front there is smaller than real at 3 km and
  hardly selects on the way. From the foot to the line the share kept and where the line's front comes from are real's: TASK-69's
  one selection holds, and its order is the sprint model's. LATE.lk brings the run-in's power to real (within 0.02) and moves the fronts
  a little toward real (3 km → foot 3.62 → 3.46, the line 2.77, one at the line 0.37), not the punch selection.
- **The ticket's options, read:** confining LATE to nothing on these races would put the front's run-in at the pace table's 0.85 / 0.85 /
  0.82 / 0.87 / 0.87 (sim-w1-default), further from real than the refit; the sprint model at the foot was refitted on real groups there
  (TASK-69) and the sim's foot-to-line selection is real's, so the miss is before the foot (who arrives), which no refit at the foot
  changes.

### The forecast (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown; `s80.py`)

The head's runs are TASK-88's `M1` (the head's bundle here reproduces them, 6 of 6 fold A races; the committed code reproduces `L`'s,
6 of 6).

| variant | against | fold A | last km / rest | fold B | last km / rest |
|---|---|---|---|---|---|
| **L: LATE.lk (built)** | head | **−0.0001 [−0.0004, +0.0002]** | −0.0002 [−0.0011, +0.0006] / +0.0000 | **+0.0001 [−0.0002, +0.0004]** | +0.0003 [−0.0005, +0.0011] / +0.0000 |
| L | sim-w1-default | +0.0010 [−0.0003, +0.0023] | +0.0010 / +0.0009 | +0.0014 [−0.0001, +0.0028] | +0.0029 \* / +0.0005 |
| head | sim-w1-default | +0.0010 [−0.0003, +0.0024] | +0.0012 / +0.0009 | +0.0012 [−0.0002, +0.0026] | +0.0026 \* / +0.0005 |
| K: SHED W2 + LATE.lk (removed) | head | +0.0013 [−0.0001, +0.0027] | +0.0021 / +0.0009 | +0.0004 [−0.0011, +0.0018] | +0.0008 / +0.0001 |
| K | sim-w1-default | +0.0023 [+0.0005, +0.0042] \* | +0.0033 \* / +0.0018 | +0.0016 [−0.0003, +0.0035] | +0.0034 \* / +0.0006 |

L by checkpoint on last-km races (A; B): start +0.0003; +0.0011, 25 % −0.0010; −0.0013, 50 % +0.0008; +0.0032, 75 % −0.0002; −0.0004,
90 % −0.0008; −0.0007, 1.5 km −0.0004; −0.0002. By type nothing beyond ±0.0006 (A hilly −0.0005, mountain −0.0006). The riders' order
from the start on last-km races: place Spearman +0.005 / −0.000, in the real front at the line (AUC) +0.001 / −0.000, the order within
it +0.010 / −0.004 (none significant). The front at the line from the start: last-km races 2.47 → 2.45 (real 2.43), B 2.49 → 2.47 (real
2.19); the rest unchanged (3.21, real 2.67 / 2.64).

### The yardsticks against real (fold A, fold B in brackets; `lc` 4 runs, ys49 30 runs, cb 4, `sp` 4; riders shuffled; W′ real-style)

| | real | sim-w1-default | head (3a95c17) | the branch |
|---|---|---|---|---|
| sheds off the back without a move per race-run; back 1 km on | 1.23; 0.35 (1.31; 0.31) | | 0.57; 0.12 (0.54; 0.09) | 0.58; 0.11 (0.54; 0.10) |
| … their pick per sd: chain P/CP / W′ | +1.12 / −0.53 (+0.97 / −0.61) | | +0.86 / −0.13 | +0.86 / −0.13 (+0.86 / −0.14) |
| lost riders back with their chain 1 km on: tail / all kinds | 0.34 / 0.26–0.40 | 0.12 / 0.12–0.34 | 0.13 / 0.13–0.32 | 0.13 / 0.13–0.32 |
| the front at the line from the start (harness): last-km races / the rest | 2.43 / 2.67 (2.19 / 2.64) | 2.46 / 3.19 | 2.47 / 3.21 (2.49 / 3.21) | 2.45 / 3.21 (2.47 / 3.21) |
| **the block 1 km out** (700 races) / per-rider Brier | **3.21** | 3.34 / 0.1979 | 3.36 / 0.1985 | **3.32 / 0.1985** |
| one rider at the line: crits / the rest (`lc`) | 0.43 / 0.49 (0.48 / 0.51) | 0.25 / 0.30 | 0.28 / 0.33 (0.27 / 0.35) | 0.29 / 0.34 (0.27 / 0.35) |
| the front at the line (`lc`): crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.60 / 3.10 | 3.59 / 3.11 (3.66 / 3.04) | 3.59 / 3.09 (3.64 / 3.03) |
| W′, second half: lone front / front 2–5 / 6+ | 0.46 / 0.55 / 0.61 | | 0.46 / 0.49 / 0.59 | 0.46 / 0.49 / 0.59 |
| … chasers < 5 s near the front, alone / 2–5; alone far back | 0.45 / 0.47; 0.83 | | 0.47 / 0.54; 0.77 | 0.47 / 0.54; 0.77 |
| pairs together at the sprint point (`co1`); the real front's pairs in one sim chain there | 0.346; 0.967 | 0.299; 0.362 | 0.300; 0.380 | 0.300; 0.378 |
| the real front's pairs in one sim sprint block (`pp.py`); their order in it / across | 0.98 together | | 0.347 (0.347); 0.555 / 0.523 (0.558 / 0.520) | 0.346 (0.346); 0.553 / 0.523 (0.559 / 0.520) |
| comebacks 2–5 s, 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.43 / 0.41 | 0.31 / 0.48 / 0.58 | 0.34 / 0.45 / 0.55 | 0.34 / 0.45 / 0.55 |
| the order within the real front from the start (harness; last km / rest) | | | 0.112 / 0.156 (0.118 / 0.180) | 0.121 / 0.156 (0.114 / 0.180) |

### What was built (on `task-89-finale`)

- **`racing.ts`:** LATE gains `lk`, the rows on courses whose last listed climb tops out inside the last km (lateOf picks them by the
  course); the front and chase rows fitted on fold A's last-km races, the lone front's the role row's.
- **`options.ts`:** X5's doc. `doc-1`: the branch.
- Tests: `plan-behaviour` — a front group on the run-in to a climb topping out inside the last km rides easier with LATE.lk than with
  the role rows (> 3 %). 377 tests and tsc pass. The committed code reproduces L's forecast runs (6 of 6 fold A races, every checkpoint).

### What it means, and next

- **Who sets a group's pace:** in real chains nobody's strength sets it so much as the chain rides as one, harder when a stronger rider
  is at its head, with heads that change; its surges are shared, the sim's variation is each rider's own. The foundation TASK-88 asked
  for (the pace set by whoever drives it) is that common surge; built alone it is TASK-84's surge, which lost on flat races.
- **Sheds need the heal before they can stay:** real sheds are let go in a surge and a third come back as the chain eases (the gap holds
  at 3.5–4 s); in the sim a rider out of a group alone drifts away at their own pace whatever they ride, so each shed is a split that
  lasts. The next foundation is the chase of a rider just off the back (the draft and pace near a group a few seconds ahead: real gaps
  random-walk around a slow drift, TASK-84), then the shed on it. That is the same reason the sim's lost riders of every kind come back
  half as often as real ones (`sc4`: 0.13–0.32 against 0.26–0.40) and chains merge 4.2 times a race against 6.0.
- **The last-km loss is before the foot:** the real run-in to a finale climb selects the punchy and those at the front (3 km → foot −0.5
  riders), the sim's doesn't; LATE.lk makes the power real there and ties. A selection by punch on that approach (who follows the
  accelerations into a finale climb) is the model question, on top of the heal above.
- **For TASK-90 (retune and gate TASK-83 to 89):** the knobs are OUT_FIGHT's f / d / shift (shift recalibrated with any change to the moves:
  the launch group's share out 30 s on, real 0.130 / 0.145 / 0.132), MOVE_SIZE's k / e (k 1.4 restores the moves per race-run), LATE (role
  rows, and lk's front / chase rows), the front pair's rate and power (MOVERS.roll.pair 0.1 per km, 1.05 × CP), the roll-offs (× 1.5),
  the moves' rate (0.09 per km), REGROUP_82's p within 5 s (0.6), then X5_WIN_SCALE refitted. TASK-89 adds no knob beyond LATE.lk. S1
  isn't worth another try yet: the real front's pairs are in one sim block 0.35 of the time on this branch as on TASK-88's (real 0.98),
  the condition S1 lost on (TASK-85, 86, 88).

Scratch (none in git): `t89/`.
- `py/pc1.py`, `pc2.py` (who sets the pace, surges), `sh2.py`, `sh3.py`, `sh4.py` (sheds: state, hazard, grade, the gap after),
  `fk1.py`, `fk2.py` (the finale on last-km races), `lpk.py` (LATE.lk's fit); TASK-88's `ts1.py`, `sc4.py`, `co1.py`, `pp.py`, `fin.py`,
  `w1w.py`, `yb.py`, `cb1.py` on today's runs. `lc/lc.ts` (adds kg, CdA). `cal.sh` (lc → sh2, sh3, pc2, sh4 → `q-*.txt`), `r1.sh`,
  `r2.sh`, `h1.sh`, `yr.sh`, `envs.pl` (LATE with lk from env), `lk1.json`, `lk2.json`, `shed-code.patch` (SHED as tried);
  `big/` (`A|B-` K, L; M1, `w` linked), `lc/out` (realA, realB with kg; hA, hB, fA, fB, K1, K1B, W2, W2B, V2), `sp/out` (gA, gB),
  `ys/out/y-f`, `cb/out/fA`, `fm/out/fA`, `y-lc1.txt`, `y-lc2.txt`, `search.log`.

## TASK-90: TASK-83 to 89 retuned and gated once (16 Nov): not landed

**Outcome.** The branch `task-89-finale` (ae5da58: TASK-83's LATE and front pairs via `task-86-retune`, TASK-87's OUT_FIGHT, TASK-88's
MOVE_SIZE, TASK-89's LATE.lk) was retuned on TASK-63's training folds (A and B, common random numbers, 100 + 70 runs, seed 1; none of the
2,785, the 307, courseBench or the third sample; a knob kept only where both folds agree) and gated once under TASK-62's rule against X5
at 251183c. Before the retune the branch was +0.0010 (A) / +0.0014 (B) against sim-w1-default (B's last-km races +0.0029 \*). **The one
knob that moves the folds is the move rate:** MOVE_SIZE's k 1.3 → 1.4 (−0.0000 / −0.0005; last-km races −0.0015 / −0.0013), which also
restores the moves per race-run to real (9.54 → 10.14, real 10.31) and the moves per chain-km by size (first half 0.26 / 0.40 / 0.48,
real 0.26 / 0.39 / 0.47); k 1.6 gains fold A (−0.0009) but ties B against k 1.4 (+0.0001) and overshoots real moves by 10–25 %: not
kept. OUT_FIGHT's last shift recalibrated with it (1.8 → 1.0: the launch group's share out 30 s on 0.130 / 0.145 / 0.133, real 0.130 /
0.145 / 0.132), and the front pair's rate 0.1 → 0.05 per km (−0.0002 \* / −0.0001 on top). Flat or worse on both folds: roll-offs × 2
(+0.0004 \* / +0.0000), MOVE_SIZE e 0.3 (+0.0001 / +0.0004), OUT_FIGHT d 20 (+0.0001 / +0.0003), REGROUP_82's p 0.8 (+0.0002 /
+0.0004); LATE's rows were not searched (fitted to real power on both folds; TASK-86's ±50 % on the chase row was flat). S1 stays out.
The retuned build against sim-w1-default on the folds: **+0.0008 / +0.0008** (from +0.0010 / +0.0014). The temperature was refitted
(1.15 / 1.17 / 1.13 → 1.13 / 1.17 / 1.14). **On the 2,785 held races: 0.11378 → 0.11451, +0.0007 [+0.0001, +0.0014] \* as shown;
+0.0007 [+0.0000, +0.0013] \* as counted.** No course type worse after Holm (flat +0.0013, p 0.034; hilly +0.0009, p 0.047); the start
checkpoint +0.0017 \*; last-km races +0.0011, the rest +0.0005. courseBench +0.0009, the 307 −0.0017, the third sample +0.0008 (all n.s.).
**Under the rule it did not land:** not merged, not deployed. The retuned build as gated is bb9cfe0 on `task-90-retune`; after it the
front pair's rate went back to 0.1 (a forecast knob, not a fit to real); MOVE_SIZE k 1.4 and OUT_FIGHT's recalibrated shift stay as
foundation calibrations (moves and shares to real), with TASK-83 to 89's fixes and the refitted temperature.

### The retune (training harness; Δ mean Brier as shown, against the branch head `h` = TASK-89's `L`; `t90/search.log`, `fs.sh`)

The head's bundle reproduces `t89/big/*-L` (6 of 6 fold A races, every checkpoint).

| variant | fold A | last km / rest | fold B | last km / rest |
|---|---|---|---|---|
| K14: MOVE_SIZE k 1.4 (1.3) | −0.0000 [−0.0012, +0.0011] | −0.0015 / +0.0007 (crits −0.0040 \*) | −0.0005 [−0.0017, +0.0006] | −0.0013 / −0.0001 (flat −0.0031 \*) |
| K16: k 1.6 | −0.0009 [−0.0022, +0.0004] | −0.0017 / −0.0004 (crits −0.0036 \*, mountain +0.0051 \*) | −0.0005 [−0.0019, +0.0009] | −0.0001 / −0.0007 |
| K16 against K14 | −0.0008 [−0.0021, +0.0005] | | +0.0001 [−0.0013, +0.0013] | |
| E03: MOVE_SIZE e 0.3 (0.5) | +0.0001 [−0.0005, +0.0006] | | +0.0004 [−0.0002, +0.0010] (rolling +0.0012 \*) | |
| RL20: roll-offs × 2.0 (× 1.5) | +0.0004 [+0.0001, +0.0006] \* | +0.0005 \* / +0.0003 | +0.0000 [−0.0003, +0.0003] | |
| OD20: OUT_FIGHT d 20 s (10) | +0.0001 [−0.0005, +0.0007] | | +0.0003 [−0.0003, +0.0009] (rolling +0.0012 \*) | |
| RG08: REGROUP_82 p 0.8 (0.6) | +0.0002 [−0.0003, +0.0006] | | +0.0004 [−0.0001, +0.0009] | |
| KS: K14 + OUT_FIGHT shift [6.0, 3.3, 1.0] | +0.0000 [−0.0011, +0.0011] | −0.0013 / +0.0007 | −0.0005 [−0.0017, +0.0006] | −0.0013 / −0.0000 |
| **KSP: KS + front pairs 0.05 per km (0.1)** | **−0.0002 [−0.0013, +0.0009]** | −0.0015 / +0.0005 | **−0.0006 [−0.0018, +0.0006]** | −0.0013 / −0.0001 |
| KSP against KS | −0.0002 [−0.0003, −0.0001] \* | | −0.0001 [−0.0002, +0.0000] | |
| KSP against sim-w1-default | +0.0008 [−0.0005, +0.0022] | −0.0005 / +0.0014 (crit last km −0.0078 \*) | +0.0008 [−0.0007, +0.0023] | +0.0016 / +0.0003 |

- **The move rate is the only lever,** and its intervals are the moves' draw (a different move count breaks the common random numbers).
  k 1.4 is where the sim's moves are real's (`fm` and `mv4.py`, fold A): moves per race-run 10.14 (real 10.31; k 1.3 9.54, k 1.6 ≈ 11.5);
  per chain-km of 3 / 4–8 / 9+ in the first half 0.26 / 0.40 / 0.48 (real 0.26 / 0.39 / 0.47), from halfway 0.30 / 0.43 / 0.60 (real
  0.26 / 0.38 / 0.45: the big groups' late moves are still too many). k 1.6 puts the front at the line nearer real (crits 3.29, the rest
  2.89; real 3.22 / 2.68) by moves standing in for sheds (TASK-88) and its gain is fold A's only.
- **OUT_FIGHT's shift** (fold A `fm`, 2 runs): with k 1.4 the last 10 %'s share out 30 s on was 0.148 at 1.8, 0.136 at 1.2, 0.130 at 0.8;
  1.0 gives 0.133 (real 0.132). The other two stay (0.130 / 0.145, real's).
- **The temperature** (TASK-56's form on TASK-48's 3,200 training races, 300 + 200 runs, `gbig/tr-g`, the gated bundle): k 1.13 / 1.17 /
  1.14 (1 from 75 %); training mean 0.11434 under 1.15 / 1.17 / 1.13, 0.11433 refitted, 0.11456 with none (5-fold CV −0.0002 against none).
- The gated bundle reproduces KSP's runs (6 of 6 fold A races, every checkpoint).

### The deciding gate: the 2,785 held races (300 + 200 runs; against X5 at 251183c, `t82/gbig/H`; `gate-held.txt`)

The base: TASK-82's gated run; sim-w1-default's bundle at 9a221ab re-ran 12 held races today and reproduced `H` exactly (every checkpoint).

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown (new temperature) | +0.0017 \* | +0.0006 | +0.0008 | +0.0006 | +0.0004 | +0.0004 | **+0.00073 [+0.0001, +0.0014] \*** (0.11378 → 0.11451) |
| as counted | +0.0015 \* | +0.0005 | +0.0007 | +0.0006 | +0.0004 | +0.0004 | +0.00067 [+0.0000, +0.0013] \* (0.11402 → 0.11469) |

| | n | as shown (one-sided p) | as counted |
|---|---|---|---|
| hilly | 803 | +0.0009 [−0.0002, +0.0020] (0.047) | +0.0009 (0.041) |
| rolling | 737 | +0.0007 (0.13) | +0.0006 (0.15) |
| flat | 690 | +0.0013 [−0.0001, +0.0028] (0.034) | +0.0013 (0.035) |
| crit | 473 | −0.0002 (0.57) | −0.0002 |
| mountain | 82 | −0.0008 (0.77) | −0.0009 |
| **Holm over the five types** | | **none worse** (flat's 0.034 against 0.01) | none |
| flat / uphill finish | 2,516 / 269 | +0.0007 / +0.0012 | +0.0006 / +0.0012 |
| hilly / flat, hilly / uphill | 596, 207 | +0.0008, +0.0013 | +0.0008, +0.0013 |
| rolling / flat, rolling / uphill | 694, 43 | +0.0006, +0.0015 | +0.0006, +0.0011 |
| crit / flat, crit / uphill | 463, 10 | −0.0002, +0.0022 | −0.0002, +0.0019 |
| mountain / flat, mountain / uphill | 73, 9 | −0.0007, −0.0014 | −0.0008, −0.0015 |

- **The last-km split** (936 races): +0.0011 [−0.0000, +0.0022] as shown (start +0.0031, 25 % +0.0011, 50 % +0.0024, then within
  ±0.0003); the rest +0.0005 [−0.0003, +0.0013] (start +0.0010, 75 % +0.0009, 1.5 km +0.0007). As counted +0.0011 / +0.0005.
- **The riders' order** (from the same runs):

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km |
|---|---|---|---|---|---|---|
| place Spearman | 0.533 → 0.528 \* | 0.603 → 0.595 \* | 0.683 → 0.681 | 0.777 → 0.777 | 0.828 → 0.828 | 0.841 → 0.842 |
| in the front group at the line (AUC) | 0.808 → 0.807 | 0.826 → 0.824 | 0.858 → 0.859 | 0.901 → 0.901 | 0.941 → 0.941 | 0.949 → 0.949 |
| the order within it (Spearman) | 0.158 → 0.150 | 0.257 → 0.254 | 0.298 → 0.296 | 0.384 → 0.392 | 0.410 → 0.420 | 0.407 → 0.414 |

  Last-km races lose place at the start and 25 % (−0.007 \*, −0.008 \*) and who is in front at 25 % (−0.004 \*); the rest lose place at
  25 % (−0.007 \*) and gain it at 1.5 km (+0.002 \*). The front at the line from the start: last-km races 2.46 → 2.39 (real 2.20), the
  rest 3.28 → 3.22 (real 2.79).
- **Block membership 1 km out** (realism, not a veto; ys49, 700 fold A races, 30 runs): 3.34 → 3.28 riders (real 3.21), per-rider Brier
  0.1979 → 0.1973 (crits 3.64, real 3.73, Brier 0.2194; the rest 3.20, real 3.10, 0.1924); the branch head 3.32 / 0.1985.
- **courseBench** (1,081 current-epoch races): +0.0009 [−0.0001, +0.0020] as shown, +0.0009 as counted; no type worse after Holm (hilly
  +0.0008, rolling +0.0017 (p 0.059), flat +0.0018 (p 0.060), **crit −0.0008** [−0.0037, +0.0021], mountain −0.0019); last-km races
  +0.0015 [−0.0001, +0.0031], the rest +0.0006.
- **The 307 bench:** −0.0017 [−0.0037, +0.0002] as shown, −0.0017 as counted; no type worse after Holm (hilly −0.0012, rolling −0.0038,
  flat +0.0005, crit −0.0029, mountain (9) +0.0016); uphill finishes −0.0051 \*; last-km races −0.0031, the rest −0.0010.
- **TASK-52's third sample** (1,200, the start; LR = 0): +0.0008 [−0.0011, +0.0026] as shown, +0.0006 as counted; rolling +0.0014, flat
  −0.0011, hilly +0.0015, crit +0.0026, mountain −0.0035.

### The yardsticks against real (fold A, fold B in brackets; `lc` 4 runs, ys49 30 runs, cb 4, fm 2, `sp` 4; riders shuffled; W′ real-style, `wr`)

| | real | sim-w1-default | head (ae5da58) | gated (bb9cfe0) |
|---|---|---|---|---|
| one rider at the line: crits / the rest | 0.43 / 0.49 (0.48 / 0.51) | 0.25 / 0.30 | 0.29 / 0.34 (0.27 / 0.35) | 0.31 / 0.33 (0.27 / 0.36) |
| one rider 1.5 km out: crits / the rest | 0.34 / 0.39 (0.41 / 0.39) | 0.26 / 0.29 | 0.32 / 0.34 (0.30 / 0.34) | 0.32 / 0.33 (0.29 / 0.34) |
| the front at the line (`lc`): crits / the rest | 3.22 / 2.68 (2.91 / 2.53) | 3.60 / 3.10 | 3.59 / 3.09 (3.64 / 3.03) | 3.44 / 3.04 (3.66 / 2.98) |
| the front at the line from the start (harness): last-km races / the rest | 2.43 / 2.67 (2.19 / 2.64) | 2.46 / 3.19 (2.49 / 3.20) | 2.45 / 3.21 (2.47 / 3.21) | 2.40 / 3.14 (2.42 / 3.14) |
| **the block 1 km out** (700 races) / per-rider Brier | **3.21** | 3.34 / 0.1979 | 3.32 / 0.1985 | **3.28 / 0.1973** |
| sheds off the back without a move per race-run; back 1 km on | 1.23; 0.35 | | 0.58; 0.11 | 0.54; 0.12 |
| lost riders back with their chain 1 km on: move / tail / off-front / climb; merges | 0.37 / 0.34 / 0.40 / 0.26; 6.03 | 0.19 / 0.12 / 0.34 / 0.15; 3.92 | 0.24 / 0.13 / 0.32 / 0.16; 4.18 | 0.23 / 0.14 / 0.33 / 0.16; 4.36 |
| comebacks 2–5 s, 1 km on, gap < 1 / 1–3 / 3+ min old (`cb`) | 0.43 / 0.43 / 0.41 | 0.31 / 0.48 / 0.58 | 0.34 / 0.45 / 0.55 | 0.33 / 0.43 / 0.56 |
| fresh flat splits caught 1 km on; older | 0.46; 0.27 | 0.28 | 0.34; 0.23 | 0.33; 0.23 |
| W′ in the run-in 5 … 1 km out: lone front / its chase | 0.34–0.39 / 0.44–0.50 | | 0.41–0.45 / 0.53–0.58 | 0.43–0.46 / 0.51–0.57 |
| W′ second half: lone front / front 2–5 / 6+; chasers < 5 s alone / 2–5; alone far back | 0.46 / 0.55 / 0.61; 0.45 / 0.47; 0.83 | | 0.46 / 0.49 / 0.59; 0.47 / 0.54; 0.77 | 0.45 / 0.49 / 0.59; 0.46 / 0.54; 0.78 |
| a late lone leader's lead, s per 250 m, 2 / 1 km out | +0.22 / +0.24 | −0.26 / −0.42 | +0.04 / −0.23 | −0.07 / −0.26 |
| moves per race-run (launch group 3+); share out 30 s on | 10.31; 0.130 / 0.145 / 0.132 | 10.73 | 9.54; 0.127 / 0.149 / 0.145 | 10.14; 0.131 / 0.145 / 0.133 |
| moves per chain-km, chains of 3 / 4–8 / 9+: first half; from halfway; run-in | 0.26 / 0.39 / 0.47; 0.26 / 0.38 / 0.45; 0.26 / 0.36 / 0.48 | | 0.25 / 0.36 / 0.45; 0.28 / 0.41 / 0.58; 0.28 / 0.41 / 0.56 | 0.26 / 0.40 / 0.48; 0.30 / 0.43 / 0.60; 0.30 / 0.43 / 0.60 |
| pairs together at the sprint point (`co1`); crits / the rest | 0.346; 0.420 / 0.331 | 0.299 | 0.300 | 0.288; 0.332 / 0.279 |
| the real front's pairs in one sim chain there; both in the sim front | 0.967; 0.922 | 0.362; 0.225 | 0.378; 0.262 | 0.364; 0.245 |
| … in one sim sprint block (`pp.py`); their order in it / across | 0.98 together | | 0.346 (0.346); 0.553 / 0.523 | 0.328 (0.328); 0.541 / 0.519 (0.558 / 0.526) |

- **Nearer real than the head:** the moves (per race-run and per chain-km in the first half), the shares out after a move, the front at
  the line and the block 1 km out (3.28 against 3.21; who is in it best of the line, 0.1973), the chase's W′ by a little.
- **Further from real:** pairs together at the sprint point (0.300 → 0.288) and the real front's pairs in one sim block (0.346 → 0.328):
  more moves split the groups real ones keep; the big groups' late moves stay too many (0.60 per chain-km of 9+ from halfway, real 0.45).
- **Unchanged:** sheds off the back (0.54 a race-run, real 1.23) and their heal (0.12 back, real 0.35), every kind of lost rider's
  comeback (0.14–0.33 against 0.26–0.40), fresh splits caught (0.33, real 0.46), the late lone leader reeled in from 1 km out.

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

W/kg on the three ascents; P(in the block 1 km out); expected place (rank). sim-w1-default = TASK-82's `inno-82.json`.

| Real | Side | real W/kg | sim-w1-default | gated |
|---|---|---|---|---|
| 1 | home | 5.11 / 5.09 / 7.70 | 4.46 / 4.15 / 5.12; 0.14; 7.07 (9) | 4.41 / 4.16 / 5.11; 0.14; 7.15 (9) |
| 2 | home | 5.07 / 5.27 / 7.02 | 4.45 / 4.35 / 5.17; 0.30; 6.06 (7) | 4.43 / 4.35 / 5.12; 0.24; 6.35 (8) |
| 3 | away | 5.52 / 5.43 / 7.34 | 4.71 / 4.65 / 5.87; 0.51; 4.27 (2) | 4.71 / 4.62 / 5.80; 0.47; 4.42 (3) |
| 4 | away | 5.15 / 5.04 / 6.92 | 4.31 / 4.19 / 4.68; 0.25; 4.56 (4) | 4.29 / 4.19 / 4.63; 0.28; 4.79 (4) |
| 5 | away | 5.35 / 5.09 / 6.08 | 4.54 / 4.52 / 5.34; 0.46; 4.78 (5) | 4.52 / 4.51 / 5.29; 0.46; 4.93 (5) |
| 6 | home | 5.02 / 4.84 / 5.80 | 4.17 / 3.91 / 4.27; 0.18; 7.22 (10) | 4.14 / 3.84 / 4.26; 0.13; 7.23 (10) |
| 7 | home | 4.85 / 4.70 / 5.07 | 4.15 / 4.03 / 4.40; 0.29; 6.06 (6) | 4.15 / 3.97 / 4.39; 0.25; 5.49 (6) |
| 8 | away | 4.99 / 5.02 / 4.66 | 4.56 / 4.44 / 5.24; 0.33; 4.51 (3) | 4.55 / 4.41 / 5.17; 0.29; 4.39 (2) |
| 9 | home | 4.93 / 5.32 / 5.13 | 4.40 / 4.32 / 5.27; 0.31; 6.22 (8) | 4.38 / 4.29 / 5.26; 0.26; 6.23 (7) |
| 10 | away | 4.67 / 3.93 / 3.36 | 4.42 / 4.34 / 4.64; 0.53; 4.26 (1) | 4.41 / 4.37 / 4.56; 0.47; 4.02 (1) |

- The block at lap 1's foot / top / lap 2's foot / top / 1 km out (real 10 / 10 / 8 / – / 8): sim-w1-default 8.04 / 6.33 / 4.82 / 3.69 /
  3.26; gated 8.41 / 6.50 / 4.93 / 3.75 / 2.98. Home win 9.0 % → 10.2 % (home won, 30:25). The race's own intensity stays the blind spot.

### What it means, and next

- **Retuned, TASK-83 to 89 lose the 2,785 by +0.0007 \*,** mostly at the start checkpoint (+0.0017 \*) and on flat and hilly courses; the
  training folds had said +0.0008 / +0.0008, so the folds were right. The 307 bench goes the other way (−0.0017, n.s.), courseBench and the
  third sample with the 2,785 (+0.0009, +0.0008). Unlike TASK-86 the loss is not confined to last-km races (+0.0011 there, +0.0005 on the
  rest): it is the start's forecast, where the riders' order also drops (place −0.005 \*, 25 % −0.007 \*).
- **What the foundations bought:** a move's split, the run-in's power and the moves by group size are real's, the block 1 km out is
  nearer real and better forecast per rider. **What they did not:** the selection still breaks groups real ones keep and doesn't heal
  them. Real chains shed riders off the back by a shared surge and a third come back within a km (the gap holds at 3–4 s); in the sim a
  rider just off the back drifts away at their own pace, so every split lasts (lost riders back a half to a third as often as real, chains
  merging 4.4 times a race against 6.0). With splits that last, a draw that is right in count and shape (TASK-87, 88) orders the wrong
  riders apart from the start, which the start checkpoint pays for.
- **Kept on `task-90-retune` (not merged),** under fix-foundations-first: LATE and LATE.lk, the front pair's split (back at 0.1 per km),
  OUT_FIGHT with the recalibrated shift, MOVE_SIZE at k 1.4 (moves to real), the refitted temperature (fitted with pairs at 0.05). The
  gated build is bb9cfe0. Removed: the pair rate's 0.05 (a forecast knob, not a fit to real).
- **Next, a better plan:**
  1. **The heal of a rider just off the back** (TASK-89's first item): a rider within a few seconds of a group rides in its reach — the
     draft and pace near a group, the gap random-walking around a slow drift as real ones do (TASK-84's gap reading, `sh4.py`), so that
     a third of the shed and lost come back within a km. Its yardsticks: back 1 km on by kind (`sc4`: 0.26–0.40), gaps behind the kept
     at q+4 (median 4.1 s), merges (6.0 a race), pairs together at the sprint point (0.346). Measure on both folds, CRN.
  2. **Then sheds by the pace on it** (TASK-89's SHED, removed because sheds didn't heal) and the big groups' late moves (still 0.60 per
     chain-km of 9+ from halfway against 0.45), which the sheds should replace.
  3. **A selection by punch on the approach to a finale climb** (TASK-89: real fronts lose half a rider between 3 km out and the climb's
     foot, the punchy and those at the head staying; the sim's barely).
  4. Then retune and gate once more against X5 at 251183c, with S1 when the real front's pairs share a sim block (now 0.33).

Scratch (none in git): `t90/`.
- `v.sh` (variants as W2OPTS), `c1.sh`–`c3.sh` (the retune), `brun.sh`, `fs.sh` → `py/s80.py`; `big/` (`A|B-` K14, K16, E03, RL20, OD20,
  RG08, KS, KSP; `h` = `t89`'s L, `w` linked), `search.log`.
- `trf.sh`, `gate.sh`, `runbig.sh`, `yard-g.mjs` (bb9cfe0), `yard-base.mjs` (9a221ab), `gbig/` (`tr-g`, `H`, `b307`, `c3`, `rep-base`),
  `gate-held.txt`, `gate-cb.txt`, `gate-307.txt`, `gate-c3.txt` (`py/g73.py`, `py/c3s.py`, `py/fitcal.py`, `py/tq.py` against `t82/gbig`).
- `yr.sh` (lc, ys49, sp, cb, fm → `gA`, `gB`, `y-g`, `tA`, `tB`); `fm/out` (K14A, S08A, S12A: the shift's calibration), `lc/out` (K14,
  K16), `inno/` (`inno-90.json`).
## TASK-93: TASK-91 and 92 retuned and gated once (20 Nov): landed

**Outcome.** TASK-91 (the finish line where Zwift's finish times agree, 05a151c) and TASK-92 (each ladder rider's clock 0.55 of the
way onto the race's one clock, bcc104d) change how real races are parsed, so everything read from them was rebuilt on the training
folds (TASK-63's A and B, common random numbers; none of the 2,785, the 307, courseBench or the third sample) and the result gated
once under TASK-62's rule against X5 at 251183c. **The real yardsticks X5 was tuned to don't move** (the front at the line 3.22 / 2.68
→ 3.25 / 2.69, the block 1 km out 3.21 → 3.20, comebacks 0.43 / 0.43 / 0.41 → 0.42 / 0.42 / 0.42, the scouted attacks and follows per
km the same), so no racing knob was moved. **What does move is the draft:** with the riders in their real places in a group, the
sim's draft table (TASK-64) reads 0.01–0.02 more air for the front and 0.01–0.035 less for the wheels (both folds within 0.01), and
the replay's draft (`DRAFT_NET`) ×1.06 (old era) / ×1.14 (current) zeroes the draft test again (it was −1.0 m in 30 s in the current
era). Both refitted; the sim's refit ties on the folds (−0.0000 / +0.0002) and brings the yardsticks a little nearer real. The
temperature was refitted (1.15 / 1.19 / 1.15 → 1.21 / 1.17 / 1.08). **One truth for both sides:** the gate's old truth
(outcome-races.csv, else each run's own line points) is read from the streams' line crossings, and agrees with the ladder's own result
(the riders' points in each replay) in only 92.5 % of the 2,785 (the new parser's line 94.1 %, Zwift's finish times 99.4 %); it was
fixed before any gate run to the ladder's points, the riders' order by Zwift's finish times. **On the 2,785: 0.11768 → 0.11642,
−0.0013 [−0.0022, −0.0004] \* as shown, −0.0012 [−0.0021, −0.0003] \* as counted; no course type worse after Holm** (crits −0.0032 \*);
the riders' order better from 25 % on (place +0.005 to +0.009 \*). courseBench −0.0009, the 307 +0.0016, the third sample +0.0000 (all
n.s.). **Landed** under the rule: merged into sim-w1-default and deployed. TASK-92's clocks flipped three of FoudreComte's hand-labelled
readings (7575529's attack at 1:46 and 6413038's follow at 1:48 → group, 925935's chase at 6:38 → attack); the user dropped those
labels (`test/labels/foudre.json`, local) rather than change the shift. **The caveat** (decomposition below): the whole gain is the
corrected clocks in the checkpoints' start states, which use each rider's finish time; the sim's own changes tie, and the moved line
costs uphill finishes a little.

### What the parser changes, and what was rebuilt (`t93/`)

- **The truth** (`tr/truth.ts`, `tr/pts.ts`, all 9,066 races of the benches and folds): the winner by the old parser's line times
  differs from the ladder's points in 210 of the 2,785 (the new parser's 164, Zwift's finish times 16, Zwift's positions 17).
  outcome-races.csv (539 of them) is the Ladder HUD's arrival at the stated length on the raw streams: 481 agree. The training folds
  and the third sample alike (fold A: old line 1,299 / new 1,327 / Zwift times 1,393 of 1,400).
- **The course:** the line moves before the stated length in 1,724 of 9,066 races (1,540 by ≥ 20 m), on the folds 275 / 252 of 1,400
  by 88 m on average; the sim races to the moved line (`lineupOfRace` reads the cut course).
- **The checkpoints' start states** (fold A / B, the candidate against X5's runs): the checkpoint's second moves in a third of races
  (mostly earlier: −0.3 s at 25 %, −1.5 s at 1.5 km out, as the marks scale with the shorter course); the groups at the checkpoint
  differ in 4–7 % of them (2.65 → 2.65 groups at 50 %, 4.21 → 4.20 at 1.5 km out); the leader's share the same.
- **The digests** (`dig/`, all 14,798 crawled races rebuilt; compared on the 4,345 training races): attacks per km 0.0698 → 0.0699,
  follows 0.0795 → 0.0804, follow rate 0.257 → 0.257, attack length 47.9 → 47.3 s; closes −7 %, holds −5 %, the sprint 16 m nearer the
  line (the line), sheltered 57.1 → 60.4 % (tighter groups). Nothing in X5 is fitted to them (TYPICAL is hand-set; the gate races with
  typical behaviour), so nothing to refit.
- **The real yardsticks** (fold A; old → new parser): one rider at the line, crits / the rest 0.43 / 0.49 → 0.42 / 0.48; the front at
  the line 3.22 / 2.68 → 3.25 / 2.69 (fold B 2.91 / 2.53 → 2.87 / 2.53); the block 1 km out 3.21 → 3.20 (crits 3.73 → 3.66);
  comebacks 2–5 s, 1 km on, gap < 1 / 1–3 / 3+ min old 0.43 / 0.43 / 0.41 → 0.42 / 0.42 / 0.42, with 2–5 s gaps 5.56 → 5.24 a race
  (flat −12 %: some were clock errors); a move's share out 30 s on 0.138 / 0.155 / 0.152 → 0.136 / 0.150 / 0.156, its holders at 1.013
  → 1.009 × CP.
- **The draft, the replay's** (`dr/draft.ts`: test/plan-replay.test.ts's ride over 400 training races, 200 per fold; m in 30 s in the
  draft against riders alone, mean (mean |·|)): old parser, current era −0.11 (2.35), old era +0.06 (2.20); new parser −0.99 (2.16) /
  −0.44 (2.19). The scale that zeroes it, fold A / B: current 1.14 / 1.14, old era 1.05 / 1.07 (old parser 1.04 / 0.99, 1.00 / 0.99).
  Refitted ×1.06 / ×1.14 (the transition week, 5 races, ×1.1): mean |·| about 1.97 (current) and 2.1 (old era). It is the replay page's
  physics (corrections, gear), not the sim's. The fixtures' six races: mean |offset| 1.4 m before and after (replay1 +1.7 → +2.8 m,
  replay-old-5055252 −3.6 → −3.1); their limits say so.
- **The draft, the sim's** (`fm/real.ts` + TASK-64's `fit.py` on folds A and B, old → new parser): the front's air in groups of 2 / 3 /
  4–5 / 6–8 / 9+ 0.967 / 0.950 / 0.934 / 0.918 / 0.911 → 0.975 / 0.959 / 0.947 / 0.934 / 0.931 (B alike); the wheels against the front
  0.006–0.035 less (most for the 6th+ wheels and the hardest pace); a move's followers 0.915 / 0.853 / 0.795 → 0.893 / 0.834 / 0.768 of
  the attacker's air. Clock errors put riders in the wrong places in their group, which blurred front and wheels. Each table value
  moved by the mean of the two folds' shifts (FRONT_AIR 0.978 / 0.956 / 0.948 / 0.936 / 0.938); a group's mean air within 0.01.

### The retune (training harness, 100 + 70 runs, seed 1, common random numbers; Δ mean Brier as shown, the ladder's points; `py/s93.py`)

| | fold A | fold B |
|---|---|---|
| X5's runs reproduced by its bundle (`chkx`, 6 races, every checkpoint) | exact | |
| c: the new parser on X5 (05a151c + bcc104d), against X5 | −0.0012 [−0.0026, +0.0003] (rest −0.0021 \*) | −0.0008 [−0.0021, +0.0004] |
| … the same, against the old truth (outcome-races.csv, else the old line) | +0.0004 [−0.0010, +0.0017] | +0.0007 [−0.0006, +0.0019] |
| cd: c + the sim's draft refitted, against c | −0.0000 [−0.0006, +0.0006] | +0.0002 [−0.0004, +0.0008] |
| cd against X5 | −0.0012 [−0.0026, +0.0003] | −0.0006 [−0.0020, +0.0007] |

- **No racing knob was searched:** the real yardsticks X5's knobs were fitted to (TASK-82's moves 0.09 per km, roll-offs × 1.5, the
  ride-up p 0.6 against the block 1 km out and the front at the line; REGROUP's comebacks; CP and W′ × 1.065 against move holders) moved
  less than their noise. The sim against them (fold A, `lc` 4 runs, ys49 30 runs, `fm` 2): the front at the line, crits / the rest, X5
  3.60 / 3.10, c 3.63 / 3.10, cd 3.54 / 3.07 (real 3.25 / 2.69); the block 1 km out 3.34 / 3.36 / 3.36 (real 3.20), its per-rider
  Brier on one truth (the new parser's block) 0.1968 / – / 0.1966; a move's share out 30 s on X5 0.138 / 0.165 / 0.129, cd 0.136 /
  0.158 / 0.144 (real 0.136 / 0.150 / 0.156); holders 0.981 → 0.978 × CP (real 1.009).
- **The sim's draft refit is kept** under fix-foundations-first: it is the following model read right, it ties on both folds, and
  moves the front at the line and the move's split a little nearer real.
- **The temperature** (TASK-56's form, TASK-48's 3,200 training races, 300 + 200 runs, `gbig/tr-cd`, the ladder's points): k 1.21 /
  1.17 / 1.08 (1 from 75 %); training mean 0.11781 under 1.15 / 1.19 / 1.15, 0.11778 refitted, 0.11805 with none (5-fold CV −0.0002
  against none). X5's own training run on the ladder's points fits 1.20 / 1.14 / 1.07: the shift is the truth's, not the build's.
- The gated bundle (1ec8fc7) reproduces cd's runs as counted (6 of 6 fold A races, every checkpoint).

### The deciding gate: the 2,785 held races (300 + 200 runs; against X5 at 251183c, `t82/gbig/H`; `gate-held.txt`)

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km | **mean** |
|---|---|---|---|---|---|---|---|
| as shown (new temperature) | −0.0005 | −0.0019 \* | −0.0016 \* | −0.0011 | −0.0009 | −0.0015 \* | **−0.00126 [−0.0022, −0.0004] \*** (0.11768 → 0.11642) |
| as counted | −0.0004 | −0.0018 \* | −0.0015 \* | −0.0011 | −0.0009 | −0.0015 \* | −0.00121 [−0.0021, −0.0003] \* (0.11781 → 0.11660) |

| | n | as shown (one-sided p, worse) | as counted |
|---|---|---|---|
| hilly | 803 | −0.0005 [−0.0019, +0.0009] (0.76) | −0.0005 |
| rolling | 737 | −0.0012 [−0.0028, +0.0003] (0.93) | −0.0013 |
| flat | 690 | −0.0008 [−0.0030, +0.0013] (0.78) | −0.0007 |
| crit | 473 | −0.0032 [−0.0062, −0.0003] \* (0.98) | −0.0030 \* |
| mountain | 82 | −0.0011 (0.92) | −0.0011 |
| **Holm over the five types** | | **none worse** | none |
| flat / uphill finish | 2,516 / 269 | −0.0016 \* / +0.0022 [−0.0004, +0.0048] | −0.0016 \* / +0.0020 |
| hilly / flat, hilly / uphill | 596, 207 | −0.0015, +0.0023 | −0.0015, +0.0022 |
| rolling / flat, rolling / uphill | 694, 43 | −0.0014, +0.0019 | −0.0014, +0.0014 |
| crit / flat, crit / uphill | 463, 10 | −0.0033 \*, +0.0016 | −0.0031 \*, +0.0011 |
| mountain / flat, mountain / uphill | 73, 9 | −0.0016 \*, +0.0029 \* | −0.0016 \*, +0.0027 \* |

- **The last-km split** (936 races): −0.0002 [−0.0018, +0.0014] as shown (start +0.0007, 25 % −0.0019, then within ±0.0005); the
  rest −0.0018 [−0.0029, −0.0006] \* (every checkpoint −0.0011 to −0.0027). As counted −0.0002 / −0.0017 \*.
- **The riders' order** (from the same runs, places by Zwift's finish times):

| | start | 25 % | 50 % | 75 % | 90 % | 1.5 km |
|---|---|---|---|---|---|---|
| place Spearman | 0.553 → 0.554 | 0.588 → 0.594 \* | 0.662 → 0.671 \* | 0.751 → 0.757 \* | 0.801 → 0.809 \* | 0.816 → 0.821 \* |
| in the front group at the line (AUC) | 0.809 → 0.809 | 0.818 → 0.821 | 0.848 → 0.853 \* | 0.892 → 0.894 \* | 0.931 → 0.934 \* | 0.940 → 0.942 |
| the order within it (Spearman) | 0.230 → 0.238 | 0.211 → 0.210 | 0.219 → 0.230 | 0.264 → 0.255 | 0.292 → 0.294 | 0.292 → 0.296 |

  Last-km races and the rest alike (place +0.004 to +0.010, \* from 25 % on but 75 % for last-km races). The front at the line from
  the start: last-km races 2.46 → 2.47 (real 2.20), the rest 3.28 → 3.30 (real 2.82).
- **The other truths** (`gate-held-truths.txt`; reported, not deciding): Zwift's finish times −0.0012 [−0.0021, −0.0003] \*; the old
  truth (outcome-races.csv, else the old parser's line, for both sides) **+0.0010 [+0.0001, +0.0019] \*** (90 % +0.0025 \*, 1.5 km
  +0.0020 \*; flat +0.0024, p 0.019, not worse after Holm; uphill finishes +0.0027 \*); each run's own truth, as gates were scored
  before, +0.0007 [−0.0014, +0.0027].
- **Where it comes from** (diagnostic held runs after the gate, not a second gate; `gate-decomp.txt`; ladder's points, then the old
  truth): the sim's changes alone (the draft and the temperature on the old parser, `H-po`) −0.0000 [−0.0003, +0.0002] / +0.0001;
  with TASK-91's line too (`H-p91`) +0.0001 [−0.0002, +0.0004] / +0.0003 \* (uphill finishes +0.0013 \* / +0.0016 \*); **TASK-92's
  clocks on top: −0.0014 [−0.0023, −0.0005] \*** (25 % −0.0024 \*, 50 % −0.0018 \*, 1.5 km −0.0015 \*) / +0.0007 (90 % +0.0018 \*,
  1.5 km +0.0017 \*). The start checkpoint is untouched by the clocks.
- **courseBench** (1,081 current-epoch races): −0.0009 [−0.0024, +0.0006] as shown, −0.0008 as counted; no type worse after Holm
  (hilly −0.0007, rolling −0.0013, flat +0.0001, **crit −0.0023**, mountain −0.0006); uphill finishes +0.0032 [−0.0003, +0.0070];
  last-km races +0.0007, the rest −0.0017. On the old truth +0.0010 (uphill finishes +0.0036 \*).
- **The 307 bench:** +0.0016 [−0.0010, +0.0044] as shown, +0.0016 as counted; no type worse after Holm (hilly −0.0027, rolling
  +0.0030, flat +0.0023, crit +0.0048 (p 0.067), mountain (9) +0.0039); uphill finishes −0.0018. On the old truth +0.0012, crits
  +0.0089 \* (worse after Holm there).
- **TASK-52's third sample** (1,200, the start; LR = 0): +0.0000 [−0.0013, +0.0014] as shown, −0.0000 as counted (old truth −0.0002).

### Innsbruckring, 4 Nov (Pampilho v SRT Gold Diggers; the sim alone, 400 runs)

The line doesn't move there (the marks the same). W/kg on the three ascents within 0.04 of X5's for every rider; P(in the block 1 km
out) within 0.04; expected places within 0.13, the ranks the same. The block at lap 1's foot / top / lap 2's foot / top / 1 km out
(real 10 / 10 / 8 / – / 8): X5 8.04 / 6.33 / 4.82 / 3.69 / 3.26, gated 7.99 / 6.33 / 4.93 / 3.77 / 3.25. Home win 9.0 % → 7.0 % (home
won, 30:25). `inno/inno-93.json`.

### What it means, and next

- **The parser is right on the data:** its line times agree with the ladder's own result in 94.1 % of the held races (92.5 % before),
  its groups are tighter and the draft read through them is consistent between two independent readings (the replay's ride test and
  the sim's air by place). The replay page shows real races more correctly; it lands either way.
- **The gate's own truth was wrong in 7.5 % of the held races:** it is now the ladder's points (Zwift's finish order), for every gate
  from here (TASK-97). X5 at 251183c on it: 0.11768 (as shown), 0.11781 (as counted); the gated build 0.11642 / 0.11660.
- **The caveat:** the whole held gain is the clock correction in the checkpoints' start states (−0.0014 \*), and that correction is
  0.55 of each rider's disagreement with their own finish time: information from the finish. It works from 25 % on, where 10 m
  can't decide a sprint, which says the gain is mostly the groups as they really were (fewer false splits, riders in their group),
  not the finish leaking in; but how much of it the HUD gets live depends on whether the live feed has the replays' clock errors.
  Without the clocks the build ties X5 (+0.0001). The old truth, which shares the old clocks with X5's start states, turns the 90 %
  and 1.5 km checkpoints the other way: the late checkpoints are the ones where either truth's clock decides.
- **Uphill finishes** are the one cell worse on every truth (+0.0022 here, +0.0013 \* from the moved line alone): next, check TASK-91's
  line on uphill finishes (riders easing at the line on a climb may look like the line further back) before TASK-94.
- TASK-94 to 96 build on this build; TASK-97 gates against it on the ladder's points.

Scratch (none in git): `t93/`.
- `tr/` (`truth.ts`, `pts.ts`: the truths per parser), `dig/` (the digests both ways, `cmp.py`), `dr/` (the replay's draft test),
  `fm/` (`real.ts`, `sim.ts` both ways, `fit-*.txt`: the sim's draft), `lc/`, `ys/`, `cb/` (the real yardsticks both ways and the sim's),
  `s1.sh`–`s4.sh`, `brun.sh`, `big/` (`A|B-` c, cd; X5 = `t83/big/*-hx`), `py/s93.py`, `search.log`: the retune.
- `trf.sh`, `gate.sh`, `dec.sh`, `runbig.sh`, `yard-g.mjs` (1ec8fc7), `yard-x.mjs` (X5), `yard-po.mjs`, `yard-p91.mjs` (the
  decomposition), `gbig/` (`tr-cd`, `H`, `b307`, `c3`, `H-po`, `H-p91`), `gate-held.txt`, `gate-held-truths.txt`, `gate-other.txt`,
  `gate-decomp.txt` (`py/g93.py`, `py/c3s93.py`, `py/fitcal.py`, `py/lib.py`, `py/tq93.py` against `t82/gbig`). `inno/`: Innsbruckring.

## TASK-93's flagged cell: the finish line on uphill finishes, checked (20 Nov): the line holds, no change

TASK-93 found uphill finishes the one cell worse (+0.0013 \* on the 2,785 from TASK-91's moved line alone) and asked whether riders easing
at the line on a climb make the line look further back. Checked on the crawled races outside every held set (1,136 uphill finishes,
1,493 flat ones sampled; `t97/step0/`), against two signals the line search doesn't use: where each finisher stops pedalling (power
under 0.3 of their last 30 s for 5 s, from 500 m out) and the gaps between consecutive finishers by Zwift's finish times.

| | uphill finishes | flat finishes |
|---|---|---|
| line moved ≥ 20 m | 498 (44 %) | 409 (27 %) |
| riders stop within 30 m of the moved line: moved 20–100 / 100–200 / 200–400 m | 0.95 / 0.88 / 0.89 | 0.84 / 0.75 / 0.67 |
| … when all roll past the stated line (TASK-91's new case) | 0.91 (at the stated line 0.19) | 0.75 (0.18) |
| where they stop against the moved line, q25 / median / q75 | +1 / +9 / +16 m | −0 / +12 / +24 m |
| consecutive finishers' gaps against Zwift's (median of mean \|error\|): moved line / stated line | 0.66 / 1.88 s | 0.67 / 1.44 s |

- Per route (stated length within 30 m): the moved line varies race to race by 25–65 m (sd), and where the riders stop varies with
  it (the difference's sd 4–30 m): it is the replay's course distance that differs between races, and the line follows the riders.
  Hell of the North: the line 23 m before the profile's top, riders stopping 8 m after it; Downtown Eruption the top 29 m before it.
- **The line is as right on uphill finishes as on flat ones, by both signals better.** The cell's loss is the sim on the corrected
  course (the finale climb cut at the real line), which TASK-96 addresses, not the parser. No change to `replay.ts`.

## TASK-94: riders just off the back hang on and get back on (20 Nov): gated in TASK-97, not landed, removed

**Outcome.** Built on `task-90-retune`'s foundations (TASK-83's LATE and front pairs, TASK-87's OUT_FIGHT, TASK-88's MOVE_SIZE at k 1.4,
TASK-89's LATE.lk) rebased onto TASK-93's 257b535 (`h`; against X5 on the training folds +0.0000 / +0.0004, the ladder's points). Read on
TASK-63's training folds with TASK-91/92's parser (`lc` 250 m marks; real `t93/lc/out/realA|B`, the sim 4 runs a race):
**real riders just off the back hold their gap and a third get back on, whatever W′ they have; the sim's sheds drift off.** Built: a
group of 1–3 within 6 s of the last rider of the group ahead (off the listed climbs, not riding up, no move under way ahead) rides at
that group's speed × (1 + 0.03 · y), y its head's slow power variation (`HANG_94`, racing.ts paceOf): the gap random-walks and closes
when it walks to nothing; who can't pay it drops back. Sheds back 1 km on 0.11 → 0.22 (real 0.32 / 0.28), merges 4.3 → 5.0 (real 5.4);
the training forecast ties (−0.0002 / −0.0002 first build, +0.0001 / +0.0000 with the move exception). A foundation step: not gated
alone (TASK-97).

### Riders just off the back, real against the sim (fold A; `hang.py`, `sh2.py`, `sh4.py`, `sc4.py`, `shk.py`)

| | real A | h (head) | hang (H4) |
|---|---|---|---|
| chains of 1 rider 2–3 / 3–5 / 5–8 s behind: in the chain ahead 1 km on | 0.45 / 0.28 / 0.15 | 0.49 / 0.24 / 0.08 | 0.49 / 0.27 / 0.09 |
| … their gap 250 m on, median change (sd) at 3–5 s | +0.0 (2.1) | +0.0 (1.0) | +0.0 (1.0) |
| … P/CP behind / the chain ahead | 0.85 / 0.81 | 0.83 / 0.81 | 0.82 / 0.78 |
| … in the chain ahead 1 km on by W′ < 0.2 / 0.2–0.5 / 0.5+ (2–5 s) | 0.38 / 0.38 / 0.36 | 0.37 / 0.36 / 0.34 | |
| sheds off the back without a move per race-run; back 1 km on | 1.12; 0.32 (B 1.19; 0.28) | 0.54; 0.11 | 0.73; 0.22 |
| … their gap behind the kept q … q+4 (median) | 2.8 3.7 4.2 4.4 4.8 | 2.7 3.6 4.5 5.2 6.0 | 3.1 4.0 4.5 4.8 4.9 |
| … P/CP the 250 m before: shed / kept / chain; the kept at q | 0.97 / 1.07 / 1.04; 0.97 | 0.85 / 0.94 / 0.91; 0.93 | 0.83 / 0.92 / 0.88; 0.84 |
| lost riders back 1 km on: move / tail / off-front / climb; merges | 0.35 / 0.32 / 0.41 / 0.24; 5.43 | 0.24 / 0.13 / 0.34 / 0.16; 4.31 | 0.30 / 0.23 / 0.37 / 0.12; 4.97 |

- Riders already a few seconds back come back about as often in the sim as real ones (0.35 within 1 km at 2–5 s against 0.37) and W′
  hardly matters in either; **what differs is the shed:** the sim's sheds were no drop at all (`shk.py`: every one an engine group
  already apart, with no engine drop in the 250 m before) drifting out 1 s per 250 m, where real ones are let go in a surge (the kept
  at 1.07 × CP) and hang at 3.5–4.8 s while the chain eases (0.97). The hang holds them (4.9 s at q+4); a real heal needs the surge
  (TASK-95).
- First built for every group in reach, the hang let a move's outs hang on its wheel (the share out 30 s on 0.17 → 0.11, real 0.15):
  not behind a move under way (as the regroup's letMovesGo), the outs fall back as OUT_FIGHT was calibrated to (0.16).
- The climbs' losses rise (3.9 → 4.5 a race-run, real 3.4): hangers spend W′ (0.46 against the chain's 0.54) and more riders reach the
  climbs together.

## TASK-95: riders shed off the back by the group's pace (20 Nov): gated in TASK-97, not landed, removed

**Outcome.** TASK-89's SHED, rebuilt on TASK-94's hang: in a group of 3+ off the listed climbs (5 % in to 1 km out, 250 m clear of
them, no move under way) the pace surges with its head's slow variation (× (1 + 0.065 · y)) and each rider holds the wheel only up to
their share of the smooth pace × (1 + 0.22 + 0.3 × W′ left): who can't or won't match a surge lets it go, then hangs and comes back as
the chain eases. With it a group within 5 s rides up again with chance 0.6 (REGROUP_95; TASK-89's W2) and big groups' late moves are
replaced (MOVE_SIZE's exponent 0.75 from halfway). Calibrated on fold A's `lc` (6 variants), checked on B: sheds without a move 1.22 /
1.20 a race-run (real 1.12 / 1.19), 0.27 / 0.26 back 1 km on (real 0.32 / 0.28), their gap 3.0 → 4.9 s (real 2.8 → 4.8 / 5.1),
merges 5.2 (real 5.4); chains of 9+ from halfway 0.60 → 0.49 moves per chain-km (real 0.47), 4–8 0.44 → 0.39 (0.40). The training
forecast against TASK-94: +0.0004 / −0.0000 (n.s.). Not right yet: the sheds come from chains riding 0.91 × CP (real 1.04: the sim's
pace table sits lower than real chains that shed) and the front block 1 km out grows (TASK-97).

| variant (fold A, on hang) | shed w/o a move; back | gap q+4 | merges | lost tail back | moves 9+ from halfway |
|---|---|---|---|---|---|
| real | 1.12; 0.32 | 4.8 | 5.43 | 0.32 | 0.47 |
| S1 amp 0.08, h0 0.2 | 1.39; 0.27 | 4.7 | 5.01 | 0.28 | 0.61 |
| S2 amp 0.12, h0 0.15 | 2.32; 0.30 | 4.3 | 5.92 | 0.30 | |
| S3 amp 0.08, h0 0.1 | 2.14; 0.28 | 4.5 | 5.66 | 0.29 | |
| S4 S1 + late e 0.75 | 1.39; 0.27 | 4.8 | 4.90 | 0.28 | 0.47 |
| S5 S1 without REGROUP_95 | 1.74; 0.21 | 5.0 | 5.55 | 0.22 | |
| S6 amp 0.05, h0 0.25 | 1.08; 0.27 | 4.8 | 4.76 | 0.28 | 0.63 |
| **B0 amp 0.065, h0 0.22, late e 0.75** | **1.22; 0.27** (B 1.20; 0.26) | 4.9 | **5.21** (B 5.23) | 0.27 | **0.49** |

## TASK-96: the selection by punch on the approach to a finale climb (20 Nov): gated in TASK-97, not landed, removed

**Outcome.** On fold A's races whose last listed climb tops out inside the last km (357 races; `fk1.py`, `fk2.py`) real fronts go from
3.99 riders 3 km out to 3.44 at the climb's foot (the sprint point), 0.80 of them kept, by CP/kg (+0.29 per sd) and punch (60 s best ÷
CP, +0.18) and their place (−0.32); the sim's (B0) 3.88 → 3.77, 0.87 kept, punch +0.07. Built (`APPROACH_96`, racing.ts shedZone): from
2 km before the foot, the front group of 2+ surges × (1 + 0.08 · y) and each rider holds the wheel up to their share of its smooth pace
× (1 + 0.3 × W′ left + 3 × (their ln(1-min best ÷ CP) less the group's)). P2: 3.78 → 3.45, 0.80 kept, punch +0.21 (CP/kg +0.24,
place −0.38); at the line 2.89 (real 2.55), one at the line 0.36 (real 0.51). Forecast against B0: **+0.0001 / −0.0005 \*** (fold B's
last-km races −0.0014 \*).

| variant (fold A) | front 3 km / 2 km / foot / line | kept at the foot | punch per sd |
|---|---|---|---|
| real | 3.99 / 3.71 / 3.44 / 2.55 | 0.797 | +0.18 |
| B0 (no approach) | 3.88 / 3.80 / 3.77 / 2.97 | 0.867 | +0.07 |
| P1 h0 0.1, hp 1.5 | 3.83 / 3.69 / 3.61 / 2.90 | 0.834 | +0.13 |
| **P2 h0 0, hp 3** | 3.78 / 3.59 / 3.45 / 2.89 | **0.799** | **+0.21** |
| P3 2.5 km, amp 0.1, h0 0.05 | 3.74 / 3.59 / 3.47 / 2.90 | 0.809 | +0.14 |
| P4 amp 0.12, h0 0.1 | 3.82 / 3.63 / 3.49 / 2.92 | 0.803 | +0.20 |

## TASK-97: TASK-94 to 96 retuned and gated once (21 Nov): not landed, removed

**State.** Retuned on TASK-63's training folds (A and B, common random numbers, 100 + 70 runs, seed 1, the ladder's points; none of the
2,785, the 307, courseBench or the third sample) and the temperature refitted on TASK-48's 3,200 training races, then gated once
against X5 at 257b535 on the ladder's points (21 Nov, on power and awake; 2,785 + 307 + 1,200 races and Innsbruckring in 46 min).
**Not landed:** +0.0009 [−0.0001, +0.0019] on the 2,785 as shown, mountain worse after Holm. HANG_94, SHED_95, REGROUP_95, MOVE_SIZE's
late exponent and APPROACH_96 are removed from branch task-94-offback (no switches); the branch keeps task-90-retune's foundations on
257b535 and the write-up. Nothing merged or deployed. A foundations-only run on the 2,785 says most of the loss is the foundations'.
(Before the gate the machine ran on battery and mostly asleep from the night of 20–21 Nov, the runs ~300× slower: the temperature's
3,200 races took 60,195 s against TASK-93's 1,990.)

### The retune (training harness; Δ mean Brier as shown, against the variant named; `t97/search.log`, `py/s93.py`)

| variant | against | fold A | fold B |
|---|---|---|---|
| h: task-90-retune's foundations on 257b535 | X5 | +0.0000 [−0.0014, +0.0015] | +0.0004 [−0.0009, +0.0018] |
| H4: + HANG_94 (TASK-94) | h | +0.0001 [−0.0006, +0.0008] | +0.0000 [−0.0007, +0.0008] |
| B0: + SHED_95, REGROUP_95 (again 0.6), late moves (TASK-95) | H4 | +0.0004 [−0.0006, +0.0014] | −0.0000 [−0.0012, +0.0012] |
| P2: + APPROACH_96 (TASK-96) | B0 | +0.0001 [−0.0003, +0.0005] | **−0.0005 [−0.0011, −0.0000] \*** (last km −0.0014 \*) |
| P2 | X5 | +0.0007 [−0.0009, +0.0022] | −0.0001 [−0.0017, +0.0016] |
| K1: P2 without the late moves' exponent | P2 | −0.0004 [−0.0009, +0.0000] | +0.0005 [+0.0000, +0.0010] \* |
| K2: P2 with shed h0 0.15 (more sheds) | P2 | +0.0003 [−0.0005, +0.0010] | +0.0006 [−0.0002, +0.0014] |
| K3: P2 with MOVE_SIZE k 1.6 | P2 | −0.0002 [−0.0014, +0.0011] | +0.0000 [−0.0012, +0.0013] |
| **K4: P2 with REGROUP_95's again 0.2 (kept)** | P2 | **−0.0001 [−0.0007, +0.0004]** | **−0.0000 [−0.0007, +0.0006]** |

- **Kept: K4.** Both folds the same way (by a hair) and it brings the block 1 km out back to real: ys49 (700 fold A races, 30 runs) X5
  3.36 riders / per-rider Brier 0.1966, P2 3.61 / 0.1981, **K4 3.25 / 0.1968** (real 3.20). With again 0.6 the shed and hangers
  rode back up every time they came within 5 s and fronts stayed whole.
- Not kept: K1 (the folds disagree; the exponent stays, it puts the moves by size at real's), K2 (worse on both), K3 (a tie, and k 1.6
  overshoots real moves by 10–25 %, TASK-90).
- **The yardsticks of the build (K4, fold A, `lc` 4 runs; real in brackets):** sheds off the back without a move 1.46 a race-run, back
  1 km on 0.23 (1.12; 0.32), their gap q … q+4 3.1 → 5.0 s (2.8 → 4.8); merges 5.66 (5.43); lost riders back 1 km on: move 0.31, tail
  0.24, off-front 0.39, climb 0.14 (0.35 / 0.32 / 0.41 / 0.24); chains of 9+ from halfway 0.50 moves per chain-km (0.47). Last-km races:
  the front 3 km / 2 km / the foot / the line 3.45 / 3.19 / 3.00 / 2.59 (3.99 / 3.71 / 3.44 / 2.55), one at the line 0.41 (0.51), kept
  at the foot 0.74 (0.80), punch +0.26 per sd (+0.18): with the field more split before the run-in the approach now selects a little
  more than real.
- **The temperature** (TASK-56's form, `gbig/tr-g`, the ladder's points): k 1.20 / 1.15 / 1.10 (1 from 75 %); training mean 0.1181
  under 1.21 / 1.17 / 1.08, 0.1178 refitted; 5-fold CV −0.0002 [−0.0005, +0.0000] against as shipped.

### The gate (X5 at 257b535 → this build, the ladder's points; `py/g93.py`, `py/c3s93.py`; Δ mean Brier, 95 % CI)

**The 2,785 held races:** as shown 0.11642 → 0.11728, **+0.0009 [−0.0001, +0.0019]**; as counted 0.11660 → 0.11744, +0.0008
[−0.0001, +0.0018].

| checkpoint | start | 25 % | 50 % | 75 % | 90 % | 1.5 km |
|---|---|---|---|---|---|---|
| as shown | +0.0012 [−0.0004, +0.0029] | +0.0011 [−0.0008, +0.0030] | +0.0013 [−0.0003, +0.0030] | −0.0001 [−0.0015, +0.0014] | +0.0004 [−0.0010, +0.0018] | +0.0012 [−0.0002, +0.0027] |

- Types (one-sided, Holm, family 5 %): hilly 803 +0.0013 (p 0.055), rolling 737 +0.0007, flat 690 +0.0007, crit 473 +0.0001,
  **mountain 82 +0.0033 [+0.0010, +0.0060] \* (p 0.004): Holm worse** (as counted too).
- Finishes: flat 2,516 +0.0007 [−0.0004, +0.0018], uphill 269 +0.0021 [−0.0010, +0.0055]. Type × finish: mountain/flat 73 +0.0039 \*;
  the rest not significant (rolling/uphill 43 +0.0050, hilly/uphill 207 +0.0020).
- Last km 936 +0.0005 [−0.0013, +0.0023], rest +0.0011 [−0.0001, +0.0023].
- The riders' order: place Spearman within ±0.006, none significant; in-front AUC the same (rest at 25 % +0.005 \*); order within the
  front start −0.013, 75 % +0.018 \*. The front at the line (last-km races, real 2.20) 2.47 → 2.31 at the start, 2.69 → 2.57 at 90 %
  (rest, real 2.82: 3.30 → 3.28): closer to real, but not better forecasts.
- **Decomposition** (`yard-h.mjs`, task-90-retune's foundations on 257b535, X5's temperature, the same 2,785): foundations against X5
  **+0.0006 [−0.0001, +0.0013]** (start +0.0012, 50 % +0.0012 \*; hilly +0.0012 \*, Holm worse as counted; uphill finishes **+0.0028
  [+0.0010, +0.0047] \***, hilly/uphill +0.0028 \*, rolling/uphill +0.0051 \*); TASK-94 to 96 retuned against the foundations +0.0003
  [−0.0005, +0.0011] (1.5 km +0.0014 \*, mountain +0.0020 \* Holm worse; uphill −0.0007).

**courseBench** (the same runs, 1,081): +0.0009 [−0.0006, +0.0024] as shown; flat 283 +0.0030 (p 0.043), hilly +0.0021, rolling
−0.0014, crit 165 −0.0014 [−0.0052, +0.0024], mountain +0.0012; Holm worse: none.

**The 307:** −0.0015 [−0.0041, +0.0011]; crit 59 −0.0086 [−0.0147, −0.0030] \*, hilly +0.0015, the rest within ±0.001; Holm worse: none.

**The third sample** (1,200, the start): +0.0001 [−0.0021, +0.0022] as shown, +0.0000 as counted (rolling +0.0037, mountain +0.0040,
crit −0.0024).

**Innsbruckring, 4 Nov** (the sim alone, 400 runs): the marks the same; W/kg on the ascents within 0.12 of X5's; P(in the block 1 km
out) within 0.10; expected places within 0.26 (ranks 1–2, 8–10 swap). The block at lap 1's foot / top / lap 2's foot / top / 1 km out
(real 10 / 10 / 8 / – / 8): X5 7.99 / 6.33 / 4.93 / 3.77 / 3.25, gated 8.33 / 6.46 / 4.64 / 3.88 / 2.96 (further from real). Home
win 7.0 % → 8.8 % (home won). `inno/inno-97.json`.

### What it means, and next

- **The foundations are the loss, not only TASK-94 to 96.** task-90-retune's pieces (TASK-83's run-in by role, front pairs, TASK-87's
  fight for the wheel, TASK-88's moves by size, TASK-89's last-km climb run-in) lost on the 2,785 in TASK-90 (+0.0007) and again here
  on 257b535 (+0.0006), mostly early (start to 50 %) and on uphill finishes (+0.0028 \*). TASK-94 to 96 brought the yardsticks closer to
  real (sheds, merges, the front at the line) without a forecast gain, and the approach by punch costs mountain races.
- **Next, foundations first:** take task-90-retune's pieces apart on the training folds, one at a time against X5 (CRN), with uphill
  finishes and the early checkpoints split out; keep only those that hold on both folds, and find why the run-in pieces (TASK-83's LATE,
  TASK-89's LATE.lk) cost uphill finishes (riders' short bests on the approach: memory "finales sort by all-time short bests"). Only
  on a foundation that ties or beats X5 rebuild the off-the-back riders (TASK-94/95), which match real but don't pay alone.

Scratch (none in git): `t97/` (`gate.sh`, `runbig.sh`, `yard-g.mjs` (2e60223, gated), `yard-h.mjs` (the foundations), `gbig/` (`H`,
`H-h`, `b307`, `c3`, `tr-g`), `gate-held.txt`, `gate-cb.txt`, `gate-307.txt`, `gate-c3.txt`, `gate-decomp.txt` (h against X5),
`gate-decomp2.txt` (the build against h), `inno/`, `search.log`, the retune's `r1.sh`–`r9.sh`, `big/`, `lc/`, `ys/`).

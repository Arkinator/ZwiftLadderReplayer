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

**Step 1 (revised 9 Nov): fix the sim's W′ first.** Sim riders must reach a climb's foot as fresh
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


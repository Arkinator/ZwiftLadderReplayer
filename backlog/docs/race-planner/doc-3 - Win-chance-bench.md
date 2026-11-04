# Win-chance bench: Wattson against the Ladder HUD (4 Nov 2026)

Which model gives the best win chance, on equal terms? Every candidate is scored on the same held
races, the same checkpoints and the same truth. The rules were written into `scripts/winchance-bench.py`
before any result was read.

## Rules
- **Races.** The HUD's held races, which no model trained on. Only races where every candidate has a
  chance at every checkpoint count: 303 of 307. The other 4 have no rider-model data.
- **Checkpoints.** The HUD's: the start (0 %), the first second any rider passes 25 / 50 / 75 / 90 %,
  and 1.5 km out.
- **Truth.** `outcome-races.csv` home_win, with a draw as ½. A sim's chance is win + ½ draw.
- **Information.** Only what was known before the race day:
  - profile values dated before it (Wattson's replay sim had taken zFTP, zMAP and weight from the race
    day itself; fixed in `simOfRace`, which now uses the day before);
  - power bests from earlier races;
  - each rider's digests of their last 5 races in the 90 days before (the scouting's default);
  - vELO dated before the race day.
  - Leak check: vELO from 7 days earlier scores the same (Brier 0.1615 v 0.1621).
- **Fitting.** Recalibrations and stacks are logistic regressions, one per checkpoint, fitted on the
  2,458 training races and applied to the held ones. The HUD's training-race chances are out-of-fold.
- **Score.** Brier per checkpoint and its mean over the six. Paired differences use a race bootstrap
  (2,000 reps, 95 %). A difference counts only when its CI leaves out 0. The "mc" columns take off the
  sims' run noise, p̂(1 − p̂)/(N − 1).

## Candidates
- **Wattson:**
  - as shipped (W1 with each rider's own digests);
  - W1 with typical behaviour;
  - W0;
  - the scouting page's vELO forecast;
  - Wattson recalibrated, and Wattson + the vELO forecast.
- **Ladder HUD, non-neural:**
  - the deployed mix;
  - its fitted-weight version, the T1 retrain (final, blend, models + vELO) and the race-day weight;
  - drops anywhere (T-65), the dangle-aware sprint (T-67 B, AB) and form inputs (ME-2);
  - models without vELO, vELO only, and the old simulation.
- **Rider models:** v5a, v9-dossier (3 seeds) and v10-cap (2 seeds).
- **Stacks:** the HUD mix + Wattson, + the vELO forecast, and + both.
- **Baseline:** the training races' base rate.

## Results (Brier, 303 races; lower is better)
| Candidate | 0 % | 25 % | 50 % | 75 % | 90 % | 1.5 km | mean | v HUD mix |
|---|---|---|---|---|---|---|---|---|
| HUD mix + Wattson + vELO forecast (stack) | 0.154 | 0.143 | 0.136 | 0.105 | 0.087 | 0.084 | 0.1183 | −0.0080 [−0.0130, −0.0031] |
| HUD mix + vELO forecast (stack) | 0.161 | 0.145 | 0.140 | 0.106 | 0.088 | 0.084 | 0.1208 | −0.0055 [−0.0096, −0.0011] |
| HUD mix + Wattson (stack) | 0.161 | 0.150 | 0.137 | 0.106 | 0.087 | 0.084 | 0.1209 | −0.0054 [−0.0103, −0.0004] |
| HUD mix as deployed | 0.178 | 0.155 | 0.144 | 0.108 | 0.088 | 0.085 | 0.1263 | — |
| HUD variants (T1, fitted weights, race-day weight, form, drops anywhere final) | 0.178–0.180 | | | | | | 0.1260–0.1268 | all tie |
| HUD dangle sprint AB / B, models + vELO (T1), drops anywhere | 0.198–0.207 | | | | | | 0.1329–0.1350 | worse, +0.007 to +0.009 |
| HUD vELO only | 0.185 | 0.167 | 0.151 | 0.116 | 0.100 | 0.103 | 0.1370 | +0.0107 [+0.0010, +0.0211] |
| Wattson + vELO forecast | 0.156 | 0.157 | 0.148 | 0.129 | 0.118 | 0.122 | 0.1384 | +0.0121 [−0.0020, +0.0254] |
| Wattson recalibrated | 0.181 | 0.182 | 0.163 | 0.137 | 0.120 | 0.125 | 0.1515 | +0.0252 [+0.0092, +0.0416] |
| HUD old simulation | 0.228 | 0.199 | 0.165 | 0.123 | 0.101 | 0.099 | 0.1524 | +0.0261 |
| Wattson as shipped (W1, own digests) | 0.186 | 0.193 | 0.171 | 0.143 | 0.129 | 0.136 | 0.1596 | +0.0328 [+0.0139, +0.0530] |
| Wattson W1, typical behaviour | 0.187 | 0.191 | 0.170 | 0.140 | 0.132 | 0.137 | 0.1595 | +0.0326 |
| Wattson W0 | 0.216 | 0.214 | 0.198 | 0.171 | 0.144 | 0.149 | 0.1819 | +0.0551 |
| Rider models v9 / v10 / v5a | 0.252–0.270 | | | | | | 0.214–0.219 | +0.085 to +0.089 |
| Base rate (0.455) | 0.241 | | | | | | 0.2413 | +0.115 |
| **Wattson vELO forecast** (start only) | **0.161** | | | | | | | **−0.0170 [−0.0325, −0.0004]** at 0 % |

## Reading
- **The best single model is the HUD's deployed mix.** None of its non-neural variants beats it; they tie
  or lose.
- **Wattson's vELO forecast beats the HUD at the start.** A plain Elo order of the riders' vELO scores
  0.161 against 0.178 for the mix and 0.185 for the HUD's own vELO-only.
- **Combining them is better than either.** The HUD mix + the vELO forecast + Wattson's sim, stacked
  per checkpoint, is the best overall: −0.008 on the mean.
  - It gains at 0 / 25 / 50 % (−0.024, −0.012, −0.008).
  - It ties from 75 % on.
- **Wattson's sim on its own trails the HUD at every live checkpoint.** It still adds information the
  HUD lacks before and early in the race.
- **The riders' own digests change nothing** against typical behaviour: −0.0001 [−0.0027, +0.0025].
- **The rider models are the worst** of the real candidates, even with the run noise taken off.

## Data and compute per candidate
"Measured" is from this bench or Ladder Buddy's saved timings (M4 Pro). "Est." is worked out from those.

| Candidate | Mean Brier | Data to run it | Data to fit it | Fit cost | Cost per race |
|---|---|---|---|---|---|
| vELO forecast (Wattson) | start only, 0.161 | each rider's vELO (profile page, 1 per rider) | none | none | 4,000 Elo draws, a few ms |
| HUD mix | 0.126 | scouted CP, W′, 15 s sprint, weight; vELO; route table (243 KB); live: 1 Hz position, power, HR of all riders; models 1.7 MB | 2,775 crawled races, 1 Hz for all ten riders (replays 20 GB, profiles 1.4 GB raw) | logistic + trees, minutes (est.) | 2,000 runs per call; runs live in the HUD (plain JS, ml-live.js) |
| Wattson sim as shipped | 0.160 | profile pages (earlier races' power curves, zFTP, zMAP, weight); the route; live: the race's streams | W1 pace table and spread: 2,458 training races' streams | one pass over the races, minutes (est.) | measured 2.5 s for 300 + 5 × 200 runs (1 core); the planner's 1,000 runs 2.7 s |
| + riders' own digests | no gain | + up to 5 replays per rider (≤ 50 pages a race) | — | — | + the scouting's replay fetches |
| Stack: HUD + Wattson + vELO | **0.118** | all three above | all three on the 2,458 training races + results | Wattson on the training races: 1.7 core-h measured (≈ 10 min on 13 cores); the fit itself < 1 s | sum of the three; the stack is 4 numbers per checkpoint |
| Rider model v5a / v9 / v10 | 0.214–0.219 | 1 Hz state of all riders; v9 the Rider Dossier, v10 the capacity inputs; weights 1 MB (v5a) to 50 MB (v10) | ~4,810 races' 1 Hz streams (~100M rider-seconds; caches 3–19 GB) | GPU: 1.3–3.4 h per model (8,016 steps, MPS), v9 1.9 h × 3 seeds | measured 23–53 s per race for the six checkpoints (32 rollouts) |

## The HUD mix without its rider-history table (past_*)
The HUD's drop and sprint models also read `past_*`: each rider's climb drop rate, sprint place and HR
recovery from all their earlier ladder races, baked into `live-models.json` for 2,797 riders. That table
can't ship on the site. `scripts/past-variants.py` rebuilds it from less history, refits the models out of
fold exactly as the HUD's `live.py --compare` does (its code, imported read-only) and scores the HUD mix on
the 312 held races. `all` reproduces the HUD (mean |Δ| 0.0007 per chance, the same Brier per checkpoint).

| Variant | History (climbs per rider) | 0 % | 50 % | 1.5 km | Mean | v all |
|---|---|---|---|---|---|---|
| all earlier ladder races (deployed) | 16.8 | 0.1771 | 0.1443 | 0.0848 | 0.1256 | — |
| last 5 ladder races | 7.0 | 0.1755 | 0.1435 | 0.0828 | 0.1241 | −0.0015 [−0.0031, +0.0001] |
| last 5 ladder, padded with the default rider | 7.0 | 0.1757 | 0.1435 | 0.0828 | 0.1241 | −0.0015 [−0.0032, +0.0001] |
| last 5 ladder + last 5 ZP races | 11.1 | 0.1760 | 0.1437 | 0.0835 | 0.1245 | −0.0011 [−0.0029, +0.0007] |
| last 5 ladder + 5 ZP, padded | 11.1 | 0.1762 | 0.1440 | 0.0839 | 0.1248 | −0.0008 [−0.0026, +0.0011] |
| none: every rider the default | 0 | 0.1762 | 0.1438 | 0.0836 | 0.1250 | −0.0006 [−0.0029, +0.0016] |

- A ZP race counts as one drop event: dropped = more than 10 s behind the category's winner. ZP results have no
  field size (no sprint place) and no HR recovery. 82 % of the held riders have ZP races before the race day.
- **No variant differs from the full history, not even no history at all.** The models refitted without
  `past_*` are as good. So the HUD mix needs nothing beyond the profile pages, vELO and the route table.
  If anything, use the last 5 ladder races, which the scouting fetches anyway.

## Running it
```sh
T=<work dir>
node_modules/.bin/rolldown scripts/digest-crawled.ts --platform node --format esm --file $T/digest.mjs
SHARES=…/shares-crawled OUT=$T/dig-k.jsonl SLICE=k/12 node $T/digest.mjs      # 12 slices, ~2 min; cat → digests.jsonl
../zwiftLadderBuddy/ml/.venv/bin/python -I scripts/winchance-bench.py prep $T $T/digests.jsonl
node_modules/.bin/rolldown scripts/sim-yardstick.ts --platform node --format esm --file $T/yard.mjs
# per run name (w1-scouted: DIGESTS=$T/digests; w1-typical; w0-typical: OPTS='{"raceSpread":0.06}'),
# held and train, RUNS=300 LIVE_RUNS=200, sliced → $T/<name>-<held|train>.jsonl   (~20 min on 13 cores)
../zwiftLadderBuddy/ml/.venv/bin/python -I scripts/winchance-bench.py score $T --json $T/report.json
```
The outputs hold race ids and chances. They stay out of git.

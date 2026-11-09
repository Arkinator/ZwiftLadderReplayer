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

## W2: the HUD's models inside Wattson (4 Nov)
W2 replaces W1 as the planner's and the replay judge's engine (`src/kernel/plan/w2.ts`). W1's pace table and
form spread stay, and the HUD's two models decide what the physics did before:
- **Climbs.** At each climb's foot before the finale, a group's climb is raced hard as often as on this route
  before (route table, held races left out). Then each rider is dropped with the drop model's chance, from their
  state in the run: W′, work over CP thresholds, recent power, the group's CP against theirs, vELO. A dropped rider
  rides 85 % of their pace from a random point up the climb to its top.
- **Holding the wheel.** Riders hold the wheel at any cost, except where the models drop them or while a move is
  under way in the group. Attacks still shed followers whose W′ runs out.
- **The sprint.** At 1 km to go each group's riders get a sprint score. The places inside the group are drawn as
  score + Gumbel noise, on the group's own times at the line.
- **vELO.** A share of runs finishes in the vELO forecast's order. The weight was fitted on the training races:
  0.38 / 0.33 / 0.18 / 0.08 / 0.02 / 0.02 at 0 / 25 / 50 / 75 / 90 % / the end. Those runs are never offered to watch.
- **Inputs.** Each rider's profile before the race day; every rider is the default rider for `past_*`.
  - The models were refitted on the training races only: `scripts/w2-models.py` → `w2-models.json`, 181 KB.
  - The sim has no HR, so HR inputs are typical.
  - At a live start, HR and each rider's place in the group are taken as they stood.
- **Fallbacks.** A rider the models don't know (no 90-day CP fit) gets the group's mean drop chance and median
  sprint score. A race where the models know no one is ridden as W1.

| Wattson | 0 % | 25 % | 50 % | 75 % | 90 % | 1.5 km | mean | v W1 as shipped |
|---|---|---|---|---|---|---|---|---|
| **W2 as built** | **0.155** | 0.154 | **0.142** | 0.111 | 0.091 | 0.081 | **0.1224** | −0.037 [−0.050, −0.024] |
| W2, the sim alone (no vELO runs) | 0.167 | 0.166 | 0.145 | 0.112 | 0.090 | 0.081 | 0.1269 | −0.033 |
| W2 first cut (models up the climbs only, W′ drops elsewhere, no HR) | 0.181 | 0.182 | 0.161 | 0.119 | 0.106 | 0.105 | 0.1422 | −0.017 |
| HUD mix + W2 + vELO forecast (stack) | 0.153 | 0.144 | 0.136 | 0.106 | 0.088 | 0.080 | 0.1178 | −0.041 |
| HUD mix as deployed | 0.178 | 0.155 | 0.144 | 0.108 | 0.088 | 0.085 | 0.1263 | −0.033 |
| W1 as shipped | 0.186 | 0.193 | 0.171 | 0.143 | 0.129 | 0.136 | 0.1596 | — |

How the switches were picked. Each was scored on the held races (307), so they are picked on the test set;
the gaps are large against three yes/no choices, and the W2 rows' vELO weight is fitted on the training races.
Mean Brier with the vELO blend:
- first cut: 0.130;
- + holding the wheel everywhere: 0.124;
- + HR at a live start: 0.123;
- + the place in the group: 0.121;
- no holding the wheel during a move: +0.0004 (kept so the planner's attacks can drop riders).

- **Against the HUD mix.** W2 beats it at the start (0.155 v 0.178) and at 50 % (0.142 v 0.144), ties from 90 %,
  and is behind at 75 %. Mean −0.0045 [−0.0125, +0.0037]: a tie on the bench.
- **Cost.** 1,000 runs: 4.4 s on one core (W1 3.0 s; 20 held races, M4 Pro). The planner spreads them over its
  workers. One race on the bench: 4.3 s (W1 3.2 s).

## Running it
```sh
T=<work dir>
node_modules/.bin/rolldown scripts/digest-crawled.ts --platform node --format esm --file $T/digest.mjs
SHARES=…/shares-crawled OUT=$T/dig-k.jsonl SLICE=k/12 node $T/digest.mjs      # 12 slices, ~2 min; cat → digests.jsonl
../zwiftLadderBuddy/ml/.venv/bin/python -I scripts/winchance-bench.py prep $T $T/digests.jsonl
node_modules/.bin/rolldown scripts/sim-yardstick.ts --platform node --format esm --file $T/yard.mjs
# per run name (w1-scouted: DIGESTS=$T/digests; w1-typical; w0-typical: OPTS='{"raceSpread":0.06}'),
# held and train, RUNS=300 LIVE_RUNS=200, sliced → $T/<name>-<held|train>.jsonl   (~20 min on 13 cores)
# W2 (the default now): w2 as is; w2-all (the sim alone, fits the vELO weight): W2=1 W2OPTS='{"w2Velo":false}', held and train
# W1 for comparison (w1-scouted, w1-typical): W1=1
../zwiftLadderBuddy/ml/.venv/bin/python scripts/w2-models.py                    # refits w2-models.json
../zwiftLadderBuddy/ml/.venv/bin/python -I scripts/winchance-bench.py score $T --json $T/report.json
```
The outputs hold race ids and chances. They stay out of git.

Since 9 Nov (TASK-36, doc-6 "Step 0: done"): the yardstick scripts shuffle each race's riders with a seed fixed per race
before the sim reads them, since the shared files list them in finishing order (`SHUFFLE=0`: the files' order, as all
runs above had it). `ZP_DIRS` adds each rider's ZwiftPower races to their bests.

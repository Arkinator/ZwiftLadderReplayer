# Sim yardstick: W0 and W1 (2 Nov 2026)

The plan engine (src/kernel/plan/) was scored on the Ladder HUD's held races, and six fixes were tried
behind switches. The registry entries are `wattson-*` in zwiftLadderBuddy data/ladder/ml/registry.jsonl.

## Harness (W0)
- **`scripts/sim-yardstick.ts`** rides each held race. It reads the crawled share (`shares-crawled/<id>.zra`)
  with `unpackShare` and `parseReplay`, and builds the riders as the Judge does (`simOfRace`, typical behaviour).
  - The baseline runs from before the start: 300 runs.
  - Live mode runs from the HUD's checkpoints: the first second any rider passes 25 / 50 / 75 / 90 % of the
    course, and 1.5 km out. It uses `startAt`, with 200 runs per checkpoint.
  - Lost timing uses the Ladder HUD's lost-v1 rule (its src/fit/lost-rule.js), on the real streams and on the
    sim's positions alike, for the riders in a group at the checkpoint. The sim side uses 100 of the runs.
  - The output is one JSON line per race. The engine is not changed, and with no `OPTS` the output is byte for
    byte the old engine's (checked).
- **Running it:**
  - bundle: `node_modules/.bin/rolldown scripts/sim-yardstick.ts --platform node --format esm --file X.mjs`;
  - run: `RACES=held.txt SHARES=… OUT=… SLICE=k/3 OPTS='{…}' node X.mjs`. It takes about 5 min on 3 processes.
- **Scoring:** zwiftLadderBuddy `ml/exp_wattson_score.py OUT.jsonl [BASE.jsonl]`, with a race bootstrap
  (200 reps, 95 %) and paired deltas.
- **n:** 307 of the 312 held races. The other 5 have no crawled share. All 307 are current era.
- **Truth:** home_win and home points come from the HUD's outcome-races.csv. Wattson's own reading of the
  replay agrees with the HUD's points in 87 % of races. The HUD scores by arrival at L − 1 m and Wattson by
  line time, so the ρ column uses Wattson's places.

## W0 baseline (shipped engine)
| | Wattson | HUD deployed mix |
|---|---|---|
| Brier 0 % | 0.212 [0.182, 0.244] | 0.177 |
| 25 % | 0.210 [0.179, 0.246] | 0.154 |
| 50 % | 0.194 [0.164, 0.225] | 0.144 |
| 75 % | 0.168 [0.141, 0.195] | 0.108 |
| 90 % | 0.142 [0.116, 0.170] | 0.088 |
| 1.5 km | 0.147 [0.118, 0.178] | 0.086 |
| rank ρ | 0.421 [0.386, 0.454] | |
| team points error | 3.54 [3.25, 3.88] | |
| groups at the line, sim / real | 7.69 / 5.21 | |
| front-group size, sim / real | 1.04 / 2.49 | |
| lost within 180 s, rate sim / real | 0.212 / 0.052 (Brier 0.146, constant 0.049; AUC 0.64) | |

- Wattson is worse than the HUD at every checkpoint, with every CI above 0.
- The sim splits the race far too much. It drops riders 4× too often.
- The sim almost never brings a group to the line: front ≈ 1, because sprints are "each for themselves, no wheel".

## W1 fixes (switches in `src/kernel/plan/options.ts`, fitted values in `scripts/sim-w1-fitted.json`)
The fits come from `scripts/sim-fit.ts` on 2,458 current-era training races (never a held one). Each delta
below is paired against W0 (negative = better).

| Fix | Fit | Δ mean Brier | Other | Verdict |
|---|---|---|---|---|
| 1 pace table (power/CP by grade × progress × size) | flat ≈ 0.80, 6 %+ ≈ 1.45 in a group of 7+ | −0.0179 [−0.0236, −0.0126] | ρ +0.050, groups \|err\| −0.68, lost180 −0.048 | **keep** |
| 2 drag share by size × grade | 0.97 (n = 2) … 0.84 (n = 9+), flat | −0.0000 [−0.0004, +0.0004] | lost180 +0.0026 | drop (≈ shipped draft) |
| 3 RACE_SPREAD | within-rider sd 0.0695 (2,108 riders) | −0.0062 [−0.0082, −0.0039]; on top of 1: −0.0038 [−0.0057, −0.0021] | | **keep** |
| 4 CP/W′ × 1.065 | equal-error point of W′ < 10 % at loss | +0.0025 [−0.0051, +0.0100] | lost180 −0.029, but 0–50 % Brier worse | drop |
| 5 typical behaviour from 21.5 k digests | follow 0.26, sprint 535 m | +0.0014 [+0.0001, +0.0030] | groups \|err\| +0.27 | drop |
| 6 4 sub-steps in the last 500 m | | +0.0001 [−0.0003, +0.0005] | | drop (no effect) |

- **The kept set (1 + 3) against W0:**
  - mean Brier −0.0218 [−0.0279, −0.0161];
  - Brier by checkpoint 0.184 / 0.188 / 0.167 / 0.138 / 0.130 / 0.136;
  - at 0 % it is level with the HUD: W−HUD +0.007 [−0.016, +0.031]. Live, it is still behind by 0.02–0.05.
  - ρ 0.469, points error 3.29, groups 6.94 v 5.21, lost180 Brier 0.097.
- **Fix 4 on top of the kept set:** mean +0.0022 [−0.0046, +0.0087], and 0 % +0.0082 worse beyond its CI.
  Dropped.
- **Fix 4's criterion:** Youden's J was negative at every scale. Riders who hold on still dip below 10 % W′,
  which is the Ladder HUD's "overdraw" finding. So the equal-error point was used instead.
- **Default since 3 Nov (the owner's call).** The pace table is the default option set (`src/kernel/plan/w1.ts`,
  `options.ts` starts from it) and `RACE_SPREAD` is 0.0695 (`hardtest.ts`). `setSimOptions({})` with a spread of
  0.06 rides W0; on the yardstick: `OPTS='{"raceSpread":0.06}'`. The planner's numbers change with it. One planner
  test changed meaning: with the pace table a quiet group rides easier, so "sit in" no longer saves W′ on its
  course (0.66 v 0.68 at the sprint, against 0.51 v 0.40 on W0); that test now checks the order on W0's pace.
- **Biggest remaining gap:** the front-group size (1.4 v 2.5). The sprint model needs wheels.

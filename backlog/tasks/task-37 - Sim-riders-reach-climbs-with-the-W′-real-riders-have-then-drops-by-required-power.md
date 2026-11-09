---
id: TASK-37
title: >-
  Sim riders reach climbs with the W′ real riders have, then drops by required
  power
status: Done
assignee: []
created_date: '2026-11-09 19:25'
updated_date: '2026-11-09 21:36'
labels:
  - sim
  - W3
dependencies: []
documentation:
  - backlog/docs/race-planner/doc-6 - Climb-selections.md
priority: high
type: feature
ordinal: 37000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Doc-6, Plan step 1 (revised 9 Nov).

Sim riders reach climbs with far less W′ than real ones. Riders later dropped on a climb have a median W′ share at the foot of 0.37 in the sim (W3) against 0.76 in real races; riders kept, 0.63 against 0.72. 55 % of the sim's dropped riders run W′ empty on the climb. As a result, a sim drop costs about twice the real gap (median 8 s against 4.5 s on 1–2 min climbs), and few come back (5–15 s down: 10–14 % against 24 % in real races).

Because of this, drops driven by the climb's hardness, which carry real information (doc-6 two-stage check: on climbs of 3 min+ rank correlation 0.25 → 0.55 from easy to hard), did worse in the sim: they over-drop riders whose W′ is wrongly low.

1. A W′ yardstick: real against sim W′ share (Skiba, the sim's CP and W′) at every climb's foot, 1 km out and the line, by race progress and by group (front, chasers, dropped). Held races, riders shuffled.
2. Find where sim riders spend the W′ real riders keep (glue on the wheel, the pace table above CP, attacks, regroup chases), and fix it.
3. Then drops by required power (the group's pace up the climb ÷ the rider's best for its duration, and W′; doc-6) in place of W2's coin, glue off on climbs, the finale's climbs included.

A change lands only if the bench and the W′ / drop tables both improve. Anything that doesn't is removed and written up.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 W′ yardstick built (real vs sim, held races, shuffled) and its baseline numbers in doc-6
- [x] #2 Where the sim spends the missing W′ identified with numbers
- [x] #3 Fix scored on the bench (held races, shuffled, ZwiftPower bests) and the W′ yardstick; kept only if both improve
- [x] #4 Drops by required power retested on the fixed W′: bench, drop table (sim vs real drop rates, gaps, comebacks), the two-stage check
- [x] #5 Results in doc-6; losing code removed
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
9 Nov evening. W′ yardstick built (scratch: tmp/w37/wy.ts, wyan.py, dropt.py; 2,785 held races, riders shuffled, ZwiftPower bests; real W′ = Skiba on the sim's CP/W′ from real power, sim 3 runs/race). Baseline W3: W′ at the climb's foot, riders later dropped real 0.77 / sim 0.41 (median), kept 0.76 / 0.63; dropped riders run empty on the climb 23 % real / 57 % sim. Fixed points: sim low early and mid race (30 %: 0.46 v 0.57, 50 %: 0.48 v 0.62), matches from 90 % on; at the line sim 0.00 v real 0.29 (the sprint spends all).

Where W′ goes (sim, per rider-race, net ΔW′ share): regroup chases −0.56 in 108 s, riders in a group with a move under way −0.58 in 64 s, own attacks −0.22, follow jumps −0.05; pace riding +0.75. Mean power ÷ CP: flat in a group real 0.83 / sim 0.94, descents 0.70 / 0.84, climbs equal (1.11 / 1.12). The pace table (fitted on ladder-only bests and the unscaled CP) runs 11–14 % too hard off the climbs for ZwiftPower bests × 1.065.

Fix candidates (pace table calibrated per cell to real power ÷ CP on training races, c1/c2; half-way ch; paceOnScouted pos): the climb-foot W′ matches (c2: dropped 0.77, kept 0.83), but fixed points overshoot (+0.13) since smooth sim power drains less W′ than real 1 Hz power at the same mean. Bench (307 held, paired v W3+ZP): c1 −0.0000 [−0.0018, +0.0019], c2 +0.0004 [−0.0016, +0.0023]: no gain. Larger held scoring under way.

10 Nov. Drops by required power on the calibrated pace (n3; n3m intercept −0.3; n2 + glue off on climbs), finale climbs included, line places only within 2 s. Drop table: finale drop rates and gaps come up to real (finale 180 s+: 24 → 36 %, real 41 %; gap 8.7 → 20 s, real 18 s); long climbs before the finale over-drop a little (180 s+ 32.5 % n3m, real 28.9 %); 5–15 s comebacks 13 % (W3 6 %, real 22 %). Bench 307 held: n3m +0.0005 [−0.0029, +0.0039] (tie), n2 +0.0016. Sim alone, start, 2,785 held: n3m Brier −0.0044 [−0.0079, −0.0010], rank corr +0.007 [+0.002, +0.012]. Two-stage (sim side): decisive climb < 1 min +0.033, 1–3 min +0.010, 3 min+ +0.001 (n.s.). Bench on all 2,785 held races with vELO runs and live checkpoints: n3m − W3 mean −0.0012 [−0.0027, +0.0003], start −0.0036 [−0.0064, −0.0009]. Mean CI takes in 0 → nothing lands. The prototype lived in a scratch worktree (patch kept in tmp/w37/w37-prototype.patch), removed; main tree code unchanged, no deploy.

10 Nov, landed by the user's decision (the bench mean ties, but the start is significantly better on 2,785 held races and drops, gaps, comebacks and W′ are realistic): W3 = W3_Q5 + the calibrated pace table (pace.ts); w2.ts drops by required power on every climb incl. the finale (intercept −0.3) in place of the HUD drop model and its hard-climb coin; only riders within 2 s share places at the line; riders carry their bests curve. vELO weight refitted on the sim alone (train): 0.45/0.20/0.10/0.04/0.02/0.01, worse on the 307 held (0.1220 v 0.1211 with the shipped weight) → W3_VELO_WEIGHT kept. Bench 307 held v W3+ZP: +0.0011 [−0.0025, +0.0047]. The 2,785-race bench for the landed code was still running at commit time (prototype: mean −0.0012 [−0.0027, +0.0003], start −0.0036 [−0.0064, −0.0009]).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Landed (user's decision, 10 Nov): the sim's missing W′ came from the pace table (fitted on ladder-only scouted CP, applied to CP × 1.065 from ZwiftPower bests: flats/descents 11–14 % too hard). W3 now uses that table calibrated per cell to real power ÷ CP (pace.ts), and drops on every climb, the finale's too, by required power (group pace ÷ the rider's best for the climb's duration, and W′; doc-6 levers D, intercept −0.3) in place of the HUD drop model and its coin; only riders within 2 s share places at the line. Old default kept as W3_Q5.

Realism: later-dropped riders' W′ at the foot 0.42 → 0.74 (real 0.77); run empty 57 → 34 % (real 23 %); finale drops and gaps near real; comebacks from < 5 s 37 → 55 % (real 53 %), 5–15 s 6 → 11 % (real 22 %).

Bench: 307 held v W3+ZP +0.0011 [−0.0025, +0.0047] (tie). Sim alone at the start on 2,785 held (prototype): Brier −0.0044 [−0.0079, −0.0010], rank corr +0.007. Full bench on 2,785 held (prototype): mean −0.0012 [−0.0027, +0.0003], start −0.0036 [−0.0064, −0.0009]. It landed although the bench mean ties, because the start is significantly better and drops, gaps, comebacks and W′ are realistic. vELO weight refit (0.45/0.20/0.10/0.04/0.02/0.01) was worse on held, so W3_VELO_WEIGHT stays. Unit tests for the drop chance, bests interpolation, line clustering and the pace table. Write-up in doc-6 "TASK-37".
<!-- SECTION:FINAL_SUMMARY:END -->

# How to improve W3 (4 Nov 2026)

W3 is W2 with rivals answering moves as real ones do (R1, doc-4). "Find a plan" leans on the sim
harder than anything before it: a search goes after whatever the sim gets wrong. So the yardstick
for W4 is **move by move**, not only the win chance:

- Does a real move, ridden again from the race as it stood, end as it did?
- Does the race break up as real races do?
- Does a plan's gain show up in real races where teams did the same?

The win-chance bench stays as a guard. A small loss there is fine if the races get more realistic.

Each step below says what it measures, against which real data, and the switch it would add
(`options.ts`). Each is fitted on training races and checked on others.

## What we know is off
| | Evidence | Size |
|---|---|---|
| **Very long moves** (2 min or more) stay away too rarely | attack-replay, 151 moves on unseen races: clear at +60 s, real 0.22 against sim 0.06 (R2: 0.15) | large, but few moves; R2 halves it |
| **Very hard moves** (above 180 % of reference power) stay away too often | clear at +180 s, real 0.05 against sim 0.11 (202 moves; R2: 0.03) | fixed by regroup |
| **The start's win chance** got worse with R1 | bench Brier at the start 0.165 against W2's 0.155; 0.158 with W3's own vELO weight (step 1), 0.157 with R2 (step 3) | +0.010, now +0.003 |
| **How far the race breaks up** | the sim splits too early and never regroups (step 2): 4.2 groups at halfway against a real 2.5 | large |
| **The riders' own attacks** may cost the sim's riders too much | a plan that only silenced the team's attacks gained up to +15 points (since fixed for followers, still true for the plan's own attackers and sprinter) | unknown |
| **Plan effects** have no real-race check, only correlation | underdogs with a hard early attack beat their vELO forecast by +7 points (±6); the sim gives such plans +9–12 | only the direction and size agree |

## Steps, in order
**1. Refit vELO's share of runs for W3 (an hour).**
The share of runs that finish in vELO's order (38 % at the start down to 2 %) was fitted on W2's
runs. R1 changes how often the sim's own runs are right, so refit it on the training races. This
is the likely fix for most of the start's +0.010.
- Measure: bench Brier at 0 % and 25 %.
- Switch: none (`w2-models.json` `veloWeight`).

**Done (TASK-23, 4 Nov).** W2's weight (38 / 33 / 18 / 8 / 2 / 2 %) was fitted on W2 alone. W3 alone
(`w2Velo: false`, 2,458 training races) fits 62 / 41 / 24 / 10 / 2 / 2 %, now `W3_VELO_WEIGHT`
(`options.ts`; W2 keeps its own).

Held races (307), Brier:

| | Start | 25 % | 50 % | Mean |
|---|---|---|---|---|
| W2 | 0.155 | 0.155 | 0.142 | 0.1224 |
| W3 as shipped | 0.165 | 0.159 | 0.144 | 0.1257 |
| **W3, its own weight** | **0.158** | **0.156** | **0.142** | **0.1236** |

- Paired against W3 as shipped: start −0.007 [−0.013, 0.000], mean −0.002 [−0.003, −0.000].
- Against W2: start +0.004 [−0.002, +0.009], mean +0.001 [−0.001, +0.004]. Level within the noise.

Why the weight is so high: W3 alone ranks the teams less well at the start. Training races, the
start: AUC 0.79 against W2 alone's 0.83 (vELO alone 0.81). It is also too sure of itself (calibration
slope 0.61 against 0.88). A wider form spread fixes the slope (0.13 gives 0.93) but not the ranking:
the sim alone's Brier stays at 0.180 against W2's 0.163, and the best mix with vELO gets no better
(0.165 at 0.0695, 0.166 at 0.13). So the spread stays. R1 takes away moves that made races
reshuffle, and the stronger team on paper wins too reliably. Step 2 is where that gets checked.

What it changes in the planner: at the start 62 % of runs now end in vELO's order with or without a
plan (was 38 %), so a plan's gain from the start shows at about 0.38 / 0.62 ≈ 0.6 of what it did.
The search ranks plans the same way; only the sizes shrink. From halfway on, the change is small.

**2. A group-structure yardstick (half a day).**
Real against sim, from the start and live, on held races:
- the number of groups at 25 / 50 / 75 / 90 % and at the line;
- the size of the front group;
- the gap from the front group to the next;
- how often a group that was split by 10 s or more comes back together.

The data is already in the replays (`sim-yardstick.ts` has the real groups at the line). If the
sim breaks up too much, the remedy is in how groups catch each other (`MERGE_M`, a chasing
group's pace) or in the pace table by group size. This is the check the "underdog: make the race
chaotic" plans stand or fall on.
- Switch: `regroup` (a group within reach rides to the one ahead).

**Done (TASK-24, 4 Nov): the yardstick and `regroup`, off by default.** `scripts/group-yardstick.ts`
reads real and sim groups the same way (2 s at the group's speed) at every 5 % of the race, from the
start, without the vELO runs (they reorder the line by rating). Training races (2,458), W3, real / sim:

| | 10 % | 25 % | 50 % | 75 % | 90 % | Line |
|---|---|---|---|---|---|---|
| Groups | 1.33 / 1.43 | 1.75 / 2.64 | 2.54 / 4.15 | 3.34 / 4.95 | 3.84 / 5.16 | 5.19 / 5.91 |
| Front group's share | 0.86 / 0.90 | 0.74 / 0.70 | 0.60 / 0.48 | 0.47 / 0.38 | 0.40 / 0.36 | |
| Pairs together → 10 s+ apart 5 % on | 0.014 / 0.032 | 0.019 / 0.043 | 0.027 / 0.041 | 0.033 / 0.025 | 0.042 / 0.010 | |

Neighbouring groups together again 5 % on, real / sim, first quarter: 2–5 s apart 0.44 / 0.15, 5–10 s
0.24 / 0.04, 10–20 s 0.065 / 0.006; about the same through the race. W2 and W1 look alike.

- **The sim breaks up too early and never comes back together**, and doesn't break up late (the
  finale's splits).
- **The riders' own attacks do it.** Without them the sim has too few groups everywhere (2.7 against
  3.8 at 90 %).
- **R1 adds to it.** letGo 1 keeps the whole group on an attacker's wheel at up to 2× its pace; that
  drains W′, so riders are dropped later and can't come back.

`regroup: {reachS, closeS}`: a group within reachS of the one ahead rides at the speed that closes
the gap in closeS, as far as its W′ lets it. Fitted together with R1 on attack-replay (150 fit
races, summed Brier) and the group yardstick (training races; regroup error: RMS of the table above
by phase and gap, weighted by real pairs):

| Setting | Attack-replay | Regroup error | Groups real − sim | Front real − sim | Line groups |
|---|---|---|---|---|---|
| W3 (R1) | 0.177 | 0.122 | −1.19 | +0.06 | −0.72 |
| A: R1 + regroup 20 s / 60 s | 0.159 | 0.108 | −0.68 | −0.03 | +0.08 |
| B: + letGo 0.5 | 0.159 | 0.075 | +0.01 | −0.14 | +0.69 |
| E: + letGo 0.3, no bridge | 0.159 | 0.066 | +0.37 | −0.20 | +1.11 |
| letGo 0, no bridge | 0.156 | 0.067 | +0.59 | −0.24 | +1.40 |

Reach 10–40 s and closing 30–120 s change little. Bench (held races, each with its own vELO weight,
fitted on training races):

| | Start | 25 % | 50 % | Mean | vELO share at the start |
|---|---|---|---|---|---|
| W2 | 0.155 | 0.155 | 0.142 | 0.1224 | 38 % |
| W3 (step 1) | 0.158 | 0.156 | 0.142 | 0.1236 | 62 % |
| A | 0.157 | 0.154 | 0.144 | 0.1241 | 63 % |
| B | 0.156 | 0.150 | 0.139 | 0.1220 | 56 % |
| E | 0.156 | 0.149 | 0.139 | 0.1215 | 51 % |

E alone ranks teams better at the start (Brier 0.179 against W3's 0.190), so it needs less vELO.
Not shipped yet: the front group is too big late and the line has too few groups (the finale's
splits are missing), and R2 (step 3) refits the same parameters. E is where step 3 starts.

**3. R2: rivals' answer by how long and how hard the move is (a day).**
Make `letGo` and `bridge` depend on how hard the move is against the chaser's own power, and on
how long it has been going: riders follow a hard move less as it drags on, and a long solo is let
go more. Fit 4–6 parameters by minimising the attack-replay Brier at +60 / +180 / +300 s (a
gradient-free search, like Nelder–Mead, about 30 evaluations of 4 minutes each).
- Targets: the two residuals in the table above.
- Check: the 248 unseen races, by bucket.
- Add the line as a fourth horizon, and counter-attacks: a rider who caught a move goes again.

**Done (TASK-25, 4 Nov): R2, now W3's default with regroup.** What was tried, in order:
- **The fight for the wheel fading with the move's age** (`react.fightS`). It works as meant (a minute
  into a 2-minute move at 160 % of CP the attacker leads by 8 s instead of 4, the rivals keep 98 % of
  their W′ instead of 68 %), but on its own it moves neither yardstick.
- **Closing more slowly on a group with a move under way.** It did nothing. Regroup's target speed is
  the group ahead's speed plus the closing; while a move is on, that is the attacker's speed, which a
  group in the draft can hold. So it held every move, however slowly it closed.
- **Without regroup, long moves match real ones** (2 min+, clear at +60 s: 0.21 against a real 0.23)
  and short ones stick far too often. **With it, long ones die** (0.04).
- So **`regroup.letMovesGo`**: no regrouping with a group that has a move under way in it. The move
  is chased as usual and regrouped with once it is over: a short one ends close and is brought back,
  a long one ends out of reach.

Grid with `letMovesGo` (fit races and training races):

| Setting | Attack-replay | Long moves +60 s (real 0.23) | Regroup error | Groups real − sim | Front | Line |
|---|---|---|---|---|---|---|
| W3 as first shipped (R1) | 0.177 | 0.06 | 0.122 | −1.19 | +0.06 | −0.72 |
| E (step 2) | 0.159 | 0.04 | 0.066 | +0.37 | −0.20 | +1.11 |
| letGo 0.3 | 0.165 | 0.19 | 0.129 | +0.39 | −0.16 | +1.25 |
| **letGo 1, fightS 30 (R2)** | **0.159** | **0.13** | **0.072** | **−0.23** | **−0.09** | **+0.50** |
| letGo 1.5, fightS 20 | 0.158 | 0.12 | 0.078 | −0.38 | −0.08 | +0.35 |
| letGo 1, fightS 30, bridge ×1.5 | 0.159 | 0.08 | 0.072 | −0.23 | −0.10 | +0.49 |

**Checked on races not fitted on.**
- Attack-replay, 250 check races: summed Brier 0.195 → 0.171. Long moves at +60 s 0.06 → 0.15
  (real 0.22); moves above 180 % at +180 s 0.11 → 0.03 (real 0.05).
- Groups, held races: regroup error 0.132 → 0.070; groups real − sim −1.17 → −0.22; line −0.67 →
  +0.53; the front group's share 0.05 too small → 0.11 too big.
- Bench, held races, with its own vELO weight (60 / 36 / 21 / 8 / 2 / 2 %): mean Brier 0.1231
  against W3 as first shipped 0.1233 (paired −0.0002 [−0.0033, +0.0026]) and W2 0.1221 (+0.0010
  [−0.0024, +0.0043]). Level.

**Find a plan on the 8 real fixtures** (doc-4's setup), best plan against no plan, re-ridden: 0 to
+9.3 points (W3 as first shipped: 0 to +12.5). Part of it is the larger vELO share (step 1, about
×0.65), the rest R2: with regroup an early move no longer leaves the race in pieces. The winner is
still an early short flat-out attack with the team on the wheel. In real races underdogs with a hard
early attack beat their forecast by +7 points (±6).

**Still off.**
- Long moves stay away 10 s+ at +180 s too rarely (2 min+: real 0.19, sim 0.07).
- Short moves stick a little too often while they last (all moves at +60 s: real 0.056, sim 0.073).
- The finale's splits are missing (pairs splitting at 65–85 %: real 0.03–0.05, sim 0.015–0.03),
  so the front group is too big late. A fatigue effect over the race (riders fading with the work
  already done) is the likely missing piece: a step of its own.

**4. The riders' own attacks: what they cost and what they win (a day).**
Real races can't say what a rider would have done without attacking, but they can say what
followed:
- the attacker's place at the line against riders of the same strength in the same race;
- the attacker's W′ (from the power stream) 2 minutes after the attack.

Ride the same real attacks in the sim (attack-replay) and compare the attacker's place and W′
afterwards. If the sim's attacker pays more, reduce the cost (the jump to the wheel `JUMP_S`, W′
recovery) or how often attacks happen (`attackPerKm`). Then a plan's "don't attack" stops being
free points.

**Done (TASK-26, 4 Nov): CP and W′ × 1.065, now W3's default (W3 before it is `W3_R2`).**
attack-replay now records, for each real first move, the attacker's W′ 2 minutes after it (real:
Skiba's balance from the power stream with the scouted CP and W′) and their place at the line, real
and sim, each against the sim ridden from the same second without the move (paired draws). The
attacker's group-mates, real against the same no-move runs, are the control.

What the move cost the attacker, place as a share of the field (0 first, 1 last), 150 fit races:

| | W′ 2 min after, real | W′, sim | Real − no move | Mates (control) | Sim − no move |
|---|---|---|---|---|---|
| W3_R2, all moves | 0.15 | 0.27 | −0.011 ±0.009 | −0.005 ±0.002 | **+0.017** ±0.003 |
| W3_R2, 2 min+ | −0.18 | 0.27 | −0.075 | +0.010 | +0.045 |
| × 1.065, all moves | 0.41 | 0.35 | −0.011 | −0.005 | **+0.006** ±0.002 |
| × 1.065, 45–120 s | 0.32 | 0.31 | | | +0.007 |
| × 1.065, 2 min+ | 0.22 | 0.21 | | | +0.024 |

- **Real attacks cost nothing measurable; the sim's cost 0.2 places in 10.** With the scouted
  numbers real riders are below zero W′ after long moves and race on; in the sim a rider at 0 holds
  CP and no more. The scouted CP and W′ are a little low for race day.
- **× 1.065 makes real and sim W′ after the move agree** in every duration bucket.
  - W′ alone × 1.3 does less (cost +0.013).
  - × 1.10 cuts the cost about as much (+0.005), but the bench is worse.
- **A bug on the way:** the scales reached only riders with power bests, not those from zFTP or the
  category's typical numbers. That shifted strengths within the field, and the sim alone ranked
  teams worse (paired +0.0034 [+0.0004, +0.0066]). Fixed: every rider is scaled.

Checks, × 1.065 against W3_R2:
- **Attack-replay**, summed Brier: 0.159 → 0.153 on the fit races; 0.171 → 0.161 on the 250 check
  races (cost there +0.017 → +0.008, real −0.027, mates −0.001).
- **Groups** (training races): about the same. Regroup error 0.072 / 0.073, groups real − sim −0.23
  → −0.17, line +0.50 → +0.63.
- **Bench**, held races:
  - sim alone 0.1318 → 0.1321, paired +0.0003 [−0.0009, +0.0015];
  - with its own vELO weight (61 / 37 / 23 / 9 / 2 / 2 %), 0.1227 → 0.1228. Level.
- **The 8 fixtures:**
  - letting the riders with roles still attack costs a found plan +0.41 points on average (W3_R2
    +0.74). For 5728115's sprint plan that is still +2.3: all of its gain.
  - A do-nothing plan (one easy 10 s at CP): −2.0 to +0.6 points, mean −0.4 (W3_R2 −0.9).

**Still off.**
- Long moves are caught more often (2 min+, clear at +60 s: real 0.23, W3_R2 0.13, now 0.06;
  check races 0.22 / 0.15 / 0.07). Stronger chasers close faster. The next thing to fit is R2's
  `fightS`, on top of the new strengths.
- Part of the cost is left (+0.006 to +0.008, real about 0). So silencing riders with roles is
  still worth a little, and a sprint plan still gains from it.

**Follow-up (TASK-28, 5 Nov): long moves, no change to the default.**

Refitting R2 on the stronger riders, 150 fit races (W3: summed Brier 0.1525, long moves clear at
+60 s 0.06 against a real 0.23, all moves 0.048 against 0.056):

| Setting | Brier | All at +60 s | Long at +60 s | 2 min+ ≥10 s at +180 s (real 0.19) |
|---|---|---|---|---|
| W3 | 0.1525 | 0.048 | 0.06 | 0.047 |
| letGo 1, fightS 15 | 0.1530 | 0.059 | 0.10 | 0.046 |
| letGo 1.5, fightS 10 | 0.1522 | 0.058 | 0.10 | 0.044 |
| letGo 0.5, fightS 15 | 0.1534 | 0.071 | 0.12 | 0.049 |
| Pace on the scouted CP | 0.1524 | 0.060 | 0.09 | 0.063 |
| … and chase 0 | 0.1571 | 0.079 | 0.13 | 0.104 |
| … and chase 0, fightS 15 | 0.1643 | 0.103 | 0.19 | 0.117 |

- **The reaction can't tell a long move from a short one.** Everything that lets long moves go more
  also makes short ones stick, and the Brier gets worse. Part of the gap is how the moves are picked:
  a real move often lasts 2 minutes *because* it got clear, and the sim, riding the same watts, can't
  know that. R2 stays as it is.
- **The pace on the scouted CP** (`paceOnScouted`): the pace table was fitted as power ÷ scouted CP,
  so with × 1.065 the bunch rides 6.5 % more watts. On the scouted CP:
  - Better:
    - 250 check races: Brier level (0.1613), long moves at +60 s 0.07 → 0.10, attack cost +0.008 →
      +0.003;
    - bench, sim alone: 0.1321 → 0.1309, start paired −0.0070 [−0.0121, −0.0021];
    - mixed: level (0.1229 against 0.1228, vELO's weight at the start 0.56).
  - Worse: groups (training races). Groups reach the line together too often (real − sim +0.63 →
    +1.25), and the regroup error rises from 0.073 to 0.080.
  - Basing the riders' own attacks on the scouted CP too changes nothing.
  - **Off by default** until the finale's splits are in (the fatigue step). With them it is worth
    trying again.

**Follow-up 2 (TASK-29, 5 Nov): fatigue, no change to the default.**
`fatigue: {k, floor}` (engine.ts `cpNow`): CP falls by k for each W′ spent above CP so far, down to
the floor (default 0.8), in the W′ balance and the most a rider can put out. The pace table is
untouched: it already holds the average fading. A live start counts the real work above CP up to
that second.

Groups (training races; real splits at 65 / 85 %: 0.046 / 0.032):

| Setting | Regroup error | Groups | Front | Line | Splits 40 / 65 / 85 % |
|---|---|---|---|---|---|
| W3 | 0.073 | −0.17 | −0.10 | +0.63 | 0.036 / 0.028 / 0.013 |
| Fatigue 0.02 | 0.077 | −0.37 | −0.06 | −0.08 | 0.042 / 0.031 / 0.016 |
| Fatigue 0.04 | 0.082 | −0.51 | −0.03 | −0.55 | 0.047 / 0.034 / 0.020 |
| Scouted-CP pace + fatigue 0.02 | 0.086 | −0.05 | −0.11 | +0.54 | 0.039 / 0.032 / 0.018 |
| **Scouted-CP pace + fatigue 0.04** | 0.078 | −0.23 | −0.08 | −0.12 | 0.045 / 0.036 / 0.021 |
| Scouted-CP pace + fatigue 0.08 | 0.075 | −0.44 | −0.03 | −0.52 | 0.054 / 0.039 / 0.023 |

**Groups at the line come right; everything else gets a little worse.**
- Attack-replay, 250 check races: 0.1613 → 0.1624 (fatigue 0.02) and 0.1647 (pace + fatigue
  0.04). The attack cost goes back up to +0.008 / +0.009.
- Bench, held races, mixed with vELO: level (0.1229 and 0.1230 against 0.1228).
- Bench, sim alone at the start, paired: fatigue 0.02 +0.0027 [+0.0001, +0.0054], worse; pace +
  fatigue 0.04 −0.0015 [−0.0046, +0.0015].
- Too many splits at 40 %: fatigue splits the field everywhere, not only late.

Fatigue stays off. A fatigue that bites only late, from total work (kJ/kg) rather than W′ spent,
may suit the finale better; that would be a step of its own. Sim generations and these numbers side
by side: the "Sim generations, W0 to W3" dashboard.

**5. A real-race check of plan effects (a day).**
Find the moves the search recommends in real races: an underdog's hard attack in the first 15 %
with teammates on the wheel, or flat out up a climb with the team. Compare races where a team
made the move against matched races where it didn't. Match on the vELO forecast, the route, the
riders' recent form (from their digests), and whether the team made any early efforts at all.
Then, for those real moves, ride the race from the second before them in the sim, with and without
the move (live mode, paired draws). That gives the sim's predicted gain for each real move.
- Calibration: binned, does a predicted gain of +10 points show up as about +10 in the matched
  real races?
- Output: one number per move type for the search window ("the sim's gains for moves like this
  have held up in real races: yes / partly / no").

**Done (TASK-27, 5 Nov): mostly yes; early moves untested; the verdicts are in the search window.**
attack-replay now records the attacker's team at the line: its share of the points and win / draw /
loss, real, and the sim with and without the move (40 paired runs each, a random draw of up to 10
moves per race). Run on the 2,458 training races: 22,706 moves in 2,437 races.
`scripts/realcheck-calib.py` scores it.
- **Predicted gain** = sim with − sim without. **Real gain** = real − sim without.
- 40 runs make each prediction noisy, which flattens a plain slope of real on predicted. So half the
  runs predict and the other half checks.

All moves, win chance in points:
- The sim predicts −0.2 on average; real moves earned +0.7 [+0.1, +1.3]. Riders attack when they feel
  good, and the sim doesn't know that. Each kind's average real gain is taken as this baseline below.
- Real gain on predicted, slope 0.47 [0.17, 0.76]; held races 0.91 [0.24, 1.57]. Moves the sim
  rates better did better in real races, by half to all of the predicted difference.
- **Moves the sim says gain** (half A ≥ +2.5): half B predicts +1.7; they earned +3.1 [+1.9, +4.3],
  +2.4 over the baseline. **Their gains hold up.**
- **Moves the sim says lose** (half A ≤ −2.5): predicted −2.2; they earned −0.5 [−1.6, +0.6], −1.2
  over the baseline. **The sim's losses are about twice the real ones.** Same as step 4: attacks
  still cost a little too much.

By kind, moves the sim says gain (predicted; real over the kind's baseline, 95 % range):

| Kind (first that fits) | Moves | Predicted | Real | Verdict |
|---|---|---|---|---|
| Climb (3 %+ average) | 1,330 | +2.0 | +2.6 [+0.5, +4.9] | held up |
| Long (2 min+) | 209 | +2.2 | +3.0 [−2.4, +8.0] | partly (few, wide) |
| Mid-race (15–75 %) | 3,900 | +1.2 | +2.3 [+0.8, +3.9] | held up |
| Last quarter | 771 | +5.3 | +2.6 [−0.3, +5.7] | partly (about half) |
| First 15 % | 823 | +0.2 | +2.4 [−0.5, +5.1] | untested |

- **Early moves can't be checked.** The sim predicts almost nothing for real early moves, so real
  races can't back the big gains the search finds there (+9 points on the fixtures for an early
  short flat-out attack with the team on the wheel).
  - Real early hard attacks with teammates in the group: +0.8 [−2.0, +3.3] (590 races); held
    races +7.9 [+1.2, +14.5] (93 races).
  - Underdogs among them: +0.1 [−4.1, +4.3] (281 races). The "+7 ± 6" of doc-4 doesn't hold up on more races.
- The flags in the search window classify the plan's own attacks the same way
  (`src/kernel/plan/realcheck.ts`; a "to the top" move on a 2.5 % climb is mid-race). Sprints and
  orders aren't checked (step 6).

**6. Sprint plans (half a day).**
The search moves launch distances (150–600 m) and lead-outs. The sprint model doesn't know about
either: the order comes from the HUD's sprint logit. Real data (the digests' sprint start, to-line
distance and place, 2,700 races) can say whether launching earlier or later than a rider usually
does changes their place in their group's sprint. If it does, add launch distance against the
rider's usual one as an input to the sprint order; if not, take sprint plans out of the search's
moves by default.

**Done (TASK-30, 5 Nov): neither matters; sprint plans are off by default in the search.**

Real sprints from the riders' digests: 15,236 sprints by 2,611 riders in 3,744 races, 12,245 by
riders with 4+ other sprints. Outcome: place in the sprint group (share, 0 first) against the
rider's own average in their other sprints, which controls for how strong a sprinter they are.

- **Launch distance against the rider's usual** (median 467 m, middle half 326–671 m): +0.0001 of a
  place share per 100 m earlier, from −0.0021 to +0.0023 (rider-clustered). Flat in every band from
  200 m earlier to 200 m later; for the win, going far from one's usual either way is +0.03 worse.
- **Lead-out** (a teammate in the same group launched 30 m+ earlier, however they finished): +0.013
  [+0.003, +0.023] against the rider's average, slightly worse; launching first among teammates
  +0.000. Pairs of teammates in one group: the later launcher +0.017 worse than the earlier.
  - A first try that counted only lead-out riders who crossed behind showed −0.16. That definition
    builds the result in.

The sim (8 fixtures, a pure sprint plan for the team's best 15 s rider, launches at 150 / 300 /
600 m, with and without a lead-out, 800 paired runs):
- With the riders' own attacks left on, every variant gains −0.3 to +0.3 points, and the launch
  distance changes nothing. W2's sprint order is the HUD's logit plus luck, set at 1 km to go.
- With them silenced (as a plan does), −1.4 to +2.2 points. A sprint plan's whole gain is its
  sprinter and lead-out making no attacks: step 4's leftover attack cost, not the sprint.

So:
- The search leaves sprint plans out unless asked for (the "Sprint plan" chip says why).
- The builder's sprint editor says what real sprints show.
- A contender with a sprint plan carries a "Sprint · no effect" flag.

**7. Faster search (half a day).**
`scoreRange` records every checkpoint for every rider in every run, and the search uses none of
them. A light record (finish times only) and fewer allocations should give 20–30 % more runs per
second: more generations, or a deeper search in the same time.

**Done (TASK-31, 5 Nov): 21 % more runs per second, the same results.**
`scripts/search-bench.ts` times the search's scoring (`scoreRange`) on the 8 fixtures, with no plan
and with each race's found plan, 200 runs each, and prints a checksum of every run's result.
Before: 214 runs/s. After: 260 runs/s. The checksum is unchanged (612085459).

The checkpoint record the plan blamed cost little (about 2 %). A profile showed where the time went:
- **W2's tracker** (`push`, 12 % → 6 %): 20 decays per rider and second, now unrolled. The same
  arithmetic, since a fade of 1 is a plain sum.
- **The pace table** (`lookup`, 4 %): looked up once per group and second (`paceF`), not once per
  rider. Grade, race share and group size are the group's.
- **"A move under way in the group"** (`attackIn`): once per group and second, worked out again when a
  move starts or ends (`movesChanged`).
- **Light runs** for the search (`raceRun(…, light)`): no checkpoints, no per-rider crossing calls.
  A test checks they finish exactly as full runs do.
- **"Who's up the road"** (`ahead`) as bits, without an object per call.

What's left is the engine's physics (`step`, 13 %) and the riders' policy (17 %).

## What would be W4
Steps 1–4 change the sim: refit vELO's share, add `regroup` and R2, and change what attacks cost.
Steps 5–7 are checks and speed. W4 ships when:
- the attack-replay and the group-structure yardstick both match real races on unseen races;
- the bench is no worse than W2's at the start;
- a do-nothing plan gains nothing (within the noise) on the 8 real fixtures of doc-4.

## Still open (6 Nov)
Steps 1–7 are done. The current W3 (W2 + R2 + regroup, CP and W′ × 1.065) is still off here:

| Open | Measured as | W3 now | Target |
|---|---|---|---|
| Long moves caught too often | 2 min+ moves clear at +60 s, check races | 0.07 | 0.22 |
| Too few groups at the line | real − sim | +0.63 | 0 |
| Late splits missing | pairs splitting at 85 % | 0.013 | 0.032 |
| Attacks still cost a little | attacker's place, sim − no move | +0.006 | about 0 |
| Predicted losses too big | moves the sim says lose, win points | −2.2 | −1.2 (real) |
| Early attacks untested | sim's gain for real early moves it says gain, win points | +0.2 | +2.4 (real) |
| Start ranking behind W2 | Brier at the start, with vELO | 0.1573 | 0.1534 (W2) |
| Team orders not checked | no real-race check yet | | |

Of the W4 conditions:
- Attack-replay and the group yardstick on unseen races: closer, not there (above).
- The bench no worse than W2's at the start: not met (0.1573 against 0.1534).
- A do-nothing plan gains nothing on the 8 fixtures: met (−0.4 points).

Candidates for next:
- Fatigue that bites late, from total work (kJ/kg), for the line and the late splits. Then the
  scouted-CP pace on top, which ranked the start better (sim alone −0.007).
- Why the search's early flat-out attacks gain up to 9 points when real early moves gain the sim
  nothing.
- A real-race check of team orders.

The "Sim generations, W0 to W3" dashboard has all of this side by side.


## Who works in a group (6 Nov, TASK-32, TASK-33)
The sim shares a group's wind out evenly. Real groups don't: in 1,477 crawled races (rider-seconds
in groups of 3+, flat, 300 m to 90 % of the race), against the rider's own group that second:

| | In the wind | %CP |
|---|---|---|
| Strongest third by CP/kg in the group | +9 % | −3.1 % |
| Weakest third | −7 % | +3.6 % |
| Teammate up the road, no rival there | −3 % | −1.7 % |
| Rival up the road, no teammate there | +2 % | +1.4 % |

The wind costs little: 87 % of CP in it, 84 % sheltered. The strong pull, the weak suffer just
holding the wheel. Sitting in for a teammate up the road is real but small (−1.7 %; the sim's
SIT_IN rides 15 % easier). Who sits in the wind is chance race to race (R² 0.02 from earlier
races); what a rider pays against their group repeats (R² 0.29 from their last 10 races).

A better CP takes that away only for riders without power data (their CP is the category's,
±13 %); for the others (91 %) it stays (carry-over 0.54–0.62 with a CP from their earlier races'
power, which hardly differs from the scouted one: median ±1–2 %). Drag, power-curve shape and wind
share don't explain it either.

**Built.** Each race's digest now has the rider's best 20 minutes (`best20W`) and their effort offset
(`effortOffset`, `plan/effort.ts`): their power in groups of 3+ on the flat over what the sim's
physics says their speed costs them (`aeroShare` for the group's size), against the race's median.
It repeats better than the %CP habit: carry-over 0.61 / 0.77 / 0.87 with 1–2 / 3–4 / 8–10 earlier
races (R² 0.32–0.41), 5–95 % from −10 % to +10 %. Two switches, off:
- `cpFromRaces` (TASK-32): a rider with no power data and 3+ earlier races rides on the median of
  their best 20 minutes (× 0.994, its ratio to the fitted CP of riders with both).
- `effortHabit: {k, solo?}` (TASK-33): each rider pays the physics' cost times 1 + their mean offset,
  shrunk by k races' worth (1.2) towards 0; in groups, or everywhere with `solo`.

**Checked** (the yardsticks take `HISTORY`: the riders' CP and effort from these digests, behaviour
as it is):

| | W3 | `cpFromRaces` | `effortHabit` | `effortHabit` solo |
|---|---|---|---|---|
| Bench, sim alone, mean Brier: held (307) | 0.1321 | 0.1321 | 0.1300 | 0.1303 |
| … paired Δ, training races (2,458) | | ±0.0000 | −0.0036 [−0.0053, −0.0019] | −0.0036 |
| … at the start, training races | | ±0.0000 | −0.0079 [−0.0115, −0.0045] | −0.0083 |
| Bench with vELO (as shipped), held | 0.1228 | 0.1228 | 0.1226 | 0.1228 |
| Groups at the line (real − sim) / late splits | +0.63 / 0.013 | | +0.63 / 0.013 | |
| Attack replay: W′ after 2 min (real 0.423) / move cost | 0.343 / +0.007 | | 0.326 / +0.008 | |

- `cpFromRaces` changes nothing: the bench's riders without power data rarely have 3 races with
  power in the 90 days before (22 of 220).
- `effortHabit` ranks the sim alone better at the start (the training races' gain is clear, the held
  races' points the same way within the noise), but vELO already knows it: blended as shipped, no
  gain. It leaves the groups as they were, and riders end moves with a little less W′ (further from
  real). Both stay off.

**Removed (6 Nov).** Neither earned its keep, so both switches, the digest fields and `plan/effort.ts`
are gone again (reverted 181761e); the measurements above stand.

## Teammate up the road: the chase, not the sitting in (6 Nov)
Chasing groups of 2+ on the flat, 3–60 s behind the next group, real against W3 (885 crawled races,
4 runs each). Effort as % of CP; the gap's change over 60 s; caught within 60 s:

| Chasing group, gap 3–20 s | Real | W3 |
|---|---|---|
| Both teams up the road | 85 %, +1.6 s, 10 % | 104 %, +0.4 s, 10 % |
| One team up the road, both in the group | 86 %, +1.4 s, 8 % | 113 %, −1.7 s, 29 % |
| One team up the road, only its riders in the group | 90 %, −0.4 s, 17 % | 84 %, +1.5 s, 4 % |
| Front groups (reference) | 83–86 % | 92–93 % |

Inside the group riders with a teammate up the road ride 1.1–1.6 % below it, the others about as
much above (the sim twice that, small either way). The difference is the chase: real groups don't
chase harder for having only rivals up the road, and close small gaps no harder than at 20–60 s;
W3's regroup (within 20 s, closed in 60 s) and its chase (+15 % with only rivals up the road) catch
a one-team break 3–4 times as often, and the situation is 5 times rarer in the sim than in real races.
Riders with only teammates up the road do close small gaps in real races; W3 sits them in.

**Factorial** (`tmp` scripts; chase yardstick 1,800 races × 3 runs, group yardstick 250 training
races × 20 runs, attack replay on the 250 check races): S, no chase for having only rivals up the
road (`react.chase` 0); R, regroup closing in 60 s, 180 s, or off; M, riders with only teammates up
the road ride up too (`regroup.sitters`, new); D, the pace on the scouted CP (`paceOnScouted`).

- **Regroup decides most of it, and masks the rest.** Off: no excess chase (one-team break 98 %,
  caught 8 %), but too many groups at the line (−1.08 against W3's +0.60), moves gain (cost −0.02)
  and stay clear too often (0.08–0.13 at +180 s against 0.056). Closing in 180 s instead of 60 s
  changes almost nothing: what matters is how near counts as within reach (reachS).
- **S shows only with regroup narrowed or off** (one-team breaks as often as real, ×1.15, with regroup
  off; ×0.18–0.20 with it on).
- **D brings the front groups to real effort (93 → 88 %) and moves to real W′ (0.34 → 0.41)**, but with
  regroup at 20 s the fresher chasers catch everything: groups at the line +1.19, regroup error
  0.056 → 0.094. With regroup within 5 s its line penalty mostly goes (+0.56).
- **M works as meant** (groups of riders with teammates up the road: caught 4 → 10 %, one-team
  breaks caught 29 → 16 %) and does no harm elsewhere, but with D it overshoots (32 %).

Then regroup within 10 and 5 s, with S and M, with and without D:

| | Real | W3 | S+M, within 5 s | S+M, within 5 s, D |
|---|---|---|---|---|
| One team up the road, gap ≤ 20 s: effort, gap, caught | 86 %, +1.5 s, 8 % | 114 %, −1.6 s, 29 % | 93 %, +1.4 s, 8 % | 88 %, +1.0 s, 11 % |
| Riders with teammates up the road, caught | 17 % | 4 % | 7 % | 10 % |
| Front groups' effort | 86 % | 93 % | 93 % | 88 % |
| Groups at the line (real − sim) / regroup error | 0 | +0.60 / 0.056 | +0.26 / 0.068 | +0.56 / 0.094 |
| Splits at 85 % (real 0.027 on these races) | | 0.016 | 0.018 | 0.020 |
| Attack replay: W′ after (real 0.423) / cost / long moves at +60 s (0.22) / clear at +180 s (0.056) | | 0.343 / +0.007 / 0.07 / 0.031 | 0.401 / −0.001 / 0.11 / 0.052 | 0.468 / −0.004 / 0.16 / 0.062 |
| Bench, sim alone, paired Δ, training races (2,458): mean / start | | | −0.0028 [−0.0036, −0.0019] / +0.0002 | −0.0052 [−0.0064, −0.0041] / −0.0042 [−0.0059, −0.0027] |
| … held races (307): mean / start | | 0.1321 / 0.189 | −0.0022 / +0.0009 | −0.0036 / −0.0053 [−0.0101, −0.0008] |
| Bench with vELO (as shipped), held: mean / start | | 0.1228 / 0.157 | 0.1207 / 0.158 | 0.1208 / 0.157 |

Both are better than W3 almost everywhere, with vELO by 0.002 (from 50 % of the race on: 0.136
against 0.141 at 50 %, 0.107 against 0.113 at 75 %). Without D the groups are nearer the real ones;
with it the moves and the sim alone's start. The start with vELO is unchanged (W4's condition
against W2's 0.1534 still not met).

**From earlier races?** (6 Nov) Not per rider or team: chasing is the situation's, not a habit. Over
all crawled races (134,719 rider-races, 1.97 million chase samples every 5 s), a rider's effort
chasing a small gap against their own effort in the front group repeats little from their last 10
races (carry-over 0.24, R² 0.015; with only rivals up the road 0.12, with only teammates 0.10), a
team's no more (0.29 / 0.20, R² ≤ 0.013). Whether a chasing group closes the gap within a minute: the
gap alone R² 0.121, with its riders' earlier chasing 0.121 (the digests' closes per race no better).
On average real riders ride 3.1 % above their front-group effort chasing with only rivals up the
road, 1.7 % below with only teammates there.

So one set of values for everyone, fitted on the real races: regroup's reach, with S and M on,
crosses the real groups at the line between 3 and 5 s (−0.27 / +0.26), the real share of moves still
clear at +180 s at about 4.5 s (0.073 / 0.052, real 0.056), and real one-team breaks caught (8 %) at
5 s; 7 and 10 s catch them too often (18 / 23 %). Reach 5 s it is.

**Done (TASK-34, 6 Nov): the default.** W3 is now W3_CP (the previous default) with R3 (no harder
chase for having only rivals up the road) and REGROUP_5 (within 5 s, riders with only teammates up
the road riding up too); its vELO weight refitted on its own runs: 0.61 / 0.36 / 0.20 / 0.08 / 0.02 /
0.02 from the start to 1.5 km out. The planner's passive and aggressive teams scale regroup's reach
(×0.5, ×1.5), since the side chase they scaled is gone.

| | W3_CP | W3 |
|---|---|---|
| Bench as shipped (its vELO runs), held races: start / mean Brier | 0.157 / 0.1234 | 0.157 / 0.1213 (W2 as built 0.155 / 0.1224) |
| Group yardstick, 2,458 training races: groups at the line, real − sim | +0.63 | +0.27 |
| … front group's share, bias / groups mid-race, bias / regroup error | −0.100 / −0.17 / 0.073 | −0.039 / −0.35 / 0.081 |
| … splits at 85 % (real 0.032) | 0.013 | 0.015 |
| Attack replay (check races): W′ after (real 0.423) / cost / long moves at +60 s (0.22) / clear at +180 s (0.056) | 0.343 / +0.007 / 0.07 / 0.031 | 0.401 / −0.001 / 0.11 / 0.052 |
| A do-nothing plan on the 8 fixtures, win points | −0.4 | −0.5 |

The best Wattson on the bench yet, through the race's middle (0.137 against 0.142 at 50 %, 0.107
against 0.115 at 75 %). The start stays at 0.157 against W2's 0.155, and the sim now has a few groups
too many mid-race (bias −0.35) where it had too few at the line.

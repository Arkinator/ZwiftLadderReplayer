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
| **Very long moves** (2 min or more) stay away too rarely | attack-replay, 151 moves on unseen races: clear at +60 s, real 0.22 against sim 0.06 | large, but few moves |
| **Very hard moves** (above 180 % of reference power) stay away too often | clear at +180 s, real 0.05 against sim 0.11 (202 moves) | the search likes these |
| **The start's win chance** got worse with R1 | bench Brier at the start 0.165 against W2's 0.155; 0.158 with W3's own vELO weight (step 1) | +0.010, now +0.004 |
| **How far the race breaks up** is never checked | runs inspected for the found plans show 5–8 groups in 10-rider races. The search's main lever (an early move by the underdog) works by reshuffling those groups | unknown |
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

**3. R2: rivals' answer by how long and how hard the move is (a day).**
Make `letGo` and `bridge` depend on how hard the move is against the chaser's own power, and on
how long it has been going: riders follow a hard move less as it drags on, and a long solo is let
go more. Fit 4–6 parameters by minimising the attack-replay Brier at +60 / +180 / +300 s (a
gradient-free search, like Nelder–Mead, about 30 evaluations of 4 minutes each).
- Targets: the two residuals in the table above.
- Check: the 248 unseen races, by bucket.
- Add the line as a fourth horizon, and counter-attacks: a rider who caught a move goes again.

**4. The riders' own attacks: what they cost and what they win (a day).**
Real races can't say what a rider would have done without attacking, but they can say what
followed:
- the attacker's place at the line against riders of the same strength in the same race;
- the attacker's W′ (from the power stream) 2 minutes after the attack.

Ride the same real attacks in the sim (attack-replay) and compare the attacker's place and W′
afterwards. If the sim's attacker pays more, reduce the cost (the jump to the wheel `JUMP_S`, W′
recovery) or how often attacks happen (`attackPerKm`). Then a plan's "don't attack" stops being
free points.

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

**6. Sprint plans (half a day).**
The search moves launch distances (150–600 m) and lead-outs. The sprint model doesn't know about
either: the order comes from the HUD's sprint logit. Real data (the digests' sprint start, to-line
distance and place, 2,700 races) can say whether launching earlier or later than a rider usually
does changes their place in their group's sprint. If it does, add launch distance against the
rider's usual one as an input to the sprint order; if not, take sprint plans out of the search's
moves by default.

**7. Faster search (half a day).**
`scoreRange` records every checkpoint for every rider in every run, and the search uses none of
them. A light record (finish times only) and fewer allocations should give 20–30 % more runs per
second: more generations, or a deeper search in the same time.

## What would be W4
Steps 1–4 change the sim: refit vELO's share, add `regroup` and R2, and change what attacks cost.
Steps 5–7 are checks and speed. W4 ships when:
- the attack-replay and the group-structure yardstick both match real races on unseen races;
- the bench is no worse than W2's at the start;
- a do-nothing plan gains nothing (within the noise) on the 8 real fixtures of doc-4.

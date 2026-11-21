---
id: doc-1
title: Race Planner overview
type: specification
created_date: '2026-10-26 07:07'
---


# Race Planner

The captain proposes a tactic for a scouted fixture (a hard test on a climb, an attack, team orders, a sprint plan) and sees how it is likely to play out: ~1,000 simulated races, each paired with a baseline race (no plan: steady riding, then the sprint) on the same random form draw. All answers are statistical and compared against the baseline.

## References

- Design (Claude Design canvas "Wattson Race Planner"): https://claude.ai/artifact/JACAKikaDTdx5KGitMhx9r
  - Local copy: `backlog/docs/race-planner/design/`
    - `Main.dc.html`: A, the dense dashboard (the Plan tab), 1440 wide
    - `PlanMobile.dc.html`: A at 390 wide
    - `Guided.dc.html`: B, the guided wizard
    - `InScout.dc.html`: C, the headline card next to the VS card, TEST buttons on climbs
    - `Compare.dc.html`: plans side by side
    - `States.dc.html`: no plan, running, hard-test result, hover, GUESSED / NO DATA, no profile
- Brief sent to Claude Design: `backlog/docs/race-planner/brief.md`

## Code it builds on

- Course: `src/kernel/scout/course.ts` (`RaceCourse`: km/alt profile at 240 points, laps, climbs, steepest 200 m); `interp`, `findClimbs` in `src/kernel/model/course.ts`
- Power: `fitCriticalPower`, `wPrimeBalance` in `src/kernel/model/wbal.ts` (fit durations 120/300/600/1200 s; W′ clamped 6–30 kJ; race bests make CP a lower bound, see `estimateEnergy`)
- Riders: `LineupRider` in `src/kernel/model/lineup.ts` (`bests.d30/d90/all`, keyed by seconds, W/kg and W; `roster.weightKg`, `racesPlayed`); `withBests` in `src/kernel/scout/bests.ts`
- Behaviour: `RaceDigest` in `src/kernel/scout/digest.ts` (attacks, follows + latency, closes, sprint `toLineM`, oppAttacksSeen/Followed, dropped, sheltered %)
- Baseline to agree with: `forecast()` in `src/kernel/scout/forecast.ts` (vELO, 11 − place, seeded mulberry32)
- UI host: `src/features/scout/ScoutView.tsx` (VS card), `RouteInfo.tsx`; sharing: `src/kernel/share/gist.ts`

## Model

- Pure TypeScript in `src/kernel/plan/`, no DOM, runnable in a Web Worker. WebAssembly only if measured too slow (looked at: not needed, see The worker).
- 1 Hz steps. Power → speed from gravity, rolling resistance and aero; riders in a group share the front and get a draft saving.
- Calibrated against ladder replays (`test/plan-replay.test.ts`, power vs speed every flat second): solo CdA 0.265 m² at 75 kg; a wheel saves ~12% of drag (far less than the textbook 30%: riders surge and shuffle).
- W′ balance per rider (Skiba, as in `wPrimeBalance`); a rider at 0 W′ is capped at CP.
- Groups as entities: split when a rider can't hold the group's pace, merge when one rides up to within 5 m of the next (or passes it).
- Seeded random; day-form noise per run; plan and baseline share the draw.
- Riders' AI from their digests (follow rate, latency, sprint launch); rival reaction passive / realistic / aggressive.
- Sprint resolved from 5–15 s power, W′ left, and noise; points 11 − place.

## Sim generations

The sim's presets live in `src/kernel/plan/options.ts`. Ladder Buddy's neural rider models are the V line (model-v2 … v5); this repo's sim is the W line and then X. M0–M5 in Ladder Buddy are milestones of its rider-model plan, not models.

| Name | Since | What it is |
|---|---|---|
| W0 | | The typical sim, a flat race spread (`{}`). |
| W1 | | Riders from their scouted race history (`W1`). |
| W2 | | The race model in `w2.ts`: drops, the sprint, the vELO blend. |
| X1 | 4 Nov | W2 with rivals answering moves as real ones (R1); first shipped as "W3". |
| X2 | 4 Nov | R2 and regrouping (TASK-24, 25). |
| X3 | 4 Nov | CP and W′ × 1.065 (TASK-26). |
| X4 | 6 Nov | No side chase, regroup within 5 s (TASK-34). |
| X5 | 10 Nov | The current sim: calibrated pace and drops by required power (TASK-37), then built on in place through TASK-73 (the selection model), TASK-76 (comebacks by gap band, moves' lengths and climbs' drops by their moves: TASK-74 and 75, retuned) TASK-79 (a move's picks ride on together, lone attackers ease, moves launched by the punchy, roll-offs by the stronger: TASK-77 and 78, retuned) and TASK-82 (crits let small groups go, the chase its pace near the group ahead with no gap held, fresh gaps ridden up, no sit-up over tops: TASK-80 and 81, retuned), and TASK-93 (the finish line and the riders' clocks from Zwift's finish times, TASK-91 and 92; draft and temperature refitted). |

Until 13 Nov X1–X5 were called W3_R1, W3_R2, W3_CP, W3_Q5 and W3; older tickets, docs and bench run names (`w3*` in `scripts/winchance-bench.py`) keep those names. X5 has changed in place since 10 Nov, so a commit pins an exact build (today: 257b535, TASK-93; before it 251183c, TASK-82, 7e51fdf, TASK-79, 989aca1, TASK-76, and ba8e929).

Not landed, on branches (retuned and gated in TASK-90, not landed): `task-86-retune` (95457e0: the run-in's pace by role, LATE, and front pairs
that split; TASK-83, 86), on it `task-87-wcost` (a move's outs fight for its wheel and may come back while it lasts, OUT_FIGHT;
TASK-87) on that `task-88-together` (a group's moves grow with its size as real ones do, MOVE_SIZE; TASK-88) and on that `task-89-finale` (the
run-in to a climb topping out inside the last km ridden as real ones are, LATE.lk; TASK-89). TASK-90 retuned them all and gated
them once against X5 at 251183c: +0.0007 (significant) on the 2,785 held races, not landed; the retuned build as gated is bb9cfe0 on
`task-90-retune`, which keeps TASK-83 to 89's foundations with MOVE_SIZE k 1.4 and OUT_FIGHT's shift recalibrated (doc-6 "TASK-90"). Since TASK-87 the sim's W′ is compared with real W′ read the same way (Skiba on the scouted CP and W′, unfloored: `lc`'s `wr`),
not the engine's balance on CP × 1.065 (doc-6 "TASK-87").

## Validation against replays

Every model step is checked against real races, not just unit tests. Saved replay pages (`replay1.html`, `replay3.html`, kept out of git) drive `test/plan-replay.test.ts`. More replays wanted, especially:
- bigger fields and climbing routes (climb grades from replay altitude are noisy);
- races with clear splits on a climb (for the hard test, TASK-2).

### Leg Snapper, raced (Innsbruckring, gist e92c29)

The first climb ridden flat out with everyone together at the foot (lap 1, 10 riders, the front at about their race 1-minute best). With the riders as they stood before it (shared race profiles, `test/plan-climb.test.ts`, needs `replay-gist-e92c29.zra`):

- The 2-parameter CP fit overstated W′ for a ~70 s climb: riders went 20 s too fast. W′ is now held to the 1-minute best.
- Riders without bests got B's typical numbers (fixtures carry no category); now Zwift's zFTP/zMAP before the race, then the profile's category. zMAP-derived W′ is capped at the category's typical W′, lowered to 130–180 J/kg from C/D riders' bests.
- Result: the two riders who crested first are in front; climb times within 9 s on average. Misses: two riders with only one earlier race climbed 20 s faster than their bests say.

### Baseline race, raced (TASK-3)

`test/plan-baseline.test.ts`: Innsbruckring (gist e92c29), 2 laps, 10 riders as they stood before the race.

| | Home – away | Rank ρ with the result |
|---|---|---|
| Real | 23 – 32 | |
| Baseline | 24.3 – 30.7 (away wins 96 %) | 0.27 |
| vELO forecast | 23.7 – 31.3 | 0.53 |

- The baseline has the right two riders on top and the score within 1.5 points; vELO orders the rest better. The two furthest off rode well under their numbers: Close at 86 % of his CP, Budenaers 9 % under his Zwift estimate. The light riders (Lamers, Innerd) are placed too low.
- What the replays showed on the way:
  - Drag scales with height as well as weight (body surface area, as Zwift does it): short, light riders have ~8 % less drag than weight alone gives. Now in `cdaOf`.
  - Riders put out ~1.5× their flat power on climbs over 2 % (5 replays); the baseline paces by grade.
  - The per-second physics holds on climbs too (power against the model within ±8 % by grade band, no bias by weight).
  - With each rider's in-race power, the baseline orders 5 replays at ρ 0.73 but spreads the field 2–3× too wide: real riders ride in groups far more (60–90 % of the race on a wheel for those behind). In-race power undercounts riders who sat in, so this check flatters no one.
- Eight shared races (same test, riders as they stood before each):

| Race | Real | Baseline (ρ) | vELO (ρ) |
|---|---|---|---|
| Innsbruckring | 23 – 32 | 24.3 – 30.7 (0.27) | 23.7 – 31.3 (0.53) |
| R.G.V., flat | 22 – 33 | 26.9 – 28.1 (0.71) | 30.0 – 25.0 (0.37) |
| Hell of the North, 7 riders | 15 – 30 | 21.7 – 27.3 (0.77) | 23.8 – 25.2 (0.71) |
| Mayan San Remo | 33 – 22 | 32.8 – 22.2 (0.43) | 25.4 – 29.6 (0.19) |
| Hudson Hustle | 21 – 34 | 22.8 – 32.2 (0.60) | 24.5 – 30.5 (0.89) |
| La Boucle | 38 – 17 | 34.2 – 20.8 (0.45) | 33.9 – 21.1 (0.64) |
| Innsbruckring (another) | 29 – 26 | 27.7 – 27.3 (−0.43) | 25.6 – 29.4 (−0.24) |
| Triple Twist | 28 – 27 | 23.0 – 32.0 (0.12) | 27.4 – 27.6 (0.39) |

  - The baseline has the winning team in 7 of 8 (vELO 4) and the score off by 3.1 points on average (vELO 4.6). Its only miss is a 1-point result.
  - vELO orders the riders a little better (mean ρ 0.44 against 0.37): it knows how each rider races; the baseline only their power.
  - The two together are the obvious next step: power for the team score, the rider's racing (TASK-4) for the order.

### How riders race (TASK-4)

`src/kernel/plan/behaviour.ts`: each rider's racing from their scouted races' digests: attacks per km, where (thirds, last 10 %) and on what (climbs), how long and how hard (share of CP); the share of opponents' attacks from their group they go with, and latency; readiness to close gaps (closes per race against the field's); sprint launch distance. Every number is shrunk towards the field's typical value by a few races' worth, so one race doesn't make a rider; under 10 races: GUESSED. The rivals' reaction (passive / realistic / aggressive) scales their follow and chase readiness by 0.5 / 1 / 1.5.

Field's typical racing, 77 riders in the 8 shared races: 1.55 attacks a race (0.074 per km), 34 s at 136 % of FTP, 44 % on climbs, 45 % still clear after 60 s; opponents' attacks followed 36 % (latency 7 s); 0.66 gaps closed a race; sprints launched 290 m out (quartiles 261–384).

The baseline with behaviour (`baseline(..., behaviour)`): each attack launched where the rider's plan for the run puts it (Poisson count, placed by their where and climb shares), with ≥ 50 % W′ and clear of their sprint; the others in the group go with it on their follow rate (teammates never, nor anyone under 25 % W′) or hold no more than their own pace on the attacker's wheel. A rider with only teammates up the road sits in (85 % of their pace, not setting the group's); with only opponents up the road they ride up to 15 % harder (× their readiness). Racing, a group rides climbs together too: only a move, or W′ running out, splits it.

What the 8 races showed (`test/plan-baseline.test.ts`, everyone at the field's typical racing; the shared races carry no earlier races to scout, so riders' own numbers can't be checked without hindsight):

- Racing as riders race: the winning team in 7 of 8 (unchanged), the score off by 3.1 (unchanged), rank ρ 0.41 (from 0.37; vELO 0.44).
- With each rider's racing taken from the race itself (hindsight, an upper bound): ρ 0.40, no better than typical. Behaviour moves the order little; power decides most of it.
- Two rules had to change on the way: riders letting an attack go held back only on the attacker's wheel, not in their own group after (else the group behind fell apart every second and never chased); and sitting in only with only teammates up the road (with both teams up the road, everyone behind sat in and no one chased).
- Still off: the front group at the line. The real second Innsbruckring ended in a sprint of 9 and Triple Twist of 4; the model has 1–2. Those riders averaged ~88 % of their CP, well under the 97 % pace: the model rides too hard for a race that stays together. Capping a group's pace at what everyone in it can hold changed nothing.
- To check riders' own racing without hindsight: scouting reports of the shared races (Scout the teams from the replay scouts the riders' races before it), shared as gists.
- Since TASK-5 each run draws from its own seed (so plan and baseline share it): the same 8 races give the winning team in 6 (the second Innsbruckring 27.4–27.6, a coin toss), off by 3.3, ρ 0.37; racing 7, 3.3, 0.37. Differences of ±0.04 in ρ are the draws, not the model.

## Plans (TASK-5)

`src/kernel/plan/racing.ts` rides one race (baseline or plan) with a recorder; `baseline.ts` and `plan.ts` sum runs up. `runPlan(course, riders, behaviours, plan, runs)` rides every run twice on the same draw (form on the day, sprint luck, where everyone would attack): no plan, then the plan.

Moves (`Move` in plan.ts):
- **Attack:** riders, from a km, at W/kg or a share of CP, steady or ramping 85→115 %, to a point (the top) or for seconds. The others in the attacker's group go with it on their follow rate (`cover` orders always, `chase X` orders when X attacks; teammates never).
- **Team orders** from a km: protect a teammate (no following; waits if they're dropped; they sit in on the protector's wheel), cover (goes with every rival attack), chase a rival (follows their attacks, rides 30 % over pace while they're up the road), sit in (85 % of pace, never sets the pace or follows), free (as they race). Riders with a role don't attack on their own.
- **Sprint:** the sprinter launches at the set distance; the lead-out riders go flat out for the last 400 m before it, with the sprinter in their group.

What the panels get (`PlanResult`): team points and win/draw/loss for plan and baseline; the focus rider's points; paired runs better/worse and the mean points difference with its standard error; the groups at the key point (end of the first attack), judged against the group the attack was launched from: a split (rivals shaken off), together (every rival still there), or the attacker dropped, each with its gap and how often it stays away; the share it sticks; why it fails (caught, and where; never split; W′ empty, and where; dropped); rivals' reactions (followed the attack, chased, sat in; chased and sat in in the baseline too); per rider places 1–10 and outside (plan and baseline), points, W′ at the key point and at the sprint, and who paid (12 points less W′ at the sprint or 25 less at the key point); the group timeline at 100 points along the course, plan and baseline (share of runs with 1/2/3/4+ groups, the gap front → next).

Verdict (`verdictOf`): **worth it** with the win chance up 5 points, or the team's points up 1 (a win already sure can't get surer), and the paired points difference more than 2 standard errors above 0; **don't** with the win chance down 2 points or the points more than 2 standard errors below; else **marginal**: no plan does about as well.

What it showed on the way (unit scenarios and the Issendorf fixture, Condors v Gold Diggers):
- Racing pace up a climb is already ~1.4× CP while W′ lasts (the grade pacing): an attack at 1.3× CP is slower than the bunch. Attacks have to be well above it, and on a 2 km climb that empties W′ whatever the intensity. The Plan tab should show the bunch's pace next to the attack's.
- Covering a rival who attacks a lot pays most (+1.1 team points in the scenario); a chase order mostly costs the chaser W′; a lead-out barely helps the sprinter (a wheel saves 12 % of drag in the model, as replays show) and costs everyone in the group W′.
- Issendorf: the Gold Diggers win every baseline run, so no plan can raise the win chance; Schleck attacking the last climb (1.5× CP to the top) splits his group in 79 % of runs, sticks in 66 %, +0.5 points for him, team unchanged: marginal.
- Speed (Node, laptop, 10 riders, 14 km): 1,000 baseline runs 2.1 s, 1,000 plan runs 2.7 s, both 4.8 s. Baseline runs depend only on the riders, behaviour and key point: `baseRuns` works them out once and `runPlan` reuses them while the plan is edited (TASK-6 keeps them in the worker).

## The worker (TASK-6)

The sim runs in a Web Worker (`features/plan/sim.worker.ts`, imported `?worker&inline`, so it travels inside the single-file page as a blob and works through the bookmarklet); the page talks to it through `SimClient` (`features/plan/simClient.ts`), the worker's side is `serve` in `kernel/plan/runner.ts`. Pages where a worker can't start run the same code on the page's thread, still in steps.

- The race (course, riders, behaviour) goes over once as a context; baseline and plan requests name it.
- Runs go in chunks (`rideRange` in plan.ts: runs k0 to k1 of the draws, baseline and/or plan; `planResult` sums them up), a progress message after each (n / runs); a newer request or a cancel stops the one running at its next chunk, and its promise resolves to null. The page keeps drawing.
- Helpers: the page starts `helpersFor(cores)` more workers of the same script (cores − 2, at most 7) and links each to the sim's worker by a MessageChannel; the sim's worker shares chunks of 10 runs out to them (two ahead each), rides chunks itself, and puts the runs back in order. Run k is the same whoever rides it (each draw takes one number from the master random, so a helper skips to k0), so the result is the same with any number of helpers (`test/plan-runner.test.ts`). No helpers if they can't start: the sim's worker rides everything.
- Baseline runs are kept per context, in the sim's worker (the last 4 key points/run counts): editing a plan only rides the plan's half. A new context (riders, reaction level) drops them.

Speed in Chrome (laptop, 14 cores, Issendorf fixture, 10 riders, 14.4 km, an attack on the last climb), the built page, 1,000 runs: the baseline 0.76 s, the first attack (both halves) 0.62 s, an edit after it 0.37 s; 1.9, 3.2 and 1.75 s on one thread. With 4 cores reported 0.96, 1.16 and 0.62 s; with 2 (no helpers) 1.67, 2.7 and 1.44 s. About a quarter of the one-thread gain is the engine and policy doing less each second (no allocations in the step, insertion sorts for nearly sorted groups and crossing times, no scan for protect orders when there are none); the results are the same to the bit.

WebAssembly, looked at (Oct 2026): the time goes into the policy (who attacks, follows, chases, sits in: branches over small arrays and objects, spread thin over a dozen functions), not arithmetic: about 120 ns per rider per race second, no line over 7 %. Porting `engine.ts` and `racing.ts` (~550 lines) would mean a second copy of the model to keep in step with every change to it, or moving the model and its tests out of TypeScript, and a wasm toolchain in the single-file build; for maybe 2–3× on one thread, where the helpers already give 4–5×. Not now; worth it only if races get much longer or bigger fields make even a sharded run slow.

## The Plan tab (TASK-7)

Design A (Main.dc.html, PlanMobile.dc.html), in `src/features/plan/`: `Planner.tsx` (the shell: plans, runs, theme, phone tabs), `Course.tsx` (profile control, move lane, group and gap timelines, hover readout), `Builder.tsx` (moves and their editors, opponent assumptions), `Results.tsx` (headline, groups after the move with a Sankey to the line, why it fails, rivals), `Riders.tsx`, and `planText.ts` (the editor's plan model and the words, tested in `test/plan-ui.test.ts`).

- Every edit re-runs the plan after 250 ms: 1,000 paired runs in the worker, with progress; the last result stays, dimmed. The race with no plan is a plan with no moves, which the engine now takes straight from the baseline runs, so it costs nothing once they are worked out.
- The hard test is a move type of the editor only: run on the page for its stretch, shown above the results, not part of the plan's runs.
- The attack editor shows the bunch's pace up the attack's climb (`paceOnGrade`, fresh), and warns when the attack is barely above it.
- Rivals race as their scouted races say (behaviour.ts), scaled by the reaction level; they have no plan of their own (no orders, lead-outs or protection). Riders of the plan's team without orders race the same way.
- States: no moves (the baseline headline), running (dimmed, progress bar), Guessed / No data flags and banner, no profile (the course taken as flat at the fixture's or the route's distance; climbs can't be picked or tested). Light and dark (the planner's own tokens, remembered in this browser); at 700 px and under, Result / Groups / Riders / Plan tabs, no sideways scroll at 390 px.
- Not yet: saving, sharing and comparing plans (TASK-9); plans live while the planner is open.

## In Scout: the plan card and TEST on the climbs (TASK-8)

A fixture's scouting has a row above the Team VS card (src/features/scout/PlanRow.tsx), in place of design C's three-column hero (the VS card is full width):

- **The course:** the race's profile with a TEST button over each climb, which opens the planner with a hard test on that climb (the one already in the plan if there is one). The active plan's attacks are pinned on it. On a phone the buttons are a row of chips above it.
- **The plan card (320 px):** one state at a time:
  - not yet (the scouting loading, or why it can't plan);
  - running (a progress bar, the last result dimmed);
  - no plan (the baseline's win chance, and a TEST on the last climb);
  - one plan against no plan (verdict, win chance and its change, the bars, team and focus points, how often it beats no plan, the move sticking, the main risk);
  - two or more plans side by side (win chance, team points, how often the move fails; which wins more often and which is the safer bet);
  - limited data (no profile: the course flat, plan the sprint).

To have the card from the start, the planner is mounted (hidden) once the scouting is in, rides the baseline in the background, and stays mounted while the scouting shows. Its plans now survive going back to Scout. It reports `PlanCardData` up through `onCard`, and TEST reaches it as `go` (a counter and the climb).

## Attacks with the initiative, and the profile menu (Oct 2026)

- An attack has teammates **in on it** (`followers`): told beforehand (on the team's voice chat), they are on the wheel when it goes. Two kinds: a **solo attack** (teammates let it go and sit in) and **attack, team follows** (the default; the menu offers both per rider, the editor a Solo / Team follows switch). Team follows: the whole team is told (a new attack lists every teammate; riders with orders or a sprint job do that instead, `toPlan`); leaving someone in the bunch is tucked away in a closed "Following" line at the end of the attack editor. Anyone else who goes with an attack, rivals and teammates not told, natural attacks too, is caught out and pays a **jump** to close the gap: `JUMP_S` (8 s) at the attacker's W/kg, their own CP's worth free, out of W′ when they react (racing.ts `react`). An assumption, not fitted to replays; the eight ridden races are unchanged by it (the winning team in 7, off by 3.3 points, ρ 0.39 from 0.37). It matters most where the followers are near their limit: on the test course, rivals covering a 1.9 × CP attack now crack in most runs (it sticks 87 % of runs, 37 % without the jump); at 1.6 × CP little changes (28 %, 23 %).
- The **profile menu**: right-click (a long press on a phone, as a sheet at the bottom) at any point of the profile: attack here by one of the plan's riders (to the top if on a climb, else a minute), sprint from here (in the last kilometre), team orders from here, a hard test. Several attacks are a right-click each.
- The **front-group strip** replaces the groups-count strip: riders of each team in the front group at each km, on average (yours above the line, theirs below), the baseline dashed; the hover readout says the same in numbers. The headline's bars say what they are: the share of runs each team wins, with the plan and with none.


## Moves judged, in a replay (Oct 2026)

The replay's **Moves** button, in the timeline bar (the More menu on a phone; not in open races, which have no teams), judges every attack and counter of a race already ridden (src/features/replay/Judge.tsx, src/kernel/plan/live.ts):

- **The race as it stood** at any second (`startAt`):
  - where everyone was (the map-matched distance, scaled to the sim course), grouped where riders are under `GROUP_GAP_S` apart;
  - each group's speed over the last 5 s;
  - each rider's W′ left, from their power so far against their CP and W′ from before the race;
  - riders already over the line keep their line time; riders whose data stops are out.
- **Riding on from there:** `raceRun` takes such a start. The rider's natural attacks before that point are skipped. Each moment is ridden 200 times on the usual draws (form on the day, sprint luck, the field's typical behaviour: a replay carries no earlier races to scout).
- **The curve:** 48 moments, evenly from the start to the first rider over the line. It shows home's chance to win (a draw counted half), shaded towards the team ahead, with the attacks as bands.
- **Each move** is three jobs, judged for the rider who made it (green good for them, red bad), with the team's numbers on hover:
  - **Did it work:** their team's win chance and their own expected points just before the move, against 30 s after its end (`AFTER_S`). What others did meanwhile counts too.
  - **Was it worth it:** the moment just before, ridden with the move forced (the rider at its mean power for its length, no one told) against without it, on the same draws: the rider's own points. This is the model's view of whether it was a good idea, however it went.
  - Each run keeps every rider's points as well as the teams' (`strideOf`).
  - Rider and team can disagree. On the second Innsbruckring, Clemente's counter at 17:07 is worth −0.15 points to him but +1.1 to SZ Snö: a move for the team.
- **Runner:** a `live` request (starts, jobs, runs), shared out to the helpers like plan runs, units of (job, run). Run k is draw k for every job, so the result doesn't depend on the helpers.
- **Timing:** about 3 s in Chrome for an Innsbruckring race of 13 moves (87 jobs × 200 runs).
- **On the eight shared races** (`PLAN_FIT=1 npx vitest run test/plan-live.test.ts`): the curves move in the close races (R.G.V. 60 → 35 → 55 → 2 %; the second Innsbruckring 50 → 86 % for the team that won 29–26). In the one-sided ones they sit at 0 or 100 % from the start, the baseline's overconfidence (to be calibrated), so the change in team points is the more telling number there. The biggest swings line up with what decided the race: on the second Innsbruckring, Björkman's attack at 24:50 took SZ Snö from 34 % to 13 %.

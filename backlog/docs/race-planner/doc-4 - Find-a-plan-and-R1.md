# Find a plan, and how rivals answer moves (R1, W3) (4 Nov 2026)

"Find a plan" searches plans for the team's win chance with a genetic algorithm
(`src/kernel/plan/search.ts`). Its first runs found plans that won through holes in the sim, not
through racing. This doc covers the search and the holes, and how each was checked against real
races and closed.

## The search
- **Genome.** A plan's own moves: up to `maxAttacks` attacks, team orders and a sprint plan. The
  other team's tactics from the builder's plan are context, ridden by every plan and by no plan.
- **Children.** Two parents are cut at a point of the course: the first parent's moves before it,
  the second's from it. Then each child is mutated: an attack moved up or down the road, harder or
  easier, another rider, a move added or dropped. Parents are chosen by tournament.
- **Fitness.** The paired win chance against no plan, on the same draws.
  - Every plan rides runs 0, 1, 2, … of the race's draws, so all plans are compared on the same
    luck.
  - Runs that finish in vELO's order end the same with or without the plan, so they are counted
    but not ridden.
- **Successive halving.** A new plan rides `depth` runs. The better half of the pool gets 2×, the
  better quarter 4×, up to `rungs` steps.
- **Winner's curse.** The best of many noisy scores is lucky. So the contenders, one of each kind
  of plan, are ridden again at the end on draws of another seed. Their win chances and 95 % bars
  come from those runs alone.
- **Plumbing.** The same worker and helpers as the planner (`runner.ts` `search`, `score`). Every
  generation sends a report for the graphs.

On the 8 real fixtures below, the search's own estimate and the re-ride on fresh draws agree to
within about 3 points.

## Hole 1: rivals let moves go far too easily
**Check** (`scripts/attack-replay.ts`).
- Real first moves were picked by power and timing only, never by how they ended: a surge
  answering no one, not the whole group going, from a group of 3 or more with opponents in it,
  before the last 1.5 km.
- Each one was ridden again in the sim from the race as it stood that second (`live.ts`
  `startAt`): the same rider, the same watts, for as long.
- Measure, real and sim alike: is the rider still clear (2 s or more) of every opponent from that
  group 60, 180 and 300 s later, and at the line?
- 20 sim runs per move.

**Why the sim was too lax.** Before R1, a rider who didn't go with a move at the jump held their
own pace and no more while it lasted. They chased only 15 % harder afterwards.

**R1.** A rider who lets a move go still pays up to 2× their own pace for its wheel (`letGo` 1).
With the group ahead within 20 s, chasers ride 2.5× their pace instead of 1.15× (`bridgeS` 20,
`bridge` 1.5, times their readiness to close gaps). W′ caps both. `letGo` is the same for every
rider: scaling it by each rider's scouted readiness to close gaps fitted worse (summed Brier 0.181
against 0.177). It is scaled by the team's reaction level only (passive ×0.5, aggressive ×1.5).

**Share of moves clear of every opponent from the group** (real / sim):

| | +60 s | +180 s | +300 s | Moves of 45 s+ or above 180 %, at +180 s |
|---|---|---|---|---|
| Fit set (150 training races, 2,681 moves), W2 | 0.056 / 0.157 | 0.055 / 0.119 | 0.054 / 0.103 | 0.117 / 0.220 |
| Fit set, W3 | 0.056 / 0.058 | 0.055 / 0.062 | 0.054 / 0.059 | 0.117 / 0.115 |
| Other 248 training races (4,208 moves), W2 | 0.062 / 0.168 | 0.056 / 0.126 | 0.060 / 0.109 | 0.110 / 0.220 |
| Other 248 training races, W3 | 0.062 / 0.064 | 0.056 / 0.066 | 0.060 / 0.063 | 0.110 / 0.122 |

At the line the two agree either way (about 0.15), because sprints decide most finishes.

**Still off with R1.**
- Very long moves (2 min or more, 151 moves): the sim now gives too little at +60 s (0.06
  against a real 0.22).
- Moves above 180 % of reference power: the sim still gives a little too much at +180 s (0.11
  against 0.05).

**Grid** (fit set). For each setting, the summed Brier of the sim's chance against the real
outcome at the three horizons:

| Setting | Summed Brier |
|---|---|
| W2 | 0.225 |
| letGo 0.3 | 0.221 |
| letGo 0.6 | 0.207 |
| chase 0.4 | 0.194 |
| bridge 20 s ×1.0 | 0.188 |
| letGo 0.3 + bridge ×1.0 | 0.183 |
| letGo 0.6, chase 0.4, bridge ×1.5 | 0.179 |
| letGo 0.8 / **1.0** / 1.3, bridge 20 s ×1.5 | 0.178 / **0.177** / 0.178 |

## Hole 2: a plan got credit for the team not attacking
Every rider with a job in a plan stopped making their own attacks for the whole race, and that
included every teammate told to follow an attack. In the sim, those attacks cost a team more than
they win.

So a do-nothing plan (an easy 10 s at CP at km 0.1, with the team on the wheel) gained 0 to +15
points on real fixtures. Now a teammate in on an attack only goes with it, and otherwise races as
usual. The same do-nothing plan now gains 0 to +2.5 points, within noise.

The plan's own attackers, sprinter, lead-out and riders under orders still do no attacks of their
own. That is the plan saying so. With the same riders and roles but harmless attacks (5 s at CP),
the found plans gain −5 to +0.5 points. So the roles alone win nothing.

## The search on 8 real fixtures
- **Setup.** Held races, home's side. Riders as of the day before, behaviour from their digests.
  Population 24, depth 80, 3 rungs, 7 generations. Contenders re-ridden 1,500 times on fresh draws.
  About 2–4 min per race on one core.
- **Gains.** Best plan against no plan, re-ridden: 0, +3, +6–9 and up to +12.5 points with W3. W2
  gave 0 to +26.
- **What wins.** In 6 of the 8 races, a short flat-out attack at km 1.5–2 by one to three riders,
  with the team on the wheel. Only home's underdog races gain much (no plan 14–45 %). Where home
  is the favourite, nothing does (71 %: +3; 92 %: 0).
- **Why.**
  - It isn't the W2 drop models: with them off, the gain stays.
  - It isn't R1: off, the gain stays too.
  - It isn't the roles (above).
  - Run by run, the early move reshuffles a race of small groups, and the team results are close
    (27–28 becomes 32–23). A more chaotic race helps the underdog.

**Is that real?**
- Races from both bench lists (training and held) with a vELO forecast, no draws: 2,655.
- Underdog teams with a hard early attack (frac < 0.15, ≥ 150 % of reference power, ≥ 20 s)
  beat their forecast by +7.0 points (±6.1; 221 races). Those without beat it by +0.1 (±1.7;
  2,434 races).
- In a logistic regression on the forecast: underdog early hard attack +0.44 (±0.32), favourite
  early hard attack −0.41 (±0.33). At a 30 % forecast that is about 31 % → 41 %.
- This is correlation, not cause: a team feeling strong on the day attacks more. But it is in
  line with the +9–12 points the sim gives these plans.

## W3 against W2 on the win-chance bench (doc-3)
Held races (303). Brier, lower is better. Typical behaviour, as the bench always rides it.

| | Start | 25 % | 50 % | 75 % | 90 % | 1.5 km | Mean |
|---|---|---|---|---|---|---|---|
| W1 (until 4 Nov) | 0.186 | 0.193 | 0.171 | 0.143 | 0.129 | 0.136 | 0.160 |
| W2 | 0.155 | 0.154 | 0.142 | 0.111 | 0.091 | 0.081 | 0.122 |
| **W3** | 0.165 | 0.159 | 0.144 | 0.113 | 0.091 | 0.082 | 0.126 |

Against W1 shipped, paired: W2 −0.037 [−0.050, −0.024], W3 −0.034 [−0.046, −0.023].

- W3 is a little worse than W2 at the start (+0.010) and about level from 50 % on.
- It is the default all the same: the races it rides are more like real ones, move by move, which
  is what a plan search needs. The win chance from the start leans on vELO's share of runs either
  way.

## Running it
    node_modules/.bin/rolldown scripts/attack-replay.ts --platform node --format esm --file /tmp/x/attack-replay.mjs
    RACES=fit.txt SHARES=…/shares-crawled DIGESTS=…/digests OUT=out.jsonl RUNS=20 SLICE=0/14 OPTS='{"react":{…}}' node /tmp/x/attack-replay.mjs

    node_modules/.bin/rolldown scripts/search-real.ts --platform node --format esm --file /tmp/x/search-real.mjs
    RACES=ids.txt SHARES=… DIGESTS=… OUT=out.jsonl GENS=6 SIDE=home SLICE=0/8 node /tmp/x/search-real.mjs

    # The best plan per race under other switches; HARMLESS=1: the same roles, harmless attacks.
    IN=one-line-of-search-real.jsonl SHARES=… DIGESTS=… [HARMLESS=1] [ONLY=W3,…] node /tmp/x/why.mjs

Outputs hold other riders' data and race ids: keep them out of git.

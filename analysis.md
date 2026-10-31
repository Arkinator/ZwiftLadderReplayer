# Race analysis

The analysis layer turns a replay into rider states, events, per-rider summaries and draft numbers.
It runs in the browser when a race loads. The timeline at the bottom shows the main actions per
rider; the **Analysis** button there opens every event, the rider summary and draft, and **JSON**
downloads the whole result.

Code: `src/kernel/analysis/`. Thresholds: `src/kernel/analysis/config.ts`.

## Versions and traceability

- Every result carries `version`, e.g. `1+50c35573`: the definition version (`ANALYSIS_VERSION`,
  bumped when a definition changes) plus a hash of all thresholds. The same version on the same
  replay always gives the same output; a test checks this.
- The JSON includes the full `config` and the `rules` behind each interpretation.
- Every event has its time window (`t0`–`t1`, race seconds, inclusive). Every summary has the
  `window` it covers; drift has its own trimmed window and split point.

## Derived channels (`channels.ts`)

All riders are put on one 1 s grid. A rider is *racing* from their first sample until they reach the
finish line, or until their data ends if they didn't finish.

### The finish line

The finish line is the last route banner within 200 m before the stated race length (the arch),
else the stated length. The course is cut there. Each finisher's `lineTime` is when their matched
position reaches it.

The official finish time is not that moment: in the replay data it runs a constant 25–41 s late
per race. Measured on the three test replays:

| Race | Official − line | Spread |
| --- | --- | --- |
| Rolling Highlands | 29.4 s | ±0.6 s |
| Glasgow Crit | 40.7 s | ±0.5 s |
| R.G.V. | 25.2 s | ±0.5 s |

Riders who sit up do so 0–4 s after their `lineTime`. Official times still set the order, gaps and
ladder points; everything about riding (positions, states, events, sprints, W') ends at `lineTime`.
A test checks the lag is the same for every finisher within 3 s.

| Channel | Definition |
| --- | --- |
| speed | Zwift speed, m/s |
| gradient | Course gradient at the rider, ±25 m |
| wheel | The racing rider directly ahead on the road |
| gap to wheel, m | Course distance to that rider |
| gap to wheel, s | How long ago that rider was where this one is now |
| group | Riders split into groups wherever the time gap exceeds `groupGapS` (2 s) |
| rank in group | 1-based position within the group |

Course distance comes from map-matching each rider's GPS track onto the course. It doesn't know
which side of the road a rider is on, so riders side by side read as a short gap.

## States (`states.ts`)

Exactly one state per rider per racing second:

| State | Measured as |
| --- | --- |
| `solo` | Group of one: nobody within `groupGapS` ahead or behind |
| `following` | In a group, not first in it, wheel ahead within `states.followMaxGapM` (6 m) |
| `front` | In a group without a wheel that close: first in the group, or riding in the wind behind a gap |

Runs shorter than `states.minRunS` (3 s) take the state of the run before them.

## Events (`events.ts`)

Events are named after what was measured. **Reference power** is the rider's profile FTP as of the
race date, else the W' model's CP, else 95 % of their best 20 min in this race. Each event records
which one it used (`power.refSource`).

| Event | Measured as |
| --- | --- |
| `surge` | Power, 5 s centred average, stays ≥ `surge.endRatio` × reference (1.15) for at least `surge.minS` (5 s), with dips up to `surge.mergeS` (5 s) merged. It peaks ≥ `surge.startRatio` × reference (1.5) and ≥ `surge.riseRatio` (1.3) × the average of the `surge.baseWindowS` (30 s) before it, counting only the riding since the rider's last surge (going again after a breather is a rise). A qualifying surge then extends outwards over the riding at or above `surge.extendRatio` × reference (1.0), dips up to `surge.mergeS` allowed, so a ramp-up on a climb is part of the move; surges that now touch merge. Two surges with a lull of up to `surge.bridgeS` (15 s) between them are one effort when the lull averages at least `surge.bridgeRatio` × reference (0.9) and its 5 s power never drops below `surge.bridgeFloorRatio` × reference (0.75): a breath inside one move, not two moves; an easy spin ends it. Then the race situation: after an effort the move goes on, whatever the power does, while the rider stays in one group behind a rider whose own effort (as above, before this step) began at most `attack.followWindowS` (15 s) before theirs and is still going: the move they went with, dropping back from them by at most `surge.moveLoseS` (0.5 s) since the end of the rider's last effort. It lasts at most to the end of that rider's effort, and takes in the rider's later efforts as long as they stay in that rider's group, behind them, through them; an effort that splits the group, or takes the rider past them, starts a new move. Easing on the attacker's wheel, losing the wheel for a moment, coasting downhill or riding steadily behind the attacker in a break: one move. |
| `sprint` | The effort a rider held to the line. Walking back from their line crossing over the stretch ridden at or above `sprint.holdRatio` × reference (1.0, `sprint.holdSmoothS` = 10 s average, dips up to `sprint.holdMergeS` = 5 s), plus any surge ending within `sprint.toLineS` (15 s) of the line: every surge in there merges into one `sprint`, from the first one's start to the line. An attack held to the line is the sprint. A sprint the rider faded or sat up in (a last surge ending within `sprint.toLineS` of the line, nothing held after it) is a sprint too, ending where the effort ended. Sprints only happen at the finish; a rider who sat up earlier has none. |
| `gap_open` | Two riders in one group for at least `gap.minTogetherS` (10 s) end up in different groups for at least `gap.persistS` (10 s). The window runs from the smallest gap between them in the `gap.openLookbackS` (60 s) before, to the second the gap passed `groupGapS`. `rider` is the last rider on the front side; `open.behind` is the first on the back side. `open.dropped`: the back side lost the group, rather than the front riding away: no rider on the front side jumped (a surge's `position.onsetT`) within the window, and the back side is no bigger than the front. `open.lostT`: the last second in the window the back side was within `states.followMaxGapM` (6 m) of the front side. |
| `gap_close` | A rider at the front of a group, apart from the group ahead for `gap.persistS`, joins it and stays for `gap.persistS`. The window runs from the largest gap in the `gap.closeLookbackS` (180 s) before, to the join. |

### Fields on every event

| Field | Meaning |
| --- | --- |
| `rider`, `type`, `t0`, `t1` | Who, what, and the window |
| `routeKm`, `gradePct` | Where it started; mean course gradient over the stretch covered |
| `power.avg`, `power.peak1`, `power.peak5` | Window average, best 1 s, best 5 s |
| `power.avgPctRef` | `avg` as % of the reference power |
| `power.avgPctPb`, `power.peak5PctPb` | `avg` and best 5 s as % of the rider's best for that duration, from profile races in the `pbHistoryDays` (90) before the race. Durations between the profile's points are interpolated on log time. `null` without a profile. |
| `groupBefore` | Rank and group size the second before `t0` |
| `gaps` | Gap `gapProbesS` (10/30/60 s) after `gapRefT`, measured as `gapMeasure` says (below) |
| `responders` | Riders whose 5 s power rose to `response.riseRatio` (1.3) × their own 30 s base within `response.windowS` (15 s) after `t0`, with the latency. Riders already above that at `t0` don't count. |
| `hr` | Average, max, first and last heart rate in the window |
| `position` | Surges and sprints only. `bestRank`: the rider's best place in a group of two or more from `t0` to `attack.rankAfterS` (10 s) after `t1`. `onsetT`: the jump, the first second the 5 s power reached `surge.startRatio` × reference. `alone`: when the rider was alone the second before, whether the group they last rode in is now ahead of them (`dropped`) or behind them (`away`), by most of its riders still racing |

`gapMeasure` and `gapRefT` depend on the event type:

| `gapMeasure` | Event | Measured from (`gapRefT`) | Meaning |
| --- | --- | --- | --- |
| `former_group` | surge, sprint | `t0` | Signed gap to the riders in the group before the event: + ahead of all of them, − behind all of them, 0 while still among them |
| `split` | `gap_open` | The second the gap passed `groupGapS` | Gap between `open.behind` and `rider` |
| `target` | `gap_close` | The join | Gap behind the rider closed onto (0 or below: still on) |

### Team context

| Context | Fields |
| --- | --- |
| `gap_close` target | Riders, size, `rider` or `group`, team split, teammates of the closer in it |
| `gap_close` lone teammate | `close.target.loneTeammate`: the target was a single rider from the closer's own team |
| `gap_close` towed | `close.towed`: riders on the closer's wheel (within `followMaxGapM`) for at least `gap.towedMinShare` (50 %) of the close, with their share |
| `gap_open` | `open.front` / `open.back`: the riders of the former group on each side, split by team |
| Front spells (summary) | For `front` runs of at least `states.frontSpellMinS` (10 s): teammates and opponents behind in the group for at least half the run |

## Interpretations (`interpret.ts`)

Interpretations are readings of intent. Nothing in them is measured directly: each is a fixed
combination of events, listed with the ids it's built from. A surge is read by its context, who
moved first and where the rider ended up, so a hard effort just to stay on a wheel isn't an attack.
Every `surge` gets exactly one, except surges from the start gun (no racing second before them), which get none.
*Offensive* readings take the initiative (`attack`, `counter`); *defensive* ones answer someone
else's move or pace (`follow`, `hold`, `chase`). A `group` effort is neither: most of the group went hard
together, as everyone does up a climb, and nobody got away.

**Clear** below means the `former_group` gap 10 or 30 s after the start is at least `attack.clearS`
(0.5 s): ahead of every rider from the group, the attacker included.

| Reading | Rule |
| --- | --- |
| `chase` | The rider was alone the second before, and the group they last rode in is ahead (`position.alone` = `dropped`) |
| `attack` (group effort) | A group effort (as `group`) that gets the rider clear by `attack.groupClearS` |
| `attack` (alone) | The rider was alone the second before, ahead of the group they last rode in (`away`): pressing on or bridging |
| `follow` | The surge starts within `attack.followWindowS` (15 s) after an `attack`, `counter` or `follow` by a rider who was in the same group the second before, and doesn't get the rider clear. It follows the attack that surge belongs to (follows of follows trace back to it; a counter is its own attack), unless that attack is the rider's own. `latencyS` is measured from the attack. Of surges starting in the same second (an effort starts where the ramp-up began, which on a climb is often the same second for everyone riding it hard), the one with the earlier `position.onsetT` led; with the same onset too, neither answers the other. A surge doesn't answer a `hold` or `chase`. |
| `counter` | As `follow`, but the rider gets clear |
| `group` | Answers nothing, at least `attack.groupShare` (⅔) of the rider's group-mates jump (`position.onsetT`) within `attack.followWindowS` (15 s) of the rider's jump (groups of three or more), and the rider isn't clear of the group by `attack.groupClearS` (1.5 s) 30 or 60 s after the start. Being first in the group doesn't make it an attack: someone is first up every climb |
| `attack` | Answers nothing and isn't a group effort, and the rider gets clear, or reaches first place in the group (`position.bestRank` 1) without falling behind it (no negative `former_group` gap at 10 or 30 s) |
| `hold` | Answers nothing, and the rider gets neither clear nor first: keeping up with the pace, e.g. at the back of a group that speeds up |

## Per-rider summary (`summary.ts`)

| Field | Definition |
| --- | --- |
| `states.*.seconds` | Time in each state |
| `states.*.vi` | NP ÷ average power over the seconds in that state, NP from the 30 s trailing average. Only with at least `states.viMinS` (60 s) in the state. |
| `surges`, `sprints` | Counts |
| `attacks`, `follows` | Surges read as attacks (counters included), and as following someone else's attack |
| `holds`, `chases` | Surges read as hanging on to the pace, and as chasing after being dropped |
| `kjAboveCp` | Σ max(0, P − CP) over racing seconds, using the W' model's CP |
| `peakPctPb` | Highest race best ÷ profile best over `pbDurations`, with the duration |
| `wbalMin` | W' balance low point and when (model). CP is set so the hardest moment just empties W', so the low point is usually 0 and the time is the informative part. |
| `drift` | Power:HR decoupling, after trimming `drift.trimStartS`/`trimEndS` (60 s), first half vs second half: (EF₁ − EF₂) / EF₁ with EF = P / HR. Positive means HR drifted up relative to power. Needs `drift.minS` (600 s) and heart rate data. |

### Totals (final tally)

`summary[].totals` covers the rider's racing window, from the start to the line:

| Field | Definition |
| --- | --- |
| `kj` | Total work, kJ |
| `kjAerobic`, `kjAnaerobic` | Work split at `threshold`: Σ min(P, threshold) and Σ max(0, P − threshold). Threshold is the W' model's CP, else FTP as of the race; null without either |
| `kjAerobicPerKg`, `kjAnaerobicPerKg` | The same per kg of rider weight (what the tally shows); null without a weight |
| `avgW`, `avgWkg`, `np`, `best5sW`, `best1mW` | Average power, per kg, Normalized Power, best 5 s and best 1 min |
| `smoothnessPct`, `vi` | Average power ÷ NP over the race, %, mirrored around 1 (min(r, 1/r): 0.5 and 2 both give 50 %; NP below the average only happens in short windows), and the Variability Index NP ÷ average power. VI is the usual measure: 1.00–1.06 for time trials and steady road races, 1.1–1.5 for criteriums and hilly races |
| `avgHr`, `maxHr`, `avgKmh`, `durationS`, `distanceM` | Heart rate, speed, time and distance |
| `leadingPct`, `shelteredPct` | Share of racing seconds leading a group, and in the `following` state |

The tally opens by itself when the replay reaches the end, and from **Results** in the top bar.

**Smoothness** for an action, and the tracking card's live **Smooth 30 s**, is average power ÷ NP
over that window, with NP's rolling average kept inside the window (a third of its length, 5–30 s;
10 s for the 30 s window) so a short window isn't skewed by the riding before it. Capped at 100 %.

## Draft (`draft.ts`)

**Measured:** the distribution of the gap to the wheel ahead while in a group and not first in it,
binned at `draft.binsM` (1, 2, 3, 5, 10 m, then more), with median and quartiles.

**Estimated:** power saved by drafting, from road physics:

P · η = CdA · ½ρv³ + Crr · m · g · v · cos θ + m · g · v · sin θ + ΔKE / Δt

- **Fit:** the rider's CdA is fitted (least squares) on non-overlapping `draft.windowS` (10 s)
  windows of their `solo` riding, or of `solo` + `front` with less than `draft.minSoloFitS` (120 s)
  solo.
- **Saving:** for `following` windows, power the model predicts without a wheel, minus measured
  power.
- **Fit error:** the model's RMS error on the fit windows, in W and %.
- **Limits:** a saving about the size of the fit error means little. A CdA outside 0.15–0.6 m² is
  flagged. Riders without a weight get no estimate.

Zwift's own draft model isn't public. This is an independent estimate: it fits each rider's CdA on
their own solo riding, so it needs no draft model and no physics era.

## Physics eras (`model/era.ts`, `model/draft.ts`)

Zwift's drafting update (game 1.102, announced 2025-11-24) made the draft slope-aware. Every replay
gets an era from its race date: **old** before 2025-11-24, **transition** for 2025-11-24 to 30 (riders
were on both versions), **current** from 2025-12-01; without a date, current. Live and planned races
are all current.

The power correction, the bike comparison and the planner use Zwift's draft as Zwift Ladder Buddy
fitted it on live logs: the share of air drag saved by riders within 20 m ahead (16 / 34 / 44 % for
1 / 2 / 3+), full to 6.3 m behind the nearest and falling off over 5.9 m, less sideways. Only part of
it shows in the riders' speed (Zwift sits riders up in the draft): riders ridden forward from their
real power for 30 s on 140 crawled ladder replays drift no more in the draft than alone with this
part of it:

| Era | Descending | Flat | Climbing |
| --- | --- | --- | --- |
| old | 0.47 | 0.48 | 0.64 |
| transition | 0.40 | 0.44 | 0.75 |
| current | 0.38 | 0.47 | 0.66 |

The eras barely differ; solo drag doesn't either (×1.02 against the model in all three). The planner
takes the group's average draft by place, in the current era: about 12 % of the air drag in a group of
eight on the flat. Old and transition replays say so in the header and in the correction and bike
windows. No analysis output depends on the era.

## Final sprint (`sprint.ts`)

Finishers are split into arrival groups wherever consecutive official finish times are more than
`finalSprint.arriveGapS` (3 s) apart. DQ'd riders who crossed the line count as finishers here, so
their group still shows, but they take no place (`pos` null) and places skip them. Every group of
two or more gets a sprint row per rider:

| Field | Definition |
| --- | --- |
| `jump` | Start of the rider's `sprint` event, with the distance to the line. The view covers at least `finalSprint.windowM` (500 m), stretched in 100 m steps to the earliest jump, up to `finalSprint.maxWindowM` (2 km). |
| `wind` | Start of the last unbroken stretch, up to the line, with no racing rider between `finalSprint.sideBySideM` (0.5 m) and `states.followMaxGapM` (6 m) ahead; null = on a wheel at the line |
| `peak` | Best 1 s power from the jump (or the last 40 s) to the line, W and W/kg |
| `gapS` | Behind the group's first rider, by official time |

## Move model (`src/kernel/moves/`)

A second reading of the moves, learned rather than written: Zwift Ladder Buddy's move model (its
T-72 classifier, T-74 candidates), trained on its crawled ladder replays with Wattson's readings plus
rules as weak labels and race notes as strong ones. Wattson only runs it, from Ladder Buddy's export
(its T-73). Its output stays apart from Wattson's own readings: it carries the model's version
(e.g. `classifier-v1-v0+proposer-v2`), not `ANALYSIS_VERSION`, and nothing in the analysis above
reads it.

- **Riders.** Every rider with data. The CP is fitted on their ladder races of the 90 days before
  (2, 5, 10 and 20 min bests, 2 or more of them; work against duration), as Ladder Buddy does; a
  rider without those gets the CP its scouting falls back to (profile FTP, Zwift's estimated FTP,
  3.4 W/kg; the review window says which), and a weight from the race when the profile has none.
  Ladder Buddy trains on the riders with the 90-day CP only (`moveInput(…, 'scouted')`, which the
  parity tests use); left out in Wattson, the others would get no moves and their group-mates'
  groups and draft would be worked out without them. A race with fewer than two riders it can fit
  gets no reading.
- **Inputs** by whole second: distance along the course, speed as the distance gained over the
  second before, power, the grade over ±20 m.
- **Physics** (Ladder Buddy's `replay_physics.py`, `actions.py`): the draft share from the gaps
  (its own fit, without sideways positions); each rider's air drag and the course's height scale
  fitted on the race's 5 s windows; role in the group (front, wheel, pack, ahead, between, behind,
  by the 2 s rule) and the effort over what holding the spot takes, in CP.
- **Candidates**, recall first: a missed one is a move nothing later can see, a false one only a row
  the classifier calls none. Per rider, the union of
  - **effort** (5 s power ≥ 1.2 × CP for 3 s or more, merged and stretched while ≥ 0.95 × CP),
    **sustained** (15 s power ≥ 0.85 × CP for 30 s or more), **wattson** (a Wattson surge or sprint
    neither found);
  - the rule proposers, each a start with windows of 10 and 30 s from it: **rise** (5 s power ≥ 1.3 ×
    the 30 s before), **ease** (≤ 0.7 × it after hard riding), **wheel** (on a wheel, and the gap
    opens by 1.5 s within 15 s), **place** (group ↔ alone, or 3 places up or back in a group of 4+);
  - **learned**: a small MLP scores every rider-second for 'a move starts here' (32 per-second
    features: power at several scales, rises, effort over holding, draft, gaps ahead and behind and
    how they move, place, grade, group-mates going hard, road gained); runs over its threshold, set
    for recall, give windows too;

  with windows starting and ending within 2 s of one kept dropped; then **steady** samples (a quiet
  20 s per 2 min of quiet riding; random there, spread evenly here) as the negatives.
- **Features**: 40 per candidate: the power's shape, effort over holding the spot, role, place and
  group size at the start, road gained on the former group (by the end, 10 and 30 s on), the group
  ahead and whether it was reached, grade now and over the next 500 m, how far into the race,
  group-mates going hard before, during and after, draft share, CP per kg. Hindsight is allowed.
- **Classifier**: an MLP (40 → 128 → 64, ReLU) with two softmax heads, **form** (sprint, jump,
  push, tempo, steady) and **tactic** (none, escape, counter, follow, hold, bridge, chase, pull,
  joint, sprint). Each reading has both, with their probabilities.
- **One per move**: the windows overlap, so per rider the surest call (the tactic's probability, or
  the form's when the tactic is none) is kept, and a window half taken by kept ones dropped; only
  candidates with a tactic, or the form jump, push or tempo. That is what the replay shows.

### The model file

`src/kernel/moves/model.json` is Ladder Buddy's export as it writes it (`ml/move_export.py`,
`format: 1`), copied with `scripts/move-model-sync.sh`, which also copies its parity fixtures. Wattson
reads `version`, `vocab`, `classifier` (features, mu, sd, body and heads, W: in × out), `proposer`
(features, mu, sd, layers, threshold), `candidates` (every proposer's numbers), `physics` (draft fit,
g, crr, bike kg, fit window, height scales, roles) and `groups.wheel_m`; the rest (scores, prose,
references) is for people. A new export of the same format needs no code change; a new proposer or
feature does (`proposer.ts`, `segments.ts`, ported from the Python files the export names).

### Parity

`test/move-parity.test.ts`, on the export's fixtures (four of our races, every stage) and the
races' shares, gitignored: the classifier's probabilities within 1e-3; height scale and air drag;
role, draft, effort over holding, groups and gaps on 99.5 % of rider-seconds (gaps 97 %); the learned
proposer's score within 1e-3 on 99.5 % and on the same side of its threshold on 99.9 %; 98.5 % of
the candidates, their features (97 % all within rounding) and 99.5 % the same classes; and from
Wattson's own reading of the share the same riders and CP, 97 % of the candidates and 99 % the same
tactic. The fixtures round their inputs, which is most of what's left.

Two things don't match, both on Ladder Buddy's side: the stored physics of one race (5721590) doesn't
fit its own inputs (x off by a constant for two riders), and one per move sorts with pandas' unstable
sort while about 40 % of candidates tie at 100 % sure, so which of them is kept isn't reproducible;
Wattson keeps ties in the candidates' order (80 % or more the same moves).

A ladder race reads in 0.3–0.45 s (the learned proposer is most of it); 60 min with 12 riders in
0.5 s, with 20 in 0.8 s. The replay works it out the first time the model's moves are shown.

### In the replay, and reviews

**M** (or Wattson | Model above the timeline) switches the timeline, map rings and badges between
Wattson's actions and the move model's, remembered in the browser. The model's bars take the tactic's
colour (escape, counter, bridge, sprint, follow, hold, joint, chase, pull; `none` isn't shown), a form
tag (S sprint, J jump, P push, T tempo) and an opacity from how sure it is of the tactic; its version
is on the switch. Clicking one of its moves plays it and opens the review, one row to pick: **1** the
model read it right; **2** Wattson did (its action of the same rider that overlaps the move most, or
nothing there); **3** unsure; **4** something else, then a letter for the tactic it was (E escape,
C counter, F follow, H hold, B bridge, A chase, P pull, J joint, S sprint, G gap control, D disrupt,
O abort, U give up, or N not a move) and 1–7 for the form (steady, jump, push, tempo, sprint, ease,
let go): Ladder Buddy's whole vocabulary (v0), more than the model's classes. Enter saves. A review is
a note on the race's gist (so it needs a shared race and a GitHub token), about the move's first
second and its rider: the free text, then

    #review model=classifier-v0-v0 seg=1982-2064 verdict=wrong tactic=escape form=none read=joint/push wattson=attack pick=wattson

`verdict` is about the model's reading: right, wrong, unsure or no-move. `tactic` and `form` are what
it was (`none`: not known, or no move): the model's own when it was right; Wattson's reading as the
vocabulary maps it (attack → escape, group → joint, the others by name; the form unknown, dropped →
let go) when Wattson was. `read` is what the model said, `wattson` what Wattson read there, `pick` the
row picked; `seg` the segment's first and last second. When the move really started or ended
elsewhere, **[** and **]** mark it at the replay's current second (or the Starts here / Ends here
buttons): `start=<s>` and `end=<s>` in race seconds, only when marked. Timing corrections go in these
fields, not in the note's text. A move is often more than one thing (an escape, aborted): under **Also, and how
it went** any number of further tactics (`also=abort`) and the vocabulary's quality tags (`quality=`
good_timing, wasted, half_hearted, uneven, fast_reaction, hard, moderate) go into the tail,
comma-separated, only when given. `parseNoteBody` reads it as any note,
`parseReview` (Review.tsx) the tail.

**R** (or, in the model's mode, the timeline's **Review** button, Moves in Wattson's) opens the **move review
window**, switching to the model's moves first: every rider the model reads, their power over CP side by side (1 or 3 min, 10 min or the
whole race around the replay's moment), the model's moves under each trace (overlapping ones on
lanes; moves without a tactic as a thin strip) and Wattson's actions under those; reviewed moves are
ticked. Clicking a move reviews it beside the traces (the replay jumps there); clicking a trace jumps
the replay; **,** and **.** step to the previous and next move with a tactic, **S** skips the
reviewed ones; saving a review moves on to the next. The view scrolls on its own (the scrollbar
under the time axis, a trackpad, or Shift + wheel) and follows the replay again once the replay
leaves it. A reload brings the window back as it was: open, on the same move and moment (kept per
race in the browser), with any review begun and not saved (its row, tactic, form, marks and note,
kept per move until it's saved). A move you've reviewed opens with your review in the form: changing it and saving rewrites
that note on the gist (same comment) instead of adding another.

## Timeline actions (`src/features/replay/actions.ts`)

| Action | Source |
| --- | --- |
| Attack | An `attack` reading |
| Counter | A `counter` reading |
| Following | A `follow` reading |
| Hanging on | A `hold` reading |
| Group effort | A `group` reading |
| Chasing | A `chase` reading |
| Sprint | A `sprint` event (to the line) |
| Solo ahead | A `solo` state run of at least `states.soloSpellMinS` (30 s), ahead of the group the rider last rode in (`solo[]`, side `away`) |
| Dropped | The same, behind that group (side `dropped`). Also losing the group: every rider on the back side of a `gap_open` with `open.dropped`, from `open.lostT` to the split, on through a dropped solo spell that follows |

Offensive actions are drawn solid, defensive ones (following, hanging on, chasing, dropped) and group efforts outlined.

Gap openings and closings are in the analysis panel only.

The timeline's x axis is course distance. The playhead is the race leader's position; after the
leader crosses the line it runs on into a dashed run-out, sized to the time until the last
finisher at the winner's average speed. Each action bar spans the road its rider covered from
start to end, and each lane has a dot at that rider's current position.

**Leading** (light-blue hatching in the lanes, and the bar in the tracking card) is `leading`:
the seconds a rider was first in a group of two or more, as runs (gaps up to `states.minRunS`
bridged, shorter runs dropped). The card shows the share of the rider's racing seconds so far
spent leading, and for the whole race. Lanes are sorted by official finishing position.

## Scouting (`src/kernel/scout/`)

Scouting runs the same analysis on each rider's past replays and boils every rider in every race
down to a digest (`digest.ts`), then combines a rider's digests (`aggregate.ts`). Only races with
the rider's data count; a race listed on the profile without a replay is left out.

Per race:

| Field | Definition |
| --- | --- |
| attacks | The rider's `attack` and `counter` readings: where (share of the race distance), gradient, duration, W/kg, % of reference power, followers. **Sticks:** the `former_group` gap 60 s after the start is above 0, i.e. ahead of everyone from the group they left |
| follows | The rider's `follow` readings, with their latency and whether the attack was by an opponent |
| closes | The rider's `gap_close` events, with how many riders were towed |
| holds, chases | The rider's `hold` and `chase` readings, with where |
| chances | Opponents' attacks with the rider in `groupBefore`, and how many of them the rider followed |
| sprint | The rider's row in a final sprint group: jump distance, peak W/kg, wind distance, place within the group, and whether it was the winner's group |
| dropped | The second after the rider was last in or ahead of the front group (the first group of two or more), if they weren't there any more when the first rider reached the line. A DNF counts where their data ends |
| riding | `leadingPct`, `shelteredPct` from the summary; solo = `solo` state seconds over the racing window |
| energy | Aerobic / anaerobic split: the share of the race's work above the threshold (`totals.kjAnaerobic` ÷ all work). Smoothness over the race (`totals.smoothnessPct`). HR drift, average W/kg, best 5 s and 1 min W/kg |
| pressure spells | Runs where the 30 s trailing average is at or above `PRESSURE.share` (88 %, sweet spot) of FTP (CP without one), dips up to `PRESSURE.bridgeS` (10 s) bridged, at least `PRESSURE.minS` (30 s) long. Each gets its own smoothness (average ÷ NP inside the spell, as in `model/power.ts` `smoothness`) |

Combined over races: attacks, follows, closes, holds and chases per race; medians of attack duration, W/kg and
% of reference, follow latency, sprint jump, peak and wind distance, anaerobic share, smoothness and
HR drift; **smoothness under pressure** = the plain mean over all pressure spells of all races, so
every spell counts once and one long solo doesn't outweigh many short fights; means of the riding shares; best of the 5 s and 1 min bests. Attacks by place in the race:
first, second and last third, with the last 10 % counted on its own. **Goes with** = chances
followed ÷ chances.

**Power profile** (`phenotype.ts`): the fixture page's 90 and 30 day bests at 5 s, 15 s, 30 s,
1 min, 2 min, 5 min and 20 min, ranked as percentiles of cyclists of the rider's gender (from their
replays; men until one has loaded) in W/kg or W. All radars on a page share one scale: the
outer ring is the highest percentile of any rider shown, rounded up to a multiple of 4. Reference: Cycling Analytics' percentile tables of
power meter users at 5 s, 1 min, 5 min and 20 min, the ones ZwiftPower's phenotype chart uses; the
other durations against the same rows interpolated on log duration. The rider type reads the shape:
each best as a log ratio to the population median, against the rider's own average ratio. No
duration more than `ALL_ROUNDER_MARGIN` (5 %) above the average is an all-rounder (zwiftracing.app's
rule); otherwise the strongest names it: sprinter 5–30 s, puncheur 1–2 min, pursuiter 5 min, and at
20 min a climber if the rider is lighter than the median rider at that W/kg, else a time trialist.
A runner-up type within 5 % is shown as "close to". Race bests only show what a race asked for, so
the type is a guess.

**Turnout** (`turnout.ts`, team pages): the team's races are every ladder race any rider on the
roster rode for the team (profile race lists, matched by team name) in the last
`TURNOUT.windowDays` (56 days). A rider's turnout is the share of those they rode, each race
weighted `0.5 ^ (age / TURNOUT.halfLifeDays)` (21 days), so recent line-ups count more. Bands:
regular ≥ 66 %, often ≥ 40 %, sometimes ≥ 15 %, rarely below, not lately with none in the window.
Under `TURNOUT_MIN_RACES` (3) team races it is flagged (!). Riders who have left the roster still
count towards the team's races only through riders who are on it.

**Initiative** (`heat.ts`, top of each team): every scouted rider-race of the team cut into
`CURVE_BINS` (50) stretches of equal distance. Moves are *acting* (attacks and counters, sprint launches) or
*reacting* (follows, gap closes, hanging on, chases); each is counted per rider-race in each stretch and
Gaussian-smoothed (σ 1.5 stretches, renormalised at the ends). The headline split is over all
moves. The bar's colour runs blue → orange with the acting share and brightens with the number of
moves; the balance plot mirrors acting (up) and reacting (down).

*Phases*: stretches where the smoothed moves stay at or above `PHASE_ON` (25 %) of the busiest
stretch, split where the dip between two peaks falls below `PHASE_SPLIT` (60 %) of the smaller;
quiet stretches of at least `QUIET_MIN_BINS` (5) between them. Neighbouring busy phases that lean
the same way (also across a short lull) merge, and a busy sliver under `BUSY_MIN_BINS` (4) joins
the phase it touches. Each is named by where its middle falls (early < 25 %, middle < 65 %, late,
or finale when it runs to the line past 80 %) and labelled with its share of acting or reacting
moves (raw counts). The sentence lists where the team acts and where it reacts.

Under it, per stretch, the mean HR as % of that rider's average HR in that race (100 % is the race
average, so the curve shows where races get hard, whatever anyone's HR level; plotted 80–120 %),
and the mean W′ balance in % (model), each over the rider-races with data there, smoothed over
three stretches. The shaded range runs from the lowest to the highest rider, each rider's own
races averaged first (shown with 2 riders or more). Races differ in length and route, so all of
this is by share of distance, not by place on a course: no climbs or sprint banners.

Every combined number carries its sample size: races, or the attacks, follows, sprints or chances
behind it. Under `SMALL_SAMPLE` (3) it is flagged with (!): once on the card for few races, on the
number itself for few events.

## Hand labels

Put label files in `test/labels/*.json`; `npm test` checks the analysis against them. The replay
file must be in the project root. Times are race time as the replay shows it (`m:ss` or `h:mm:ss`).

```json
{
  "replay": "replay1.html",
  "minStateAgreement": 0.9,
  "states": [
    { "rider": 1000001, "from": "21:20", "to": "21:50", "state": "following" },
    { "rider": 1000001, "from": "22:10", "to": "23:30", "state": "solo" }
  ],
  "events": [
    { "rider": 1000001, "type": "surge", "at": "21:42", "tolS": 5 },
    { "rider": 1000002, "type": "gap_close", "at": "22:20", "tolS": 10 }
  ],
  "noEvents": [
    { "rider": 1000001, "from": "10:00", "to": "14:00", "types": ["surge", "sprint"] }
  ]
}
```

| Key | Check |
| --- | --- |
| `states` | Share of labelled seconds where the analysis gives the same state must be ≥ `minStateAgreement` (default 0.9). Failures list the first disagreeing seconds. |
| `events` | Each needs a detected event of that rider and type whose window overlaps `at ± tolS` (default 5 s) |
| `noEvents` | Nothing of those types may be detected for that rider in the span, so over-detection fails too |
| `readings` | `{ rider, type, from, to?, tolS? }`: a reading of that type starting at `from` ± `tolS` (default 5 s); with `to`, also ending there ± `tolS`, so one effort split in two fails |
| `noReadings` | `{ rider, from, to, types }`: no reading of those types may start in the span |
| `solo` | `{ rider, at, side }`: the rider's solo spell at `at` is `dropped` or `away` |
| `lost` | `{ rider, at }`: a `gap_open` with `open.dropped` puts the rider on the back side, from `open.lostT` to its end, around `at` |
| `noSolo` | `{ rider, from, to }`: no solo spell of the rider overlaps the span (in a group throughout) |

Label files name riders by Zwift id and only work with the replay pages, which stay out of git, so
they are ignored too.

Rider ids are Zwift ids; the JSON export's `riders` list maps them to names.

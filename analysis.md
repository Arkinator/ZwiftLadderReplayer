# Race analysis

The analysis layer turns a replay into rider states, events, per-rider summaries and draft numbers.
It runs in the browser when a race loads. The timeline at the bottom shows the main actions per
rider; the **Analysis** button there opens every event, the rider summary and draft, and **JSON**
downloads the whole result.

Code: `src/analysis/`. Thresholds: `src/analysis/config.ts`.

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
| `surge` | Power, 5 s centred average, stays ≥ `surge.endRatio` × reference (1.15) for at least `surge.minS` (5 s), with dips up to `surge.mergeS` (5 s) merged. It peaks ≥ `surge.startRatio` × reference (1.5) and ≥ `surge.riseRatio` (1.3) × the average of the `surge.baseWindowS` (30 s) before it. A qualifying surge then extends outwards over the riding at or above `surge.extendRatio` × reference (1.0), dips up to `surge.mergeS` allowed, so a ramp-up on a climb is part of the move; surges that now touch merge. |
| `sprint` | The effort a rider held to the line. Walking back from their line crossing over the stretch ridden at or above `sprint.holdRatio` × reference (1.0, `sprint.holdSmoothS` = 10 s average, dips up to `sprint.holdMergeS` = 5 s), plus any surge ending within `sprint.toLineS` (5 s) of the line: every surge in there merges into one `sprint`, from the first one's start to the line. An attack held to the line is the sprint. Sprints only happen at the finish; a rider who sat up before the line has none. |
| `gap_open` | Two riders in one group for at least `gap.minTogetherS` (10 s) end up in different groups for at least `gap.persistS` (10 s). The window runs from the smallest gap between them in the `gap.openLookbackS` (60 s) before, to the second the gap passed `groupGapS`. `rider` is the last rider on the front side; `open.behind` is the first on the back side. |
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
combination of events, listed with the ids it's built from. Every `surge` gets exactly one:

| Reading | Rule |
| --- | --- |
| `follow` | The surge starts within `attack.followWindowS` (15 s) after a surge by a rider who was in the same group the second before. It follows the attack that earlier surge belongs to (follows of follows trace back to the attack), unless that attack is the rider's own. `latencyS` is measured from the attack. Surges starting in the same second don't follow each other. |
| `attack` | Every other surge |

## Per-rider summary (`summary.ts`)

| Field | Definition |
| --- | --- |
| `states.*.seconds` | Time in each state |
| `states.*.vi` | NP ÷ average power over the seconds in that state, NP from the 30 s trailing average. Only with at least `states.viMinS` (60 s) in the state. |
| `surges`, `sprints` | Counts |
| `attacks`, `follows` | Surges read as attacks, and as following someone else's attack |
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

Zwift's own draft model isn't public. This is an independent estimate.

## Final sprint (`sprint.ts`)

Finishers are split into arrival groups wherever consecutive official finish times are more than
`finalSprint.arriveGapS` (3 s) apart. Every group of two or more gets a sprint row per rider:

| Field | Definition |
| --- | --- |
| `jump` | Start of the rider's `sprint` event, with the distance to the line. The view covers at least `finalSprint.windowM` (500 m), stretched in 100 m steps to the earliest jump, up to `finalSprint.maxWindowM` (2 km). |
| `wind` | Start of the last unbroken stretch, up to the line, with no racing rider between `finalSprint.sideBySideM` (0.5 m) and `states.followMaxGapM` (6 m) ahead; null = on a wheel at the line |
| `peak` | Best 1 s power from the jump (or the last 40 s) to the line, W and W/kg |
| `gapS` | Behind the group's first rider, by official time |

## Timeline actions (`src/ui/actions.ts`)

| Action | Source |
| --- | --- |
| Attack | An `attack` reading |
| Following | A `follow` reading |
| Sprint | A `sprint` event (to the line) |
| Solo | A `solo` state run of at least `states.soloSpellMinS` (30 s) |

Gap openings and closings are in the analysis panel only.

The timeline's x axis is course distance. The playhead is the race leader's position; after the
leader crosses the line it runs on into a dashed run-out, sized to the time until the last
finisher at the winner's average speed. Each action bar spans the road its rider covered from
start to end, and each lane has a dot at that rider's current position.

**Leading** (light-blue hatching in the lanes, and the bar in the tracking card) is `leading`:
the seconds a rider was first in a group of two or more, as runs (gaps up to `states.minRunS`
bridged, shorter runs dropped). The card shows the share of the rider's racing seconds so far
spent leading, and for the whole race. Lanes are sorted by official finishing position.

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

Rider ids are Zwift ids; the JSON export's `riders` list maps them to names.

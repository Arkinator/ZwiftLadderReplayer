# Design brief: Race Planner for Wattson (Zwift ladder team racing)

## Context
Wattson is a browser tool for Zwift ladder racing: two teams race each other. Each rider scores 11 − finishing place (10 for 1st, down to 1 for 10th; 0 outside the top 10 or for a DNF), and the team with more points wins the fixture.

A team captain already uses Wattson's **scouting page** for an upcoming fixture. That page shows:
- the route profile and its climbs,
- a "VS" card comparing both teams, with the expected score and each team's chance to win,
- a card for every rider, covering:
  - power bests (5 s to 20 min, in W and W/kg) and weight;
  - rider type (sprinter, puncheur, climber…);
  - habits from past races: how often they attack, whether they follow moves, where they sprint, how long they hold pressure.

The design follows Wattson's existing style:
- compact, data-dense cards and small chips;
- the two team colours;
- light and dark themes;
- hover popups for detail.

## What we're designing
A **Race Planner**: the captain proposes a tactic for the fixture and sees how it is likely to play out.

The engine is a simulation that runs in the background. It runs the race about 1,000 times with randomised form and behaviour. The riders are simulated with their own simple AI: they chase, follow, sit in, and sprint.

The answers it gives are statistical, never a single prediction. For example:
- "with this attack, Anna ends up in a group of 2–3 in 78% of runs";
- "her expected points go up 2.4";
- "the team's chance to win drops 6%, because Ben burns his reserve chasing".

Everything compares the plan against a **baseline**: the race with no plan, where everyone rides steadily and sprints at the end.

Ask yourself first: what does a captain need to see in 10 seconds to decide "do this" or "don't"?

## Inputs (already known, read-only in the planner)
- **The course:**
  - altitude profile over distance;
  - laps, plus a partial last lap;
  - the climbs, each with start/end km, metres gained and average gradient;
  - the steepest 200 m.
- **Both line-ups,** with team names and colours. Each rider has:
  - a name;
  - vELO rating;
  - weight;
  - power bests, from which come CP (sustainable power) and W′ (anaerobic reserve, the "matches" they can burn);
  - rider type;
  - behaviour rates from past races: attack frequency, follow rate, sprint launch distance;
  - a flag if their data is guessed (not enough history).
- **The baseline result:** expected points per rider and per team, plus win/draw/loss chances.

## Controls (what the captain sets)
1. **Pick a place on the course.** Click or drag on the route profile to select:
   - a climb (snap to the known climbs),
   - a km range,
   - or "the finish".
2. **Choose a move type:**
   - **Hard test:** everyone starts the selected climb fresh and rides it flat out. "Who survives, and what groups form after the climb?"
   - **Attack:**
     - Rider(s): pick from your team.
     - Where it starts: a km, or "just before the climb".
     - Intensity: W/kg, or % of their threshold.
     - Shape: steady, or a smooth ramp up the climb.
     - Duration: seconds, or "to the top".
   - **Team orders,** per rider: *protect / cover moves / chase rival X / sit in for the sprint / free role*.
   - **Sprint plan:** who leads out, who sprints, and the launch distance.
3. **Stack moves.** A plan is a short timeline of moves along the course, for example "attack at km 12, Ben covers, Cara saves herself for the sprint". Moves are shown as markers on the profile.
4. **Opponent assumptions** (advanced, collapsed by default):
   - how strongly rivals react: passive / realistic / aggressive;
   - day-form spread: ± a few %.
5. **Run / re-run.** Show progress while it runs (1–3 s). Re-run automatically after an edit; it should feel live.
6. **Save, name, compare plans.** Hold several plans side by side (A vs B vs baseline), and share a plan with the team.

## Outputs (what the simulation returns)
- **The plan's headline,** against the baseline:
  - the team's expected points and the change;
  - the team's win chance and the change;
  - the focus rider's expected points and the change.
- **Groups after the move.** The most frequent groupings and how often each one happens. Show both who is together and the gaps between groups. Examples:
  - "Anna + Dan (rival) in front, 41%";
  - "front group of 3–4, 33%";
  - "all together, 18%".
  - Visual idea: stacked bars or a Sankey diagram of the groups over the course.
- **Group timeline.** Through the race: how many groups there are, the typical gaps, and where the splits and merges happen. Draw it on the route profile.
- **Finishing places, per rider:**
  - the spread of places (a mini histogram or strip);
  - expected points;
  - the change against the baseline.
- **Team cost / energy:**
  - each rider's reserve (W′) left at key points and at the finish;
  - who "paid" for the plan.
- **Why it failed.** For runs where the move didn't work: the most common reason and where it happened. Examples:
  - "caught on the descent at km 15, 52% of runs";
  - "ran out of reserve 70% of the way up the climb".
- **Rivals' reactions:** who chased or followed most often, and who closed the gaps.
- **Confidence:**
  - how many runs;
  - which riders' data is guessed;
  - a clear "this is a model, not a prediction" note, kept light, not nagging.

## States to design
- No plan yet: the baseline only, with an inviting first step ("Pick a climb to test").
- Running: progress shown, with the previous results dimmed, not blanked.
- Result: one plan against the baseline.
- Comparison: 2–3 plans side by side.
- Not enough data: a rider without power bests, or a course without a profile.
- Hover/detail on one rider, one group, or one point on the course.

## Constraints
- It lives inside the existing scouting page (as a panel or tab next to the route card and VS card), or as its own page reached from there. Propose the better option.
- Desktop first, but it must work at phone width (16 px gutters, no sideways scrolling).
- Every number is an expectation or a probability. Avoid false precision: whole % values, points to one decimal.
- Use the team colours consistently: our team is always one colour, the rivals the other.
- Riders can number up to about 20 in a race, so the lists must stay scannable.

## Deliverables
1. Two or three layout directions for the planner, from "one dense dashboard" to "guided step by step".
2. The route profile as the main control: selecting climbs, placing moves, and showing the group timeline on top of it.
3. The headline comparison card (the plan against the baseline), small enough to sit next to the VS card.
4. The groups-after-the-move visual.
5. Rider rows with the spread of places and the remaining reserve.
6. The plan comparison view.

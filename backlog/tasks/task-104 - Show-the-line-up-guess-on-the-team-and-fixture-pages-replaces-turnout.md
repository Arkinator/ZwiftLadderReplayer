---
id: TASK-104
title: Show the line-up guess on the team and fixture pages (replaces turnout %)
status: Done
assignee: []
created_date: '2026-11-21 20:30'
updated_date: '2026-11-21 20:45'
labels:
  - scouting
  - lineup-guess
  - ui
dependencies: []
priority: high
type: feature
ordinal: 104000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Bring TASK-98/99's line-up guess (src/kernel/scout/lineup.ts) to the site ahead of the route panel. Where the scouting views now show turnout (src/features/scout/ScoutView.tsx, team.tsx, from kernel/scout/turnout.ts), show the new chance per rider that they'll race in this team's next race instead. Declared riders are shown at 100%. Pass riders' power (riderPower) whenever profiles are loaded, the fixture's course when the route is known (lineupCourse), and its start time when known.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Team page: per-rider chance from guessLineup replaces the turnout %; sorting by it works
- [x] #2 Fixture page: opponent riders show the chance, declared riders 100%; uses route and start time when known
- [x] #3 Turnout's evidence (races ridden, last race for the team, other teams) stays available as the explanation
- [x] #4 Tests updated; tsc clean; checked in the dev server against real saved pages
- [x] #5 Deployed
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Branch task-104-lineup-ui (from sim-w1-default). Awaiting merge and deploy.

**Kernel**: `src/kernel/scout/chance.ts` `teamChances({ team, at, riders: {id, declared, notRacing}[], profiles, course? })` wraps `guessLineup`: history from the riders' profiles (`historyFromProfiles`), `riderPower` for every rider with a profile, `lineupCourse(course)` when the course is known. Per rider: `p`, `band`, `declared`, `notRacing`, `turnout` (the evidence, `turnout()` over the same profiles at the same time), `moved`, `justRaced`, `unknown` (no team race in a year), `full` (signed-up riders already fill the usual line-up). Per team: `size`, `pNew`, `teamRaces`. Tests: test/chance.test.ts.

**Bands**: turnout's Regular / Often / Sometimes / Rarely / Not lately described how often a rider rode, not how likely they ride next (and turnout overstated regulars), so they're dropped. The chance is calibrated, so it is cut on the chance itself (`CHANCE_BANDS`): **Likely ≥ 60 %, Maybe ≥ 30 %, Unlikely ≥ 10 %, Long shot < 10 %**; plus **Signed up** (declared, 100 %) and **Not racing** (marked not racing by the team, 0 %, left out of the guess). New CSS classes `.tband.signed-up/likely/maybe/unlikely/long-shot/not-racing`.

**Team page**: the roster table ("Likely line-up") shows the chance (bar, %, band) instead of turnout, sorted by it, with "N riders expected · X team races in 8 weeks"; Rode / Last for team / +N team columns stay as the evidence; the band's tooltip lists it. Cards: "Maybe · chance to race 46 % · rode 4 of 10 in 8 wk · last for the team 4 wk ago · also rode for … · moved to another team · raced the day before". Sort option "Chance to race" (was "Turnout"; a stored "turnout" sort falls back to the default, which is the chance on team pages). `at` = now (a shared report: when it was shared); no course, no start time.

**Fixture page**: chances for the opponents (both teams until "My team" is set): signed-up riders 100 %, not racing 0 %, roster riders added in Setup get their chance; `at` = the fixture's start (`startsAt`, else its date), `course` = the route profile when loaded. Once a side's roster is added, the run loads the whole roster's profiles (2-day max age, as on team pages), since the team's races and who rode them come from every roster rider's profile; Setup's profile count says so. Without the roster the side's candidates are the signed-up riders only. "Chance to race" is in the sort menu; the default sort stays 5 min power (pairs equals in the head to head).

**Export**: the team's "Likely line-up" table and each rider's line give the chance and band, then turnout as the evidence; glossary explains both.

The info tooltip carries one line on the backtest ("On past fixtures it came closer to who rode than turnout alone"); no numbers in the UI.

**Checked** in the dev server (vite --port 5199, DEV_LADDER_DIR = a scratch dir of symlinks to the crawled profiles): team page SZ Måne (club.html, 15 riders: 5 expected, 47 % … 2 %, sums to 4.89 + 0.11 new) and fixture 17117 (upcoming.html, SZ Måne v Coalition Wyvene, roster added: 3 signed up of a usual 3, so the roster riders show 0 % "the signed-up riders fill the usual line-up"). The route profile (path JSON) isn't saved locally, so the course term was checked in the unit tests only.

**Caveats**: the fixture's line-up size isn't on the fixture page, so the guess uses the team's usual size from history (mode of its last 10 line-ups). On a team page the next race's day is unknown, so `justRaced` is measured from now. Reports shared before this change hold only the scouted riders' profiles; roster riders in them show as "no profile".

Deployed 21 Nov 2026 as build 7a8606c+ (full suite in the main checkout: 392 passed, 12 skipped).
<!-- SECTION:NOTES:END -->

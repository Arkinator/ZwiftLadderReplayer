---
id: TASK-104
title: Show the line-up guess on the team and fixture pages (replaces turnout %)
status: To Do
assignee: []
created_date: '2026-11-21 20:30'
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
- [ ] #1 Team page: per-rider chance from guessLineup replaces the turnout %; sorting by it works
- [ ] #2 Fixture page: opponent riders show the chance, declared riders 100%; uses route and start time when known
- [ ] #3 Turnout's evidence (races ridden, last race for the team, other teams) stays available as the explanation
- [ ] #4 Tests updated; tsc clean; checked in the dev server against real saved pages
- [ ] #5 Deployed
<!-- AC:END -->

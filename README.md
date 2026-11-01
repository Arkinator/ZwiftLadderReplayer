# Wattson

A replay viewer for [Zwift club ladder](https://ladder.cycleracing.club) races. It turns a race
replay page into an animated race with a map, groups, a live score, every rider's power and W′, a
timeline of attacks, follows, sprints and solo spells, a sprint view, and a sortable final tally.
*Export move* puts the last minutes up to where the replay is (2:30 by default) for the riders you
pick into Markdown for an AI chat: their weights, power second by second in watts, the road's
gradient, and what the analysis saw.
*Correct* on the tracking card asks "what if they had judged that effort differently?": in a 2:30
window around the action being watched (moved with arrows of 30 s, the rider's actions or the
whole-race strip; changes stay put when it moves), drag the rider's power, 2 s at a time and
coloured by Zwift zone, and the ride is redone
with slope, rolling resistance, air drag and the draft of the others (who ride as they raced). W′
(which drains above CP and refills below it) may not run empty anywhere from the changes to the
finish, and nothing goes above the rider's peak power; after the last change they ride their raced
power and chase back at up to CP if they fell behind.
It shows the new finish time, place and ladder score, and the gap to the winner from the window to
the line; a saved correction rides along on the map as a ghost.

On a fixture page it scouts the riders instead: their profiles and recent races, analysed the same
way, with how each one attacks, counters, sprints and gets dropped, a power radar and rider type,
and a link to every moment. On a team page it scouts the whole roster before the line-up is known,
with each rider's turnout: how likely they are to ride.

Every rider has a **rider page**: the person icon beside their name on the replay's tracking card
or a scouting card opens it in a new tab (or click the bookmarklet on their ladder profile). It
reads their last ten ladder races with a replay and sets them against the field they met there (the
other riders in the same replays): a scouting report with how to race them, attacks, counters,
sprint and energy against the field average, when and where they attack and how they ride, then
vELO, estimated FTP, power profile and curve and rider type over 30 days to all time, and their
races with links to each replay. *Compare* lays a second rider over all of it; opened from
scouting, that's the opponent they're paired with. The rider tab fetches what isn't cached through
the replay or scouting tab it came from. Clicked on a rider's ZwiftPower profile, the bookmarklet
opens their rider page with every race ZwiftPower has of theirs, their ranking and their rivals.

The whole viewer is one static HTML file. It runs in your browser: race data goes from the ladder
tab to the viewer tab and is never uploaded anywhere.

Races are drawn over Zwift's own map of their world, recoloured to the viewer's navy, with every
rideable road drawn like the race route and the route's KOMs in red and sprints in green. Where
each map sits and the route data come from [zwift-data](https://github.com/andipaetzold/zwift-data)
(MIT), the roads from [ZwiftMap](https://github.com/andipaetzold/zwiftmap)'s road network (MIT),
both bundled (`src/kernel/zwift/worlds.json` and `roads.json`, rebuilt by
`node scripts/zwift-data-extract.mjs` and `node scripts/zwiftmap-roads.mjs`); nothing is asked of
zwiftmap.com. The images themselves load from Zwift's `cdn.zwift.com`; without them the roads
are drawn on the plain grid. Map © Zwift.

## Getting a race into the viewer

- **Bookmarklet (recommended):** click it on a race replay page on `ladder.cycleracing.club` while
  logged in, or on a fixture's result page (`/result/<id>`), which opens its replay. It turns that tab into the viewer, which stays connected to the ladder while the tab is open (so every rider and race opened from there loads, and the riders' last races are preloaded into the cache), and passes it the replay plus every rider's profile (FTP, vELO,
  race history, weight), which the W′ model uses. On a fixture page it opens scouting. Pages are
  cached in your browser so the ladder site isn't asked twice. Setup: [bookmarklet.md](bookmarklet.md).
- **Any Zwift race:** click the same bookmarklet on a race's event page or a rider's activity on
  `zwift.com` while logged in. It fetches the results and every rider's ride data from Zwift's API
  with the login zwift.com gives its own pages, for every category on the same course, coloured by
  category. While it plays, it reads each rider's recent public rides through the same tab for
  their W′ and CP; *ZwiftPower* in the replay adds power profiles from zwiftpower.com for riders
  with none. On an event that hasn't started, it scouts who signed up instead: their Zwift profile
and power from their recent rides. See [bookmarklet.md](bookmarklet.md#any-zwift-race-zwiftcom).
- **ZwiftPower races:** *ZwiftPower* on the scouting page (and, with the move model on, in a replay)
  fetches the riders' every race on zwiftpower.com: their bests there count beside the fixture
  page's ladder-only ones, for the cards, the planner and the move model's CP. See
  [bookmarklet.md](bookmarklet.md#zwiftpower-races-for-scouting-and-the-move-model).
- **Saved page:** save a replay page as HTML and drop it onto the viewer. This works without
  hosting anything, but without rider profiles.

## Build and host

```sh
npm install
npm run build
```

This writes one self-contained file per viewer page into `dist/`: `index.html` (the start page the
bookmarklet opens; it sends each ladder page on to its viewer page), `replay.html`, `fixture.html`,
`team.html` and `rider.html`, plus `bookmarklet.html` (the install page for the bookmarklet). Upload all of
`dist/` to the same folder on any web host; all links are relative. Re-upload after each build.

## Develop

```sh
npm run dev      # dev server
npm test         # vitest
npm run build    # typecheck + build
```

Code lives in `src/`:

| Folder | Contents |
| --- | --- |
| `src/kernel/` | Everything without UI, shared by every page; runs in Node and is tested there |
| `src/kernel/ladder/` | The ladder site: its pages and paths (`routes.ts`, the one list the bookmarklet and dev server use too) and their parsers |
| `src/kernel/model/` | Course, map matching, power, W′ balance, line-ups |
| `src/kernel/analysis/` | Rider states, events, interpretations and summaries ([analysis.md](analysis.md)) |
| `src/kernel/pages/` | Ladder pages for the viewer: the browser cache, the ladder tab link, pacing |
| `src/kernel/scout/` | Scouting: the run, per-race digests, their aggregation, turnout, rider type, the report |
| `src/kernel/race.ts` | A replay page read and analysed, as every view needs it |
| `src/shell/` | The frame every page shares: how it was started (bookmarklet, dev server, a handed-over file), landing page, loading bar, file drops |
| `src/features/` | One folder per kind of page: `replay/`, `scout/` (fixture and team pages), `rider/` |
| `src/ui/kit/` | Bits every page uses: info tips, formatting, colours, styles |
| `src/bookmarklet/` | The bookmarklet source |

A new kind of page (a results page, say) is a route in `src/kernel/ladder/routes.ts`, a parser in
`src/kernel/ladder/`, a folder in `src/features/` that calls `mountPage`, and its `.html` entry in
the project root.

### Versions

Everything that two sides must agree on carries a version that the reading side checks: the
viewer build (commit and day, in `dist/version.json` and on the start page), the bookmarklet
(version plus a fingerprint of its source, compared with the viewer's on every hello), the analysis
(version plus a hash of its thresholds), shared races and scouting reports, and saved corrections.
The list, and what each check does: `src/kernel/version.ts`. The deploy script compares the
bookmarklet's fingerprint with the one online and says when everyone has to reinstall it.

### Test fixtures and personal data

The tests and the dev server use saved ladder pages in the project root: `replay*.html` for races,
`rider<anything>.html` (not `rider.html`, the rider page) for profiles (the dev server serves the profiles at `/riders.json`) and
`upcoming.html` for a fixture and `club.html` for a team page. These pages
contain other riders' personal data, so they are gitignored and never committed or built into
`dist/`. Tests that need them are skipped when they're missing. Save your own pages there to run
them.

Hand-labelled expectations for the analysis can go in `test/labels/*.json`; the format is in
[analysis.md](analysis.md#hand-labels).

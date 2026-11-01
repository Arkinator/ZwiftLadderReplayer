# Wattson bookmarklet

The bookmarklet opens a ladder race straight from `ladder.cycleracing.club` in the Wattson
viewer: replay, map, groups, live score, and every rider's profile (FTP, vELO, race history, W').
On a fixture or team page it opens opponent scouting instead (see [Scouting](#scouting)).
No saving HTML files by hand.

## How it works

You click it on a race replay or fixture page while logged in. It then:

1. turns the ladder tab into the viewer (the viewer fills the tab, with the ladder page still
   underneath) and tells it which page you're on (on zwift.com it opens a new tab: see
   [Any Zwift race](#any-zwift-race-zwiftcom)),
2. fetches ladder pages for the viewer from the ladder site itself, with your login: the replay or
   fixture or team page, `/profile/<id>` for riders, and for scouting their past replays,
3. hands the raw pages to the viewer, which parses them in your browser.

The bookmarklet only fetches `/profile/<n>`, `/flybyfitfiles/<n>`, `/result/<n>`, `/fixture/<n>`,
`/path/<route id>` (a fixture route's profile) and `/teamView/<team name>`, at most two
at a time and a quarter second apart, and only for the viewer it opened.

As long as that tab is open, the viewer in it is connected to the ladder: every race, fixture,
team and rider page you open from there loads, rider pages in new tabs included (they fetch through
it). Reload the tab to get the ladder page back; click the bookmarklet on another ladder page to
start over from there.

While connected, the viewer also fetches what you're likely to open next into the cache, one page
a second, after what you click: on a replay, each rider's last ten races; on a rider page, the
profiles of everyone they raced. Later those open from the cache, with no ladder tab at all.

Framed in the ladder tab, the viewer keeps its own cache and settings, apart from viewer pages opened
on their own (browsers separate a framed site's storage by the site around it; Safari may not keep
any there).

The viewer keeps the pages it got in your browser (IndexedDB), gzipped, so it doesn't fetch them
again: replays of finished races for good, rider profiles for 30 days, pages the site doesn't have
for a day. The cache is capped at 100 MB; past that the pages used least recently are dropped. The
scouting setup shows its size and can clear it. It holds other riders' race data: clear it on a
shared computer.

Nothing is uploaded anywhere. The viewer only accepts data sent from
`https://ladder.cycleracing.club` and never runs code from it; it only reads the data out of the
pages.

## 1. Build

```sh
npm install
npm run build
```

This writes these files, each complete on its own:

- `dist/index.html`: the start page the bookmarklet opens; it passes each ladder page on to its viewer page
- `dist/replay.html`, `dist/fixture.html`, `dist/team.html`, `dist/rider.html`: the viewer for races, fixtures, teams and riders
- `dist/bookmarklet.html`: the install page

## 2. Upload to your web space

Upload **all of them into the same folder** on your web space with your FTP client, for example
`https://example.com/wattson/`. Any folder works; all links are relative. Re-upload them
after each `npm run build`.

The files contain no race or rider data. That only travels from the ladder tab to the viewer tab in
your browser.

Prefer `https://` if your host offers it. Plain `http://` works too.

## 3. Install the bookmarklet

Open the install page **from your web space**, e.g. `https://example.com/wattson/bookmarklet.html`.
The viewer's start page links to it as well ("Install the bookmarklet").

The page builds the bookmarklet for the `index.html` next to it. Then:

- **Chrome, Edge, Firefox, Brave:** show the bookmarks bar (Ctrl/Cmd+Shift+B) and drag the orange
  **Wattson** button onto it.
- **Safari:** dragging doesn't work for `javascript:` links. Right-click the button, choose
  *Copy Link*, add any bookmark, then edit it and paste the copied link as its address.
  Safari also needs *Settings → Advanced → Show features for web developers* and
  *Develop → Allow JavaScript from Smart Search Field*.

Don't install it from `dist/bookmarklet.html` opened on your own disk. The bookmarklet would then
point at a `file://` viewer, which browsers won't open from a web page; the install page warns
about this.

If you move the viewer to another folder or host, install the bookmarklet again from the new
location.

## 4. Use it

1. Log in to `ladder.cycleracing.club`.
2. Open a race replay (the page address looks like `…/flybyfitfiles/5719825`), or a fixture's
   result page (`…/result/17340`): the bookmarklet opens its replay.
3. Click **Wattson** in your bookmarks bar.

The viewer opens and shows its progress. After a few seconds the race appears, with a note like
"8 of 8 rider profiles". Races and profiles you've opened before load from the cache.

Bookmarklets installed before scouting existed still open replays, without the cache. Install it
again for scouting and the cache.

## Any Zwift race: zwift.com

The same bookmarklet replays races that aren't on the ladder, straight from Zwift (install it again
if yours is older than this):

1. Log in on `zwift.com`.
2. Open the race's event page with its results (`zwift.com/…/events/view/<event>/<category>`), or
   one rider's activity from the race (`zwift.com/activity/<id>`).
3. Click **Wattson**.

It loads the event, the results of every category that rode the same course as the one you're on,
then each rider's activity and ride data: two requests a rider, two at a time. A race of 50 takes
about half a minute the first time, then it's cached. Categories are coloured as on Zwift (A red,
B green, C blue, D yellow, E purple); places, gaps and the results table count within a category.
Categories on another course (more laps, another route) are left out and the note says so.

How: zwift.com puts your login to Zwift's API (`us-or-rly101.zwift.com`) in every page it serves,
`window.ZPageData.sessionTokens`. The bookmarklet uses it for these requests only, from the
zwift.com tab, as zwift.com's own pages do; it never leaves your browser and isn't stored. It runs
out six hours after the page was loaded: reload zwift.com and click again. Riders who keep their
activities private have no ride data: they show in the results but not on the map.

What Zwift doesn't say about the route (its lead-in, lap and where the sprints and KOMs are) comes
from [zwift-data](https://github.com/andipaetzold/zwift-data), bundled with the viewer; a route
newer than the bundle is looked up on jsDelivr when a zwift.com race on it opens. A route it doesn't know yet still plays, without lap line or banners. There
are no ladder points for these races.

### Scouting an upcoming Zwift event

Clicked on an event that hasn't started yet (also from a tagged event list,
`zwift.com/…/events/tag/<tag>/view/<event>`), the bookmarklet opens scouting instead of a replay:
who signed up for the category you're on (switch categories at the top), each with what their Zwift
profile shows (FTP, weight unless hidden, racing score and category) and their power: the best 5 s
to 20 min of up to five of their rides from the last 90 days (races first, then the hardest), as a
radar and rider type, plus their recent events. Riders who keep their activities private show their
profile only. There are no tactics here: those need whole races, which open events don't have on
the ladder. It needs the bookmarklet from October 2026 (version 5) or later; an older one says so.
Riders' rides are cached, so the next look is quick.

The person icon beside each name opens the rider's page. If this browser has their ladder profile
(they race the ladder and you've opened one of their races or fixtures), it's the full rider page;
otherwise a page from zwift.com: their profile, power profile and curve, rider type and recent rides,
with their ZwiftPower power if that's cached too. Keep the scouting tab open: the rider page reads
zwift.com through it.

### W′ from the riders' rides

Zwift's results carry no power history, so W′ and CP start out empty. Once the race is on screen,
the replay reads each rider's activities through the zwift.com tab (keep it open) while it plays:
from the 90 days before the race day, up to five rides of 15 minutes or more, the ones named as
races first and then the hardest, each rider's best power over 5 s to 20 min from each ride's
second-by-second data. A thin bar at the top shows how far it is; when it's done the replay
carries on where it was, with W′ and CP. Zwift's own power-curve API isn't used: it only ever
answers with the logged-in rider's curve. Private activities can't be read, so riders who keep
theirs private get none. The ride data is cached like a race's, so the next race with the same
riders reads only their newer rides. This needs the bookmarklet from October 2026 or later; an
older one says so when the race opens.

### W′ from ZwiftPower

For riders with no public rides, **ZwiftPower** in the
replay's top bar (phone: the ⋯ menu) opens the race on `zwiftpower.com`. Log in there if needed and
click **Wattson** in that tab: the bookmarklet sees that the replay opened the tab and fetches,
for it, each rider's ZwiftPower power profile (best power by duration over the last 90 days, one
request a rider). The replay closes the ZwiftPower tab, which brings you back, and carries on where
it was with W′ and CP for every rider ZwiftPower has efforts for. Only efforts from before the
race day count, as with ladder profiles. Profiles are cached for a week and go along when the
race is shared.

### ZwiftPower races for scouting and the move model

The fixture page's 30- and 90-day bests come from ladder races only, and most riders race far more
than that. **ZwiftPower** in the scouting page's top bar (once riders are scouted) opens
`zwiftpower.com`; log in there if needed and click **Wattson** in that tab. It fetches each scouted
rider's results there (every race, `cache3/profile/<id>_all.json`, one at a time: ZwiftPower answers
two at once with 429s), closes the tab and counts their best power there beside the page's: the
higher of the two at each duration, from the 90 (and 30) days before the race. The cards, the
team comparison and the planner use it; the planner waits until they're in.

The move model's CP (TASK-17) is fitted on those races too, beside the ladder ones (the 90 days
before the race, never the race day). They're kept in this browser for a month, so a replay opened
later uses them; in a replay, with the move model on (a GitHub login), **ZwiftPower** in the top
bar fetches them for riders it has none of. Checked on 200 ladder races of the riders Ladder
Buddy's crawl had (1,125 rider-races, 1 Nov 2026): 23 ZwiftPower races in the 90 days before
against 7 ladder races (medians), every rider fitted instead of 34 on their FTP, CP up 0.8 %
(median; 8.7 % at the 90th percentile); the in-race 5 min beat the 90-day best by more than 3 %
for 3.2 % of riders instead of 6.8 % (1 min: 5.7 % instead of 10.6 %); 86.5 % of the model's moves
stayed as they were, and of those 99.6 % kept their tactic. A 10 min best ZwiftPower doesn't have
is left out of the fit where a ladder one would fall under a 20 min best from ZwiftPower.

## A rider's page

On a rider's ladder profile (`…/profile/<id>`) the bookmarklet opens their rider page (install it
again if yours is older than this). The person icon beside a rider's name in the replay or on a
scouting card opens the same page in a new tab, fetching through that tab: keep it open while the
rider page loads. From scouting, the opponent the rider is paired with is already picked to compare
with. *Compare* takes any rider this browser has met, by name, or anyone by Zwift ID.

## A rider from ZwiftPower

On a rider's ZwiftPower profile (`zwiftpower.com/profile.php?z=<id>`), logged in there, the
bookmarklet (version 7, October 2026, or later) turns that tab into their rider page, connected to
ZwiftPower like the ladder tab is to the ladder. It fetches four things there: their results (every
race ZwiftPower has, `cache3/profile/<id>_all.json`), their rivals (`api3.php?do=profile_rider_compare`),
their profile page (ranking, category, racing score, zFTP, weight) and their power profile, each kept
for a day (the power profile for a week). The rider page shows:

- **On ZwiftPower:** category (pace group), racing score, ZwiftPower ranking, zFTP, races.
- **All races:** every race with category, place, average and normalized power, best 1, 5 and
  20 minutes and heart rate, with a link to its results on ZwiftPower; ladder races are marked.
  *Replay* opens the race: the ladder's replay for a ladder race, else the race from zwift.com,
  from this browser's cache or a tab connected to zwift.com (from Zwift event scouting). ZwiftPower
  itself has results but no ride data, so a race that's in neither turns its button into a link to
  the race on zwift.com: click the bookmark there and it replays.
- **Rivals:** the riders they race most, with wins and losses against each.
- Power profile, curve and rider type from all of those races.

If this browser has the rider's ladder profile, it's the full ladder rider page with these added,
and its power counts the ZwiftPower races too. Any rider page shows the ZwiftPower parts when they
are cached, wherever it was opened from. Clicked on a ZwiftPower tab that the replay's
*ZwiftPower* button opened, the bookmarklet serves that replay as before.

On a race on ZwiftPower (`zwiftpower.com/events.php?zid=<id>`) the bookmarklet opens its replay, if
this browser has it (from the ladder, or from zwift.com before). Otherwise it shows *Step 2 of 2*:
ZwiftPower only has results, and the riders' rides the replay is built from come from Zwift with the
zwift.com login, which a ZwiftPower tab can't use. Its button takes the tab to the event on
zwift.com; click the bookmark once more there and the replay opens. It can't go further on its own:
a bookmarklet only runs when clicked, and zwift.com doesn't allow being framed by other sites.

## Scouting

On a fixture page (`…/fixture/17117`), the bookmarklet opens opponent scouting:

1. **Setup.** Tick the riders to look at; the rider, race count and last race columns sort. *All*
   ticks a side's signed-up riders, or its roster when nobody has signed up yet. *My team* marks
   your team and is remembered: its next fixtures open with the other team ticked. Choose how many races per rider (3–12), how far back (30 days to all),
   and the pace: *Gentle* fetches one page a second, *Normal* two at a time. The dialog shows the
   most it will fetch; pages in the cache are free.
2. **Loading.** Each rider's profile, then the replays of their last races. Riders who raced
   together share a replay. Each replay is analysed as it arrives. *Stop* keeps what has loaded.
3. **Cards.** One per rider: FTP, weight, vELO and its trend, power bests (30 days, 90 days, all
   time), then attacks, counters, sprint, riding style and energy over the scouted races, and one
   line per race with its attacks, follows, sprint and the moment they were dropped. Click a mark
   to watch that moment in the replay; *Scouting* in the replay's top bar goes back.

### Sharing a fixture before the line-ups are set

Early on, tick everyone the rosters offer (*Add from roster*, then *All*) and **Share**. When you
open the fixture again with the bookmarklet, the viewer compares its line-ups with the shared
report's and says who has signed up or dropped out since; while the tab stays open it looks again
every 10 minutes. *Update the shared report* scouts the riders again with the report's settings
(the newly signed up ones too, on the sides it looked at; mostly from the cache) and shares into the
same gist, so the link doesn't change. Riders no longer signed up stay in it, as roster guesses.
Whoever opens the link sees when it was shared, and the signed-up riders before the guesses.

Only a browser logged in to the ladder site can read a fixture, so the line-ups in a shared report
are as fresh as its last update.

### Early scouting: a team page

Before the fixture is set, click the bookmarklet on the opposing team's page (`…/teamView/SRT%20Surfers`).
Setup lists the whole roster with each rider's category, last ladder race and races for this team;
riders whose last ladder race was for this team in the last 30 days are ticked, and *other team*
marks riders who last raced for another team. Every rider's profile is loaded (cached profiles are
reused if under two days old) to work out **turnout**; replays only for the ticked riders. With
nobody ticked, *Turnout only* loads just the profiles.

The **Likely line-up** table lists the roster by turnout: the share of the team's ladder races in
the last 8 weeks the rider rode, recent races weighted more, with a band (regular, often,
sometimes, rarely, not lately), races ridden, the last race for the team, other teams they rode
for, category, ELO (zwiftracing.app category rating; hover for the current one), FTP (with
W/kg), weight and rider type. Click a name to jump to that rider's card. The cards below are
sorted by turnout too.

Each team section starts with **Initiative**: does the team act (attack, launch the sprint) or
react (follow, close gaps, hang on to the pace, chase after being dropped), and where? The headline split and a sentence, a bar from start to
finish (orange where it acts, blue where it reacts, brighter where busier), the balance of both,
the phases of the race (early, middle, late, finale) with their share, and heart rate (as % of
each race's average, so you see where races get hard) and W′ balance underneath, shaded with the
range across riders. Hover a stretch of the bar or a phase for its counts.

The W/kg / Watts switch (top bar or any radar) changes every radar on the page and is remembered.

A (!) marks a number resting on a small sample: a card from fewer than 3 races, or a figure from
fewer than 3 attacks, sprints and the like. How each number is defined: [analysis.md](analysis.md#scouting).

**Export** (top bar) puts the whole page into Markdown for an AI chat: a short glossary of the
metrics, then per team the initiative (phases, and moves, HR and W′ in tenths of the race), the
line-up table, and per rider the numbers of the card with their sample sizes, the power bests and
percentiles, and a table of the scouted races. *Copy* puts it on the clipboard, *Download .md*
saves it. It holds names and race data of other riders (no Zwift ids or emails): share it only
where you mean to.

## Troubleshooting

| Message | Fix |
| --- | --- |
| *open a race replay … first* | You're not on a `/flybyfitfiles/<id>`, `/result/<id>`, `/fixture/<id>`, `/teamView/<team name>` or `/profile/<id>` page. |
| *Your Wattson bookmark is older than this viewer* | The viewer was updated since you installed the bookmark: reinstall it from the install page. Until then, what the old one doesn't fetch fails at once with *reinstall it*. |
| *the ladder tab did not answer* | The ladder tab was closed or navigated away while loading. Click the bookmarklet again. |
| *n of m replays aren't available* | The ladder site has no replay for those races; they're left out. |
| *the viewer window was blocked* | Allow pop-ups for `ladder.cycleracing.club`, then click again. |
| *the viewer at … did not respond* | The viewer isn't reachable at that address: check all the files in dist/ were uploaded to the folder the message names, or reinstall the bookmarklet from where they are now. |
| *HTTP 401/403* | You're logged out of the ladder site. |
| Fewer rider profiles than riders | Those profile pages failed to load or couldn't be read. |
| Anything else | Open the browser console in the viewer tab: lines starting with `[wattson]` say what arrived and which step failed. `zraDebug.download()` saves the received pages as a file for a bug report (it contains other riders' data). |

If the ladder site changes its page layout, the parsers in `src/kernel/ladder/` may need updating. Saving a
replay page as HTML and dropping it on the viewer keeps working as a fallback.

## Versions

The bookmarklet carries a version and a fingerprint of its built source (`8+1c2d3e4f`), and tells
the viewer both, with the pages it will fetch, when it says hello. A bookmark from another build
gets a note at the top of the viewer asking for a reinstall, and a request it wouldn't serve fails
straight away instead of after a long wait. The start page shows the viewer's build and the
bookmarklet it expects; `version.json` beside the pages has both. What else is versioned, and how:
`src/kernel/version.ts`.

## Development

`npm run dev` serves the viewer at `http://localhost:5173/` and the install page at
`http://localhost:5173/bookmarklet.html`, which targets the dev server. In dev, dropped replay files
also pick up rider profiles from any `rider*.html` in the project root.

Scouting in dev: `/dev-ladder/<path>` stands in for the ladder tab and serves saved pages from the
project root (and from `DEV_LADDER_DIR`, if set) by the address they were saved from. Open
`http://localhost:5173/?dev-ladder=/fixture/<id>` with that fixture saved, or drop a saved fixture
page on the viewer. Replays that aren't saved count as not available.

For a fixed viewer address, e.g. `npx vite preview`:

```sh
npm run bookmarklet -- http://localhost:4173/
```

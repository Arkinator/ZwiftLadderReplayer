# Zwift Ladder Replayer

A replay viewer for [Zwift club ladder](https://ladder.cycleracing.club) races. It turns a race
replay page into an animated race with a map, groups, a live score, every rider's power and W′, a
timeline of attacks, follows, sprints and solo spells, a sprint view, and a sortable final tally.

The whole viewer is one static HTML file. It runs in your browser: race data goes from the ladder
tab to the viewer tab and is never uploaded anywhere.

## Getting a race into the viewer

- **Bookmarklet (recommended):** click it on a race replay page on `ladder.cycleracing.club` while
  logged in. It opens the viewer and passes it the replay plus every rider's profile (FTP, vELO,
  race history, weight), which the W′ model uses. Setup: [bookmarklet.md](bookmarklet.md).
- **Saved page:** save a replay page as HTML and drop it onto the viewer. This works without
  hosting anything, but without rider profiles.

## Build and host

```sh
npm install
npm run build
```

This writes `dist/index.html` (the viewer) and `dist/bookmarklet.html` (the install page for the
bookmarklet). Upload both to the same folder on any web host; all links are relative. Re-upload
after each build.

## Develop

```sh
npm run dev      # dev server
npm test         # vitest
npm run build    # typecheck + build
```

Code lives in `src/`:

| Folder | Contents |
| --- | --- |
| `src/parse/` | Reading replay and rider profile pages |
| `src/model/` | Course, map matching, power, W′ balance |
| `src/analysis/` | Rider states, events, interpretations and summaries ([analysis.md](analysis.md)) |
| `src/ui/` | Preact components |
| `src/bookmarklet/` | The bookmarklet source |

### Test fixtures and personal data

The tests and the dev server use saved ladder pages in the project root: `replay*.html` for races
and `rider*.html` for profiles (the dev server serves the profiles at `/riders.json`). These pages
contain other riders' personal data, so they are gitignored and never committed or built into
`dist/`. Tests that need them are skipped when they're missing. Save your own pages there to run
them.

Hand-labelled expectations for the analysis can go in `test/labels/*.json`; the format is in
[analysis.md](analysis.md#hand-labels).

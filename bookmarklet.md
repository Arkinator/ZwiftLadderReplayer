# Race Replay bookmarklet

The bookmarklet opens a ladder race straight from `ladder.cycleracing.club` in the Race Replay
viewer: replay, map, groups, live score, and every rider's profile (FTP, vELO, race history, W').
No saving HTML files by hand.

## How it works

You click it on a race replay page while logged in. It then:

1. opens the viewer in a new tab,
2. fetches the replay page and `/profile/<id>` for each rider, from the ladder site itself, with
   your login,
3. hands the raw pages to the viewer, which parses them in your browser.

Nothing is uploaded anywhere. The viewer only accepts data sent from
`https://ladder.cycleracing.club` and never runs code from it; it only reads the data out of the
pages.

## 1. Build

```sh
npm install
npm run build
```

This writes two files:

- `dist/index.html`: the whole viewer in one file
- `dist/bookmarklet.html`: the install page

## 2. Upload to your web space

Upload **both files into the same folder** on your web space with your FTP client, for example
`https://example.com/race-replay/`. Any folder works; all links are relative. Re-upload both
after each `npm run build`.

The files contain no race or rider data. That only travels from the ladder tab to the viewer tab in
your browser.

Prefer `https://` if your host offers it. Plain `http://` works too.

## 3. Install the bookmarklet

Open the install page **from your web space**, e.g. `https://example.com/race-replay/bookmarklet.html`.
The viewer's start page links to it as well ("Install the bookmarklet").

The page builds the bookmarklet for the `index.html` next to it. Then:

- **Chrome, Edge, Firefox, Brave:** show the bookmarks bar (Ctrl/Cmd+Shift+B) and drag the orange
  **Race Replay** button onto it.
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
2. Open a race replay (the page address looks like `…/flybyfitfiles/5719825`).
3. Click **Race Replay** in your bookmarks bar.

The viewer opens and shows "Loading the race and rider profiles from the ladder tab…". After a few
seconds the race appears, with a note like "8 of 8 rider profiles".

## Troubleshooting

| Message | Fix |
| --- | --- |
| *open a race replay … first* | You're not on a `/flybyfitfiles/<id>` page. |
| *the viewer window was blocked* | Allow pop-ups for `ladder.cycleracing.club`, then click again. |
| *the viewer at … did not respond* | The viewer isn't reachable at that address: check both files were uploaded to the folder the message names, or reinstall the bookmarklet from where they are now. |
| *HTTP 401/403* | You're logged out of the ladder site. |
| Fewer rider profiles than riders | Those profile pages failed to load or couldn't be read. |
| Anything else | Open the browser console in the viewer tab: lines starting with `[race-replay]` say what arrived and which step failed. `zraDebug.download()` saves the received pages as a file for a bug report (it contains other riders' data). |

If the ladder site changes its page layout, the parsers in `src/parse/` may need updating. Saving a
replay page as HTML and dropping it on the viewer keeps working as a fallback.

## Development

`npm run dev` serves the viewer at `http://localhost:5173/` and the install page at
`http://localhost:5173/bookmarklet.html`, which targets the dev server. In dev, dropped replay files
also pick up rider profiles from any `rider*.html` in the project root.

For a fixed viewer address, e.g. `npx vite preview`:

```sh
npm run bookmarklet -- http://localhost:4173/
```

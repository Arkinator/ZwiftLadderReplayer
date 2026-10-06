import { useEffect, useMemo, useState } from 'preact/hooks';
import { log } from '../../kernel/debug';
import { analyseRace, readRace } from '../../kernel/race';
import { mountPage, type PageUi } from '../../shell/Page';
import { loadReplay, raceTitle, type Shown, type Start } from './load';
import { Replay } from './Replay';
import { connectZwiftPower, zwiftPowerProfiles } from './zwiftpower';

// replay.html: one race, from its replay page.

let loads = 0;

function ReplayPage({ shown: first, ui }: { shown: Shown; ui: PageUi }) {
  // The race shown: as loaded, or again with power profiles from ZwiftPower.
  const [shown, setShown] = useState(first);
  useEffect(() => setShown(first), [first]);
  // A new load starts the replay over, even of the same race.
  const key = useMemo(() => ++loads, [shown]);
  useEffect(() => { document.title = raceTitle(shown.race); }, [shown]);

  /** Runs in the button's click, so the ZwiftPower tab may open. */
  const zwiftPower = (at: Start) => {
    const { race, source } = shown;
    const { tab, ready } = connectZwiftPower(race.eventId);
    ui.progress('In the ZwiftPower tab: log in if needed, then click the Race Replay bookmark', null);
    void (async () => {
      try {
        const pages = await ready;
        const got = await zwiftPowerProfiles(pages, race, (done, of) => ui.progress(`Fetching power profiles from ZwiftPower · ${done} / ${of}`, of ? (done / of) * 0.9 : null));
        // Done with it: closing the tab it opened brings the browser back here.
        tab?.close();
        // No step(): it waits for a paint, and this tab may still be in the background.
        ui.progress("Estimating W'", 0.95);
        const ids = new Set(got.map((p) => p.id));
        const profiles = [...source.profiles.filter((p) => !ids.has(p.id)), ...got];
        const next = readRace(source.html, profiles);
        const withW = next.riders.filter((r) => r.energy).length;
        log(`ZwiftPower: W' for ${withW} of ${next.riders.length} riders`);
        setShown({ race: next, analysis: analyseRace(next), source: { ...source, profiles }, start: at });
        ui.done();
        ui.toast(`Power profiles from ZwiftPower: W′ for ${withW} of ${next.riders.filter((r) => r.stream).length} riders`);
      } catch (e) {
        ui.done();
        ui.fail('the power profiles', e);
      }
    })();
  };

  return (
    <Replay
      key={key}
      race={shown.race}
      analysis={shown.analysis}
      onFile={ui.openFile}
      start={shown.start}
      source={shown.source}
      onZwiftPower={shown.race.categories ? zwiftPower : undefined}
    />
  );
}

mountPage<Shown>({
  kind: 'replay',
  noun: 'the race',
  load: loadReplay,
  view: (shown, ui) => <ReplayPage shown={shown} ui={ui} />,
});

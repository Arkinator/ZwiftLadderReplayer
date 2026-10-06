import { useEffect, useMemo } from 'preact/hooks';
import { mountPage, type PageUi } from '../../shell/Page';
import { loadReplay, raceTitle, type Shown } from './load';
import { Replay } from './Replay';

// replay.html: one race, from its replay page.

let loads = 0;

function ReplayPage({ shown, ui }: { shown: Shown; ui: PageUi }) {
  // A new load starts the replay over, even of the same race.
  const key = useMemo(() => ++loads, [shown]);
  useEffect(() => { document.title = raceTitle(shown.race); }, [shown]);
  return <Replay key={key} race={shown.race} analysis={shown.analysis} onFile={ui.openFile} start={shown.start} source={shown.source} />;
}

mountPage<Shown>({
  kind: 'replay',
  noun: 'the race',
  load: loadReplay,
  view: (shown, ui) => <ReplayPage shown={shown} ui={ui} />,
});

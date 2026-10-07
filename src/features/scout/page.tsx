import { useEffect, useState } from 'preact/hooks';
import { log, stage } from '../../kernel/debug';
import { parseFixture } from '../../kernel/ladder/fixture';
import { parseTeam } from '../../kernel/ladder/team';
import type { Lineup } from '../../kernel/model/lineup';
import { TTL, type Pages } from '../../kernel/pages/pages';
import { mountPage, type PageUi } from '../../shell/Page';
import { serveTabs } from '../../shell/relay';
import type { Input } from '../../shell/start';
import { openRace, raceTitle, type Shown } from '../replay/load';
import { Replay } from '../replay/Replay';
import { fetchScout, savedLogin, type GistRef, type SharedScout } from '../../kernel/share/gist';
import { Scout, type WatchRequest } from './ScoutView';

// fixture.html and team.html: scouting a fixture's two line-ups or a team's roster. A moment picked
// on a card opens on top in the replay view, and "Scouting" goes back without losing anything.

interface Scouting {
  lineup: Lineup;
  pages: Pages;
  /** Opened from a share link: the report as it was shared. */
  shared: { gist: GistRef; snap: SharedScout } | null;
}

const READ = {
  fixture: { noun: 'the fixture', fetching: 'Fetching the fixture', ttl: TTL.fixture, parse: (html: string) => stage('parse fixture', () => parseFixture(html)) },
  team: { noun: 'the team', fetching: 'Fetching the team', ttl: TTL.team, parse: (html: string) => stage('parse team', () => parseTeam(html)) },
};

export function mountScouting(kind: 'fixture' | 'team') {
  const read = READ[kind];
  mountPage<Scouting>({
    kind,
    noun: read.noun,
    async load(input: Input, ui: PageUi) {
      let html: string;
      if (input.from === 'ladder') {
        await ui.step(read.fetching, null);
        html = (await input.pages.get(input.path, read.ttl)).html;
      } else if (input.from === 'parcel') {
        html = input.parcel.html;
      } else if (input.from === 'zwift' || input.from === 'link') {
        throw new Error(input.from === 'zwift' ? 'a zwift.com race opens on the replay page' : 'a rider opens on the rider page');
      } else {
        await ui.step('Fetching the shared report', null);
        const snap = await fetchScout(input.gist, savedLogin());
        log(`shared scouting ${input.gist.owner}/${input.gist.id}: ${snap.lineup.kind} ${snap.lineup.id}, ${snap.digests.length} digests`);
        if (snap.lineup.kind !== kind) location.replace(new URL(`${snap.lineup.kind}.html${location.hash}`, location.href).href);
        return { lineup: snap.lineup, pages: input.pages, shared: { gist: input.gist, snap } };
      }
      const lineup = read.parse(html);
      log(`${lineup.kind} ${lineup.id}: ${lineup.riders.length} riders`);
      return { lineup, pages: input.pages, shared: null };
    },
    view: (s, ui) => <ScoutPage key={`${s.lineup.kind}:${s.lineup.id}`} scouting={s} ui={ui} />,
  });
}

function ScoutPage({ scouting: { lineup, pages, shared }, ui }: { scouting: Scouting; ui: PageUi }) {
  const [watching, setWatching] = useState<(Shown & { seq: number }) | null>(null);
  // Rider pages opened from the cards fetch through this tab.
  useEffect(() => serveTabs(pages), [pages]);

  const watch = async (w: WatchRequest) => {
    try {
      const shown = await openRace(pages, w.eventId, w.profiles, { t: w.t, rider: w.rider }, ui);
      setWatching({ ...shown, seq: Date.now() });
    } catch (e) {
      // A shared report holds no replays: only those already in this browser open.
      if (shared) { ui.done(); ui.toast('Watching a race takes its replay from the ladder site: open this fixture or team from the ladder, with the bookmarklet.'); }
      else ui.fail('the race', e);
    }
  };

  useEffect(() => {
    document.title = watching ? raceTitle(watching.race) : `Scouting ${lineup.kind === 'team' ? lineup.teams.home.name || 'team' : `${lineup.teams.home.name || 'Home'} vs ${lineup.teams.away.name || 'Away'}`} · Race Replay`;
  }, [watching, lineup]);

  return (
    <>
      <Scout lineup={lineup} pages={pages} shared={shared} hidden={!!watching} onWatch={(w) => void watch(w)} onFile={ui.openFile} />
      {watching && (
        <Replay
          key={`${watching.race.eventId}:${watching.seq}`}
          race={watching.race}
          analysis={watching.analysis}
          onFile={ui.openFile}
          start={watching.start}
          source={watching.source}
          onBack={() => setWatching(null)}
        />
      )}
    </>
  );
}

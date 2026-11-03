import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { log } from '../../kernel/debug';
import type { RiderProfile } from '../../kernel/model/types';
import { analyseRace, readRace, withZp } from '../../kernel/race';
import { zwiftHistory } from '../../kernel/zwift/history';
import { mountPage, type PageUi } from '../../shell/Page';
import { serveTabs } from '../../shell/relay';
import { preload, PRELOAD_RACES, racesOf, replayPaths } from '../../kernel/pages/preload';
import { loadReplay, raceTitle, type Shown, type Start } from './load';
import { Replay } from './Replay';
import { closeZpTab, connectZwiftPower, zpStatus, zwiftPowerProfiles } from './zwiftpower';
import { zpHistories, type PowerRace } from '../../kernel/zwiftpower/history';
import { lineupOfRace } from '../../kernel/scout/fromRace';
import { handOver, localPages } from '../../shell/start';

// replay.html: one race, from its replay page.

let loads = 0;

function ReplayPage({ shown: first, ui }: { shown: Shown; ui: PageUi }) {
  // The race shown: as loaded, or again with power profiles from Zwift or ZwiftPower.
  const [shown, setShown] = useState(first);
  const now = useRef(shown);
  now.current = shown;
  const view = useRef<Replay>(null);
  // Reading the riders' power history from Zwift, in the background.
  const [reading, setReading] = useState(false);
  useEffect(() => setShown(first), [first]);
  // An open race's categories hidden from the header: the replay shows the race without their
  // riders (map, groups, standings, timeline, analysis), reopened where it was.
  // Where it was when they changed counts for the race shown then; a race loaded again starts where it says.
  const [hidden, setHidden] = useState<{ cats: string[]; at?: Start; of?: Shown }>({ cats: [] });
  const seen = useMemo(() => {
    const start = hidden.of === shown && hidden.at ? hidden.at : shown.start;
    if (!hidden.cats.length) return { race: shown.race, analysis: shown.analysis, start };
    const race = { ...shown.race, riders: shown.race.riders.filter((r) => !hidden.cats.includes(r.category ?? '')) };
    return { race, analysis: shown.analysis && analyseRace(race), start };
  }, [shown, hidden]);
  // A new load starts the replay over, even of the same race.
  const key = useMemo(() => ++loads, [shown, hidden]);
  useEffect(() => { document.title = raceTitle(shown.race); }, [shown]);
  // Rider pages opened from here fetch through this tab: the ladder tab behind it, or the cache.
  useEffect(() => serveTabs(first.pages ?? localPages()), [first]);
  // While connected to the ladder, the riders' last races go into the cache in the background, so
  // their rider pages and races open later even without a ladder tab.
  useEffect(() => {
    if (!first.pages || first.race.categories) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => void preload(first.pages!, replayPaths(racesOf(first.source.profiles, PRELOAD_RACES, [first.race.eventId])), ctl.signal), 5000);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [first]);

  /** The race again with these profiles (replacing any the riders had), reopened at `at`; `zp`: the riders' ZwiftPower races too. */
  const withProfiles = (got: RiderProfile[], at: Start | undefined, from: string, zp = now.current.zp) => {
    const { source } = now.current;
    const ids = new Set(got.map((p) => p.id));
    const profiles = [...source.profiles.filter((p) => !ids.has(p.id)), ...got];
    const next = readRace(source.html, profiles, zp);
    const withW = next.riders.filter((r) => r.energy).length;
    log(`${from}: W' for ${withW} of ${next.riders.length} riders`);
    setShown({ ...now.current, race: next, analysis: analyseRace(next), source: { ...source, profiles }, start: at, zp });
    ui.toast(`Power from ${from}: W′ for ${withW} of ${next.riders.filter((r) => r.stream).length} riders`);
  };

  // A zwift.com race: each rider's recent rides through the zwift.com tab, while the replay plays.
  useEffect(() => {
    const pages = first.zwift;
    if (!pages || !first.race.categories) return;
    let gone = false;
    setReading(true);
    zwiftHistory(pages, first.race, (done, of) => { if (!gone) ui.progress(`Riders' power history from Zwift · ${done} / ${of}`, of ? done / of : null); })
      .then((got) => {
        if (gone) return;
        ui.done();
        if (got.length) withProfiles(got, view.current?.here(), "the riders' rides on Zwift");
        else ui.toast('No public rides on Zwift in the 90 days before this race: ZwiftPower in the top bar has their power');
      }, (e: unknown) => {
        if (gone) return;
        ui.done();
        ui.fail("the riders' power history", e);
      })
      .finally(() => { if (!gone) setReading(false); });
    return () => { gone = true; };
  }, [first]);

  /** Runs in the button's click, so the ZwiftPower tab may open. */
  const zwiftPower = (at: Start) => {
    const { race } = shown;
    const { tab, ready } = connectZwiftPower(race.eventId);
    ui.progress('In the ZwiftPower tab: log in if needed, then click the Wattson bookmark', null);
    void (async () => {
      try {
        const pages = await ready;
        const open = !!race.categories && race.riders.some((r) => r.stream && !r.profile);
        const got = open ? await zwiftPowerProfiles(pages, race, (done, of) => {
          ui.progress(`Fetching power profiles from ZwiftPower · ${done} / ${of}`, of ? (done / of) * 0.6 : null);
          zpStatus(tab, 'Their power profiles, rider by rider', done, of);
        }) : [];
        // Every rider's races there, for W′ and CP (and the move model's CP); one at a time, as ZwiftPower wants.
        const ids = race.riders.filter((r) => r.stream && !now.current.zp?.has(r.id)).map((r) => r.id);
        pages.pace = { parallel: 1, gapMs: 0 };
        const races = ids.length ? await zpHistories(pages, ids, Infinity, (done, of) => {
          ui.progress(`Their races on ZwiftPower · ${done} / ${of}`, of ? (open ? 0.6 : 0) + (done / of) * (open ? 0.3 : 0.9) : null);
          zpStatus(tab, 'Their races, rider by rider', done, of);
        }) : new Map<number, PowerRace[]>();
        closeZpTab(tab, 'Done: back to the replay');
        // Riders ZwiftPower has no races for count as read, so the button goes.
        const zp = new Map([...(now.current.zp ?? []), ...ids.map((id) => [id, races.get(id) ?? []] as const)]);
        if (open) {
          // No step(): it waits for a paint, and this tab may still be in the background.
          ui.progress("Estimating W'", 0.95);
          withProfiles(got, at, 'ZwiftPower', zp);
        } else {
          const next = withZp(now.current.race, zp);
          setShown({ ...now.current, race: next, analysis: analyseRace(next), start: at, zp });
          ui.toast(`ZwiftPower: the races of ${races.size} of ${ids.length} riders · W′ and CP for ${next.riders.filter((r) => r.energy).length} of ${next.riders.filter((r) => r.stream).length}`);
        }
        ui.done();
      } catch (e) {
        zpStatus(tab, `It didn't work: ${e instanceof Error ? e.message : String(e)}`, 0, 0);
        ui.done();
        ui.fail('the power profiles', e);
      }
    })();
  };

  /** Scouting the two teams as they were before this race, in a new tab that fetches through this one. */
  const scout = () => {
    const { race } = shown;
    void handOver('fixture', { html: '', source: `replay ${race.eventId}`, lineup: lineupOfRace(race) }, true).then((ok) => {
      if (!ok) ui.toast('This browser could not open the scouting: allow pop-ups for this page, or open the fixture from the ladder');
    });
  };

  return (
    <Replay
      ref={view}
      key={key}
      race={seen.race}
      analysis={seen.analysis}
      onFile={ui.openFile}
      start={seen.start}
      hiddenCategories={hidden.cats}
      onCategories={shown.race.categories ? (cats, at) => {
        // Some rider with ride data stays shown.
        if (shown.race.riders.some((r) => r.stream && !cats.includes(r.category ?? ''))) setHidden({ cats, at, of: now.current });
      } : undefined}
      source={shown.source}
      zp={shown.zp}
      onZwiftPower={!reading ? zwiftPower : undefined}
      onScout={shown.race.categories ? undefined : first.pages ? scout : 'Scouting fetches the riders\' profiles from the ladder: open this replay on ladder.cycleracing.club with the bookmarklet, then Scout'}
    />
  );
}

mountPage<Shown>({
  kind: 'replay',
  noun: 'the race',
  load: loadReplay,
  view: (shown, ui) => <ReplayPage shown={shown} ui={ui} />,
});

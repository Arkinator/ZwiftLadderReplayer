import * as fmt from '../../ui/kit/format';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type RiderProfile, type Side } from '../../kernel/model/types';
import { parseFixture, stripTags } from '../../kernel/ladder/fixture';
import { valueAt } from '../../kernel/ladder/profile';
import { type Lineup, type LineupRider } from '../../kernel/model/lineup';
import { aggregate, type RiderScout } from '../../kernel/scout/aggregate';
import type { RaceDigest } from '../../kernel/scout/digest';
import { loadProfiles, runScout, type ScoutProgress } from '../../kernel/scout/run';
import { type Unit } from '../../kernel/scout/phenotype';
import { turnout, turnoutDiagnosis } from '../../kernel/scout/turnout';
import { teamChances, type RiderChance, type TeamChances } from '../../kernel/scout/chance';
import { PACE, TTL, type Pages } from '../../kernel/pages/pages';
import { ladderPath } from '../../kernel/ladder/routes';
import { parseTeam } from '../../kernel/ladder/team';
import { keepInput, log, logError, stage } from '../../kernel/debug';
import { radarScale, UnitSwitch } from './Radar';
import { HeatBar, HeatCompare } from './Heat';
import { TeamCompare, type CompareTeam } from './Compare';
import { teamHeat } from '../../kernel/scout/heat';
import { meetings, routeRecord } from '../../kernel/scout/history';
import { raceCourse, type RaceCourse } from '../../kernel/scout/course';
import { bundledRoute, routeMeta, type RouteMeta } from '../../kernel/zwift/routeData';
import { RouteName } from './RouteInfo';
import { withBests } from '../../kernel/scout/bests';
import { cachedZpHistories, ZP_FRESH, zpHistories, type PowerRace } from '../../kernel/zwiftpower/history';
import { closeZpTab, connectZwiftPower, zpStatus } from '../replay/zwiftpower';
import { changed, lineupChange, ridersToUpdate, updatedLineup, type LineupChange } from '../../kernel/scout/update';
import { pairingMarkdown, scoutMarkdown } from '../../kernel/scout/export';
import { FileButton, Logo } from '../../ui/kit/Chrome';
import { TEAM_COLOR } from '../../ui/kit/theme';
import { ExportDialog } from './ExportDialog';
import { Planner, type PlanCardData, type PlanGo } from '../plan/Planner';
import { PlanRow } from './PlanRow';
import { Modal } from '../../ui/kit/Dialog';
import { getZpExplain, setZpExplain } from '../../ui/kit/settings';
import { ZpExplain } from '../../ui/kit/ZpExplain';
import { ZpSearchMark } from '../../ui/kit/ZpMark';
import { badToken, fetchNotes, fetchScout, findScoutShare, linkScoutShare, myScoutShare, savedLogin, shareLink, shareScout, type GistRef, type Note, type SharedScout } from '../../kernel/share/gist';
import { NotesPanel, ShareWindow } from '../replay/Share';
import { RiderCard } from './RiderCard';
import { PairCard } from './PairCard';
import { Kickoff } from './Kickoff';
import { RosterTable } from './Roster';
import { Setup, type Settings } from './Setup';
import { RoutePanel } from './RoutePanel';
import { DAY, other, MY_TEAMS_KEY, stored, store, myTeams, recentForTeam, nameOf, guessSides, profileIdsFor } from './common';

export interface WatchRequest {
  eventId: number;
  rider: number;
  t: number;
  profiles: RiderProfile[];
}

interface Props {
  lineup: Lineup;
  pages: Pages;
  /** Opened from a share link: the report as it was shared, shown as is (no ladder site to scout with). */
  shared: { gist: GistRef; snap: SharedScout } | null;
  hidden: boolean;
  onWatch(w: WatchRequest): void;
  onFile(file: File): void;
}

const SETTINGS_KEY = 'zra-scout-settings';

/** Team scouting needs the roster's latest races, so profiles older than this are fetched again. */
const TEAM_PROFILE_MAX_AGE = 2 * DAY;

const UNIT_KEY = 'zra-radar-unit';

/** How the riders are ordered (and so paired up in the head to head); remembered in this browser. */
const SORT_KEY = 'zra-scout-sort';
type SortBy = 'chance' | 'sim' | 'velo' | 'ftp' | 'weight' | 'b60' | 'b120' | 'b300' | 'b1200';
const SORTS: [SortBy, string][] = [['chance', 'Chance to race'], ['sim', 'Expected points'], ['velo', 'vELO'], ['ftp', 'FTP'], ['weight', 'Weight'], ['b60', '1 min power'], ['b120', '2 min power'], ['b300', '5 min power'], ['b1200', '20 min power']];

/** Head to head as one card per pairing, or the two riders' cards side by side; remembered in this browser. */
const MERGED_KEY = 'zra-scout-merged';

/** Below this width two cards don't fit side by side, and each team gets its own strip of cards. */
const H2H_MIN_PX = 900;

/** While a fixture shared from this browser is open: how often its line-up is read again, to tell what changed. */
const RECHECK_MS = 10 * 60 * 1000;

/** Who signed up, dropped out or changed, in a sentence. */
function describeChange(c: LineupChange): string {
  const names = (rs: LineupRider[]) => rs.map((r) => r.name).join(', ');
  return [
    c.joined.length && `${names(c.joined)} signed up`,
    c.left.length && `${names(c.left)} no longer signed up`,
    c.flipped.length && `${names(c.flipped)} marked as ${c.flipped.length === 1 && c.flipped[0].notRacing ? 'not racing' : 'racing or not racing'}`,
  ].filter(Boolean).join('; ');
}

/** "Sat 14:05" for a time this week, else the date. */
function when(iso: string): string {
  const d = new Date(iso);
  return Date.now() - d.getTime() < 6 * DAY ? d.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : fmt.date(iso);
}

/** Listed by Zwift id only: the fixture page had no name for them. */
const unnamed = (r: LineupRider) => r.name === String(r.id);

/** FTP now from the profile, per kg or in watts; null without one. */
function ftpNow(p: RiderProfile | undefined, unit: Unit): number | null {
  const t = new Date().toISOString();
  const ftp = p ? valueAt(p.ftp, t) ?? valueAt(p.zftp, t) : null, kg = p ? valueAt(p.weightKg, t) : null;
  return !ftp ? null : unit === 'w' ? ftp : kg ? ftp / kg : null;
}

/** The rider's vELO now, as their card shows it, for ordering; unrated last. */
function eloOf(p: RiderProfile | undefined): number {
  return (p && valueAt(p.velo1, new Date().toISOString())) ?? -Infinity;
}

/** True while the window is narrower than px. */
function useNarrow(px: number): boolean {
  const q = `(max-width: ${px - 1}px)`;
  const [narrow, setNarrow] = useState(() => window.matchMedia?.(q).matches ?? false);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return narrow;
}

/** A report on the fixture shared before: from this browser (`here`), or found among the user's gists. */
interface Found { gist: GistRef; snap: SharedScout; here: boolean }

export function Scout({ lineup: opened, pages, shared, hidden, onWatch, onFile }: Props) {
  const snap = shared?.snap ?? null;
  // The fixture's line-ups: as opened, then as read again (RECHECK_MS) while a report on it is shared.
  const [signedUp, setSignedUp] = useState(opened);
  // Riders added from the teams' rosters, as a guess at who will start.
  const [guesses, setGuesses] = useState<LineupRider[]>([]);
  // Names from the teams' rosters, for riders the fixture page lists by Zwift id only.
  const [names, setNames] = useState<Map<number, string>>(new Map());
  const lineup0 = useMemo(() => {
    const named = (r: LineupRider) => (unnamed(r) && names.has(r.id) ? { ...r, name: names.get(r.id)! } : r);
    const ids = new Set(signedUp.riders.map((r) => r.id));
    return { ...signedUp, riders: [...signedUp.riders, ...guesses.filter((r) => !ids.has(r.id))].map(named) };
  }, [signedUp, guesses, names]);
  // Each team's roster page, fetched once: for the names, and for guessing the line-up.
  const rosters = useRef(new Map<Side, Promise<Lineup>>());
  const roster = (side: Side): Promise<Lineup> => {
    let p = rosters.current.get(side);
    if (!p) {
      const path = ladderPath.team(signedUp.teams[side].name), since = Date.now();
      log(`roster: fetching ${path}`);
      p = pages.get(path, TTL.team).then(({ html }) => {
        log(`roster: ${path} came in after ${((Date.now() - since) / 1000).toFixed(1)} s, ${html.length} chars`);
        return stage('parse roster', () => parseTeam(html));
      });
      // A failed fetch can be tried again.
      p.catch((e) => { logError(`the roster ${path}`, e); rosters.current.delete(side); });
      rosters.current.set(side, p);
    }
    return p;
  };
  useEffect(() => {
    // A shared report has its names already, and no ladder site to fetch from.
    if (signedUp.kind !== 'fixture' || snap) return;
    for (const side of ['home', 'away'] as Side[]) {
      if (!signedUp.riders.some((r) => r.side === side && unnamed(r))) continue;
      roster(side).then((team) => setNames((m) => {
        const next = new Map(m);
        for (const r of team.riders) if (!unnamed(r)) next.set(r.id, r.name);
        return next;
      }), () => {});
    }
  }, [signedUp]);
  const mine0 = snap ? snap.mine : (['home', 'away'] as Side[]).find((s) => myTeams().includes(lineup0.teams[s].name)) ?? null;
  const [mine, setMine] = useState<Side | null>(mine0);
  const isTeam = lineup0.kind === 'team';
  const [settings, setSettings] = useState<Settings>(() => {
    const s = stored<Omit<Settings, 'riders'>>(SETTINGS_KEY, { perRider: 5, days: 90, pace: 'gentle' });
    if (snap) return { ...s, ...snap.settings, riders: snap.scouted };
    const riders = isTeam
      ? lineup0.riders.filter((r) => recentForTeam(r, lineup0)).map((r) => r.id)
      : mine0 ? lineup0.riders.filter((r) => r.side === other(mine0) && !r.notRacing).map((r) => r.id) : [];
    return { ...s, riders };
  });
  const [dialog, setDialog] = useState(!snap);
  const [exported, setExported] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ScoutProgress | null>(null);
  const [profiles, setProfiles] = useState<Map<number, RiderProfile>>(() => new Map((snap?.profiles ?? []).map((p) => [p.id, p])));
  // Riders the page gave no recent bests for get them from their profile's ladder races (scout/bests.ts).
  // A race already ridden (scouted from its replay): the bests as they stood before it.
  const past = lineup0.date && lineup0.date < new Date().toISOString().slice(0, 10) ? lineup0.date : undefined;
  // The riders' races on ZwiftPower: their bests count beside the page's (ladder only). From this
  // browser's cache as the riders come in; fetched anew through a ZwiftPower tab (the button).
  const [zp, setZp] = useState<Map<number, PowerRace[]>>(new Map());
  const [zpBusy, setZpBusy] = useState(false);
  // What the button does, in a window before the ZwiftPower tab opens (unless switched off, there or in the logo's menu).
  const [zpAsk, setZpAsk] = useState(false);
  const lineup = useMemo(() => ({ ...lineup0, riders: lineup0.riders.map((r) => withBests(r, profiles.get(r.id), Date.now(), past, zp.get(r.id))) }), [lineup0, profiles, zp]);
  const [digests, setDigests] = useState<RaceDigest[]>(snap?.digests ?? []);
  const [scouted, setScouted] = useState<number[]>(snap?.scouted ?? []);
  const [notes, setNotes] = useState<string[]>(snap?.notes ?? []);
  // A team page's roster profiles are in (or came with the shared report): each rider's chance to race can be worked out.
  const [rosterIn, setRosterIn] = useState(() => !!snap && isTeam);
  // Sharing, and the notes on the shared report (the gist's comments).
  const [overlay, setOverlay] = useState<'none' | 'share' | 'notes'>('none');
  // The update's share failed on a token GitHub turned down: the share window asks for its replacement.
  const [shareStale, setShareStale] = useState(false);
  const [gist, setGist] = useState<GistRef | null>(shared?.gist ?? null);
  const [gNotes, setGNotes] = useState<Note[] | null>(null);
  const [gNotesErr, setGNotesErr] = useState('');
  useEffect(() => {
    if (!gist) return;
    fetchNotes(gist, savedLogin()).then((n) => { setGNotes(n); setGNotesErr(''); }, (e: unknown) => setGNotesErr(e instanceof Error ? e.message : String(e)));
  }, [gist]);
  // This fixture's report as last shared: to tell what changed in the line-ups since, and update it.
  const [before, setBefore] = useState<{ gist: GistRef; snap: SharedScout } | null>(null);
  // Before the setup, so no rider is picked in vain: a report on this fixture shared from this
  // browser, or (logged in to GitHub) from another, to show and update, or to leave for a new one.
  const [found, setFound] = useState<Found | 'looking' | null>(() => (!snap && opened.kind === 'fixture' && (myScoutShare('fixture', opened.id) || savedLogin()) ? 'looking' : null));
  useEffect(() => {
    if (found !== 'looking') return;
    const l = savedLogin(), g = myScoutShare('fixture', opened.id);
    const look = async (): Promise<Found | null> => {
      if (g) {
        const s = await fetchScout(g, l).catch((e: unknown) => { logError('the report shared before', e); return null; });
        if (s) return { gist: g, snap: s, here: true };
      }
      const f = l ? await findScoutShare(l, 'fixture', opened.id, [opened.teams.home.name, opened.teams.away.name]) : null;
      return f && { ...f, here: false };
    };
    look().then((f) => {
      log(`shared report: ${f ? `${f.gist.owner}/${f.gist.id}${f.here ? ', shared from here' : ', found on GitHub'}` : 'none found'}`);
      if (f?.here) { setBefore(f); setGist(f.gist); }
      setFound((cur) => (cur === 'looking' ? f : cur));
    }, (e: unknown) => {
      logError('looking for a shared report', e);
      setFound((cur) => (cur === 'looking' ? null : cur));
    });
  }, []);
  useEffect(() => {
    if (!before) return;
    const t = setInterval(() => {
      pages.get(ladderPath.fixture(opened.id), TTL.fixture).then(
        ({ html }) => { const now = parseFixture(html); setSignedUp((cur) => (changed(lineupChange(cur, now)) ? now : cur)); },
        (e) => logError('reading the line-ups again', e),
      );
    }, RECHECK_MS);
    return () => clearInterval(t);
  }, [!!before]);
  const change = before ? lineupChange(before.snap.lineup, signedUp) : null;
  // Bringing the shared report up to date: scouting the riders again (mostly from the cache), then sharing.
  const [updating, setUpdating] = useState<'run' | 'share' | null>(null);
  // What the notice says once it's shared, if not that the line-ups are as they are now.
  const sharedNow = useRef<string | null>(null);
  const [updated, setUpdated] = useState('');
  // The fixture's route: zwift-data's facts about it, and the race's own profile from the ladder's route data (kept in a shared report).
  const [routeInfo, setRouteInfo] = useState<RouteMeta | null>(null);
  const [planning, setPlanning] = useState(false);
  const [course, setCourse] = useState<RaceCourse | null>(snap?.lineup.course ?? lineup0.course ?? null);
  useEffect(() => {
    const { route, world, routeId, distanceM, laps } = lineup0;
    if (lineup0.kind !== 'fixture') return;
    if (routeId) routeMeta(routeId).then((m) => setRouteInfo(m ?? (route && world ? bundledRoute(route, world) : null)));
    else if (route && world) setRouteInfo(bundledRoute(route, world));
    if (!routeId || (snap && (!snap.lineup.course || snap.lineup.course.track))) return;
    // A report shared before courses kept the route's track: the track added from the route data, if it can be had here (to watch a planned race on the map).
    pages.get(ladderPath.path(routeId), TTL.path).then(
      ({ html }) => {
        const c = raceCourse(html, distanceM, laps ?? null);
        setCourse((cur) => (snap && cur ? (c?.track ? { ...cur, track: c.track } : cur) : c));
      },
      (e) => logError("the route's profile", e),
    );
  }, [lineup0.routeId]);
  // W/kg or watts for every radar on the page; remembered in this browser.
  const [unit, setUnitState] = useState<Unit>(() => stored<{ unit: Unit }>(UNIT_KEY, { unit: 'wkg' }).unit === 'w' ? 'w' : 'wkg');
  const setUnit = (u: Unit) => { setUnitState(u); store(UNIT_KEY, { unit: u }); };
  const [sortPick, setSortState] = useState<SortBy | null>(() => {
    const v = stored<{ by: SortBy | null }>(SORT_KEY, { by: null }).by;
    return SORTS.some(([k]) => k === v) ? v : null;
  });
  const setSort = (by: SortBy) => { setSortState(by); store(SORT_KEY, { by }); };
  const [merged, setMergedState] = useState(() => stored<{ on: boolean }>(MERGED_KEY, { on: false }).on === true);
  const setMerged = (on: boolean) => { setMergedState(on); store(MERGED_KEY, { on }); };
  const run = useRef<AbortController | null>(null);
  const narrow = useNarrow(H2H_MIN_PX);

  useEffect(() => () => { run.current?.abort(); pages.stop(); }, []);

  const pickMine = (side: Side | null) => {
    setMine(side);
    const names = myTeams().filter((n) => n !== lineup.teams.home.name && n !== lineup.teams.away.name);
    store(MY_TEAMS_KEY, side ? [...names, lineup.teams[side].name] : names);
  };

  const start = async (s: Settings) => {
    store(SETTINGS_KEY, { perRider: s.perRider, days: s.days, pace: s.pace });
    setDialog(false);
    run.current?.abort();
    pages.stop();
    const ctl = new AbortController();
    run.current = ctl;
    pages.pace = PACE[s.pace];
    setRunning(true);
    setScouted(s.riders);
    setDigests([]);
    setNotes([]);
    const extra: string[] = [];
    const ids = profileIdsFor(lineup, s.riders, mine);
    const res = await runScout(pages, {
      riders: s.riders,
      // A team page needs the whole roster's profiles, fairly fresh, for each rider's chance to race; so does a fixture side whose roster was added.
      profileIds: ids,
      profileMaxAgeMs: ids.length > s.riders.length ? TEAM_PROFILE_MAX_AGE : undefined,
      perRider: s.perRider,
      days: s.days,
      before: lineup.date,
      nameOf: (id) => nameOf(lineup, id),
    }, {
      progress: (p) => setProgress(p),
      profiles: (profs, raw) => {
        setProfiles(profs);
        // zraDebug.download() saves the profile pages, to report a parsing problem.
        keepInput({ source: `scouting ${lineup.kind} ${lineup.id}`, replay: '', profiles: raw });
        if (!isTeam) return;
        const all = [...profs.values()];
        const t = turnout(lineup.teams.home.name, all);
        setRosterIn(true);
        const why = turnoutDiagnosis(lineup.teams.home.name, all, t);
        if (why) extra.push(why);
      },
      digests: (ds) => setDigests((prev) => [...prev, ...ds]),
    }, ctl.signal);
    if (res.stopped) return;
    setNotes([...res.notes, ...extra]);
    setRunning(false);
    setProgress(null);
    run.current = null;
  };

  const cancel = () => {
    setUpdating(null);
    run.current?.abort();
    run.current = null;
    pages.stop();
    setRunning(false);
    setProgress(null);
    setNotes((n) => [...n, 'Stopped. Showing what had loaded.']);
  };

  // Each rider's chance to race (scout/chance.ts): a team page's roster for its next race, once their
  // profiles are in; on a fixture, the opponents (both teams until the user's is known), signed-up
  // riders in for sure, at the fixture's start and on its course where known.
  const chances = useMemo<Map<Side, TeamChances> | null>(() => {
    if (isTeam && !rosterIn) return null;
    const at = isTeam ? snap?.at ?? new Date().toISOString() : lineup0.startsAt ?? lineup0.date ?? new Date().toISOString();
    const out = new Map<Side, TeamChances>();
    for (const side of guessSides(lineup0, mine)) {
      const riders = lineup0.riders.filter((r) => r.side === side);
      if (!riders.length) continue;
      out.set(side, teamChances({
        team: lineup0.teams[side].name, at, profiles, course: isTeam ? null : course,
        riders: riders.map((r) => ({ id: r.id, declared: !isTeam && !r.guess, notRacing: r.notRacing })),
      }));
    }
    return out.size ? out : null;
  }, [lineup0, profiles, course, mine, rosterIn]);
  // A fixture side's roster added in the setup: its profiles, loaded at once, so each rider's chance
  // to race shows while the user picks whom to scout (not only after the run).
  const [chanceLoad, setChanceLoad] = useState<Partial<Record<Side, { done: number; total: number } | true>>>({});
  const loadChances = (side: Side) => {
    if (isTeam || snap || side === mine || chanceLoad[side]) return;
    const ids = lineup0.riders.filter((r) => r.side === side).map((r) => r.id);
    const missing = ids.filter((id) => !profiles.has(id));
    setChanceLoad((c) => ({ ...c, [side]: { done: 0, total: missing.length } }));
    loadProfiles(pages, missing, TEAM_PROFILE_MAX_AGE, (done, total) => setChanceLoad((c) => (c[side] === true ? c : { ...c, [side]: { done, total } }))).then(
      (got) => {
        setProfiles((m) => new Map([...m, ...got]));
        setChanceLoad((c) => ({ ...c, [side]: true }));
      },
      (e: unknown) => logError('the roster profiles for the chance to race', e),
    );
  };
  useEffect(() => {
    for (const side of guessSides(lineup0, mine)) if (guesses.some((r) => r.side === side)) loadChances(side);
  }, [guesses, mine]);
  const chanceOf = (id: number): RiderChance | null => {
    for (const c of chances?.values() ?? []) { const x = c.riders.get(id); if (x) return x; }
    return null;
  };
  // The team page's roster, with its chances: enough to show without any rider scouted in depth.
  const rosterShown = isTeam && !!chances;
  // Escape closes the setup dialog once there is something behind it.
  useEffect(() => {
    if (hidden || planning) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (zpAsk) setZpAsk(false);
      else if (overlay !== 'none') setOverlay('none');
      else if (exported !== null) setExported(null);
      else if (dialog && (scouted.length || rosterShown)) setDialog(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hidden, planning, dialog, exported, scouted.length, rosterShown, overlay, zpAsk]);

  useEffect(() => {
    const ids = scouted.filter((id) => !zp.has(id));
    if (!ids.length) return;
    let gone = false;
    cachedZpHistories(ids).then((got) => {
      if (gone || !got.size) return;
      log(`ZwiftPower races of ${got.size} riders from the cache`);
      setZp((m) => new Map([...m, ...got]));
    }, (e: unknown) => logError('cached ZwiftPower races', e));
    return () => { gone = true; };
  }, [scouted.join(',')]);
  /** Runs in the button's click, so the ZwiftPower tab may open: every scouted rider's races there, as of today. */
  const fetchZp = () => {
    const ids = [...scouted];
    const { tab, ready } = connectZwiftPower(null);
    setZpBusy(true);
    setProgress({ label: 'In the ZwiftPower tab: log in if needed, then click the Wattson bookmark', done: 0, total: 0 });
    void (async () => {
      try {
        const zpPages = await ready;
        // One at a time: ZwiftPower answers two at once with 429s.
        zpPages.pace = { parallel: 1, gapMs: 0 };
        // How far it is shows in the ZwiftPower tab, where the user is, and in the bar here.
        const got = await zpHistories(zpPages, ids, ZP_FRESH, (done, total) => {
          setProgress({ label: 'Their races on ZwiftPower', done, total });
          zpStatus(tab, 'Their races, rider by rider', done, total);
        });
        closeZpTab(tab, 'Done: back to the scouting');
        setZp((m) => new Map([...m, ...got]));
        setNotes((n) => [...n, `ZwiftPower: the races of ${got.size} of ${ids.length} riders, their bests beside the fixture page's.`]);
        // A report on this fixture shared from here, or opened from the user's own link: its link gets
        // their bests at once. Someone else's link stays as they shared it (sharing it would fork it).
        const linked = snap ? shared!.gist.owner === savedLogin()?.login : before || myScoutShare(lineup.kind, lineup.id);
        if (got.size && linked) {
          sharedNow.current = 'The shared report is up to date: its link shows their bests with their ZwiftPower races.';
          setUpdated('');
          setUpdating('share');
        }
      } catch (e) {
        const text = e instanceof Error ? e.message : String(e);
        // Left open with what went wrong: a ZwiftPower tab that isn't logged in, say.
        zpStatus(tab, `It didn't work: ${text}`, 0, 0);
        logError('ZwiftPower races', e);
        setNotes((n) => [...n, `ZwiftPower: ${text}.`]);
      } finally {
        setZpBusy(false);
        setProgress(null);
      }
    })();
  };
  const onZp = () => (getZpExplain() ? setZpAsk(true) : fetchZp());

  const scouts = useMemo(() => new Map(scouted.map((id) => [id, aggregate(id, digests)])), [scouted, digests]);
  // One radar scale for the page: at each duration the best of any rider shown, per unit.
  const radarMax = useMemo(() => radarScale(scouted.flatMap((id) => {
    const fr = lineup.riders.find((r) => r.id === id);
    return fr ? [fr.bests.d90, fr.bests.d30] : [];
  })), [scouted, lineup]);
  const [planCard, setPlanCard] = useState<PlanCardData | null>(null);
  // Expected points: the planner's race with no plan (its baseline), once it has run; riders it
  // doesn't race (not racing, or not scouted) last.
  const simPoints = useMemo(() => (planCard?.r ? new Map(planCard.r.riders.map((r) => [r.id, r.basePoints])) : null), [planCard?.r]);
  // The chance to race only where there is one, and the team page's default; 5 min power elsewhere
  // (strongest first pairs equals in a head to head), and until the simulation is in where expected points are picked.
  const fallback: SortBy = isTeam && chances ? 'chance' : 'b300';
  const sortBy: SortBy = (sortPick === 'chance' && !chances) || (sortPick === 'sim' && !simPoints) ? fallback : sortPick ?? fallback;
  const sortValue = (id: number): number => {
    const fr = lineup.riders.find((r) => r.id === id), p = profiles.get(id);
    const v = sortBy === 'chance' ? chanceOf(id)?.p
      : sortBy === 'sim' ? simPoints?.get(id)
      : sortBy === 'velo' ? eloOf(p)
      : sortBy === 'ftp' ? ftpNow(p, unit)
      : sortBy === 'weight' ? (p ? valueAt(p.weightKg, new Date().toISOString()) : null)
      : fr?.bests.d90[unit][Number(sortBy.slice(1))];
    return v != null && Number.isFinite(v) ? v : -Infinity;
  };
  const sides = (['home', 'away'] as Side[]).filter((side) => (rosterShown && side === 'home') || scouted.some((id) => lineup.riders.find((r) => r.id === id)?.side === side));
  const sections = sides.map((side) => {
    const ids = scouted.filter((id) => lineup.riders.find((r) => r.id === id)?.side === side);
    // Signed up before roster guesses, then strongest first by the chosen measure on both sides, so each row of a head to head pairs equals.
    const guessed = (id: number) => (lineup.riders.find((r) => r.id === id)?.guess ? 1 : 0);
    ids.sort((a, b) => guessed(a) - guessed(b) || sortValue(b) - sortValue(a));
    return { side, ids };
  });
  // Both teams scouted: compared side by side on every screen; the cards in pairs only where two fit.
  const compare = !isTeam && sections.length === 2;
  // The planner races the scouted riders who are racing, with their bests.
  // In id order, not the page's: sorted by the planner's expected points, the order would change the race it rides.
  const racingIds = sections.flatMap((x) => x.ids).sort((a, b) => a - b);
  const racingKey = racingIds.join(',');
  // The race's length for the planner: the profile's, else the fixture's distance, else the route's (lead-in and laps); the course then taken as flat.
  const planKm = course?.distanceKm ?? (lineup.distanceM ? lineup.distanceM / 1000 : routeInfo ? routeInfo.leadInKm + routeInfo.distanceKm * (lineup.laps ?? 1) : 0);
  const racing = useMemo(() => racingIds.map((id) => lineup.riders.find((r) => r.id === id)!).filter((r) => r && !r.notRacing), [racingKey, lineup]);
  // The planner rides the race with no plan in the background once the scouting is in, for the plan
  // card; once started it stays, its plans kept, while the scouting shows.
  const planWhy = !planKm ? 'The planner needs the race distance or the route profile: open the fixture from the ladder, with the bookmarklet.' : racing.length < 2 ? 'The planner needs riders on both teams: pick them in Setup.' : null;
  const [planGo, setPlanGo] = useState<PlanGo | null>(null);
  const [planOn, setPlanOn] = useState(false);
  useEffect(() => { if (compare && !planWhy && !running && !dialog && sections.every((x) => x.ids.length)) setPlanOn(true); }, [compare, planWhy, running, dialog, racingKey]);
  const planTeams = useMemo(() => ({ home: lineup.teams.home.name, away: lineup.teams.away.name }), [lineup.teams.home.name, lineup.teams.away.name]);
  // While races load (a new scouting, an update) the planner keeps what it had and runs nothing:
  // every race in would start its runs again. It rides the race anew once they're all in.
  // So do the riders' ZwiftPower races.
  const loading = running || zpBusy;
  const settled = useRef({ racing, profiles, digests, course, planKm });
  if (!loading) settled.current = { racing, profiles, digests, course, planKm };
  const planIn = settled.current;
  const openPlan = (climb: number | null) => { setPlanning(true); setPlanGo({ n: (planGo?.n ?? 0) + 1, climb }); };
  const pairs = compare && merged;
  const headToHead = compare && !narrow && !pairs;
  // In the head to head: the rider in the same row on the other side, and both teams' scouted riders.
  const pairingOf = (id: number): (() => string) | undefined => {
    if (!headToHead && !pairs) return undefined;
    const col = sections.findIndex((x) => x.ids.includes(id));
    const k = sections[col].ids.indexOf(id), opp = sections[1 - col];
    if (opp.ids[k] === undefined) return undefined;
    return () => pairingMarkdown({
      lineup, mine, scouts, profiles, digests,
      riders: [{ id, team: sections[col].ids }, { id: opp.ids[k], team: opp.ids }],
      settings: { perRider: settings.perRider, days: settings.days },
    });
  };
  // Both teams scouted: each rider's opponent is the one in the same row on the other side, as paired up.
  const opponentOf = (id: number): number | null => {
    if (!compare) return null;
    const col = sections.findIndex((x) => x.ids.includes(id));
    return col < 0 ? null : sections[1 - col].ids[sections[col].ids.indexOf(id)] ?? null;
  };
  const card = (id: number, toolsSide?: 'left' | 'right') => (
    <RiderCard
      key={id}
      fr={lineup.riders.find((r) => r.id === id)!}
      profile={profiles.get(id) ?? null}
      s={scouts.get(id)!}
      chance={chanceOf(id)}
      radarMax={radarMax}
      unit={unit}
      onUnit={setUnit}
      loading={running}
      onWatch={(eventId, t) => watch(eventId, id, t)}
      pairing={pairingOf(id)}
      toolsSide={toolsSide}
      vs={opponentOf(id)}
    />
  );
  const exportReport = () => setExported(scoutMarkdown({
    lineup, scouts, profiles, chances: chances && new Map([...chances.values()].flatMap((c) => [...c.riders])), digests,
    sections: sections.map(({ side, ids }) => ({ side, riders: ids })),
    settings: { perRider: settings.perRider, days: settings.days },
  }));
  const title = `Scouting ${isTeam ? lineup.teams.home.name : `${lineup.teams.home.name} vs ${lineup.teams.away.name}`}${lineup.date ? ` · ${fmt.date(lineup.date)}` : ''}`;
  const report = (): SharedScout => ({
    v: 1, lineup: course ? { ...lineup, course } : lineup, profiles: [...profiles.values()], digests, scouted, settings: { perRider: settings.perRider, days: settings.days }, mine, notes, at: new Date().toISOString(),
  });
  const shareWhat = {
    noun: 'scouting report', extra: '', page: lineup.kind, from: shared?.gist ?? null,
    share: async (l: Parameters<typeof shareScout>[0]) => {
      const r = report();
      const g = await shareScout(l, r, title, shared?.gist ?? null);
      if (!snap) setBefore({ gist: g, snap: r });
      return g;
    },
  };
  // The fixture as it is now, with every rider the shared report had; the same settings; then shared into the same gist.
  const update = (b = before?.snap) => {
    if (!b) return;
    const change = lineupChange(b.lineup, signedUp);
    const ids = new Set(signedUp.riders.map((r) => r.id));
    const rest = updatedLineup(b.lineup, signedUp).riders.filter((r) => !ids.has(r.id));
    setGuesses((g) => [...g.filter((r) => !rest.some((x) => x.id === r.id)), ...rest]);
    setMine(b.mine);
    // Unchanged line-ups: the same riders scouted again, for their latest races.
    setSettings((s) => ({ ...s, perRider: b.settings.perRider, days: b.settings.days, riders: changed(change) ? ridersToUpdate(b, change) : b.scouted }));
    setUpdated('');
    setUpdating('run');
  };
  useEffect(() => {
    if (updating === 'run') {
      setUpdating('share');
      void start(settings);
    } else if (updating === 'share' && !running) {
      setUpdating(null);
      const l = savedLogin();
      if (!l) { setOverlay('share'); return; }
      const done = sharedNow.current ?? 'The shared report is up to date: its link shows the line-ups as they are now.';
      sharedNow.current = null;
      shareWhat.share(l).then(() => setUpdated(done), (e: unknown) => {
        logError('updating the shared report', e);
        setShareStale(badToken(e));
        setOverlay('share');
      });
    }
  }, [updating, running]);
  // What changed in the line-ups since this fixture was shared, and the button to update it: over the riders, or in the setup dialog.
  // A new scouting from the setup (another line-up, other riders) of a report this browser shared: shared into the same link too.
  const restart = () => {
    setUpdated('');
    if (before || myScoutShare(lineup.kind, lineup.id)) setUpdating('run');
    else void start(settings);
  };
  // Showing the report found: as this fixture's share from now on, with its riders and races; brought up to date if asked.
  const show = (f: Found, andUpdate: boolean) => {
    const b = f.snap;
    linkScoutShare('fixture', opened.id, f.gist);
    setBefore(f);
    setGist(f.gist);
    setFound(null);
    const ids = new Set(signedUp.riders.map((r) => r.id));
    const rest = updatedLineup(b.lineup, signedUp).riders.filter((r) => !ids.has(r.id));
    setGuesses((g) => [...g.filter((r) => !rest.some((x) => x.id === r.id)), ...rest]);
    setMine(b.mine);
    setProfiles(new Map(b.profiles.map((p) => [p.id, p])));
    setDigests(b.digests);
    setScouted(b.scouted);
    setNotes(b.notes);
    setSettings((s) => ({ ...s, perRider: b.settings.perRider, days: b.settings.days, riders: b.scouted }));
    if (b.lineup.course) setCourse((c) => c ?? b.lineup.course!);
    if (andUpdate) update(b);
    else setDialog(false);
  };
  const foundDialog = found === 'looking' ? (
    <Modal title="Scout this fixture">
      <p class="hint">Looking for a scouting report on this race you shared before…</p>
      <div class="found-acts"><button class="btn" onClick={() => setFound(null)}>Skip</button></div>
    </Modal>
  ) : found && (() => {
    const ch = lineupChange(found.snap.lineup, signedUp), moved = changed(ch);
    return (
      <Modal title="Shared before">
        <p class="hint">
          You shared a scouting report on this race{found.snap.at ? ` ${when(found.snap.at)}` : ''}{found.here ? '' : ', from another browser'}
          {' '}(<a href={shareLink(found.gist, location.href, 'fixture')} target="_blank" rel="noopener">open it</a>).
          {' '}{moved ? `Since then: ${describeChange(ch)}.` : 'The line-ups are the same.'}
        </p>
        <div class="found-acts">
          {moved ? (
            <>
              <button class="btn primary" onClick={() => show(found, true)} title="Scouts the riders again (mostly from this browser's cache), new riders included, and shares into the same link">Show it and update</button>
              <button class="btn" onClick={() => show(found, false)} title="As shared; it can be updated from the page later">Show it as shared</button>
            </>
          ) : (
            <>
              <button class="btn primary" onClick={() => show(found, false)} title="As shared, linked: sharing again updates it">Show it</button>
              <button class="btn" onClick={() => show(found, true)} title="Scouts the same riders again for their latest races (mostly from this browser's cache) and shares into the same link">Show it, races refreshed</button>
            </>
          )}
          <button class="btn" onClick={() => setFound(null)} title={found.here ? 'Pick riders anew; sharing still updates the same link' : 'Pick riders anew; sharing makes a new report'}>Scout anew</button>
        </div>
      </Modal>
    );
  })();
  const updateNotice = (updating || updated || (before && change && changed(change))) && (
    <div class="scout-notes scout-update" role="status">
      {updating ? <span>Updating the shared report…</span> : updated ? <span>{updated}</span> : (
        <>
          <span>Since you shared this report{before!.snap.at ? ` (${when(before!.snap.at)})` : ''}: {describeChange(change!)}.</span>
          <button class="btn sm" onClick={() => update()} disabled={running} title="Scouts the riders again (mostly from this browser's cache) and shares into the same link">Update the shared report</button>
        </>
      )}
    </div>
  );
  // No route set yet (TASK-101): the routes ranked for the user's team, in case it picks. Not on a shared report (no ladder site to load rosters from).
  const routeOpen = lineup.kind === 'fixture' && !snap && !lineup.routeId && !lineup.route;
  const watch = (eventId: number, rider: number, t: number) => onWatch({ eventId, rider, t, profiles: [...profiles.values()] });

  return (
    <>
    {(planOn || planning) && !planWhy && <Planner course={planIn.course} distanceKm={planIn.planKm} riders={planIn.racing} profiles={planIn.profiles} zp={zp} digests={planIn.digests} mine={mine} before={past} teams={planTeams}
      onBack={() => setPlanning(false)} shown={planning && !hidden} go={planGo} onCard={setPlanCard}
      race={{ date: lineup.startsAt ?? lineup.date, world: lineup.world, route: lineup.route }} />}
    <div class="scout" hidden={hidden || planning}>
      <div class="backdrop" />
      <header class="scout-top" aria-label="Fixture">
        <Logo />
        <div style={{ minWidth: 0, flex: '1 1 auto' }}>
          <div class="lbl" style={{ color: '#3FD7FF' }}>{isTeam ? 'Team scouting' : 'Opponent scouting'}</div>
          <h1 class="ttl">
            {isTeam
              ? lineup.teams.home.name
              : <><span style={{ color: TEAM_COLOR.home }}>{lineup.teams.home.name}</span> <span class="mono vs">vs</span> <span style={{ color: TEAM_COLOR.away }}>{lineup.teams.away.name}</span></>}
          </h1>
          <div class="mono sub">
            {isTeam
              ? [lineup.team?.club, lineup.team?.races != null && `${lineup.team.races} races, ${lineup.team.won ?? 0} won`, lineup.team?.lastRace && `last race ${fmt.date(lineup.team.lastRace)}`, `${lineup.riders.length} riders`].filter(Boolean).join(' · ')
              : [lineup.route && (
                  <RouteName key="route" name={lineup.route} world={lineup.world} meta={routeInfo} course={course} distanceM={lineup.distanceM} laps={lineup.laps ?? null} powerups={lineup.powerups ?? []}
                    teams={(['home', 'away'] as Side[]).map((side) => ({ name: lineup.teams[side].name, color: TEAM_COLOR[side], record: routeRecord(lineup.teams[side].name, lineup.route!, [...profiles.values()]) }))} />
                ), lineup.world, lineup.date && (
                  <span key="when">{fmt.date(lineup.date)}{lineup.startsAt && <> <Kickoff at={lineup.startsAt} profiles={lineup.riders.flatMap((r) => profiles.get(r.id) ?? [])} /></>}</span>
                ), lineup.distanceM && fmt.km(lineup.distanceM)].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x]))}
          </div>
        </div>
        {sections.some((x) => x.ids.length > 1) && (
          <div class="selwrap">
            <select class="sel" aria-label="Sort riders by" title="Order of the riders (and the pairings in a head to head): strongest, or heaviest, first" value={sortPick === 'sim' ? 'sim' : sortBy} onChange={(e) => setSort((e.currentTarget as HTMLSelectElement).value as SortBy)}>
              {SORTS.filter(([k]) => (k !== 'chance' || chances) && (k !== 'sim' || compare)).map(([k, label]) => <option key={k} value={k}>Sort: {label}{k === 'sim' && !simPoints ? ' (simulating…)' : ''}</option>)}
            </select>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </div>
        )}
        {compare && (
          <div class="seg" role="group" aria-label="Head to head as">
            <button class={merged ? '' : 'on'} aria-pressed={!merged} onClick={() => setMerged(false)} title="Each rider's own card, paired up side by side">Cards</button>
            <button class={merged ? 'on' : ''} aria-pressed={merged} onClick={() => setMerged(true)} title="One card per pairing: both riders' numbers side by side">Merged</button>
          </div>
        )}
        <UnitSwitch unit={unit} onUnit={setUnit} />
        {running && <button class="btn" onClick={cancel}>Stop</button>}
        {!snap && <button class="btn" onClick={() => setDialog(true)} disabled={running}>Setup</button>}
        {scouted.length > 0 && (
          <button class="btn sq36 zpbtn" onClick={onZp} disabled={loading} aria-label="Their races on ZwiftPower"
            title="Their races on ZwiftPower, not only the ladder's: their best power there counts beside the fixture page's, for the cards and the planner">
            <ZpSearchMark />
          </button>
        )}
        <button class="btn" onClick={() => setOverlay('share')} disabled={running || !sections.length} title="A link to this report, for anyone to read: shared through GitHub">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
          Share
        </button>
        {gist && (
          <button class="btn" onClick={() => setOverlay('notes')} aria-label="Notes" title="Notes on this report, from everyone it's shared with">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
            {gNotes?.length ? <span class="mono">{gNotes.length}</span> : null}
          </button>
        )}
        {compare && (
          <button class="btn" onClick={() => openPlan(null)} disabled={running || !planKm || racing.length < 2}
            title={course ? 'Race planner: plan attacks, team orders and the sprint, each ridden many times against the race with no plan' : planKm ? 'Race planner: no route profile, so the course is taken as flat (open the fixture from the ladder, with the bookmarklet, for the climbs)' : 'The planner needs the race distance or the route profile: open the fixture from the ladder, with the bookmarklet'}>Plan</button>
        )}
        <button class="btn" onClick={exportReport} disabled={running || !sections.length} title="The scouting report as text for an AI chat (Markdown)">Export</button>
        <FileButton onFile={onFile} label="Load" />
      </header>

      {progress && (
        <div class="scout-prog" role="status">
          <div class="loadbar" role="progressbar" aria-label={progress.label} aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
            <i style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
          </div>
          <span class="mono">{progress.label} · {progress.done} / {progress.total}</span>
        </div>
      )}

      <main class="scout-main">
        {!dialog && updateNotice}
        {snap?.at && lineup.kind === 'fixture' && <p class="hint" style={{ margin: 0 }}>Shared {when(snap.at)}: the line-ups as they were then.{scouted.some((id) => lineup.riders.find((r) => r.id === id)?.guess) && ' Riders not signed up, guessed from the rosters, come after the signed-up ones.'}</p>}
        {!scouted.length && !rosterShown && !dialog && <p class="scout-empty">No riders chosen yet. Open <b>Setup</b> to pick who to scout.</p>}
        {notes.length > 0 && (
          <div class="scout-notes" role="note">
            {notes.map((n) => <div key={n}>{n}</div>)}
          </div>
        )}
        {routeOpen && (
          <RoutePanel lineup={lineup} mine={mine} ticked={settings.riders} profiles={profiles} zp={zp} past={past} pages={pages} roster={roster}
            onProfiles={(m) => setProfiles((cur) => new Map([...cur, ...m]))} />
        )}
        {compare && (sections.every((x) => x.ids.length) || planCard) && (
          <PlanRow course={course} distanceKm={planKm || null} data={(planOn || planning) && !loading ? planCard : null} teams={planTeams} colors={TEAM_COLOR} onOpen={openPlan} why={planWhy} />
        )}
        {compare && (
          <>
            <TeamCompare
              days={settings.days}
              unit={unit}
              onUnit={setUnit}
              history={meetings(lineup.teams[sections[0].side].name, lineup.teams[sections[1].side].name, [...profiles.values()])}
              teams={sections.map(({ side, ids }) => ({
                name: lineup.teams[side].name,
                color: TEAM_COLOR[side],
                riders: ids.map((id) => lineup.riders.find((r) => r.id === id)!),
                scouts: ids.map((id) => scouts.get(id)!),
                profiles,
                heat: teamHeat(digests.filter((d) => ids.includes(d.rider))),
              })) as [CompareTeam, CompareTeam]}
            />
            <HeatCompare teams={sections.map(({ side, ids }) => ({ name: lineup.teams[side].name, color: TEAM_COLOR[side], h: teamHeat(digests.filter((d) => ids.includes(d.rider))) }))} />
          </>
        )}
        {pairs ? (
          <section class="scout-pairs" aria-label="Riders head to head, by vELO">
            {Array.from({ length: Math.max(...sections.map((x) => x.ids.length)) }, (_, k) => {
              const [ia, ib] = sections.map((x) => x.ids[k]);
              if (ia === undefined || ib === undefined) {
                const id = (ia ?? ib)!;
                return <div key={id} class="scout-pair-solo">{card(id)}</div>;
              }
              const side = (id: number) => ({ fr: lineup.riders.find((r) => r.id === id)!, profile: profiles.get(id) ?? null, s: scouts.get(id)! });
              return (
                <PairCard key={`${ia}-${ib}`} a={side(ia)} b={side(ib)} radarMax={radarMax} unit={unit} onUnit={setUnit}
                  onWatch={(rider, eventId, t) => watch(eventId, rider, t)} pairing={pairingOf(ia)} />
              );
            })}
          </section>
        ) : headToHead ? (
          <>
            <section class="scout-h2h" aria-label="Riders head to head, by vELO">
              {Array.from({ length: Math.max(...sections.map((x) => x.ids.length)) }, (_, k) =>
                sections.map(({ side, ids }, col) => {
                  const id = ids[k];
                  return id === undefined
                    ? <div key={`${side}-${k}`} style={{ gridColumn: col + 1 }} />
                    : <div key={id} class="scout-h2h-cell" style={{ gridColumn: col + 1 }}>{card(id, col === 0 ? 'left' : 'right')}</div>;
                }),
              )}
            </section>
          </>
        ) : sections.map(({ side, ids }) => {
          return (
            <section key={side} class="scout-team" aria-label={lineup.teams[side].name}>
              <h2 class="h2" style={{ color: TEAM_COLOR[side] }}>{lineup.teams[side].name}</h2>
              {!compare && <HeatBar h={teamHeat(digests.filter((d) => ids.includes(d.rider)))} team={lineup.teams[side].name} />}
              {isTeam && chances?.get('home') && <RosterTable lineup={lineup} chances={chances.get('home')!} profiles={profiles} scouted={scouted} />}
              <TeamStrip lineup={lineup} scouts={ids.map((id) => scouts.get(id)!)} profiles={profiles} />
              {/* A new order (by chance to race) starts the strip again at the first rider: scroll snapping would otherwise follow the card that was in view. */}
              <Carousel key={ids.join(',')} names={ids.map((id) => stripTags(profiles.get(id)?.name || nameOf(lineup, id)))}>
                {ids.map((id) => card(id))}
              </Carousel>
            </section>
          );
        })}
      </main>

      {overlay === 'share' && <ShareWindow what={shareWhat} stale={shareStale} onShared={(g) => setGist(g)} onClose={() => { setOverlay('none'); setShareStale(false); }} />}
      {overlay === 'notes' && gist && (
        <NotesPanel
          gist={gist}
          notes={gNotes}
          loadErr={gNotesErr}
          t={null}
          rider={null}
          nameOf={(id) => nameOf(lineup, id)}
          onAdded={(n) => setGNotes((x) => [...(x ?? []), n])}
          onRemoved={(id) => setGNotes((x) => (x ?? []).filter((n) => n.id !== id))}
          onPick={() => {}}
          onClose={() => setOverlay('none')}
        />
      )}

      {exported !== null && <ExportDialog text={exported} name={lineup.kind === 'team' ? lineup.teams.home.name : `${lineup.teams.home.name} vs ${lineup.teams.away.name}`} onClose={() => setExported(null)} />}

      {foundDialog}
      {zpAsk && (
        <ZpExplain onGo={(off) => { setZpAsk(false); if (off) setZpExplain(false); fetchZp(); }} onClose={() => setZpAsk(false)}
          why="The fixture page only has the riders' ladder races. Most of them race far more than that, so their bests from all their races on ZwiftPower show better what they can do: on the cards and in the planner."
          kept="Their races are kept in this browser for a month. A report you shared on this fixture gets them at once." />
      )}
      {dialog && !found && (
        <Setup
          lineup={lineup}
          roster={roster}
          onGuess={(rs) => {
            setGuesses((g) => [...g, ...rs.filter((r) => !lineup.riders.some((x) => x.id === r.id))]);
          }}
          chanceOf={(id) => {
            const r = lineup.riders.find((x) => x.id === id);
            return r && chanceLoad[r.side] === true ? chanceOf(id) : null;
          }}
          chanceSize={(side) => (chanceLoad[side] === true ? chances?.get(side)?.size ?? null : null)}
          chanceLoad={chanceLoad}
          settings={settings}
          mine={mine}
          canClose={scouted.length > 0 || rosterShown}
          notice={updateNotice}
          onMine={pickMine}
          onChange={setSettings}
          onStart={restart}
          onClose={() => setDialog(false)}
        />
      )}
    </div>
    </>
  );
}

/**
 * The rider cards: a grid on wide screens; on phones a row of full-width cards to swipe through
 * (native scroll snapping), with the rider's name and arrows above to show where you are.
 */
function Carousel({ names, children }: { names: string[]; children: preact.ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const onScroll = () => {
    const el = ref.current;
    if (el && el.clientWidth) setAt(Math.max(0, Math.min(names.length - 1, Math.round(el.scrollLeft / el.clientWidth))));
  };
  const go = (k: number) => {
    const el = ref.current;
    if (el) el.scrollTo({ left: k * el.clientWidth, behavior: 'smooth' });
  };
  return (
    <>
      {names.length > 1 && (
        <div class="sc-pager" aria-hidden="true">
          <button class="btn sq" tabIndex={-1} onClick={() => go(at - 1)} disabled={at === 0}>‹</button>
          <span class="nm">{names[at]}</span>
          <span class="mono dim">{at + 1} / {names.length}</span>
          <button class="btn sq" tabIndex={-1} onClick={() => go(at + 1)} disabled={at >= names.length - 1}>›</button>
        </div>
      )}
      <div class="scout-grid" ref={ref} onScroll={onScroll}>{children}</div>
    </>
  );
}

function TeamStrip({ lineup, scouts, profiles }: { lineup: Lineup; scouts: RiderScout[]; profiles: Map<number, RiderProfile> }) {
  const withRaces = scouts.filter((s) => s.races.length);
  if (!withRaces.length) return null;
  const name = (id: number) => stripTags(profiles.get(id)?.name || nameOf(lineup, id));
  const top = (score: (s: RiderScout) => number | null) => {
    let best: RiderScout | null = null, bv = -Infinity;
    for (const s of withRaces) { const v = score(s); if (v !== null && v > bv) { bv = v; best = s; } }
    return best && bv > 0 ? best : null;
  };
  const attacker = top((s) => s.attacks.perRace.value);
  const sprinter = top((s) => (s.sprint.n ? s.sprint.won * 100 + (s.sprint.peakWkg.value ?? 0) : null));
  const marker = top((s) => s.follows.responsePct.value);
  const races = new Set(withRaces.flatMap((s) => s.races.map((r) => r.eventId))).size;
  return (
    <div class="scout-strip">
      <span><span class="lbl">Races scouted</span><b class="mono">{races}</b></span>
      {attacker && <span><span class="lbl">Most attacks</span>{name(attacker.rider)}<span class="mono dim">{attacker.attacks.perRace.value!.toFixed(1)} / race</span></span>}
      {sprinter && <span><span class="lbl">Sprinter</span>{name(sprinter.rider)}<span class="mono dim">won {sprinter.sprint.won} of {sprinter.sprint.n}</span></span>}
      {marker && <span><span class="lbl">Marks attacks</span>{name(marker.rider)}<span class="mono dim">goes with {Math.round(marker.follows.responsePct.value!)} %</span></span>}
    </div>
  );
}

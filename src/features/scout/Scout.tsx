import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { keepInput, log, logError, logProfile } from '../../kernel/debug';
import type { RiderProfile, Side } from '../../kernel/model/types';
import { stripTags, type Fixture, type FixtureRider } from '../../kernel/ladder/fixture';
import { parseProfile, valueAt } from '../../kernel/ladder/profile';
import { aggregate, isSmall, SMALL_SAMPLE, type RiderScout, type Stat } from '../../kernel/scout/aggregate';
import { CACHE_LIMIT_BYTES, cacheClear, cacheUsage, type CacheUsage } from '../../kernel/pages/cache';
import { analyseReplay, digestRace, type RaceDigest } from '../../kernel/scout/digest';
import { ALL_ROUNDER_MARGIN, phenotype, scores, type Gender, type Unit } from '../../kernel/scout/phenotype';
import { band, turnout, TURNOUT, TURNOUT_MIN_RACES, type Turnout } from '../../kernel/scout/turnout';
import { CancelledError, NotFoundError, PACE, replayTtl, TTL, type Pages } from '../../kernel/pages/pages';
import * as fmt from '../../ui/kit/format';
import { Info, Warn } from '../../ui/kit/Info';
import { PowerRadar, radarScale, UnitSwitch } from './Radar';
import { HeatBar } from './Heat';
import { teamHeat } from '../../kernel/scout/heat';
import { scoutMarkdown } from '../../kernel/scout/export';
import { FileButton, Logo } from '../../ui/kit/Chrome';
import { TEAM_COLOR } from '../../ui/kit/theme';

// Opponent scouting: who the riders of a fixture are and how they raced their last races. The
// setup dialog decides how much to fetch; pages already in this browser's cache cost nothing.

export interface WatchRequest {
  eventId: number;
  rider: number;
  t: number;
  profiles: RiderProfile[];
}

interface Props {
  fixture: Fixture;
  pages: Pages;
  hidden: boolean;
  onWatch(w: WatchRequest): void;
  onFile(file: File): void;
}

interface Settings {
  riders: number[];
  perRider: number;
  /** Only races from the last this many days; null = any. */
  days: number | null;
  pace: 'gentle' | 'normal';
}

const PER_RIDER = [3, 5, 8, 12];
const DAYS: (number | null)[] = [30, 90, 180, null];
const DAY = 24 * 3600 * 1000;
const SETTINGS_KEY = 'zra-scout-settings';
/** Team scouting needs the roster's latest races, so profiles older than this are fetched again. */
const TEAM_PROFILE_MAX_AGE = 2 * DAY;
/** Team scouting ticks riders whose last ladder race, for this team, is this recent. */
const ACTIVE_DAYS = 30;
const MY_TEAMS_KEY = 'zra-my-teams';
const UNIT_KEY = 'zra-radar-unit';

const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');

function stored<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? { ...fallback, ...JSON.parse(v) } : fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* per-viewer convenience only */ }
}

function myTeams(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(MY_TEAMS_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

interface Progress { label: string; done: number; total: number }

export function Scout({ fixture, pages, hidden, onWatch, onFile }: Props) {
  const mine0 = (['home', 'away'] as Side[]).find((s) => myTeams().includes(fixture.teams[s].name)) ?? null;
  const [mine, setMine] = useState<Side | null>(mine0);
  const isTeam = fixture.kind === 'team';
  const [settings, setSettings] = useState<Settings>(() => {
    const s = stored<Omit<Settings, 'riders'>>(SETTINGS_KEY, { perRider: 5, days: 90, pace: 'gentle' });
    const riders = isTeam
      ? fixture.riders.filter((r) => recentForTeam(r, fixture)).map((r) => r.id)
      : mine0 ? fixture.riders.filter((r) => r.side === other(mine0) && !r.notRacing).map((r) => r.id) : [];
    return { ...s, riders };
  });
  const [dialog, setDialog] = useState(true);
  const [exported, setExported] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [profiles, setProfiles] = useState<Map<number, RiderProfile>>(new Map());
  const [digests, setDigests] = useState<RaceDigest[]>([]);
  const [scouted, setScouted] = useState<number[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [turnouts, setTurnouts] = useState<Map<number, Turnout> | null>(null);
  // W/kg or watts for every radar on the page; remembered in this browser.
  const [unit, setUnitState] = useState<Unit>(() => stored<{ unit: Unit }>(UNIT_KEY, { unit: 'wkg' }).unit === 'w' ? 'w' : 'wkg');
  const setUnit = (u: Unit) => { setUnitState(u); store(UNIT_KEY, { unit: u }); };
  const run = useRef<{ stopped: boolean } | null>(null);

  useEffect(() => () => { if (run.current) run.current.stopped = true; pages.stop(); }, []);

  const pickMine = (side: Side | null) => {
    setMine(side);
    const names = myTeams().filter((n) => n !== fixture.teams.home.name && n !== fixture.teams.away.name);
    store(MY_TEAMS_KEY, side ? [...names, fixture.teams[side].name] : names);
    if (side) setSettings((s) => ({ ...s, riders: fixture.riders.filter((r) => r.side === other(side) && !r.notRacing).map((r) => r.id) }));
  };

  const start = async (s: Settings) => {
    store(SETTINGS_KEY, { perRider: s.perRider, days: s.days, pace: s.pace });
    setDialog(false);
    if (run.current) run.current.stopped = true;
    pages.stop();
    const token = { stopped: false };
    run.current = token;
    pages.pace = PACE[s.pace];
    setRunning(true);
    setScouted(s.riders);
    setDigests([]);
    setNotes([]);
    const problems: string[] = [];
    const quiet = (e: unknown) => e instanceof CancelledError || token.stopped;

    // 1. Profiles: FTP, weight, vELO, and the list of races to look at. A team page needs the
    // whole roster's, fairly fresh, for turnout.
    const profs = new Map<number, RiderProfile>();
    const rawProfiles: { id: number; html: string }[] = [];
    const profileIds = isTeam ? fixture.riders.map((r) => r.id) : s.riders;
    let done = 0;
    setProgress({ label: 'Rider profiles', done, total: profileIds.length });
    await Promise.all(profileIds.map(async (id) => {
      try {
        const { html } = await pages.get(`/profile/${id}`, TTL.profile, isTeam ? TEAM_PROFILE_MAX_AGE : Infinity);
        rawProfiles.push({ id, html });
        if (!token.stopped) {
          const p = parseProfile(html, id);
          logProfile(p);
          profs.set(id, p);
        }
      } catch (e) {
        if (!quiet(e)) { problems.push(`Profile of ${nameOf(fixture, id)}: ${msg(e)}`); logError(`profile ${id}`, e); }
      } finally {
        if (!token.stopped) setProgress({ label: 'Rider profiles', done: ++done, total: profileIds.length });
      }
    }));
    if (token.stopped) return;
    setProfiles(profs);
    // zraDebug.download() saves the profile pages, to report a parsing problem.
    keepInput({ source: `scouting ${fixture.kind} ${fixture.id}`, replay: '', profiles: rawProfiles });
    if (isTeam) {
      const all = [...profs.values()];
      const t = turnout(fixture.teams.home.name, all);
      setTurnouts(t);
      const why = turnoutDiagnosis(fixture.teams.home.name, all, t);
      if (why) problems.push(why);
    }

    // 2. Each rider's last races in the window; riders who raced together share a replay.
    const cutoff = s.days === null ? '' : new Date(Date.now() - s.days * DAY).toISOString().slice(0, 10);
    const before = fixture.date ?? '9999';
    const wanted = new Map<number, string>();
    for (const p of s.riders.flatMap((id) => profs.get(id) ?? [])) {
      p.races.filter((r) => r.eventId && r.date >= cutoff && r.date < before).slice(0, s.perRider).forEach((r) => wanted.set(r.eventId!, r.date));
    }
    const events = [...wanted].sort((a, b) => b[1].localeCompare(a[1])).map(([id]) => id);

    // 3. Replays, analysed as they arrive; the raw page goes once it's digested.
    done = 0;
    setProgress({ label: 'Race replays', done, total: events.length });
    const all = [...profs.values()];
    let missing = 0;
    await Promise.all(events.map(async (eid) => {
      try {
        const { html } = await pages.get(`/flybyfitfiles/${eid}`, replayTtl);
        if (token.stopped) return;
        const { race, analysis } = analyseReplay(html, all);
        const ds = digestRace(race, analysis, s.riders);
        setDigests((prev) => [...prev, ...ds]);
      } catch (e) {
        if (e instanceof NotFoundError) missing++;
        else if (!quiet(e)) { problems.push(`Replay ${eid}: ${msg(e)}`); logError(`replay ${eid}`, e); }
      } finally {
        if (!token.stopped) setProgress({ label: 'Race replays', done: ++done, total: events.length });
      }
    }));
    if (token.stopped) return;
    if (missing) problems.unshift(`${missing} of ${events.length} replays aren't available on the ladder site; those races are left out.`);
    setNotes(problems);
    setRunning(false);
    setProgress(null);
    run.current = null;
  };

  const cancel = () => {
    if (run.current) run.current.stopped = true;
    run.current = null;
    pages.stop();
    setRunning(false);
    setProgress(null);
    setNotes((n) => [...n, 'Stopped. Showing what had loaded.']);
  };

  // Escape closes the setup dialog once there is something behind it.
  useEffect(() => {
    if (hidden) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (exported !== null) setExported(null);
      else if (dialog && (scouted.length || turnouts)) setDialog(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hidden, dialog, exported, scouted.length, turnouts]);

  const scouts = useMemo(() => new Map(scouted.map((id) => [id, aggregate(id, digests)])), [scouted, digests]);
  // One radar scale for the page: the highest percentile of any rider shown, per unit.
  const radarMax = useMemo(() => {
    const max: Record<Unit, number> = { wkg: 0, w: 0 };
    for (const id of scouted) {
      const fr = fixture.riders.find((r) => r.id === id);
      if (!fr) continue;
      const { gender } = genderOf(fr, scouts.get(id) ?? null);
      for (const unit of ['wkg', 'w'] as Unit[]) {
        for (const b of [fr.bests.d90, fr.bests.d30]) for (const v of scores(b, gender, unit)) if (v !== null) max[unit] = Math.max(max[unit], v);
      }
    }
    return { wkg: radarScale(max.wkg), w: radarScale(max.w) };
  }, [scouted, scouts, fixture]);
  const sides = (['home', 'away'] as Side[]).filter((side) => (isTeam && turnouts && side === 'home') || scouted.some((id) => fixture.riders.find((r) => r.id === id)?.side === side));
  const sections = sides.map((side) => {
    const ids = scouted.filter((id) => fixture.riders.find((r) => r.id === id)?.side === side);
    if (turnouts) ids.sort((a, b) => (turnouts.get(b)?.pct ?? -1) - (turnouts.get(a)?.pct ?? -1));
    return { side, ids };
  });
  const exportReport = () => setExported(scoutMarkdown({
    fixture, scouts, profiles, turnouts, digests,
    sections: sections.map(({ side, ids }) => ({ side, riders: ids })),
    settings: { perRider: settings.perRider, days: settings.days },
  }));
  const watch = (eventId: number, rider: number, t: number) => onWatch({ eventId, rider, t, profiles: [...profiles.values()] });

  return (
    <div class="scout" hidden={hidden}>
      <div class="backdrop" />
      <header class="scout-top" aria-label="Fixture">
        <Logo />
        <div style={{ minWidth: 0, flex: '1 1 auto' }}>
          <div class="lbl" style={{ color: '#3FD7FF' }}>{isTeam ? 'Team scouting' : 'Opponent scouting'}</div>
          <div class="ttl">{isTeam ? fixture.teams.home.name : `${fixture.teams.home.name} vs ${fixture.teams.away.name}`}</div>
          <div class="mono sub">
            {isTeam
              ? [fixture.team?.club, fixture.team?.races != null && `${fixture.team.races} races, ${fixture.team.won ?? 0} won`, fixture.team?.lastRace && `last race ${fmt.date(fixture.team.lastRace)}`, `${fixture.riders.length} riders`].filter(Boolean).join(' · ')
              : [fixture.route, fixture.world, fixture.date && fmt.date(fixture.date), fixture.distanceM && fmt.km(fixture.distanceM)].filter(Boolean).join(' · ')}
          </div>
        </div>
        <UnitSwitch unit={unit} onUnit={setUnit} />
        {running && <button class="btn" onClick={cancel}>Stop</button>}
        <button class="btn" onClick={() => setDialog(true)} disabled={running}>Setup</button>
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
        {!scouted.length && !turnouts && !dialog && <p class="scout-empty">No riders chosen yet. Open <b>Setup</b> to pick who to scout.</p>}
        {notes.length > 0 && (
          <div class="scout-notes" role="note">
            {notes.map((n) => <div key={n}>{n}</div>)}
          </div>
        )}
        {sections.map(({ side, ids }) => {
          return (
            <section key={side} class="scout-team" aria-label={fixture.teams[side].name}>
              <h2 class="h2" style={{ color: TEAM_COLOR[side] }}>{fixture.teams[side].name}</h2>
              <HeatBar h={teamHeat(digests.filter((d) => ids.includes(d.rider)))} team={fixture.teams[side].name} />
              {isTeam && turnouts && <RosterTable fixture={fixture} turnouts={turnouts} profiles={profiles} scouted={scouted} />}
              <TeamStrip fixture={fixture} scouts={ids.map((id) => scouts.get(id)!)} profiles={profiles} />
              {/* A new order (by turnout) starts the strip again at the first rider: scroll snapping would otherwise follow the card that was in view. */}
              <Carousel key={ids.join(',')} names={ids.map((id) => stripTags(profiles.get(id)?.name || nameOf(fixture, id)))}>
                {ids.map((id) => (
                  <RiderCard
                    key={id}
                    fr={fixture.riders.find((r) => r.id === id)!}
                    profile={profiles.get(id) ?? null}
                    s={scouts.get(id)!}
                    turnout={turnouts?.get(id) ?? null}
                    radarMax={radarMax}
                    unit={unit}
                    onUnit={setUnit}
                    loading={running}
                    onWatch={(eventId, t) => watch(eventId, id, t)}
                  />
                ))}
              </Carousel>
            </section>
          );
        })}
      </main>

      {exported !== null && <ExportDialog text={exported} name={fixture.kind === 'team' ? fixture.teams.home.name : `${fixture.teams.home.name} vs ${fixture.teams.away.name}`} onClose={() => setExported(null)} />}

      {dialog && (
        <Setup
          fixture={fixture}
          settings={settings}
          mine={mine}
          canClose={scouted.length > 0 || !!turnouts}
          onMine={pickMine}
          onChange={setSettings}
          onStart={() => void start(settings)}
          onClose={() => setDialog(false)}
        />
      )}
    </div>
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

/** The rider's gender: from the team page, else from their replays; men until known. */
function genderOf(fr: FixtureRider, s: RiderScout | null): { gender: Gender; known: boolean } {
  if (fr.gender) return { gender: fr.gender, known: true };
  const g = s?.races.find((r) => r.gender)?.gender ?? null;
  return { gender: g === 'FEMALE' ? 'female' : 'male', known: g !== null };
}

/** Last ladder race for this team within ACTIVE_DAYS. */
function recentForTeam(r: FixtureRider, f: Fixture): boolean {
  const ro = r.roster;
  return !!ro?.lastRace && Date.now() - Date.parse(ro.lastRace) <= ACTIVE_DAYS * DAY && (ro.lastTeamId === null || ro.lastTeamId === f.team?.id);
}

/** "today", "3 d ago", "5 wk ago". */
function ago(iso: string): string {
  const d = Math.floor((Date.now() - Date.parse(iso)) / DAY);
  if (!Number.isFinite(d)) return '?';
  return d <= 0 ? 'today' : d < 14 ? `${d} d ago` : d < 120 ? `${Math.round(d / 7)} wk ago` : `${Math.round(d / 30)} mo ago`;
}

const TURNOUT_INFO =
  `Turnout: how likely the rider is to be in the line-up. The team's races are every ladder race any rider on the roster rode for this team in the last ${TURNOUT.windowDays / 7} weeks (from their profiles). ` +
  `Turnout is the share of those the rider rode, recent races weighted more (half the weight every ${TURNOUT.halfLifeDays / 7} weeks). ` +
  'Regular ≥ 66 %, often ≥ 40 %, sometimes ≥ 15 %, rarely below.';

function TurnoutLine({ t }: { t: Turnout }) {
  const b = band(t);
  return (
    <div class="sc-line">
      <span class={'tband ' + b.toLowerCase().replace(/\s+/g, '-')}>{b}</span>{' '}
      turnout <b class="mono">{t.pct === null ? '—' : `${Math.round(t.pct)} %`}</b>
      {t.teamRaces > 0 && t.teamRaces < TURNOUT_MIN_RACES && <Warn title="Few team races" text={`The team rode only ${t.teamRaces} ladder ${t.teamRaces === 1 ? 'race' : 'races'} in the window.`} />}
      <Info title="Turnout" text={TURNOUT_INFO} />
      <span class="dim"> · rode {t.rode} of {t.teamRaces} in {TURNOUT.windowDays / 7} wk · last for the team {t.lastForTeam ? ago(t.lastForTeam) : 'never'}</span>
      {t.otherTeams.length > 0 && <span class="dim"> · also rode for {t.otherTeams.join(', ')}</span>}
    </div>
  );
}

const cardId = (rider: number) => `scout-card-${rider}`;

/**
 * Scrolls a rider's card into view (on phones also sliding the card strip to it), flashes it, and
 * moves focus there for keyboard users.
 */
function jumpToCard(rider: number) {
  const el = document.getElementById(cardId(rider));
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start', inline: 'center' });
  el.focus({ preventScroll: true });
  el.classList.remove('flash');
  void el.offsetWidth; // restart the animation
  el.classList.add('flash');
}

/** The whole roster by turnout: who is likely to line up, and what kind of rider they are. */
function RosterTable({ fixture, turnouts, profiles, scouted }: { fixture: Fixture; turnouts: Map<number, Turnout>; profiles: Map<number, RiderProfile>; scouted: number[] }) {
  const rows = fixture.riders
    .map((r) => ({ r, t: turnouts.get(r.id) ?? null, type: phenotype(r.bests.d90, r.gender ?? 'male') }))
    .sort((a, b) => (b.t?.pct ?? -1) - (a.t?.pct ?? -1) || (b.r.roster?.lastRace ?? '').localeCompare(a.r.roster?.lastRace ?? ''));
  const teamRaces = Math.max(0, ...rows.map((x) => x.t?.teamRaces ?? 0));
  return (
    <div class="panel scout-roster">
      <div class="lbl">Likely line-up<Info title="Turnout" text={TURNOUT_INFO} />
        <span class="mono dim" style={{ marginLeft: '8px', letterSpacing: 0, textTransform: 'none' }}>{teamRaces} team races in {TURNOUT.windowDays / 7} weeks</span>
        {teamRaces < TURNOUT_MIN_RACES && <Warn title="Few team races" text={`Only ${teamRaces} team races in the window: turnout says little yet.`} />}
      </div>
      <table class="an-table">
        <thead><tr><th>Rider</th><th>Turnout</th><th>Rode</th><th>Last for team</th><th>Cat</th><th title="Category ELO: zwiftracing.app rating, best of the last 90 days">ELO</th><th>FTP</th><th>Weight</th><th>Type</th><th>Card</th></tr></thead>
        <tbody>
          {rows.map(({ r, t, type }) => (
            <tr key={r.id}>
              <td>
                {scouted.includes(r.id) ? (
                  <button class="linkbtn rname" onClick={() => jumpToCard(r.id)} title="Go to their card">{stripTags(profiles.get(r.id)?.name || r.name)}</button>
                ) : (
                  stripTags(profiles.get(r.id)?.name || r.name)
                )}
              </td>
              <td>
                <div class="tbar"><i style={{ width: `${t?.pct ?? 0}%` }} /></div>
                <span class="mono">{t?.pct == null ? '—' : `${Math.round(t.pct)} %`}</span> <span class={'tband ' + (t ? band(t) : 'Not lately').toLowerCase().replace(/\s+/g, '-')}>{t ? band(t) : 'no profile'}</span>
              </td>
              <td class="mono">{t ? `${t.rode} / ${t.teamRaces}` : '—'}</td>
              <td class="mono">{t?.lastForTeam ? ago(t.lastForTeam) : '—'}{t && t.otherTeams.length > 0 && <span class="tag" title={`Also rode for ${t.otherTeams.join(', ')}`}>+{t.otherTeams.length} team</span>}</td>
              <td class="mono">{r.roster?.category ?? '—'}</td>
              <td class="mono" title={r.roster?.eloNow ? `Now ${Math.round(r.roster.eloNow)}` : undefined}>{r.roster?.elo ? Math.round(r.roster.elo) : '—'}</td>
              <td class="mono">
                {r.roster?.ftp ? `${Math.round(r.roster.ftp)} W` : '—'}
                {r.roster?.ftp && r.roster.weightKg ? <span class="dim"> {(r.roster.ftp / r.roster.weightKg).toFixed(2)}</span> : null}
              </td>
              <td class="mono">{r.roster?.weightKg ? `${r.roster.weightKg.toFixed(1)} kg` : '—'}</td>
              <td>{type?.type ?? '—'}</td>
              <td class="dim">{scouted.includes(r.id) ? <button class="linkbtn" onClick={() => jumpToCard(r.id)}>card ↓</button> : 'not scouted'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * When turnout finds none of the team's races, says what the profiles did hold, in the page and the
 * console, so a name or date mismatch is easy to spot.
 */
function turnoutDiagnosis(team: string, profiles: RiderProfile[], t: Map<number, Turnout>): string | null {
  const races = profiles.flatMap((p) => p.races);
  const teamRaces = Math.max(0, ...[...t.values()].map((x) => x.teamRaces));
  const recent = [...races].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  log(`turnout for "${team}": ${profiles.length} profiles, ${races.length} races in them, ${teamRaces} team races in the window; newest: ${recent.map((r) => `${r.date} "${r.team}"`).join(', ')}`);
  if (teamRaces > 0 || !profiles.length) return null;
  if (!races.length) return `Turnout: the ${profiles.length} rider profiles came without a race list, so turnout can't be worked out. Details in the console; zraDebug.download() saves the pages.`;
  const names = [...new Set(races.map((r) => r.team))].slice(0, 4).map((n) => `"${n}"`).join(', ');
  return `Turnout: no race for "${team}" in the last ${TURNOUT.windowDays / 7} weeks in the riders' profiles. They list ${races.length} races, newest ${recent[0]?.date}, for ${names}. Details in the console.`;
}

function nameOf(f: Fixture, id: number): string {
  return f.riders.find((r) => r.id === id)?.name ?? String(id);
}

function msg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/* ───────────────────────── Setup dialog ───────────────────────── */

function Setup({ fixture, settings: s, mine, canClose, onMine, onChange, onStart, onClose }: {
  fixture: Fixture;
  settings: Settings;
  mine: Side | null;
  canClose: boolean;
  onMine(side: Side | null): void;
  onChange(s: Settings): void;
  onStart(): void;
  onClose(): void;
}) {
  const [usage, setUsage] = useState<CacheUsage | null>(null);
  useEffect(() => { void cacheUsage().then(setUsage); }, []);
  const chosen = new Set(s.riders);
  const toggle = (id: number) => onChange({ ...s, riders: chosen.has(id) ? s.riders.filter((x) => x !== id) : [...s.riders, id] });
  const setSide = (side: Side, on: boolean) => {
    const ids = fixture.riders.filter((r) => r.side === side).map((r) => r.id);
    onChange({ ...s, riders: on ? [...new Set([...s.riders, ...ids])] : s.riders.filter((x) => !ids.includes(x)) });
  };
  const riders = fixture.riders.filter((r) => chosen.has(r.id));
  const maxReplays = riders.reduce((n, r) => n + Math.min(s.perRider, r.racesPlayed ?? s.perRider), 0);

  return (
    <div class="scout-modal" role="dialog" aria-modal="true" aria-labelledby="scout-setup-title">
      <section class="panel scout-setup">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <h2 class="h2" id="scout-setup-title">{fixture.kind === 'team' ? 'Scout this team' : 'Scout this fixture'}</h2>
          {canClose && (
            <button class="xbtn" onClick={onClose} aria-label="Close" title="Close (Esc)">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          )}
        </div>
        <p class="scout-hint">
          {fixture.kind === 'team'
            ? `Tick the riders to look at in depth. Ticked: everyone whose last ladder race was for this team, in the last ${ACTIVE_DAYS} days. Every rider's profile is loaded anyway, to work out how often they line up (turnout).`
            : 'Pick the riders to look at. Their recent ladder races are fetched from the ladder site and analysed here.'}
        </p>

        <div class="scout-teams">
          {(['home', 'away'] as Side[]).filter((side) => fixture.riders.some((r) => r.side === side)).map((side) => {
            const list = fixture.riders.filter((r) => r.side === side);
            if (fixture.kind === 'team') list.sort((a, b) => (b.roster?.lastRace ?? '').localeCompare(a.roster?.lastRace ?? ''));
            const all = list.every((r) => chosen.has(r.id));
            return (
              <fieldset key={side} class="scout-col">
                <legend class="tname" style={{ color: TEAM_COLOR[side] }}>{fixture.teams[side].name}</legend>
                <div class="scout-colbar">
                  {fixture.kind === 'fixture' && <button class={'btn sm' + (mine === side ? ' on' : '')} aria-pressed={mine === side} onClick={() => onMine(mine === side ? null : side)} title="Your team: scouting ticks the other one">My team</button>}
                  <button class="btn sm" onClick={() => setSide(side, !all)}>{all ? 'None' : 'All'}</button>
                </div>
                {list.map((r) => <RiderPick key={r.id} r={r} teamId={fixture.team?.id ?? null} checked={chosen.has(r.id)} onToggle={() => toggle(r.id)} />)}
              </fieldset>
            );
          })}
        </div>

        <div class="scout-opts">
          <Choice label="Races per rider" value={s.perRider} options={PER_RIDER.map((n) => [n, String(n)])} onPick={(perRider) => onChange({ ...s, perRider })} />
          <Choice label="Races from the last" value={s.days} options={DAYS.map((d) => [d, d === null ? 'All' : `${d} d`])} onPick={(days) => onChange({ ...s, days })} />
          <Choice label="Pace" value={s.pace} options={[['gentle', 'Gentle'], ['normal', 'Normal']] as ['gentle' | 'normal', string][]} onPick={(pace) => onChange({ ...s, pace })} />
        </div>
        <p class="scout-hint">
          {s.pace === 'gentle' ? 'Gentle: one page at a time, a second apart.' : 'Normal: two pages at a time.'}{' '}
          At most <b class="mono">{fixture.kind === 'team' ? fixture.riders.length : riders.length}</b> profiles and <b class="mono">{maxReplays}</b> replays (fewer where riders raced together).
          Pages already in this browser are not fetched again.
        </p>
        <p class="scout-hint">
          Browser cache: <span class="mono">{usage ? `${usage.pages} pages, ${(usage.bytes / 1048576).toFixed(1)} of ${CACHE_LIMIT_BYTES / 1048576} MB` : '…'}</span>
          <Info title="Page cache" text="Replays of finished races are kept for good, rider profiles for 30 days, gzipped in this browser only. Past the limit the pages used least recently are dropped. They hold other riders' race data: clear the cache on a shared computer." />
          {' '}
          <button class="linkbtn" onClick={() => void cacheClear().then(cacheUsage).then(setUsage)}>Clear</button>
        </p>
        <button class="btn primary" onClick={onStart} disabled={!riders.length && fixture.kind !== 'team'}>
          {riders.length ? `Scout ${riders.length} ${riders.length === 1 ? 'rider' : 'riders'}` : 'Turnout only'}
        </button>
      </section>
    </div>
  );
}

/** The scouting report as Markdown, to copy into an AI chat or save. */
function ExportDialog({ text, name, onClose }: { text: string; name: string; onClose(): void }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = area.current; if (el) { el.focus(); el.select(); el.scrollTop = 0; } }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      area.current?.select();
      setCopied(false);
    }
  };
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    a.download = `scouting-${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'report'}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div class="scout-modal" role="dialog" aria-modal="true" aria-labelledby="scout-export-title" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section class="panel scout-setup scout-export">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <h2 class="h2" id="scout-export-title">Export for an AI chat</h2>
          <button class="xbtn" onClick={onClose} aria-label="Close" title="Close (Esc)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <p class="scout-hint">
          Everything on this page as Markdown, with a short glossary of the metrics. Paste it into a chat and ask, for example, how to race them.
          It holds other riders' race data: share it only where you mean to.
        </p>
        <textarea ref={area} class="mono scout-export-text" readOnly value={text} aria-label="Scouting report, Markdown" spellcheck={false} />
        <div class="scout-export-bar">
          <button class="btn primary" onClick={() => void copy()}>Copy</button>
          <button class="btn" onClick={save}>Download .md</button>
          <span class="mono dim" role="status">
            {copied === true ? 'Copied.' : copied === false ? 'Copying was blocked: the text is selected, press Ctrl/⌘ + C.' : `${Math.round(text.length / 1000)}k characters`}
          </span>
        </div>
      </section>
    </div>
  );
}

function RiderPick({ r, teamId, checked, onToggle }: { r: FixtureRider; teamId: number | null; checked: boolean; onToggle(): void }) {
  const few = r.racesPlayed !== null && r.racesPlayed < SMALL_SAMPLE;
  const ro = r.roster;
  return (
    <label class="scout-pick">
      <input type="checkbox" checked={checked} onChange={onToggle} />
      <span class="nm">{r.name}</span>
      {r.notRacing && <span class="tag">not racing</span>}
      {ro?.category && <span class="mono dim">{ro.category}</span>}
      {ro && <span class="mono dim" title="Last ladder race">{ro.lastRace ? ago(ro.lastRace) : 'never'}</span>}
      {ro && teamId !== null && ro.lastTeamId !== null && ro.lastTeamId !== teamId && <span class="tag" title="Their last ladder race was for another team">other team</span>}
      <span class="mono dim" title={ro ? 'Ladder races for this team' : 'Ladder races played'}>{r.racesPlayed ?? '?'} races</span>
      {few && <Warn title="Few races" text={`${r.racesPlayed} ladder races so far: too few to say much about how they race.`} />}
    </label>
  );
}

function Choice<T>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick(v: T): void }) {
  return (
    <div class="scout-choice" role="group" aria-label={label}>
      <div class="lbl">{label}</div>
      <div class="seg">
        {options.map(([v, text]) => <button key={text} class={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onPick(v)}>{text}</button>)}
      </div>
    </div>
  );
}

/* ───────────────────────── Results ───────────────────────── */

function TeamStrip({ fixture, scouts, profiles }: { fixture: Fixture; scouts: RiderScout[]; profiles: Map<number, RiderProfile> }) {
  const withRaces = scouts.filter((s) => s.races.length);
  if (!withRaces.length) return null;
  const name = (id: number) => stripTags(profiles.get(id)?.name || nameOf(fixture, id));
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

/** The timeline's colours, so a mark means the same in both views. */
const MARK = { attack: '#FF4D6D', follow: '#C4B5FD', sprint: '#B8F23A', dropped: '#8EA0BA' } as const;

function RiderCard({ fr, profile: p, s, turnout: to, radarMax, unit, onUnit, loading, onWatch }: {
  fr: FixtureRider;
  profile: RiderProfile | null;
  s: RiderScout;
  turnout: Turnout | null;
  radarMax: Record<Unit, number>;
  unit: Unit;
  onUnit(u: Unit): void;
  loading: boolean;
  onWatch(eventId: number, t: number): void;
}) {
  const now = new Date().toISOString();
  const ago90 = new Date(Date.now() - 90 * DAY).toISOString();
  const ftp = p ? valueAt(p.ftp, now) ?? valueAt(p.zftp, now) : null;
  const kg = p ? valueAt(p.weightKg, now) : null;
  const velo = p ? valueAt(p.velo1, now) : null;
  const velo90 = p ? valueAt(p.velo1, ago90) : null;
  const n = s.races.length;
  const a = s.attacks, f = s.follows, sp = s.sprint;
  const name = stripTags(p?.name || fr.name);
  const { gender, known: genderKnown } = genderOf(fr, s);

  return (
    <article class="panel scout-card" id={cardId(fr.id)} tabIndex={-1} style={{ '--team': TEAM_COLOR[fr.side] }} aria-label={name}>
      <header class="sc-head">
        <div class="cname">{name}</div>
        <div class="mono dim">{[p?.category && `Cat ${p.category}`, p?.country?.toUpperCase()].filter(Boolean).join(' · ')}</div>
      </header>

      <div class="sc-nums">
        <Num label="FTP" value={ftp ? `${Math.round(ftp)}` : '—'} unit="W" sub={ftp && kg ? `${(ftp / kg).toFixed(2)} W/kg` : undefined} />
        <Num label="Weight" value={kg ? kg.toFixed(1) : '—'} unit="kg" />
        <Num label="vELO" value={velo ? `${Math.round(velo)}` : '—'} sub={velo && velo90 ? `${velo - velo90 >= 0 ? '+' : '−'}${Math.abs(Math.round(velo - velo90))} in 90 d` : undefined} />
        <Num label="Scouted" value={`${n}`} unit={n === 1 ? 'race' : 'races'} sub={n ? `W${s.record.w} L${s.record.l}${s.record.d ? ` D${s.record.d}` : ''}` : undefined}
          warn={n > 0 && n < SMALL_SAMPLE ? `Only ${n} ${n === 1 ? 'race' : 'races'} scouted: read everything on this card as a hint, not a pattern.` : undefined} />
      </div>

      {to && <TurnoutLine t={to} />}

      <PowerProfile fr={fr} gender={gender} genderKnown={genderKnown} scale={radarMax} unit={unit} onUnit={onUnit} />

      {n === 0 ? (
        <p class="scout-hint">{loading ? 'Loading races…' : 'No races with replay data in the chosen window.'}</p>
      ) : (
        <>
          <Sec title="Attacks" info="A surge that answers no group-mate's attack and gets them clear of the group or to its front, or a counter: answering an attack and getting clear of everyone, the attacker included. A hard effort just to keep up doesn't count (see Counters). Sticks: still clear of the group they left 60 s later. Power as % of FTP (or the race estimate).">
            <Line>
              <V s={a.perRace} f={(v) => v.toFixed(1)} /> / race
              <Dot /> sticks <V s={a.stuckPct} f={pct} />
              <Dot /> <V s={a.durS} f={(v) => `${Math.round(v)} s`} />
              <Dot /> <V s={a.wkg} f={(v) => `${v.toFixed(1)} W/kg`} />
              <Dot /> <V s={a.pctRef} f={(v) => `${Math.round(v)} % FTP`} />
              <Dot /> <V s={a.climbPct} f={pct} /> on climbs
            </Line>
            {a.total > 0 && <Where where={a.where} />}
          </Sec>

          <Sec title="Counters" info="Follows: surges within 15 s of an attack from their group that don't get them clear. Goes with: the share of the opponents' attacks out of their group that they followed. Closes: gaps bridged to the group ahead. Hangs on: hard surges inside the group that answer no attack and don't get them clear or to the front, i.e. keeping up with the pace. Chases: surges while alone behind the group they were dropped from.">
            <Line>
              <V s={f.perRace} f={(v) => v.toFixed(1)} /> follows / race
              <Dot /> reacts in <V s={f.latencyS} f={(v) => `${Math.round(v)} s`} />
              <Dot /> goes with <V s={f.responsePct} f={pct} /> of opponents' attacks
              <Dot /> <V s={s.closes.perRace} f={(v) => v.toFixed(1)} /> gap closes / race
            </Line>
            <Line>
              hangs on <V s={s.holds.perRace} f={(v) => v.toFixed(1)} /> / race
              <Dot /> chases <V s={s.chases.perRace} f={(v) => v.toFixed(1)} /> / race
            </Line>
          </Sec>

          <Sec title="Sprint" info="Group sprints at the line with this rider in the group. Jumps: distance to the line where their sprint started. In the wind: distance to the line ridden with no wheel ahead.">
            {sp.n === 0 ? <Line><span class="dim">No group sprints in the scouted races.</span></Line> : (
              <Line>
                won <b class="mono">{sp.won}</b> of <b class="mono">{sp.n}</b> {sp.n < SMALL_SAMPLE && <Warn title="Few sprints" text={`Based on ${sp.n} ${sp.n === 1 ? 'sprint' : 'sprints'}.`} />}
                {sp.forWin ? <> ({sp.forWin} for the win)</> : null}
                <Dot /> jumps <V s={sp.toLineM} f={(v) => `${Math.round(v)} m`} /> out
                <Dot /> peak <V s={sp.peakWkg} f={(v) => `${v.toFixed(1)} W/kg`} />
                <Dot /> <V s={sp.windM} f={(v) => `${Math.round(v)} m`} /> in the wind
              </Line>
            )}
          </Sec>

          <Sec title="Riding" info="Share of racing time leading a group, on a wheel, and alone. Dropped: lost the front group for good before the first rider finished.">
            <Shares lead={s.style.leadingPct.value ?? 0} shel={s.style.shelteredPct.value ?? 0} solo={s.style.soloPct.value ?? 0} />
            <Line>
              dropped in <b class="mono">{s.races.filter((r) => r.dropped).length}</b> of <b class="mono">{n}</b>
              {s.dropped.frac.value !== null && <> <Dot /> typically at <V s={s.dropped.frac} f={(v) => `${Math.round(v * 100)} %`} /> of the race</>}
              <Dot /> avg place <V s={s.avgPos} f={(v) => v.toFixed(1)} />
            </Line>
          </Sec>

          <Sec title="Energy" info="Aerobic / anaerobic: the share of the race's work done at or below threshold (CP, else FTP) and above it, median over races. Smoothness: average power ÷ NP, 100 % is perfectly even. Under pressure: smoothness inside each stretch where the 30 s average was at sweet spot (88 % of FTP) or above for 30 s or more; every stretch counts the same, however long, so one long solo doesn't dominate.">
            <AerobicSplit s={s.energy.anaerobicPct} />
            <Line>
              smoothness <V s={s.energy.smoothPct} f={pct} />
              <Dot /> under pressure <V s={s.energy.pressureSmoothPct} f={pct} />
              {' '}<span class="dim">({s.energy.pressurePerRace.value !== null ? s.energy.pressurePerRace.value.toFixed(1) : '—'} spells / race)</span>
              <Dot /> HR drift <V s={s.energy.driftPct} f={pct} />
              <Dot /> best 5 s <V s={s.power.best5sWkg} f={(v) => `${v.toFixed(1)} W/kg`} />
            </Line>
          </Sec>

          <Pattern races={s.races} onWatch={onWatch} />
        </>
      )}
    </article>
  );
}

function Num({ label, value, unit, sub, warn }: { label: string; value: string; unit?: string; sub?: string; warn?: string }) {
  return (
    <div>
      <div class="sval">{value}{unit && <span class="sunit">{unit}</span>}{warn && <Warn title="Small sample" text={warn} />}</div>
      <div class="slbl">{label}</div>
      {sub && <div class="mono dim" style={{ fontSize: '11px' }}>{sub}</div>}
    </div>
  );
}

const PHENOTYPE_INFO =
  'The radar ranks the bests from the fixture page (last 90 days filled, last 30 days dashed) as percentiles of cyclists of the same gender, scaled so the outer ring is the highest percentile of any rider on this page: ' +
  "Cycling Analytics' tables of power meter users at 5 s, 1 min, 5 min and 20 min (the ones ZwiftPower uses), interpolated for 15 s, 30 s and 2 min. " +
  'The type reads the shape, not the level: each best against the population median, compared with the rider\'s own average. ' +
  'As on zwiftracing.app, no duration more than 5 % above the average is an all-rounder; otherwise the strongest names it: ' +
  'sprinter 5–30 s, puncheur 1–2 min, pursuiter 5 min, and at 20 min a climber if light for their power, else a time trialist. ' +
  'Bests from races only show what the rider needed in them, so read it as a guess.';

/** Rider type and power radar from the fixture page's 90 and 30 day bests. */
function PowerProfile({ fr, gender, genderKnown, scale, unit, onUnit }: {
  fr: FixtureRider;
  gender: Gender;
  genderKnown: boolean;
  scale: Record<Unit, number>;
  unit: Unit;
  onUnit(u: Unit): void;
}) {
  if (!Object.keys(fr.bests.d90.wkg).length) return null;
  const t = phenotype(fr.bests.d90, gender);
  return (
    <section class="sec">
      <div class="lbl">Power profile<Info title="Power profile" text={PHENOTYPE_INFO} />
        {!genderKnown && <Warn title="Compared with men" text="The rider's gender comes from their replays; until one has loaded, the radar compares with men." />}
      </div>
      {t && (
        <div class="sc-line">
          <span class="ptype">{t.type}</span>{' '}
          {t.type === 'All-rounder' ? (
            <>no duration stands out (best: {t.best.label}, +{Math.round(t.best.abovePct)} %)</>
          ) : (
            <>strongest at <b class="mono">{t.best.label}</b>, {Math.round(t.best.abovePct)} % above their average</>
          )}
          {t.runnerUp && t.runnerUp.behind < ALL_ROUNDER_MARGIN && <span class="dim"> · close to {t.runnerUp.type.toLowerCase()}</span>}
        </div>
      )}
      <PowerRadar d90={fr.bests.d90} d30={fr.bests.d30} gender={gender} color={TEAM_COLOR[fr.side]} scale={scale} unit={unit} onUnit={onUnit} />
      <Form fr={fr} />
    </section>
  );
}

/** Power bests in W/kg from the fixture page: last 30 days, 90 days and all time. */
function Form({ fr }: { fr: FixtureRider }) {
  const secs: [number, string][] = [[5, '5 s'], [60, '1 m'], [300, '5 m'], [1200, '20 m']];
  const rows: [string, Record<number, number>][] = [['30 d', fr.bests.d30.wkg], ['90 d', fr.bests.d90.wkg], ['All', fr.bests.all.wkg]];
  if (!Object.keys(fr.bests.all.wkg).length) return null;
  return (
    <table class="sc-form" aria-label="Power bests, W/kg">
      <thead><tr><th class="lbl">W/kg</th>{secs.map(([, l]) => <th key={l} class="lbl">{l}</th>)}</tr></thead>
      <tbody>
        {rows.map(([l, b]) => (
          <tr key={l}>
            <th class="lbl">{l}</th>
            {secs.map(([s]) => <td key={s} class="mono" style={l === '30 d' && b[s] && fr.bests.d90.wkg[s] && b[s] >= fr.bests.d90.wkg[s] ? { color: '#fff' } : undefined}>{b[s]?.toFixed(2) ?? '—'}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Sec({ title, info, children }: { title: string; info: string; children: preact.ComponentChildren }) {
  return (
    <section class="sec">
      <div class="lbl">{title}<Info title={title} text={info} /></div>
      {children}
    </section>
  );
}

function Line({ children }: { children: preact.ComponentChildren }) {
  return <div class="sc-line">{children}</div>;
}

function Dot() {
  return <span class="dim"> · </span>;
}

const pct = (v: number) => `${Math.round(v)} %`;

const SAMPLE_WORD: Record<Stat['of'], [string, string]> = {
  races: ['race', 'races'], attacks: ['attack', 'attacks'], follows: ['follow', 'follows'], sprints: ['sprint', 'sprints'], chances: ['attack seen', 'attacks seen'], drops: ['race dropped', 'races dropped'], spells: ['pressure spell', 'pressure spells'],
};

/**
 * A value, with a (!) when it rests on few attacks, sprints and the like. Too few races is flagged
 * once, on the card, rather than on every number.
 */
function V({ s, f }: { s: Stat; f(v: number): string }) {
  if (s.value === null) return <b class="mono dim">—</b>;
  const [one, many] = SAMPLE_WORD[s.of];
  return (
    <>
      <b class="mono">{f(s.value)}</b>
      {isSmall(s) && s.of !== 'races' && <Warn title="Small sample" text={`Based on ${s.n} ${s.n === 1 ? one : many}: read it as a hint, not a pattern.`} />}
    </>
  );
}

/** Attacks by where in the race: thirds, plus the last 10 %. */
function Where({ where }: { where: [number, number, number, number] }) {
  const labels = ['Early', 'Middle', 'Late', 'Final 10 %'];
  const max = Math.max(1, ...where);
  return (
    <div class="sc-where" aria-label={labels.map((l, k) => `${l}: ${where[k]}`).join(', ')}>
      {where.map((v, k) => (
        <div key={k}>
          <div class="sc-bar"><i style={{ height: `${(v / max) * 100}%` }} /></div>
          <div class="lbl" style={{ fontSize: '9px' }}>{labels[k]} <span class="mono">{v}</span></div>
        </div>
      ))}
    </div>
  );
}

/** Work below and above threshold as one bar. */
function AerobicSplit({ s }: { s: Stat }) {
  if (s.value === null) return <Line>aerobic / anaerobic <b class="mono dim">—</b></Line>;
  const ana = s.value, aer = 100 - ana;
  return (
    <div class="sc-shares" aria-label={`Aerobic ${Math.round(aer)} %, anaerobic ${Math.round(ana)} %`}>
      <div class="sc-bar">
        <i style={{ width: `${aer}%`, background: '#7FE3FF' }} />
        <i style={{ width: `${ana}%`, background: '#FF8DA1' }} />
      </div>
      <div class="mono dim" style={{ fontSize: '11px' }}>
        <span style={{ color: '#7FE3FF' }}>■</span> aerobic {Math.round(aer)} % <span style={{ color: '#FF8DA1' }}>■</span> anaerobic {Math.round(ana)} %
      </div>
    </div>
  );
}

function Shares({ lead, shel, solo }: { lead: number; shel: number; solo: number }) {
  const rest = Math.max(0, 100 - lead - shel - solo);
  return (
    <div class="sc-shares" aria-label={`Leading ${Math.round(lead)} %, sheltered ${Math.round(shel)} %, solo ${Math.round(solo)} %`}>
      <div class="sc-bar">
        <i style={{ width: `${lead}%`, background: '#FC6719' }} />
        <i style={{ width: `${shel}%`, background: '#3FD7FF' }} />
        <i style={{ width: `${solo}%`, background: '#B98CFF' }} />
        <i style={{ width: `${rest}%`, background: '#24405F' }} />
      </div>
      <div class="mono dim" style={{ fontSize: '11px' }}>
        <span style={{ color: '#FC6719' }}>■</span> leading {Math.round(lead)} % <span style={{ color: '#3FD7FF' }}>■</span> sheltered {Math.round(shel)} % <span style={{ color: '#B98CFF' }}>■</span> solo {Math.round(solo)} %
      </div>
    </div>
  );
}

/** One line per scouted race, start to finish, with a mark per attack, follow, sprint and drop. Marks open the replay there. */
function Pattern({ races, onWatch }: { races: RaceDigest[]; onWatch(eventId: number, t: number): void }) {
  return (
    <section class="sec">
      <div class="lbl">Races · start → finish<Info title="Race pattern" text="One line per scouted race. ▲ attack, ● follow, ◆ sprint, ✕ dropped from the front group. Click a mark to watch that moment in the replay." /></div>
      <div class="sc-legend mono dim">
        <span style={{ color: MARK.attack }}>▲</span> attack <span style={{ color: MARK.follow }}>●</span> follow <span style={{ color: MARK.sprint }}>◆</span> sprint <span style={{ color: MARK.dropped }}>✕</span> dropped
      </div>
      {races.map((r) => {
        const marks: { frac: number; t: number; kind: keyof typeof MARK; label: string }[] = [
          ...r.attacks.map((x) => ({ frac: x.frac, t: x.t, kind: 'attack' as const, label: `Attack at ${fmt.clock(x.t)}, ${x.durS} s` })),
          ...r.follows.map((x) => ({ frac: x.frac, t: x.t, kind: 'follow' as const, label: `Follow at ${fmt.clock(x.t)}` })),
          ...(r.sprint && r.sprint.t !== null ? [{ frac: Math.max(0, 1 - (r.sprint.toLineM ?? 0) / r.distanceM), t: r.sprint.t, kind: 'sprint' as const, label: `Sprint from ${r.sprint.toLineM} m, ${r.sprint.place} of ${r.sprint.groupSize}` }] : []),
          ...(r.dropped ? [{ frac: r.dropped.frac, t: r.dropped.t, kind: 'dropped' as const, label: `Dropped at ${fmt.clock(r.dropped.t)}` }] : []),
        ];
        const pos = r.dq ? 'DQ' : r.finishPos ? `${r.finishPos}/${r.finishers}` : 'DNF';
        return (
          <div key={r.eventId} class="sc-race">
            <div class="sc-race-l mono" title={`${r.team} vs ${r.opponent} · ${fmt.date(r.date)}`}>
              <span class="dim">{r.date.slice(5, 10).replace('-', '/')}</span>{' '}
              <span style={{ color: r.result === 'W' ? '#5BD08A' : r.result === 'L' ? '#FF6B81' : undefined }}>{r.result}</span>{' '}
              {pos}
            </div>
            <div class="sc-lane">
              {marks.map((m, k) => (
                <button key={k} class={'sc-mark ' + m.kind} style={{ left: `${m.frac * 100}%`, color: MARK[m.kind] }} onClick={() => onWatch(r.eventId, m.t)} aria-label={`${m.label} vs ${r.opponent}: watch`} title={`${m.label} vs ${r.opponent}: watch`}>
                  {m.kind === 'attack' ? '▲' : m.kind === 'follow' ? '●' : m.kind === 'sprint' ? '◆' : '✕'}
                </button>
              ))}
            </div>
            <button class="linkbtn" onClick={() => onWatch(r.eventId, 0)} aria-label={`Watch the race vs ${r.opponent}`}>Watch</button>
          </div>
        );
      })}
    </section>
  );
}

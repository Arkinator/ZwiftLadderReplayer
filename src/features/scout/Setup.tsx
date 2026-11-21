import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { type Side } from '../../kernel/model/types';
import { type Lineup, type LineupRider } from '../../kernel/model/lineup';
import { LADDER_ORIGIN, ladderPath } from '../../kernel/ladder/routes';
import { SMALL_SAMPLE } from '../../kernel/scout/aggregate';
import { CACHE_LIMIT_BYTES, cacheClear, cacheUsage, type CacheUsage } from '../../kernel/pages/cache';
import { Choice } from '../../ui/kit/Dialog';
import { Info, Warn } from '../../ui/kit/Info';
import { TEAM_COLOR } from '../../ui/kit/theme';
import { ACTIVE_DAYS, ago, profileIdsFor } from './common';
import type { RiderChance } from '../../kernel/scout/chance';
import { bandClass, pc } from './Roster';

export interface Settings {
  riders: number[];
  perRider: number;
  /** Only races from the last this many days; null = any. */
  days: number | null;
  pace: 'gentle' | 'normal';
}

export const PER_RIDER = [3, 5, 8, 12];

export const DAYS: (number | null)[] = [30, 90, 180, null];

export function Setup({ lineup, roster: fetchRoster, onGuess, chanceOf = () => null, chanceSize = () => null, chanceLoad = {}, settings: s, mine, canClose, notice, onMine, onChange, onStart, onClose }: {
  lineup: Lineup;
  /** A team's roster from its team page, fetched once per side. */
  roster(side: Side): Promise<Lineup>;
  /** Riders from a team's roster who aren't signed up, to pick from. */
  onGuess(riders: LineupRider[]): void;
  /** A roster rider's chance to race this fixture, once the side's roster profiles are in; else null. */
  chanceOf?(id: number): RiderChance | null;
  /** The side's expected line-up size, once its chances are in. */
  chanceSize?(side: Side): number | null;
  /** Loading the roster's profiles for the chances, per side: how far, or true once in. */
  chanceLoad?: Partial<Record<Side, { done: number; total: number } | true>>;
  settings: Settings;
  mine: Side | null;
  canClose: boolean;
  /** Shown above the riders: what changed since this fixture was shared, say. */
  notice?: ComponentChildren;
  onMine(side: Side | null): void;
  onChange(s: Settings): void;
  onStart(): void;
  onClose(): void;
}) {
  const [usage, setUsage] = useState<CacheUsage | null>(null);
  useEffect(() => { void cacheUsage().then(setUsage); }, []);
  // Loading a team's roster, per side: the page and since when while it loads, else what came of it.
  const [roster, setRoster] = useState<Partial<Record<Side, { path: string; since: number } | string>>>({});
  const loadRoster = async (side: Side) => {
    const path = ladderPath.team(lineup.teams[side].name), since = Date.now();
    setRoster((r) => ({ ...r, [side]: { path, since } }));
    let note: string;
    try {
      const team = await fetchRoster(side);
      const teamId = team.team?.id ?? 0;
      const more = team.riders
        .filter((r) => !lineup.riders.some((x) => x.id === r.id))
        .sort((a, b) => (b.roster?.lastRace ?? '').localeCompare(a.roster?.lastRace ?? ''))
        .map((r): LineupRider => ({ ...r, side, notRacing: false, guess: { teamId } }));
      onGuess(more);
      note = more.length ? `${more.length} more on the roster: tick who you expect to start.` : 'Everyone on the roster is signed up already.';
    } catch (e) {
      note = `Could not load the roster: ${e instanceof Error ? e.message : String(e)}`;
    }
    setRoster((r) => ({ ...r, [side]: note }));
  };
  // A side with nobody signed up: its roster is the only way to pick riders, so load it at once.
  useEffect(() => {
    if (lineup.kind !== 'fixture') return;
    for (const side of ['home', 'away'] as Side[]) {
      if (!lineup.riders.some((r) => r.side === side) && roster[side] === undefined) void loadRoster(side);
    }
  }, []);
  const chosen = new Set(s.riders);
  const toggle = (id: number) => onChange({ ...s, riders: chosen.has(id) ? s.riders.filter((x) => x !== id) : [...s.riders, id] });
  // All: the side's signed-up riders, or its roster when nobody has signed up; None: everyone on the side, roster guesses too.
  const setSide = (side: Side, on: boolean) => {
    const signedUp = lineup.riders.some((r) => r.side === side && !r.guess);
    const ids = lineup.riders.filter((r) => r.side === side && (!on || !signedUp || !r.guess)).map((r) => r.id);
    onChange({ ...s, riders: on ? [...new Set([...s.riders, ...ids])] : s.riders.filter((x) => !ids.includes(x)) });
  };
  const riders = lineup.riders.filter((r) => chosen.has(r.id));
  // One sort for both sides' tables; a column's first click: names A to Z, the most races, the most recent race.
  const [sort, setSort] = useState<PickSort>(null);
  const onSort = (key: PickKey) => setSort((x) => (x?.key === key ? { key, dir: x.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: key === 'rider' ? 'asc' : 'desc' }));
  const table = { chosen, cat: lineup.riders.some((r) => r.roster?.category), sort, onSort, onToggle: toggle, chanceOf };
  // The likely line-up ticked: the signed-up riders, then the roster riders by their chance, up to the usual size.
  const tickLikely = (side: Side, size: number) => {
    const signed = lineup.riders.filter((r) => r.side === side && !r.guess && !r.notRacing);
    const best = lineup.riders.filter((r) => r.side === side && r.guess).map((r) => ({ id: r.id, p: chanceOf(r.id)?.p ?? 0 }))
      .filter((x) => x.p > 0).sort((a, b) => b.p - a.p).slice(0, Math.max(0, Math.round(size) - signed.length));
    const ids = [...signed.map((r) => r.id), ...best.map((x) => x.id)];
    const side_ = new Set(lineup.riders.filter((r) => r.side === side).map((r) => r.id));
    onChange({ ...s, riders: [...s.riders.filter((x) => !side_.has(x)), ...ids] });
  };
  const maxReplays = riders.reduce((n, r) => n + Math.min(s.perRider, r.racesPlayed ?? s.perRider), 0);

  return (
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="scout-setup-title">
      <section class={'panel modal-panel' + (lineup.kind === 'fixture' ? ' scout-setup' : '')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <h2 class="h2" id="scout-setup-title">{lineup.kind === 'team' ? 'Scout this team' : 'Scout this fixture'}</h2>
          {canClose && (
            <button class="xbtn" onClick={onClose} aria-label="Close" title="Close (Esc)">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          )}
        </div>
        <p class="hint">
          {lineup.kind === 'team'
            ? `Tick the riders to look at in depth. Ticked: everyone whose last ladder race was for this team, in the last ${ACTIVE_DAYS} days. Every rider's profile is loaded anyway, to work out each rider's chance to race the team's next race.`
            : 'Pick the riders to look at. Their recent ladder races are fetched from the ladder site and analysed here. Not everyone has signed up yet? Add riders from a team\'s roster to guess the line-up: the roster\'s profiles are loaded too, for each rider\'s chance to race.'}
        </p>

        {notice}
        <div class="scout-teams">
          {(['home', 'away'] as Side[]).filter((side) => lineup.kind === 'fixture' || lineup.riders.some((r) => r.side === side)).map((side) => {
            const list = lineup.riders.filter((r) => r.side === side && !r.guess);
            if (lineup.kind === 'team') list.sort((a, b) => (b.roster?.lastRace ?? '').localeCompare(a.roster?.lastRace ?? ''));
            const guessed = lineup.riders.filter((r) => r.side === side && r.guess);
            const any = [...list, ...guessed].some((r) => chosen.has(r.id));
            const ro = roster[side];
            return (
              <fieldset key={side} class="scout-col">
                <legend class="tname" style={{ color: TEAM_COLOR[side] }}>{lineup.teams[side].name}</legend>
                <div class="scout-colbar">
                  {lineup.kind === 'fixture' && <button class={'btn sm' + (mine === side ? ' on' : '')} aria-pressed={mine === side} onClick={() => onMine(mine === side ? null : side)} title="Mark your team: remembered for its next fixtures, which then start with the other side ticked">My team</button>}
                  <button class="btn sm" onClick={() => setSide(side, !any)} title={any ? 'Untick everyone on this side' : list.length ? 'Tick the signed-up riders' : 'Tick everyone from the roster'}>{any ? 'None' : 'All'}</button>
                </div>
                {lineup.kind === 'fixture' && !list.length && <p class="hint">Nobody has signed up yet.</p>}
                <PickTable riders={list} teamId={() => lineup.team?.id ?? null} {...table} />
                {lineup.kind === 'fixture' && (
                  <div class="scout-roster">
                    {guessed.length > 0 && <div class="lbl">From the roster, not signed up</div>}
                    <PickTable riders={guessed} teamId={(r) => r.guess!.teamId} {...table} />
                    {!guessed.length && typeof ro !== 'object' && (
                      <button class="btn sm" onClick={() => void loadRoster(side)} title={`Load ${lineup.teams[side].name}'s roster from the ladder site, to add riders who haven't signed up`}>
                        Add from roster
                      </button>
                    )}
                    {typeof ro === 'object' && <RosterWait path={ro.path} since={ro.since} />}
                    {typeof ro === 'string' && <span class="hint">{ro}</span>}
                    {guessed.length > 0 && typeof chanceLoad[side] === 'object' && (
                      <span class="hint"> Chances to race: loading the roster's profiles… <span class="mono">{(chanceLoad[side] as { done: number }).done} / {(chanceLoad[side] as { total: number }).total}</span></span>
                    )}
                    {guessed.length > 0 && chanceSize(side) !== null && (
                      <button class="btn sm" onClick={() => tickLikely(side, chanceSize(side)!)} title={`Tick the ${Math.round(chanceSize(side)!)} riders most likely to start: the signed-up ones, then the roster by chance to race`}>
                        Tick likely line-up
                      </button>
                    )}
                  </div>
                )}
              </fieldset>
            );
          })}
        </div>

        <div class="scout-opts">
          <Choice label="Races per rider" value={s.perRider} options={PER_RIDER.map((n) => [n, String(n)])} onPick={(perRider) => onChange({ ...s, perRider })} />
          <Choice label="Races from the last" value={s.days} options={DAYS.map((d) => [d, d === null ? 'All' : `${d} d`])} onPick={(days) => onChange({ ...s, days })} />
          <Choice label="Pace" value={s.pace} options={[['gentle', 'Gentle'], ['normal', 'Normal']] as ['gentle' | 'normal', string][]} onPick={(pace) => onChange({ ...s, pace })} />
        </div>
        <p class="hint">
          {s.pace === 'gentle' ? 'Gentle: one page at a time, a second apart.' : 'Normal: two pages at a time.'}{' '}
          At most <b class="mono">{profileIdsFor(lineup, s.riders, mine).length}</b> profiles and <b class="mono">{maxReplays}</b> replays (fewer where riders raced together).
          Pages already in this browser are not fetched again.
        </p>
        <p class="hint">
          Browser cache: <span class="mono">{usage ? `${usage.pages} pages, ${(usage.bytes / 1048576).toFixed(1)} of ${CACHE_LIMIT_BYTES / 1048576} MB` : '…'}</span>
          <Info title="Page cache" text="Replays of finished races are kept for good, rider profiles for 30 days, gzipped in this browser only. Past the limit the pages used least recently are dropped. They hold other riders' race data: clear the cache on a shared computer." />
          {' '}
          <button class="linkbtn" onClick={() => void cacheClear().then(cacheUsage).then(setUsage)}>Clear</button>
        </p>
        <button class="btn primary" onClick={onStart} disabled={!riders.length && lineup.kind !== 'team'}>
          {riders.length ? `Scout ${riders.length} ${riders.length === 1 ? 'rider' : 'riders'}` : 'Chances to race only'}
        </button>
      </section>
    </div>
  );
}

/** While a roster loads: how long it has taken, and the page, to try in the ladder tab. */
function RosterWait({ path, since }: { path: string; since: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.round((Date.now() - since) / 1000);
  return (
    <span class="hint">
      Loading the roster through the ladder tab… <span class="mono">{s} s</span>
      {s >= 10 && <> · slow? <a class="linkbtn" href={LADDER_ORIGIN + path} target="_blank" rel="noopener">open the team page</a> to see if the ladder site has it</>}
    </span>
  );
}

type PickKey = 'rider' | 'races' | 'last' | 'chance';
type PickSort = { key: PickKey; dir: 'asc' | 'desc' } | null;

const pickValue = (r: LineupRider, key: PickKey, chanceOf: (id: number) => RiderChance | null) =>
  key === 'rider' ? r.name.toLowerCase() : key === 'races' ? r.racesPlayed : key === 'chance' ? chanceOf(r.id)?.p ?? null : r.roster?.lastRace ?? null;

/** The riders in the sorted column's order (nulls last either way); unsorted: by chance to race once known, else as they came. */
function sortPicks(list: LineupRider[], sort: PickSort, chanceOf: (id: number) => RiderChance | null): LineupRider[] {
  if (!sort) sort = list.some((r) => chanceOf(r.id)) ? { key: 'chance', dir: 'desc' } : null;
  if (!sort) return list;
  const by = sort;
  return [...list].sort((a, b) => {
    const va = pickValue(a, by.key, chanceOf), vb = pickValue(b, by.key, chanceOf);
    if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
    const c = typeof va === 'string' ? va.localeCompare(vb as string) : va - (vb as number);
    return by.dir === 'asc' ? c : -c;
  });
}

/** A side's riders to tick, with the races and last race columns sorting. */
function PickTable({ riders, teamId, chosen, cat, sort, onSort, onToggle, chanceOf }: {
  riders: LineupRider[];
  teamId: (r: LineupRider) => number | null;
  chosen: Set<number>;
  cat: boolean;
  sort: PickSort;
  onSort(key: PickKey): void;
  onToggle(id: number): void;
  chanceOf(id: number): RiderChance | null;
}) {
  if (!riders.length) return null;
  const chance = riders.some((r) => chanceOf(r.id));
  const th = (key: PickKey, label: string, title: string) => {
    const on = sort?.key === key;
    return (
      <th class={key === 'rider' ? '' : 'num'} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button type="button" class={`thsort${on ? ' on' : ''}`} onClick={() => onSort(key)} title={title}>
          {label}{on && <span class="sortarrow" aria-hidden="true">{sort.dir === 'asc' ? '▲' : '▼'}</span>}
        </button>
      </th>
    );
  };
  return (
    <table class="pick-table">
      <thead>
        <tr>
          <th aria-label="Scout" />
          {th('rider', 'Rider', 'By name')}
          {cat && <th>Cat</th>}
          {th('races', 'Races', 'Ladder races: for this team where the roster says, else played')}
          {th('last', 'Last race', 'Last ladder race, from the team\'s roster')}
          {chance && th('chance', 'Chance', 'Chance to race this fixture, guessed from the roster\'s ladder races')}
        </tr>
      </thead>
      <tbody>
        {sortPicks(riders, sort, chanceOf).map((r) => <RiderPick key={r.id} r={r} teamId={teamId(r)} cat={cat} showChance={chance} chance={chanceOf(r.id)} checked={chosen.has(r.id)} onToggle={() => onToggle(r.id)} />)}
      </tbody>
    </table>
  );
}

export function RiderPick({ r, teamId, cat, showChance = false, chance = null, checked, onToggle }: { r: LineupRider; teamId: number | null; cat: boolean; showChance?: boolean; chance?: RiderChance | null; checked: boolean; onToggle(): void }) {
  const few = r.racesPlayed !== null && r.racesPlayed < SMALL_SAMPLE;
  const ro = r.roster;
  return (
    <tr class={'pick' + (checked ? ' on' : '')} onClick={onToggle}>
      <td><input type="checkbox" checked={checked} onChange={onToggle} onClick={(e) => e.stopPropagation()} aria-label={r.name} /></td>
      <td class="pick-who">
        <span class="nm" title={r.name}>{r.name}</span>
        {r.notRacing && <span class="tag">not racing</span>}
        {ro && teamId !== null && ro.lastTeamId !== null && ro.lastTeamId !== teamId && <span class="tag" title="Their last ladder race was for another team">other team</span>}
      </td>
      {cat && <td class="mono dim">{ro?.category ?? ''}</td>}
      <td class="num mono dim" title={ro ? 'Ladder races for this team' : 'Ladder races played'}>
        {few && <Warn title="Few races" text={`${r.racesPlayed} ladder races so far: too few to say much about how they race.`} />}
        {r.racesPlayed ?? '?'}
      </td>
      <td class="num mono dim" title={ro?.lastRace ?? undefined}>{ro ? (ro.lastRace ? ago(ro.lastRace) : 'never') : '—'}</td>
      {showChance && (
        <td class="num">{chance ? <><span class="mono">{pc(chance.p)} %</span> <span class={bandClass(chance.band)}>{chance.band}</span></> : <span class="dim">—</span>}</td>
      )}
    </tr>
  );
}

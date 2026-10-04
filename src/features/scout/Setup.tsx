import { useEffect, useState } from 'preact/hooks';
import { type Side } from '../../kernel/model/types';
import { type Lineup, type LineupRider } from '../../kernel/model/lineup';
import { SMALL_SAMPLE } from '../../kernel/scout/aggregate';
import { CACHE_LIMIT_BYTES, cacheClear, cacheUsage, type CacheUsage } from '../../kernel/pages/cache';
import { Info, Warn } from '../../ui/kit/Info';
import { TEAM_COLOR } from '../../ui/kit/theme';
import { ACTIVE_DAYS, ago } from './common';

export interface Settings {
  riders: number[];
  perRider: number;
  /** Only races from the last this many days; null = any. */
  days: number | null;
  pace: 'gentle' | 'normal';
}

export const PER_RIDER = [3, 5, 8, 12];

export const DAYS: (number | null)[] = [30, 90, 180, null];

export function Setup({ lineup, settings: s, mine, canClose, onMine, onChange, onStart, onClose }: {
  lineup: Lineup;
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
    const ids = lineup.riders.filter((r) => r.side === side).map((r) => r.id);
    onChange({ ...s, riders: on ? [...new Set([...s.riders, ...ids])] : s.riders.filter((x) => !ids.includes(x)) });
  };
  const riders = lineup.riders.filter((r) => chosen.has(r.id));
  const maxReplays = riders.reduce((n, r) => n + Math.min(s.perRider, r.racesPlayed ?? s.perRider), 0);

  return (
    <div class="scout-modal" role="dialog" aria-modal="true" aria-labelledby="scout-setup-title">
      <section class="panel scout-setup">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <h2 class="h2" id="scout-setup-title">{lineup.kind === 'team' ? 'Scout this team' : 'Scout this fixture'}</h2>
          {canClose && (
            <button class="xbtn" onClick={onClose} aria-label="Close" title="Close (Esc)">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          )}
        </div>
        <p class="scout-hint">
          {lineup.kind === 'team'
            ? `Tick the riders to look at in depth. Ticked: everyone whose last ladder race was for this team, in the last ${ACTIVE_DAYS} days. Every rider's profile is loaded anyway, to work out how often they line up (turnout).`
            : 'Pick the riders to look at. Their recent ladder races are fetched from the ladder site and analysed here.'}
        </p>

        <div class="scout-teams">
          {(['home', 'away'] as Side[]).filter((side) => lineup.riders.some((r) => r.side === side)).map((side) => {
            const list = lineup.riders.filter((r) => r.side === side);
            if (lineup.kind === 'team') list.sort((a, b) => (b.roster?.lastRace ?? '').localeCompare(a.roster?.lastRace ?? ''));
            const all = list.every((r) => chosen.has(r.id));
            return (
              <fieldset key={side} class="scout-col">
                <legend class="tname" style={{ color: TEAM_COLOR[side] }}>{lineup.teams[side].name}</legend>
                <div class="scout-colbar">
                  {lineup.kind === 'fixture' && <button class={'btn sm' + (mine === side ? ' on' : '')} aria-pressed={mine === side} onClick={() => onMine(mine === side ? null : side)} title="Your team: scouting ticks the other one">My team</button>}
                  <button class="btn sm" onClick={() => setSide(side, !all)}>{all ? 'None' : 'All'}</button>
                </div>
                {list.map((r) => <RiderPick key={r.id} r={r} teamId={lineup.team?.id ?? null} checked={chosen.has(r.id)} onToggle={() => toggle(r.id)} />)}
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
          At most <b class="mono">{lineup.kind === 'team' ? lineup.riders.length : riders.length}</b> profiles and <b class="mono">{maxReplays}</b> replays (fewer where riders raced together).
          Pages already in this browser are not fetched again.
        </p>
        <p class="scout-hint">
          Browser cache: <span class="mono">{usage ? `${usage.pages} pages, ${(usage.bytes / 1048576).toFixed(1)} of ${CACHE_LIMIT_BYTES / 1048576} MB` : '…'}</span>
          <Info title="Page cache" text="Replays of finished races are kept for good, rider profiles for 30 days, gzipped in this browser only. Past the limit the pages used least recently are dropped. They hold other riders' race data: clear the cache on a shared computer." />
          {' '}
          <button class="linkbtn" onClick={() => void cacheClear().then(cacheUsage).then(setUsage)}>Clear</button>
        </p>
        <button class="btn primary" onClick={onStart} disabled={!riders.length && lineup.kind !== 'team'}>
          {riders.length ? `Scout ${riders.length} ${riders.length === 1 ? 'rider' : 'riders'}` : 'Turnout only'}
        </button>
      </section>
    </div>
  );
}

export function RiderPick({ r, teamId, checked, onToggle }: { r: LineupRider; teamId: number | null; checked: boolean; onToggle(): void }) {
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

export function Choice<T>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick(v: T): void }) {
  return (
    <div class="scout-choice" role="group" aria-label={label}>
      <div class="lbl">{label}</div>
      <div class="seg">
        {options.map(([v, text]) => <button key={text} class={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onPick(v)}>{text}</button>)}
      </div>
    </div>
  );
}

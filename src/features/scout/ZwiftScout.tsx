import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { log } from '../../kernel/debug';
import { CancelledError, TTL, type Pages } from '../../kernel/pages/pages';
import { phenotype, type Unit } from '../../kernel/scout/phenotype';
import type { ZEvent, ZListedActivity, ZSubgroup } from '../../kernel/zwift/api';
import { riderRides, type RideCurve } from '../../kernel/zwift/history';
import { routeMeta, type RouteMeta } from '../../kernel/zwift/routeData';
import { ZWIFT_API_PATH, zwiftPath } from '../../kernel/zwift/routes';
import { serveTabs } from '../../shell/relay';
import { categoryOf, ENTRANTS_TTL, EVENT_TTL, fetchEntrants, recentEvents, riderBests, type Entrant } from '../../kernel/zwift/scout';
import { FileButton, Logo } from '../../ui/kit/Chrome';
import * as fmt from '../../ui/kit/format';
import { CATEGORY_COLOR } from '../../ui/kit/theme';
import { stored, store } from './common';
import { PowerRadar, radarScale, UnitSwitch } from './Radar';
import { Info } from '../../ui/kit/Info';
import { Num, PHENOTYPE_INFO, ProfileLinks, RiderPageLink } from './RiderCard';

// Scouting an open zwift.com event before it starts (fixture.html?zwift): the riders signed up
// for a category, each with what their Zwift profile says and their power from their own recent
// rides, read through the zwift.com tab. Cards fill in rider by rider; another category starts over.

const DAY = 24 * 3600 * 1000;
const UNIT_KEY = 'zra-radar-unit';
const SORT_KEY = 'zra-zwift-sort';
type SortBy = 'score' | 'ftp' | 'b60' | 'b300' | 'b1200' | 'weight';
const SORTS: [SortBy, string][] = [['score', 'Racing score'], ['ftp', 'FTP'], ['b60', '1 min power'], ['b300', '5 min power'], ['b1200', '20 min power'], ['weight', 'Weight']];

/** How long a zwift.com answer fetched for a rider page is kept. */
function zwiftTtl(path: string): number {
  return /\/entrants\//.test(path) ? ENTRANTS_TTL : /\/public\/events\//.test(path) ? EVENT_TTL : /\/profiles\/\d+\/activities/.test(path) ? DAY : TTL.replay;
}

/** What a card shows and where it comes from, for the (i) beside each rider. */
const CARD_INFO =
  "From Zwift, read through the zwift.com tab. FTP, weight, racing score and category are the rider's Zwift profile as it is now (riders can hide their weight; FTP is what Zwift has, set by the rider or estimated). " +
  'The power comes from their own rides: up to five of the last 90 days, at least 15 minutes, races first (by the activity name), then the hardest by average power. ' +
  "Private activities can't be read, so a rider who keeps theirs private shows their profile only. Open events have no ladder replays, so there are no tactics (attacks, follows, sprints) here.";

const POWER_INFO =
  'Best average power over 5 s to 20 min in the rides read: the last 90 days filled, the last 30 dashed, in W/kg (with a weight) or watts. Each spoke runs from zero to the best of any rider in this category at that duration. ' +
  'Bests from a handful of rides only show what the rider did in them, so a rider who rode easy lately looks weaker than they are. ' + PHENOTYPE_INFO.slice(PHENOTYPE_INFO.indexOf('The type reads'));

const RECENT_INFO = "Their latest events from their activity list (group rides and races, by name), with average power and W/kg: how much they've raced lately and how hard.";

/** One rider's rides, as read (null while still to come). */
interface Read {
  rides: RideCurve[];
  recent: ZListedActivity[];
  error: string | null;
}

export function ZwiftScout({ path, pages, onFile }: { path: string; pages: Pages; onFile(file: File): void }) {
  const m = /^\/events\/view\/(\d+)(?:\/(\d+))?$/.exec(path);
  const eventId = m ? +m[1] : 0;
  const [event, setEvent] = useState<ZEvent | null>(null);
  const [route, setRoute] = useState<RouteMeta | null>(null);
  const [sgId, setSgId] = useState<number | null>(m?.[2] ? +m[2] : null);
  const [entrants, setEntrants] = useState<Map<number, Entrant[]>>(new Map());
  const [reads, setReads] = useState<Map<number, Read>>(new Map());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [unit, setUnitState] = useState<Unit>(() => stored<{ unit: Unit }>(UNIT_KEY, { unit: 'wkg' }).unit === 'w' ? 'w' : 'wkg');
  const setUnit = (u: Unit) => { setUnitState(u); store(UNIT_KEY, { unit: u }); };
  const [sortBy, setSortState] = useState<SortBy>(() => {
    const v = stored<{ by: SortBy }>(SORT_KEY, { by: 'score' }).by;
    return SORTS.some(([k]) => k === v) ? v : 'score';
  });
  const setSort = (by: SortBy) => { setSortState(by); store(SORT_KEY, { by }); };
  const run = useRef(0);
  // Rider pages opened from the cards read zwift.com through this tab.
  useEffect(() => serveTabs(pages, ZWIFT_API_PATH, zwiftTtl), [pages]);

  // The event and its course.
  useEffect(() => {
    if (!eventId) { setError(`not a zwift.com event: ${path}`); return; }
    pages.get(zwiftPath.event(eventId), EVENT_TTL).then(({ html }) => {
      const ev = JSON.parse(html) as ZEvent;
      setEvent(ev);
      const sg = categoryOf(ev, sgId);
      if (sg) setSgId(sg.id);
      void routeMeta(sg?.routeId ?? ev.routeId ?? 0, ev.mapId).then(setRoute);
    }, (e: unknown) => setError(`Couldn't read the event: ${e instanceof Error ? e.message : String(e)}`));
  }, [eventId]);

  const sg: ZSubgroup | null = event ? categoryOf(event, sgId) : null;

  // Who signed up for the category, then each rider's rides, a few at a time; another category starts over.
  useEffect(() => {
    if (!sg) return;
    const me = ++run.current;
    const live = () => run.current === me;
    setError('');
    void (async () => {
      let list: Entrant[];
      try {
        list = await fetchEntrants(pages, sg.id);
      } catch (e) {
        if (live()) setError(`Couldn't read who signed up: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
      if (!live()) return;
      log(`zwift event ${eventId} ${sg.subgroupLabel}: ${list.length} signed up`);
      setEntrants((x) => new Map(x).set(sg.id, list));
      const todo = list.filter((r) => !reads.has(r.id));
      // Rides up to now: today's count too, the race hasn't happened.
      const day = new Date(Date.now() + DAY).toISOString().slice(0, 10);
      let done = list.length - todo.length;
      setProgress(todo.length ? { done, total: list.length } : null);
      await Promise.all(todo.map(async (r) => {
        let read: Read;
        try {
          const { listed, rides } = await riderRides(pages, r.id, day);
          read = { rides, recent: recentEvents(listed), error: null };
        } catch (e) {
          if (e instanceof CancelledError || !live()) return;
          read = { rides: [], recent: [], error: e instanceof Error ? e.message : String(e) };
        }
        if (!live()) return;
        setReads((x) => new Map(x).set(r.id, read));
        setProgress({ done: ++done, total: list.length });
      }));
      if (live()) setProgress(null);
    })();
    return () => { run.current++; pages.stop(); setProgress(null); };
  }, [sg?.id]);

  const riders = (sg && entrants.get(sg.id)) ?? null;
  const bests = useMemo(() => new Map((riders ?? []).map((r) => [r.id, riderBests(reads.get(r.id)?.rides ?? [], r.weightKg)])), [riders, reads]);
  const scale = useMemo(() => radarScale([...bests.values()].map((b) => b.d90)), [bests]);
  const value = (r: Entrant): number => {
    const b = bests.get(r.id)!;
    const v = sortBy === 'score' ? r.racingScore
      : sortBy === 'ftp' ? (r.ftp ? (unit === 'wkg' ? (r.weightKg ? r.ftp / r.weightKg : null) : r.ftp) : null)
      : sortBy === 'weight' ? r.weightKg
      : b.d90[unit][Number(sortBy.slice(1))];
    return v != null && Number.isFinite(v) ? v : -Infinity;
  };
  const sorted = riders ? [...riders].sort((a, b) => value(b) - value(a)) : [];
  const start = sg?.eventSubgroupStart ?? event?.eventStart;
  const withPower = sorted.filter((r) => Object.keys(bests.get(r.id)?.d90.w ?? {}).length).length;

  useEffect(() => {
    document.title = event ? `Scouting ${event.name}${sg ? ` · ${sg.subgroupLabel}` : ''} · Race Replay` : 'Scouting · Race Replay';
  }, [event, sg]);

  return (
    <div class="scout">
      <div class="backdrop" />
      <header class="scout-top" aria-label="Event">
        <Logo />
        <div style={{ minWidth: 0, flex: '1 1 auto' }}>
          <div class="lbl" style={{ color: '#3FD7FF' }}>Zwift event scouting</div>
          <h1 class="ttl">{event?.name ?? 'Loading the event…'}</h1>
          <div class="mono sub">
            {[start && new Date(start).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
              route && `${route.name} (${route.world})`,
              (sg?.distanceInMeters || event?.distanceInMeters) ? fmt.km((sg?.distanceInMeters || event?.distanceInMeters)!) : sg?.laps ? `${sg.laps} ${sg.laps === 1 ? 'lap' : 'laps'}` : null,
            ].filter(Boolean).join(' · ')}
          </div>
        </div>
        {event && (event.eventSubgroups?.length ?? 0) > 1 && (
          <div class="seg" role="group" aria-label="Category">
            {event.eventSubgroups!.map((s) => (
              <button key={s.id} class={s.id === sg?.id ? 'on' : ''} aria-pressed={s.id === sg?.id} onClick={() => setSgId(s.id)} title={`Category ${s.subgroupLabel}`}>
                <span style={s.id === sg?.id ? undefined : { color: CATEGORY_COLOR[s.subgroupLabel] }}>{s.subgroupLabel}</span>
                {entrants.has(s.id) && <span class="mono" style={{ marginLeft: '5px', opacity: 0.75 }}>{entrants.get(s.id)!.length}</span>}
              </button>
            ))}
          </div>
        )}
        {sorted.length > 1 && (
          <div class="selwrap">
            <select class="sel" aria-label="Sort riders by" value={sortBy} onChange={(e) => setSort((e.currentTarget as HTMLSelectElement).value as SortBy)}>
              {SORTS.map(([k, label]) => <option key={k} value={k}>Sort: {label}</option>)}
            </select>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </div>
        )}
        <UnitSwitch unit={unit} onUnit={setUnit} />
        {progress && <button class="btn" onClick={() => { run.current++; pages.stop(); setProgress(null); }}>Stop</button>}
        <FileButton onFile={onFile} label="Load" />
      </header>

      {progress && (
        <div class="scout-prog" role="status">
          <div class="loadbar" role="progressbar" aria-label="Reading the riders' rides" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
            <i style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
          </div>
          <span class="mono">Riders' rides · {progress.done} / {progress.total}</span>
        </div>
      )}

      <main class="scout-main">
        {error && <div class="scout-notes" role="note">{error}</div>}
        {riders && (
          <div class="scout-strip">
            <span><span class="lbl">Signed up</span><b class="mono">{riders.length}</b><Info title="Where the cards come from" text={CARD_INFO} /></span>
            <span><span class="lbl">With power</span><b class="mono">{withPower}</b><span class="mono dim">from their last 90 days of public rides</span></span>
            <span class="dim" style={{ fontSize: '12px' }}>No ladder profiles or replays here: power and form from Zwift, no race tactics.</span>
          </div>
        )}
        {riders && !riders.length && <p class="scout-empty">Nobody has signed up for {sg ? `category ${sg.subgroupLabel}` : 'this event'} yet.</p>}
        {!riders && !error && <p class="scout-empty">Reading who signed up…</p>}
        <div class="scout-grid">
          {sorted.map((r) => <ZwiftCard key={r.id} r={r} read={reads.get(r.id) ?? null} bests={bests.get(r.id)!} scale={scale} unit={unit} onUnit={setUnit} />)}
        </div>
      </main>
    </div>
  );
}

function ZwiftCard({ r, read, bests, scale, unit, onUnit }: {
  r: Entrant;
  read: Read | null;
  bests: ReturnType<typeof riderBests>;
  scale: ReturnType<typeof radarScale>;
  unit: Unit;
  onUnit(u: Unit): void;
}) {
  const color = CATEGORY_COLOR[r.category?.replace('+', '') ?? ''] ?? '#FC6719';
  const has = Object.keys(bests.d90.w).length > 0;
  const type = has && r.weightKg ? phenotype(bests.d90, r.gender) : null;
  const secs: [number, string][] = [[5, '5 s'], [60, '1 m'], [300, '5 m'], [1200, '20 m']];
  const cell = (b: typeof bests.d90, s: number) => (b[unit][s] ? (unit === 'wkg' ? b.wkg[s].toFixed(2) : `${Math.round(b.w[s])}`) : '—');
  return (
    <article class="panel scout-card" style={{ '--team': color }} aria-label={r.name}>
      <header class="sc-head">
        <div class="cname withlinks"><span class="cname-t">{r.name}</span><span class="sc-links"><RiderPageLink id={r.id} name={r.name} extra={{ from: 'zwift', zr: JSON.stringify(r) }} /></span><ProfileLinks id={r.id} name={r.name} riderPage={false} /></div>
        <div class="mono dim">{[r.category && `Cat ${r.category}`, r.country?.toUpperCase(), r.playerType && r.playerType.toLowerCase()].filter(Boolean).join(' · ')}</div>
      </header>
      <div class="sc-nums">
        <Num label="FTP" value={r.ftp ? `${Math.round(r.ftp)}` : '—'} unit="W" sub={r.ftp && r.weightKg ? `${(r.ftp / r.weightKg).toFixed(2)} W/kg` : undefined} />
        <Num label="Weight" value={r.weightKg ? r.weightKg.toFixed(1) : '—'} unit="kg" sub={r.weightKg ? undefined : 'hidden'} />
        <Num label="Racing score" value={r.racingScore ? `${Math.round(r.racingScore)}` : '—'} />
        <Num label="Rides read" value={read ? `${read.rides.length}` : '…'} sub={read ? 'last 90 days' : 'reading'} />
      </div>
      {read?.error && <p class="hint">{read.error}</p>}
      {has ? (
        <section class="sec">
          <div class="lbl">Power profile<Info title="Power profile" text={POWER_INFO} /></div>
          {type && <div class="sc-line"><span class="ptype">{type.type}</span> strongest at <b class="mono">{type.best.label}</b>, {Math.round(type.best.abovePct)} % above their average</div>}
          {unit === 'wkg' && !r.weightKg
            ? <p class="hint">Weight hidden: power in watts only.</p>
            : <PowerRadar d90={bests.d90} d30={bests.d30} gender={r.gender} color={color} scale={scale} unit={unit} onUnit={onUnit} />}
          <table class="sc-form" aria-label={`Power bests, ${unit === 'wkg' ? 'W/kg' : 'watts'}`}>
            <thead><tr><th class="lbl">{unit === 'wkg' ? 'W/kg' : 'W'}</th>{secs.map(([, l]) => <th key={l} class="lbl">{l}</th>)}</tr></thead>
            <tbody>
              <tr><th class="lbl">30 d</th>{secs.map(([s]) => <td key={s} class="mono">{cell(bests.d30, s)}</td>)}</tr>
              <tr><th class="lbl">90 d</th>{secs.map(([s]) => <td key={s} class="mono">{cell(bests.d90, s)}</td>)}</tr>
            </tbody>
          </table>
        </section>
      ) : read && <p class="hint">{read.error ? '' : 'No public rides with power in the last 90 days.'}</p>}
      {read && read.recent.length > 0 && (
        <section class="sec">
          <div class="lbl">Recent events<Info title="Recent events" text={RECENT_INFO} /></div>
          {read.recent.map((a) => (
            <div key={a.id_str} class="sc-line" style={{ display: 'flex', gap: '8px', fontSize: '12px' }}>
              <span class="mono dim" style={{ flex: '0 0 auto' }}>{(a.startDate ?? '').slice(5, 10).replace('-', '/')}</span>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '1 1 auto' }} title={a.name}>{(a.name ?? '').replace(/^Zwift - /, '')}</span>
              {a.avgWatts ? <span class="mono dim" style={{ flex: '0 0 auto' }}>{Math.round(a.avgWatts)} W{r.weightKg ? ` · ${(a.avgWatts / r.weightKg).toFixed(1)}` : ''}</span> : null}
            </div>
          ))}
        </section>
      )}
    </article>
  );
}


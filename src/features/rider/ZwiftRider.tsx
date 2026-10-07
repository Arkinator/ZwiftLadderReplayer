import { useEffect, useState } from 'preact/hooks';
import { log } from '../../kernel/debug';
import type { RiderProfile } from '../../kernel/model/types';
import type { Pages } from '../../kernel/pages/pages';
import { phenotype } from '../../kernel/scout/phenotype';
import { typeScores } from '../../kernel/scout/rider';
import type { ZListedActivity } from '../../kernel/zwift/api';
import { riderRides, type RideCurve } from '../../kernel/zwift/history';
import { riderBests, type Entrant } from '../../kernel/zwift/scout';
import type { PageUi } from '../../shell/Page';
import { Logo } from '../../ui/kit/Chrome';
import * as fmt from '../../ui/kit/format';
import { PowerCurve, PowerRadar, RiderTypes } from './RiderView';

// The rider page for a rider this browser has no ladder pages for, opened from scouting a zwift.com
// event: their Zwift profile as the sign-up list gave it, and their power from their own recent
// rides (read through the scouting tab, mostly cached by then) and from ZwiftPower if this browser
// has their power profile. No vELO, ladder races or tactics: those come from the ladder.

const A = '#FC6719';
const DAY = 24 * 3600 * 1000;

export interface ZwiftRiderData {
  kind: 'zwift';
  entrant: Entrant;
  /** Their ZwiftPower power profile, if cached. */
  zp: RiderProfile | null;
  pages: Pages;
}

export function ZwiftRiderPage({ data, ui }: { data: ZwiftRiderData; ui: PageUi }) {
  const { entrant: r, zp, pages } = data;
  const [rides, setRides] = useState<RideCurve[] | null>(null);
  const [listed, setListed] = useState<ZListedActivity[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    document.title = `${r.name} · Rider profile`;
    ui.progress("Reading the rider's rides", null);
    // Up to now: today's rides count.
    riderRides(pages, r.id, new Date(Date.now() + DAY).toISOString().slice(0, 10)).then(
      (got) => { setRides(got.rides); setListed(got.listed); ui.done(); },
      (e: unknown) => { setRides([]); setError(e instanceof Error ? e.message : String(e)); ui.done(); log(`rides of ${r.id}: ${String(e)}`); },
    );
  }, [r.id]);

  // Rides and ZwiftPower's 90-day efforts together: the best of either at each duration.
  const zpRides: RideCurve[] = (zp?.races ?? []).map((x) => ({ eventId: null, date: x.date, curveW: x.curveW }));
  const all = [...(rides ?? []), ...zpRides];
  const bests = riderBests(all, r.weightKg);
  const has = Object.keys(bests.d90.w).length > 0;
  const type = r.weightKg && has ? phenotype(bests.d90, r.gender) : null;
  const since = Date.now() - 90 * DAY;
  const recent = listed.filter((a) => (a.sport ?? 'CYCLING') === 'CYCLING' && Date.parse(a.startDate ?? '') >= since).sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''));
  const events = recent.filter((a) => /^zwift - (race|group|tt)|\brace\b|\bcrit\b|ladder|league/i.test(a.name ?? ''));
  const sources = [rides?.length ? `${rides.length} of their rides` : null, zp ? 'ZwiftPower (cached)' : null].filter(Boolean).join(' and ');
  const kpis: { label: string; a: string; d: string }[] = [
    { label: 'FTP', a: r.ftp && r.weightKg ? `${(r.ftp / r.weightKg).toFixed(2)} W/kg` : r.ftp ? `${Math.round(r.ftp)} W` : '—', d: r.ftp ? `${Math.round(r.ftp)} W · Zwift profile` : 'Zwift profile' },
    { label: 'Weight', a: r.weightKg ? `${r.weightKg.toFixed(1)} kg` : '—', d: r.weightKg ? 'Zwift profile' : 'hidden by the rider' },
    { label: 'Racing score', a: r.racingScore ? `${Math.round(r.racingScore)}` : '—', d: r.category ? `category ${r.category}` : 'Zwift' },
    { label: 'Rides', a: `${recent.length}`, d: 'last 90 days, public' },
    { label: 'Events', a: `${events.length}`, d: 'races and group rides' },
  ];
  const line = [r.category && `Cat ${r.category}`, r.country?.toUpperCase(), r.weightKg && `${r.weightKg.toFixed(1)} kg`, r.heightCm && `${Math.round(r.heightCm)} cm`, r.playerType?.toLowerCase()].filter(Boolean).join(' · ');

  return (
    <div class="scout rider">
      <div class="backdrop" />
      <main class="rp" aria-busy={rides === null}>
        <nav class="panel rp-nav" aria-label="Rider profile">
          <Logo />
          <span class="lbl" style={{ color: '#fff' }}>Rider profile</span>
          <span style={{ flex: '1 1 20px' }} />
          <span class="mono rp-cache">from zwift.com</span>
        </nav>

        <header class="panel rp-head">
          <div class="rp-who">
            <div class="rp-nameline">
              <h1 class="rp-name">{r.name}</h1>
              {type && <span class="rp-type" title={`Strongest at ${type.best.label}, ${Math.round(type.best.abovePct)} % above their average`}>{type.type}</span>}
            </div>
            <div class="rp-line">{line}</div>
            <div class="rp-btns">
              <a class="btn" href={`https://www.zwiftracing.app/riders/${r.id}`} target="_blank" rel="noopener" aria-label={`${r.name} on ZwiftRacing`}>ZwiftRacing</a>
              <a class="btn" href={`https://zwiftpower.com/profile.php?z=${r.id}`} target="_blank" rel="noopener" aria-label={`${r.name} on ZwiftPower`}>ZwiftPower</a>
            </div>
          </div>
          <div class="rp-kpis">
            {kpis.map((k) => (
              <div key={k.label} class="rp-kpi">
                <span class="lbl" style={{ fontSize: '10px' }}>{k.label}</span>
                <span class="rp-kv">{k.a}</span>
                <span class="rp-kd">{k.d}</span>
              </div>
            ))}
          </div>
        </header>

        <section class="panel rp-box" aria-label="About this page">
          <p class="rp-hint" style={{ margin: 0 }}>
            This browser has no ladder pages for {r.name}, so this page is what zwift.com shows: their profile from the event's sign-up list
            {sources ? <>, and their power from {sources}</> : rides === null ? ', and their power from their rides (reading…)' : ', but no public rides with power in the last 90 days'}.
            Ladder races, vELO and race tactics need their ladder profile: open them from a ladder replay or fixture, or click the bookmarklet on their ladder profile.
            {error && <><br /><span style={{ color: '#F2B630' }}>{error}</span></>}
          </p>
        </section>

        <div class="rp-grid rp-g560">
          {has && r.weightKg ? <PowerRadar a={bests.d90} b={null} gender={r.gender} from={`their rides of the last 90 days${zp ? ' and ZwiftPower' : ''}`} /> : (
            <section class="panel rp-box" aria-label="Power profile">
              <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>Power profile</span></div>
              <p class="rp-hint">{!has ? (rides === null ? 'Reading their rides…' : 'No power data in the last 90 days.') : 'Weight hidden: no W/kg to compare.'}</p>
            </section>
          )}
          {has && r.weightKg ? <PowerCurve a={bests.d90} all={bests.d90} b={null} from={`their rides of the last 90 days${zp ? ' and ZwiftPower' : ''}`} /> : null}
          {has && r.weightKg ? <RiderTypes a={typeScores(bests.d90, r.gender)} b={null} gender={r.gender} /> : null}
        </div>

        <section class="panel rp-box" aria-label="Recent rides">
          <div class="rp-sh">
            <span class="lbl" style={{ color: '#fff' }}>Recent rides</span>
            <span class="rp-sub">{recent.length} public rides in the last 90 days · {events.length} events</span>
          </div>
          {recent.length ? (
            <div class="rp-tscroll">
              <div class="rp-table" style={{ minWidth: '640px' }} role="table" aria-label="Rides">
                <div class="rp-trow rp-thead" role="row" style={{ gridTemplateColumns: '96px minmax(0,1fr) 70px 70px 60px' }}>
                  {['Date', 'Ride', 'Time', 'Avg W', 'W/kg'].map((h, k) => <span key={h} role="columnheader" class={k >= 2 ? 'tr' : ''}>{h}</span>)}
                </div>
                {recent.slice(0, 30).map((a) => (
                  <div key={a.id_str} class="rp-trow" role="row" style={{ gridTemplateColumns: '96px minmax(0,1fr) 70px 70px 60px' }}>
                    <span class="mono dim" role="cell">{new Date(a.startDate ?? '').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' })}</span>
                    <span class="rp-ev" role="cell" title={a.name} style={events.includes(a) ? { color: A } : undefined}>{(a.name ?? '').replace(/^Zwift - /, '')}</span>
                    <span class="mono tr" role="cell">{a.movingTimeInMs ? fmt.clock(a.movingTimeInMs / 1000) : '—'}</span>
                    <span class="mono tr" role="cell" style={{ color: '#fff' }}>{a.avgWatts ? Math.round(a.avgWatts) : '—'}</span>
                    <span class="mono tr" role="cell">{a.avgWatts && r.weightKg ? (a.avgWatts / r.weightKg).toFixed(1) : '—'}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : <p class="rp-hint">{rides === null ? 'Reading their rides…' : 'No public rides in the last 90 days.'}</p>}
        </section>

        <p class="rp-foot">Power: the best 5 s to 20 min of up to five rides from the last 90 days (races first, then the hardest){zp ? ', and their ZwiftPower efforts of the last 90 days' : ''}. Events in orange.</p>
      </main>
    </div>
  );
}

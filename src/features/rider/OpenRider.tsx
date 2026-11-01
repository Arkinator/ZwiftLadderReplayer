import { useEffect, useState } from 'preact/hooks';
import { log } from '../../kernel/debug';
import type { Gender } from '../../kernel/scout/phenotype';
import type { RiderProfile } from '../../kernel/model/types';
import type { Pages } from '../../kernel/pages/pages';
import { phenotype } from '../../kernel/scout/phenotype';
import { typeScores } from '../../kernel/scout/rider';
import type { ZListedActivity } from '../../kernel/zwift/api';
import { riderRides, type RideCurve } from '../../kernel/zwift/history';
import { bestsOf, type Entrant } from '../../kernel/zwift/scout';
import { zpBests, zpCurves, type ZpRider } from '../../kernel/zwiftpower/rider';
import type { PageUi } from '../../shell/Page';
import { ANY_PATH, serveTabs } from '../../shell/relay';
import { Logo } from '../../ui/kit/Chrome';
import * as fmt from '../../ui/kit/format';
import { openAnyRace, raceTitle, type Shown } from '../replay/load';
import { Replay } from '../replay/Replay';
import { PowerCurve, PowerRadar, RiderTypes } from './RiderView';
import { ZpRaces, ZpRivals, ZpStrip } from './ZpSections';

// The rider page for a rider this browser has no ladder pages for: what ZwiftPower has of them (the
// bookmarklet on their ZwiftPower profile, or cached), and from scouting a zwift.com event their
// sign-up and their own recent rides. No vELO, ladder races or tactics: those come from the ladder.

const A = '#FC6719';
const DAY = 24 * 3600 * 1000;

export interface OpenRiderData {
  kind: 'open';
  id: number;
  /** From scouting a zwift.com event: their sign-up, and their rides can be read through that tab. */
  entrant: Entrant | null;
  zp: ZpRider | null;
  /** ZwiftPower's 30/90-day power profile, if it could be had. */
  zpPower: RiderProfile | null;
  pages: Pages;
}

export function OpenRiderPage({ data, ui }: { data: OpenRiderData; ui: PageUi }) {
  const { id, entrant: e, zp, zpPower, pages } = data;
  const info = zp?.info ?? null;
  const name = e?.name ?? info?.name?.replace(/\s*\[[^\]]*\]\s*$/, '') ?? String(id);
  const kg = e?.weightKg ?? info?.weightKg ?? zp?.races.find((r) => r.weightKg)?.weightKg ?? null;
  const ftp = e?.ftp ?? info?.zftp ?? null;
  const gender: Gender = e?.gender ?? 'male';
  const [rides, setRides] = useState<RideCurve[] | null>(e ? null : []);
  const [listed, setListed] = useState<ZListedActivity[]>([]);
  const [error, setError] = useState('');
  const [watching, setWatching] = useState<(Shown & { seq: number }) | null>(null);
  useEffect(() => serveTabs(pages, ANY_PATH), [pages]);
  useEffect(() => { document.title = watching ? raceTitle(watching.race) : `${name} · Rider profile`; }, [watching]);
  const watchAny = async (eventId: number, ladder: boolean): Promise<boolean> => {
    const shown = await openAnyRace(pages, eventId, ladder, [], { t: 0, rider: id }, ui);
    if (shown) setWatching({ ...shown, seq: Date.now() });
    return !!shown;
  };
  useEffect(() => {
    document.title = `${name} · Rider profile`;
    if (!e) return;
    ui.progress("Reading the rider's rides", null);
    // Up to now: today's rides count.
    riderRides(pages, id, new Date(Date.now() + DAY).toISOString().slice(0, 10)).then(
      (got) => { setRides(got.rides); setListed(got.listed); ui.done(); },
      (err: unknown) => { setRides([]); setError(err instanceof Error ? err.message : String(err)); ui.done(); log(`rides of ${id}: ${String(err)}`); },
    );
  }, [id]);

  // Power over the last 90 days: their rides, ZwiftPower's races and its power profile, the best of each at each duration.
  const since = Date.now() - 90 * DAY;
  const curves: RideCurve[] = [...(rides ?? []), ...zpCurves(zp?.races ?? []), ...(zpPower?.races ?? []).map((x) => ({ eventId: null, date: x.date, curveW: x.curveW }))];
  const bests = (() => {
    const b = bestsOf(curves, kg, since);
    // Without a weight, ZwiftPower's own W/kg.
    if (!kg && zp) Object.assign(b.wkg, zpBests(zp.races, since).wkg);
    return b;
  })();
  const all = (() => { const b = bestsOf(curves, kg); if (!kg && zp) Object.assign(b.wkg, zpBests(zp.races).wkg); return b; })();
  const has = Object.keys(bests.wkg).length > 0;
  const type = has ? phenotype(bests, gender) : null;
  const recent = listed.filter((a) => (a.sport ?? 'CYCLING') === 'CYCLING' && Date.parse(a.startDate ?? '') >= since).sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''));
  const events = recent.filter((a) => /^zwift - (race|group|tt)|\brace\b|\bcrit\b|ladder|league/i.test(a.name ?? ''));
  const zpRecent = (zp?.races ?? []).filter((r) => Date.parse(r.date) >= since);
  const sources = [
    zp ? 'ZwiftPower' : null,
    e ? 'the event\'s sign-up list' : null,
    rides?.length ? `${rides.length} of their rides on zwift.com` : null,
  ].filter(Boolean).join(', ');
  const category = e?.category ?? info?.category ?? null;
  const score = e?.racingScore ?? info?.racingScore ?? null;
  const kpis: { label: string; a: string; d: string }[] = [
    { label: 'FTP', a: ftp && kg ? `${(ftp / kg).toFixed(2)} W/kg` : ftp ? `${Math.round(ftp)} W` : '—', d: ftp ? `${Math.round(ftp)} W · ${e?.ftp ? 'Zwift profile' : 'zFTP'}` : '—' },
    { label: 'Weight', a: kg ? `${kg.toFixed(1)} kg` : '—', d: kg ? (e?.weightKg ? 'Zwift profile' : 'ZwiftPower') : 'hidden' },
    { label: 'Racing score', a: score ? `${Math.round(score)}` : '—', d: category ? `category ${category}` : 'Zwift' },
    ...(zp ? [{ label: 'Races', a: `${zpRecent.length}`, d: 'last 90 days · ZwiftPower' }] : [{ label: 'Rides', a: `${recent.length}`, d: 'last 90 days, public' }]),
    ...(zp ? [] : [{ label: 'Events', a: `${events.length}`, d: 'races and group rides' }]),
  ];
  const line = [category && `Cat ${category}`, (e?.country ?? info?.country)?.toString(), info?.team ?? zp?.races[0]?.team, kg && `${kg.toFixed(1)} kg`, e?.heightCm && `${Math.round(e.heightCm)} cm`].filter(Boolean).join(' · ');
  const from = ['their', zp ? 'races on ZwiftPower' : null, rides?.length ? (zp ? 'and rides' : 'rides') : null].filter(Boolean).join(' ') + ' of the last 90 days';

  return (
    <>
    {watching && (
      <Replay key={`${watching.race.eventId}:${watching.seq}`} race={watching.race} analysis={watching.analysis} onFile={ui.openFile}
        start={watching.start} source={watching.source} zp={watching.zp} onBack={() => setWatching(null)} backTo="Rider" />
    )}
    <div class="scout rider" hidden={!!watching}>
      <div class="backdrop" />
      <main class="rp" aria-busy={rides === null}>
        <nav class="panel rp-nav" aria-label="Rider profile">
          <Logo />
          <span class="lbl" style={{ color: '#fff' }}>Rider profile</span>
          <span style={{ flex: '1 1 20px' }} />
          <span class="mono rp-cache">from {zp ? 'ZwiftPower' : 'zwift.com'}{zp && e ? ' and zwift.com' : ''}</span>
        </nav>

        <header class="panel rp-head">
          <div class="rp-who">
            <div class="rp-nameline">
              <h1 class="rp-name">{name}</h1>
              {type && <span class="rp-type" title={`Strongest at ${type.best.label}, ${Math.round(type.best.abovePct)} % above their average`}>{type.type}</span>}
            </div>
            <div class="rp-line">{line}</div>
            <div class="rp-btns">
              <a class="btn" href={`https://www.zwiftracing.app/riders/${id}`} target="_blank" rel="noopener" aria-label={`${name} on ZwiftRacing`}>ZwiftRacing</a>
              <a class="btn" href={`https://zwiftpower.com/profile.php?z=${id}`} target="_blank" rel="noopener" aria-label={`${name} on ZwiftPower`}>ZwiftPower</a>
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
            This browser has no ladder pages for {name}, so this page shows {sources || 'what little there is'}{rides === null ? ' (reading their rides…)' : ''}.
            Ladder races, vELO and race tactics need their ladder profile: open them from a ladder replay or fixture, or click the bookmarklet on their ladder profile.
            {error && <><br /><span style={{ color: '#F2B630' }}>{error}</span></>}
          </p>
        </section>

        {zp && <ZpStrip zp={zp} />}

        <div class="rp-grid rp-g560">
          {has ? <PowerRadar a={bests} b={null} gender={gender} from={from} /> : (
            <section class="panel rp-box" aria-label="Power profile">
              <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>Power profile</span></div>
              <p class="rp-hint">{rides === null ? 'Reading their rides…' : Object.keys(bests.w).length ? 'Weight hidden: no W/kg to compare.' : 'No power data in the last 90 days.'}</p>
            </section>
          )}
          {has && <PowerCurve a={bests} all={all} b={null} from={from} />}
          {has && <RiderTypes a={typeScores(bests, gender)} b={null} gender={gender} />}
          {zp && <ZpRivals zp={zp} />}
        </div>

        {zp && <ZpRaces races={zp.races} rangeWord="whole history" onWatch={watchAny} />}

        {e && (
          <section class="panel rp-box" aria-label="Recent rides">
            <div class="rp-sh">
              <span class="lbl" style={{ color: '#fff' }}>Recent rides</span>
              <span class="rp-sub">{recent.length} public rides on zwift.com in the last 90 days · {events.length} events</span>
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
                      <span class="mono tr" role="cell">{a.avgWatts && kg ? (a.avgWatts / kg).toFixed(1) : '—'}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : <p class="rp-hint">{rides === null ? 'Reading their rides…' : 'No public rides in the last 90 days.'}</p>}
          </section>
        )}

        <p class="rp-foot">Power: the best 5 s to 20 min of the last 90 days{zp ? ' from their races on ZwiftPower and its power profile' : ''}{e ? `${zp ? ', and' : ' from'} up to five of their rides on zwift.com (races first, then the hardest)` : ''}; dashed in the curve: all of it, any date.</p>
      </main>
    </div>
    </>
  );
}

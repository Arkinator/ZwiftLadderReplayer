import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { stripTags } from '../../kernel/ladder/fixture';
import { parseProfile, valueAt } from '../../kernel/ladder/profile';
import { ladderPath } from '../../kernel/ladder/routes';
import type { Bests, Dated, RiderProfile } from '../../kernel/model/types';
import { cachePaths } from '../../kernel/pages/cache';
import { TTL, type Pages } from '../../kernel/pages/pages';
import { preload } from '../../kernel/pages/preload';
import { knownRiders, myself, rememberRiders } from '../../kernel/pages/riders';
import { aggregate, SMALL_SAMPLE, type RiderScout } from '../../kernel/scout/aggregate';
import type { RaceDigest } from '../../kernel/scout/digest';
import { AXES, phenotype, reference, type Gender } from '../../kernel/scout/phenotype';
import {
  attackBins, bestsSince, fieldAverage, fieldScouts, ftpWkgSeries, insights, lateShare, METRICS, racePlan, racesSince, raceTags, ratings, sinceDays,
  terrainSplit, typeScores, veloDelta, type Metric,
} from '../../kernel/scout/rider';
import { runScout } from '../../kernel/scout/run';
import type { PageUi } from '../../shell/Page';
import { ANY_PATH, serveTabs } from '../../shell/relay';
import { Logo } from '../../ui/kit/Chrome';
import * as fmt from '../../ui/kit/format';
import { RIDING_COLOR } from '../../ui/kit/theme';
import { openAnyRace, openRace, raceTitle, type Shown } from '../replay/load';
import { Replay } from '../replay/Replay';
import { MARK } from '../scout/RiderCard';
import { zpBests, type ZpRider } from '../../kernel/zwiftpower/rider';
import { ZpRaces, ZpRivals, ZpStrip } from './ZpSections';

// The rider page (the "Rider profile" of the design canvas): who they are and how they race, read
// from their ladder profile and their last races' replays against the field they met there, and
// their form over a chosen range. Another rider can be laid over everything for comparison: from
// scouting, the opponent they're paired with.

const A = '#FC6719', B = '#3FD7FF';
const A_LIGHT = '#FFB48A', B_LIGHT = '#9BE9FF';
const DAY = 24 * 3600 * 1000;
/** Replays read per rider: their last ladder races, of any date. */
const SCOUT_RACES = 10;
const RANGES: [number | null, string][] = [[30, '30D'], [90, '90D'], [365, '1Y'], [null, 'All']];
/** Rows of the races table before "show all". */
const RACE_ROWS = 12;
const LADDER = 'https://ladder.cycleracing.club';

export interface RiderData {
  kind: 'ladder';
  profile: RiderProfile;
  /** A rider to compare with from the start: the opponent from scouting. */
  vs: number | null;
  pages: Pages;
  /** What ZwiftPower has of them, if it could be had. */
  zp: ZpRider | null;
}

/** One rider's profile and the digests of their last races (everyone in them, for the field). */
interface Scouted {
  id: number;
  profile: RiderProfile | null;
  digests: RaceDigest[];
  done: boolean;
  error: string | null;
}

type Progress = { label: string; done: number; total: number } | null;

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const nameOf = (p: RiderProfile | null, id: number) => (p ? stripTags(p.name) : String(id));

/** A rider's profile (fetched unless given) and their last races, scouted as they come in. */
function useScouted(pages: Pages, id: number | null, given: RiderProfile | null, onProgress: (p: Progress) => void): Scouted | null {
  const [st, setSt] = useState<Scouted | null>(null);
  useEffect(() => {
    if (!id) { setSt(null); return; }
    const ctl = new AbortController();
    // Its own queue: stopping this rider's run (another rider picked) leaves the other's alone.
    const own = pages.fork();
    let profile = given?.id === id ? given : null;
    const mine = (f: (s: Scouted) => Scouted) => { if (!ctl.signal.aborted) setSt((s) => (s && s.id === id ? f(s) : s)); };
    setSt({ id, profile, digests: [], done: false, error: null });
    void (async () => {
      try {
        if (!profile) {
          onProgress({ label: 'Rider profile', done: 0, total: 1 });
          profile = parseProfile((await own.get(ladderPath.profile(id), TTL.profile)).html, id);
          rememberRiders([profile]);
          const p = profile;
          mine((s) => ({ ...s, profile: p }));
        }
        const name = stripTags(profile.name);
        const res = await runScout(own, { riders: [id], profileIds: [id], perRider: SCOUT_RACES, days: null, before: null, nameOf: () => name, everyone: true }, {
          progress: (p) => { if (!ctl.signal.aborted) onProgress(p); },
          digests: (ds) => mine((s) => ({ ...s, digests: [...s.digests, ...ds] })),
        }, ctl.signal);
        mine((s) => ({ ...s, done: true, error: res.notes.length ? res.notes.join(' ') : null }));
      } catch (e) {
        mine((s) => ({ ...s, done: true, error: msg(e) }));
      } finally {
        if (!ctl.signal.aborted) onProgress(null);
      }
    })();
    return () => { ctl.abort(); onProgress(null); };
  }, [id]);
  return st;
}

export function RiderPage({ data, ui }: { data: RiderData; ui: PageUi }) {
  const { pages } = data;
  const me = data.profile;
  useEffect(() => serveTabs(pages, ANY_PATH), [pages]);
  const [cmpId, setCmpId] = useState<number | null>(data.vs);
  const [range, setRange] = useState<number | null>(90);
  const [watching, setWatching] = useState<(Shown & { seq: number }) | null>(null);

  // Both riders' runs share the loading bar.
  const runs = useRef<{ a: Progress; b: Progress }>({ a: null, b: null });
  const showProgress = () => {
    const live = [runs.current.a, runs.current.b].filter((p): p is NonNullable<Progress> => !!p);
    if (!live.length) { ui.done(); return; }
    const done = live.reduce((s, p) => s + p.done, 0), total = live.reduce((s, p) => s + p.total, 0);
    ui.progress(`${live.map((p) => p.label).join(' · ')} · ${done} / ${total}`, total ? done / total : null);
  };
  const a = useScouted(pages, me.id, me, (p) => { runs.current.a = p; showProgress(); });
  const b = useScouted(pages, cmpId, null, (p) => { runs.current.b = p; showProgress(); });
  useEffect(() => {
    if (b?.done && !b.profile) {
      ui.toast(`Couldn't load rider ${cmpId}: ${b.error ?? 'no profile'}`);
      setCmpId(null);
    }
  }, [b?.done]);

  // Once their races are read: the profiles of everyone they raced, in the background, so those
  // riders' pages open later too.
  useEffect(() => {
    if (!a?.done) return;
    const ctl = new AbortController();
    const ids = [...new Set(a.digests.map((d) => d.rider))].filter((id) => id !== me.id);
    void preload(pages, ids.map((id) => ladderPath.profile(id)), ctl.signal);
    return () => ctl.abort();
  }, [a?.done]);

  const pB = b?.profile ?? null;
  const name = nameOf(me, me.id), nameB = pB ? nameOf(pB, pB.id) : '';
  useEffect(() => {
    document.title = watching ? raceTitle(watching.race) : `${name}${pB ? ` vs ${nameB}` : ''} · Rider profile`;
  }, [watching, name, nameB]);

  const watch = async (eventId: number) => {
    try {
      const shown = await openRace(pages, eventId, [me, ...(pB ? [pB] : [])], { t: 0, rider: me.id }, ui);
      setWatching({ ...shown, seq: Date.now() });
    } catch (e) {
      ui.fail('the race', e);
    }
  };
  /** A race from ZwiftPower's list: its ladder replay, else as zwift.com has it; false when neither can be had from here. */
  const watchAny = async (eventId: number, ladder: boolean): Promise<boolean> => {
    const shown = await openAnyRace(pages, eventId, ladder, [me, ...(pB ? [pB] : [])], { t: 0, rider: me.id }, ui);
    if (shown) setWatching({ ...shown, seq: Date.now() });
    return !!shown;
  };

  return (
    <>
      <div class="scout rider" hidden={!!watching}>
        <div class="backdrop" />
        <RiderView me={me} zp={data.zp} a={a} b={b} pB={pB} range={range} onRange={setRange} cmpId={cmpId} onCmp={setCmpId} onWatch={(id) => void watch(id)} onWatchAny={watchAny} />
      </div>
      {watching && (
        <Replay
          key={`${watching.race.eventId}:${watching.seq}`}
          race={watching.race}
          analysis={watching.analysis}
          onFile={ui.openFile}
          start={watching.start}
          source={watching.source}
          zp={watching.zp}
          onBack={() => setWatching(null)}
          backTo="Rider"
        />
      )}
    </>
  );
}

function RiderView({ me, zp, a, b, pB, range, onRange, cmpId, onCmp, onWatch, onWatchAny }: {
  me: RiderProfile;
  zp: ZpRider | null;
  a: Scouted | null;
  b: Scouted | null;
  pB: RiderProfile | null;
  range: number | null;
  onRange(r: number | null): void;
  cmpId: number | null;
  onCmp(id: number | null): void;
  onWatch(eventId: number): void;
  onWatchAny(eventId: number, ladder: boolean): Promise<boolean>;
}) {
  const [cmpOpen, setCmpOpen] = useState(cmpId !== null);
  const [cache, setCache] = useState<{ riders: number; races: number } | null>(null);
  useEffect(() => {
    void cachePaths().then((ps) => setCache({ riders: ps.filter((p) => p.startsWith('/profile/')).length, races: ps.filter((p) => p.startsWith('/flybyfitfiles/')).length }));
  }, [a?.done]);

  const now = Date.now(), nowIso = new Date(now).toISOString();
  const since = sinceDays(range, now);
  const digA = a?.digests ?? [], digB = b?.digests ?? [];
  const sA = useMemo(() => aggregate(me.id, digA), [digA]);
  const sB = useMemo(() => (pB ? aggregate(pB.id, digB) : null), [digB, pB]);
  const field = useMemo(() => fieldScouts(digA, [me.id, ...(pB ? [pB.id] : [])]), [digA, pB]);
  const gender = genderOf(sA), genderB = sB ? genderOf(sB) : 'male';
  // Power from their ladder races, and from every race ZwiftPower has of theirs: the best of either.
  const zpSince = since ? Date.parse(since) : 0;
  const bestsA = zp ? maxBests(bestsSince(me, since), zpBests(zp.races, zpSince)) : bestsSince(me, since);
  const bestsB = pB ? bestsSince(pB, since) : null;
  const zpRaces = zp ? zp.races.filter((r) => Date.parse(r.date) >= zpSince) : [];
  const type = phenotype(bestsSince(me, sinceDays(90, now)), gender) ?? phenotype(bestsSince(me, ''), gender);
  const name = nameOf(me, me.id), nameB = pB ? nameOf(pB, pB.id) : '';
  const races = racesSince(me, since), racesB = pB ? racesSince(pB, since) : [];
  const n = sA.races.length;
  const scoutSpan = n ? `${fmt.date(sA.races[n - 1].date)} – ${fmt.date(sA.races[0].date)}` : '';
  const fieldN = field.length;

  // ── Header numbers
  const kpi = (p: RiderProfile | null, rs: typeof races) => {
    if (!p) return null;
    const rated = ratings(p);
    const velo = valueAt(rated, nowIso), veloFrom = range === null ? rated[0]?.value ?? null : valueAt(rated, new Date(now - range * DAY).toISOString());
    const ftp = valueAt(p.ftp, nowIso) ?? valueAt(p.zftp, nowIso), kg = valueAt(p.weightKg, nowIso), est = valueAt(p.zftp, nowIso);
    const placed = rs.filter((r) => r.position !== null);
    return {
      velo, dVelo: velo !== null && veloFrom !== null ? velo - veloFrom : null, ftp, kg, est,
      races: rs.length,
      place: placed.length ? placed.reduce((s, r) => s + r.position!, 0) / placed.length : null,
      wins: rs.filter((r) => r.position === 1).length, pods: rs.filter((r) => r.position !== null && r.position <= 3).length,
    };
  };
  const ka = kpi(me, races)!, kb = kpi(pB, racesB);
  const rangeWord = range === null ? 'all time' : range === 365 ? 'last year' : `last ${range} days`;
  const arrow = (v: number, dp: number, unit = '') => `${v > 0 ? '▲ ' : v < 0 ? '▼ ' : ''}${Math.abs(v).toFixed(dp)}${unit}`;
  const kpis: { label: string; a: string; d: string; dColor?: string; b: string }[] = [
    { label: 'vELO', a: ka.velo !== null ? `${Math.round(ka.velo)}` : '—', d: ka.dVelo !== null ? `${arrow(ka.dVelo, 0)} · ${rangeWord}` : 'no rating', dColor: ka.dVelo === null ? undefined : ka.dVelo >= 0 ? '#4ADE80' : '#FF6B81', b: kb?.velo != null ? `${Math.round(kb.velo)}` : '—' },
    { label: 'FTP', a: ka.ftp && ka.kg ? `${(ka.ftp / ka.kg).toFixed(2)} W/kg` : ka.ftp ? `${Math.round(ka.ftp)} W` : '—', d: [ka.ftp && `${Math.round(ka.ftp)} W`, ka.est && `est. ${Math.round(ka.est)} W`].filter(Boolean).join(' · ') || 'Zwift profile', b: kb?.ftp && kb.kg ? `${(kb.ftp / kb.kg).toFixed(2)} W/kg` : '—' },
    { label: 'Weight', a: ka.kg ? `${ka.kg.toFixed(1)} kg` : '—', d: 'Zwift profile', b: kb?.kg ? `${kb.kg.toFixed(1)} kg` : '—' },
    { label: 'Races', a: `${ka.races}`, d: rangeWord, b: kb ? `${kb.races}` : '—' },
    { label: 'Avg place', a: ka.place !== null ? `P${ka.place.toFixed(1)}` : '—', d: 'lower is better', b: kb?.place != null ? `P${kb.place.toFixed(1)}` : '—' },
    { label: 'Wins · podiums', a: `${ka.wins} · ${ka.pods}`, d: rangeWord, b: kb ? `${kb.wins} · ${kb.pods}` : '—' },
  ];
  const team = me.races[0]?.team ?? null;
  const line = [me.category && `Cat ${me.category}`, me.country?.toUpperCase(), team, ka.kg && `${ka.kg.toFixed(1)} kg`, me.heightCm && `${Math.round(me.heightCm)} cm`].filter(Boolean).join(' · ');

  const ins = insights(sA, field).slice(0, 4);
  const plan = racePlan(sA, field);
  const loading = !a?.done;
  const digestOf = new Map(sA.races.map((d) => [d.eventId, d]));

  return (
    <main class="rp" aria-busy={loading}>
      <nav class="panel rp-nav" aria-label="Rider profile">
        <Logo />
        <span class="lbl" style={{ color: '#fff' }}>Rider profile</span>
        <span style={{ flex: '1 1 20px' }} />
        {cache && (
          <span class="mono rp-cache" title="Ladder pages kept in this browser: profiles and race replays. The page reads them first and only fetches what's missing.">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4ADE80" stroke-width="2" stroke-linecap="round" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" /></svg>
            {cache.riders} riders · {cache.races} races in this browser's cache
          </span>
        )}
      </nav>

      <header class="panel rp-head">
        <div class="rp-who">
          <div class="rp-nameline">
            <h1 class="rp-name">{name}</h1>
            {type && (
              <span class="rp-type" title={`Strongest at ${type.best.label}, ${Math.round(type.best.abovePct)} % above their average (power bests from the last 90 days of ladder races)`}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM10 2.5h4M12 2.5v3" stroke="#E6EEF8" /><path d="M12 9.5v4l2.5 1.8" stroke={A} /></svg>
                {type.type}
              </span>
            )}
          </div>
          <div class="rp-line">{line}</div>
          <div class="rp-btns">
            <a class="btn" href={`https://www.zwiftracing.app/riders/${me.id}`} target="_blank" rel="noopener" aria-label={`${name} on ZwiftRacing`}>ZwiftRacing</a>
            <a class="btn" href={`https://zwiftpower.com/profile.php?z=${me.id}`} target="_blank" rel="noopener" aria-label={`${name} on ZwiftPower`}>ZwiftPower</a>
            <a class="btn" href={`${LADDER}/profile/${me.id}`} target="_blank" rel="noopener" aria-label={`${name} on the ladder site`}>Ladder</a>
            <button class="btn" onClick={() => { if (cmpOpen || cmpId) { setCmpOpen(false); onCmp(null); } else setCmpOpen(true); }} aria-expanded={cmpOpen || !!cmpId} style={cmpId ? { borderColor: B } : undefined}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={B} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M17 4v16M3 8l4-4 4 4M13 16l4 4 4-4" /></svg>
              Compare
            </button>
          </div>
        </div>
        <div class="rp-kpis">
          {kpis.map((k) => (
            <div key={k.label} class="rp-kpi">
              <span class="lbl" style={{ fontSize: '10px' }}>{k.label}</span>
              <span class="rp-kv">{k.a}</span>
              <span class="rp-kd" style={k.dColor ? { color: k.dColor } : undefined}>{k.d}</span>
              {pB && <span class="rp-kb" title={nameB}>{k.b}</span>}
            </div>
          ))}
        </div>
      </header>

      {(cmpOpen || cmpId) && <ComparePanel me={me} cmpId={cmpId} cmpName={nameB || (cmpId ? String(cmpId) : '')} loading={!!b && !b.done} onCmp={(id) => { onCmp(id); if (!id) setCmpOpen(false); }} />}

      <section class="panel rp-box" aria-label="Scouting report">
        <div class="rp-sh" style={{ marginBottom: '14px' }}>
          <Ico d={ICON.Scout} />
          <span class="lbl" style={{ color: '#fff', fontSize: '13px' }}>Scouting report</span>
          <span class="rp-sub">
            {n ? `from ${n} scouted ${n === 1 ? 'race' : 'races'}, ${scoutSpan} · against the field in those races (${fieldN} riders)` : loading ? 'reading their last races…' : 'no replays of their races could be read'}
            {n > 0 && n < SMALL_SAMPLE && <b style={{ color: '#F2B630' }}> · few races: read it as a hint</b>}
          </span>
        </div>
        {ins.length > 0 ? (
          <div class="rp-ins-grid">
            {ins.map((x) => (
              <div key={x.key} class="rp-ins">
                <div class="rp-ins-t"><Ico d={INSIGHT_ICON[x.key]} bare />{x.title}</div>
                <div class="mono rp-ins-stat">{x.stat}</div>
                <div class="rp-ins-x">{x.text}</div>
              </div>
            ))}
          </div>
        ) : <p class="rp-hint">{loading ? 'Reading their last races…' : (a?.error ?? 'Nothing to report yet.')}</p>}
        {plan.length > 0 && (
          <div class="rp-plan">
            <span class="lbl" style={{ color: '#fff' }}>How to race them</span>
            <ol>{plan.map((p) => <li key={p}>{p}</li>)}</ol>
          </div>
        )}
      </section>

      <div class="rp-grid rp-g600">
        {(['Attacks', 'Counters', 'Sprint', 'Energy'] as const).map((g) => (
          <TacticBox key={g} title={g} metrics={METRICS.filter((m) => m.group === g)} a={sA} b={sB} field={field} nameB={nameB} />
        ))}
      </div>

      <div class="rp-grid rp-g560">
        <AttackWhen s={sA} />
        <AttackWhere s={sA} />
      </div>

      <div class="rp-range">
        <span class="lbl" style={{ color: '#fff', fontSize: '13px' }}>Form &amp; progression</span>
        <div class="seg" role="group" aria-label="Time range">
          {RANGES.map(([d, l]) => <button key={l} class={range === d ? 'on' : ''} aria-pressed={range === d} onClick={() => onRange(d)}>{l}</button>)}
        </div>
        <div class="rp-leg">
          <span><i style={{ background: A }} />{name}</span>
          {pB && <span><i style={{ background: B }} />{nameB}</span>}
        </div>
      </div>

      <div class="rp-grid rp-g560">
        <TimeChart title="vELO" sub="rating after each race · ◆ = race" range={range} now={now}
          series={[{ color: A, pts: ratings(me), races: races.map((r) => r.date) }, ...(pB ? [{ color: B, pts: ratings(pB), races: racesB.map((r) => r.date) }] : [])]}
          f={(v) => `${Math.round(v)}`} what="vELO" />
        <TimeChart title="FTP" sub="W/kg · the ladder site's estimate from race efforts" range={range} now={now}
          series={[{ color: A, pts: ftpWkgSeries(me) }, ...(pB ? [{ color: B, pts: ftpWkgSeries(pB) }] : [])]}
          f={(v) => v.toFixed(2)} what="FTP in W/kg" />
        <PowerRadar a={bestsA} b={bestsB} gender={gender} from={zp ? 'their ladder and ZwiftPower races in the range' : undefined} />
        <PowerCurve a={bestsA} all={zp ? maxBests(bestsSince(me, ''), zpBests(zp.races)) : bestsSince(me, '')} b={bestsB} from={zp ? 'their ladder and ZwiftPower races in the range · dashed = all of them' : undefined} />
        <RiderTypes a={typeScores(bestsA, gender)} b={bestsB ? typeScores(bestsB, genderB) : null} gender={gender} />
      </div>

      <RacesTable me={me} races={races} digestOf={digestOf} rangeWord={rangeWord} onWatch={onWatch} />

      {zp && (
        <>
          <ZpStrip zp={zp} />
          <ZpRaces races={zpRaces} rangeWord={rangeWord} ladder={new Set(me.races.flatMap((r) => (r.eventId ? [r.eventId] : [])))} onWatch={onWatchAny} />
          <ZpRivals zp={zp} />
        </>
      )}

      <p class="rp-foot">
        The field is the other riders in the same replays, so averages are the riders they actually race. Scouting reads their last {SCOUT_RACES} ladder races with a replay; profiles and replays come from this browser's cache first, the rest through the replay or scouting tab this page was opened from.
        {a?.error && <><br /><span style={{ color: '#F2B630' }}>{a.error}</span></>}
      </p>
    </main>
  );
}

/** The better of two sets of bests at each duration. */
function maxBests(a: Bests, b: Bests): Bests {
  const m = (x: Record<number, number>, y: Record<number, number>) => {
    const out = { ...x };
    for (const [k, v] of Object.entries(y)) if (v > (out[+k] ?? 0)) out[+k] = v;
    return out;
  };
  return { wkg: m(a.wkg, b.wkg), w: m(a.w, b.w) };
}

function genderOf(s: RiderScout): Gender {
  return s.races.find((r) => r.gender)?.gender === 'FEMALE' ? 'female' : 'male';
}

/* ── Compare ── */

function ComparePanel({ me, cmpId, cmpName, loading, onCmp }: { me: RiderProfile; cmpId: number | null; cmpName: string; loading: boolean; onCmp(id: number | null): void }) {
  const [q, setQ] = useState('');
  const [miss, setMiss] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const known = useMemo(() => knownRiders().filter((r) => r.id !== me.id), [cmpId, cmpName]);
  // The user, when a replay has said who that is, and it isn't them on this page.
  const self = useMemo(() => { const m = myself(); return m && m.id !== me.id ? m : null; }, [me.id]);
  // Chips: the riders looked at last, then the ones met last; the one compared with always among them.
  const chips = useMemo(() => {
    const byView = [...known].filter((r) => r.id !== self?.id).sort((x, y) => (y.viewed ?? 0) - (x.viewed ?? 0) || y.seen - x.seen).slice(0, 6);
    const cur = cmpId && cmpId !== self?.id && !byView.some((r) => r.id === cmpId) ? known.find((r) => r.id === cmpId) : null;
    return cur ? [cur, ...byView.slice(0, 5)] : byView;
  }, [known, self]);
  // The dropdown: riders whose name or id holds what's typed (the last met first), or anyone by a new Zwift id.
  const v = q.trim(), lv = v.toLowerCase();
  const matches = (v ? known.filter((r) => stripTags(r.name).toLowerCase().includes(lv) || String(r.id).startsWith(v)) : [...known].sort((x, y) => (y.viewed ?? 0) - (x.viewed ?? 0) || y.seen - x.seen)).slice(0, 8);
  const options: { id: number; name: string; note: string }[] = [
    ...matches.map((r) => ({ id: r.id, name: stripTags(r.name), note: r.id === self?.id ? 'you' : r.viewed ? `viewed ${ago(r.viewed)}` : `met ${ago(r.seen)}` })),
    ...(/^\d{3,}$/.test(v) && !matches.some((r) => String(r.id) === v) && Number(v) !== me.id ? [{ id: Number(v), name: `Zwift ID ${v}`, note: 'fetch their profile' }] : []),
  ];
  const choose = (id: number) => {
    setQ('');
    setMiss('');
    setOpen(false);
    onCmp(id === me.id ? null : id);
  };
  const submit = () => {
    const o = options[active];
    if (open && o) { choose(o.id); return; }
    if (!v) return;
    const exact = known.find((r) => stripTags(r.name).toLowerCase() === lv);
    if (exact) choose(exact.id);
    else setMiss(v);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((k) => Math.min(options.length - 1, open ? k + 1 : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((k) => Math.max(0, k - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
  };
  const showList = open && options.length > 0;
  return (
    <section class="panel rp-box rp-cmp" aria-label="Compare with another rider">
      <span class="lbl" style={{ color: '#fff' }}>Compare with</span>
      <div class="rp-search" onFocusOut={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setOpen(false); }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9AABC2" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></svg>
        <label for="rp-cmp" class="sr-only">Search any rider by name or Zwift ID</label>
        <input id="rp-cmp" class="rp-inp" type="text" autocomplete="off" spellcheck={false} placeholder="Any rider: name or Zwift ID" value={q}
          role="combobox" aria-expanded={showList} aria-controls="rp-cmp-list" aria-autocomplete="list"
          aria-activedescendant={showList && options[active] ? `rp-opt-${options[active].id}` : undefined}
          onInput={(e) => { setQ((e.currentTarget as HTMLInputElement).value); setOpen(true); setActive(0); setMiss(''); }}
          onFocus={() => { setOpen(true); setActive(0); }}
          onClick={() => setOpen(true)}
          onKeyDown={onKey} />
        <svg class="rp-caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={showList ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} /></svg>
        {showList && (
          <ul id="rp-cmp-list" class="rp-list" role="listbox" aria-label="Riders">
            {!v && <li class="rp-list-h" role="presentation">Riders this browser has met</li>}
            {options.map((o, k) => (
              <li key={o.id} id={`rp-opt-${o.id}`} role="option" aria-selected={k === active} class={'rp-opt' + (k === active ? ' on' : '') + (o.id === cmpId ? ' cur' : '')}
                onPointerDown={(e) => e.preventDefault()} onPointerEnter={() => setActive(k)} onClick={() => choose(o.id)}>
                <span class="rp-opt-dot" style={{ background: o.id === cmpId ? B : '#4A6A8E' }} />
                <span class="rp-opt-n">{o.name}</span>
                <span class="rp-opt-x mono">{o.note}</span>
                <span class="rp-opt-id mono">{o.id}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {self && (
        <button class={'rp-chip rp-me' + (cmpId === self.id ? ' on' : '')} aria-pressed={cmpId === self.id} onClick={() => onCmp(cmpId === self.id ? null : self.id)} title={`Compare with yourself: ${stripTags(self.name)}`}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4.5 21c1-4 4-6 7.5-6s6.5 2 7.5 6" /></svg>
          Me
        </button>
      )}
      <div class="rp-chips" role="group" aria-label="Riders looked at recently">
        {chips.map((r) => {
          const on = r.id === cmpId;
          return (
            <button key={r.id} class={'rp-chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => onCmp(on ? null : r.id)} title={`Zwift ID ${r.id}`}>
              <span style={{ background: on ? B : '#4A6A8E' }} />{stripTags(r.name)}
            </button>
          );
        })}
      </div>
      {cmpId && (
        <button class="btn" onClick={() => onCmp(null)} aria-label={`Stop comparing with ${cmpName}`}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          Clear
        </button>
      )}
      {loading && <span class="rp-sub" role="status">Loading {cmpName}…</span>}
      {miss && <span class="rp-miss" role="status">“{miss}” isn't among the riders this browser has met. Enter their Zwift ID to fetch their profile.</span>}
    </section>
  );
}

/** "today", "3 d ago", "5 wk ago". */
function ago(ms: number): string {
  const d = Math.floor((Date.now() - ms) / DAY);
  return d <= 0 ? 'today' : d < 14 ? `${d} d ago` : d < 120 ? `${Math.round(d / 7)} wk ago` : `${Math.round(d / 30)} mo ago`;
}

/* ── Tactics ── */

function TacticBox({ title, metrics, a, b, field, nameB }: { title: keyof typeof ICON; metrics: Metric[]; a: RiderScout; b: RiderScout | null; field: RiderScout[]; nameB: string }) {
  const rows = metrics.map((m) => {
    const v = m.get(a), avg = fieldAverage(field, m.get), vb = b ? m.get(b) : null;
    const vals = [v, avg, vb].filter((x): x is number => x !== null && Number.isFinite(x));
    const mx = Math.max(1e-9, ...vals.map(Math.abs)) * 1.25;
    const centred = vals.some((x) => x < 0);
    const pos = (x: number) => Math.max(0, Math.min(100, centred ? ((x + mx) / (2 * mx)) * 100 : (x / mx) * 100));
    const d = v !== null && avg !== null ? v - avg : null;
    const good = d === null || m.better === 0 || Math.abs(d) < 1e-9 ? null : m.better === 1 ? d > 0 : d < 0;
    const small = m.stat ? m.stat(a).n < SMALL_SAMPLE && v !== null : false;
    return {
      m, v, vb, avg,
      delta: d === null ? '' : Math.abs(d) < 1e-9 ? 'at avg' : `${d > 0 ? '+' : '−'}${m.f(Math.abs(d)).replace(' %', '')}${m.dUnit} vs avg`,
      dColor: good === null ? '#B9C6D8' : good ? '#4ADE80' : '#FF6B81',
      w: v === null ? 0 : pos(v), avgL: avg === null ? null : pos(avg), bL: vb === null ? null : pos(vb), small,
    };
  });
  return (
    <section class="panel rp-box" aria-label={title}>
      <div class="rp-sh">
        <Ico d={ICON[title]} />
        <span class="lbl" style={{ color: '#fff' }}>{title}</span>
        <span class="rp-sub" style={{ marginLeft: 'auto', fontSize: '12px' }}><span class="rp-avgkey" />field average{b && <> · <span class="rp-cmpkey" />{nameB}</>}</span>
      </div>
      {rows.map((r) => (
        <div key={r.m.key} class="rp-trw" title={r.small ? 'Few events behind this number: read it as a hint' : undefined}>
          <span class="rp-mname">{r.m.name}<span class="rp-munit">{r.m.better === -1 ? `${r.m.unit} · lower better` : r.m.unit}</span></span>
          <span class="rp-tv">{r.v === null ? '—' : r.m.f(r.v)}{r.small && <sup class="rp-few">!</sup>}</span>
          <div class="rp-track" aria-hidden="true">
            <span class="rp-fill" style={{ width: `${r.w}%` }} />
            {r.avgL !== null && <span class="rp-avg" style={{ left: `${r.avgL}%` }} />}
            {r.bL !== null && <span class="rp-cmpdot" style={{ left: `${r.bL}%` }} />}
          </div>
          <span class="rp-delta" style={{ color: r.dColor }}>{r.delta}{b && <span class="rp-bval">{r.vb === null ? '—' : r.m.f(r.vb)}</span>}</span>
        </div>
      ))}
    </section>
  );
}

function AttackWhen({ s }: { s: RiderScout }) {
  const bins = attackBins(s), total = bins.reduce((x, y) => x + y, 0), mx = Math.max(1, ...bins);
  const late = lateShare(s);
  return (
    <section class="panel rp-box" aria-label="When they attack">
      <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>When they attack</span><span class="rp-sub">share of attacks by race distance · {total} {total === 1 ? 'attack' : 'attacks'}</span></div>
      {total ? (
        <>
          <div class="rp-chart rp-bars">
            {[0.5, 1].map((f) => <span key={f} class="rp-gl" style={{ top: `${(1 - f) * 100}%` }}><span class="rp-yl">{Math.round(((mx * f) / total) * 100)}%</span></span>)}
            <div class="rp-binrow" role="img" aria-label={`Attacks by race distance in ten steps: ${bins.map((x) => `${Math.round((x / total) * 100)}%`).join(', ')}`}>
              {bins.map((x, k) => (
                <div key={k} class="rp-bin" style={{ height: `${(x / mx) * 100}%`, background: k >= 7 ? A : 'rgba(252,103,25,.45)' }}>
                  {x > 0 && <span class="mono">{Math.round((x / total) * 100)}%</span>}
                </div>
              ))}
            </div>
            <span class="rp-xl" style={{ left: 0, transform: 'none' }}>start</span>
            <span class="rp-xl" style={{ left: '50%' }}>halfway</span>
            <span class="rp-xl" style={{ left: '100%', transform: 'translateX(-100%)' }}>finish</span>
          </div>
          <div class="rp-note">{Math.round(late ?? 0)} % of attacks come in the last 30 % of the race (highlighted).</div>
        </>
      ) : <p class="rp-hint">No attacks in the scouted races.</p>}
    </section>
  );
}

function AttackWhere({ s }: { s: RiderScout }) {
  const t = terrainSplit(s);
  const terrain: [string, number, string][] = t ? [['Flat or down', t.flat, '#4A6A8E'], ['Rolling', t.rolling, '#9AABC2'], ['Climb', t.climb, '#FF4D6D']] : [];
  const lead = s.style.leadingPct.value, shel = s.style.shelteredPct.value, solo = s.style.soloPct.value;
  const riding: [string, number, string][] = lead === null || shel === null || solo === null ? [] : [
    ['Leading', lead, RIDING_COLOR.leading], ['On a wheel', shel, RIDING_COLOR.sheltered], ['Solo', solo, RIDING_COLOR.solo], ['In the wind', Math.max(0, 100 - lead - shel - solo), RIDING_COLOR.wind],
  ];
  const bar = (parts: [string, number, string][], label: string) => (
    <>
      <div class="rp-stack" role="img" aria-label={`${label}: ${parts.map(([l, p]) => `${l} ${Math.round(p)} %`).join(', ')}`}>
        {parts.map(([l, p, c]) => <i key={l} style={{ width: `${p}%`, background: c }} />)}
      </div>
      <div class="rp-leg" style={{ marginTop: '8px' }}>
        {parts.map(([l, p, c]) => <span key={l}><i style={{ background: c, height: '8px', width: '8px' }} />{l} <b class="mono">{Math.round(p)} %</b></span>)}
      </div>
    </>
  );
  return (
    <section class="panel rp-box" aria-label="Where they attack and how they ride">
      <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>Where they attack</span><span class="rp-sub">gradient at the start of each attack</span></div>
      {terrain.length ? bar(terrain, 'Attacks start') : <p class="rp-hint">No attacks in the scouted races.</p>}
      <div class="rp-sh" style={{ marginTop: '20px' }}><span class="lbl" style={{ color: '#fff' }}>How they ride</span><span class="rp-sub">share of race time</span></div>
      {riding.length ? bar(riding, 'Riding') : <p class="rp-hint">No scouted races yet.</p>}
      {s.dropped.pct.value !== null && <div class="rp-leg" style={{ marginTop: '6px' }}><span>dropped from the front group in <b class="mono">{Math.round(s.dropped.pct.value)} %</b> of races</span></div>}
    </section>
  );
}

/* ── Form charts ── */

const CW = 1000, CH = 200;

/** Values of a dated series across [from, to]: the value at `from` (if it started before), every point inside, held to `to`. */
function inRange(pts: Dated[], from: number, to: number): [number, number][] {
  const sorted = [...pts].sort((x, y) => Date.parse(x.date) - Date.parse(y.date));
  const out: [number, number][] = [];
  const before = sorted.filter((p) => Date.parse(p.date) <= from).pop();
  if (before) out.push([from, before.value]);
  for (const p of sorted) { const t = Date.parse(p.date); if (t > from && t <= to) out.push([t, p.value]); }
  if (out.length) out.push([to, out[out.length - 1][1]]);
  return out;
}

function TimeChart({ title, sub, series, range, now, f, what }: {
  title: string;
  sub: string;
  series: { color: string; pts: Dated[]; races?: string[] }[];
  range: number | null;
  now: number;
  f(v: number): string;
  what: string;
}) {
  const first = Math.min(...series.flatMap((s) => s.pts.map((p) => Date.parse(p.date))));
  const from = range === null ? (Number.isFinite(first) ? first : now - 365 * DAY) : now - range * DAY, to = now;
  const lines = series.map((s) => ({ ...s, xy: inRange(s.pts, from, to) }));
  const vals = lines.flatMap((l) => l.xy.map((p) => p[1]));
  if (!vals.length) {
    return (
      <section class="panel rp-box" aria-label={`${title} progression`}>
        <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>{title}</span><span class="rp-sub">{sub}</span></div>
        <p class="rp-hint">No {what} history in this range.</p>
      </section>
    );
  }
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.15 || Math.max(1e-3, Math.abs(hi) * 0.02);
  lo -= pad; hi += pad;
  const X = (t: number) => ((t - from) / Math.max(1, to - from)) * CW;
  const Y = (v: number) => CH - ((v - lo) / (hi - lo)) * CH;
  // Step-wise: a rating holds until the next one.
  const path = (xy: [number, number][]) => xy.map(([t, v], k) => `${k ? `L${X(t).toFixed(1)} ${Y(xy[k - 1][1]).toFixed(1)} L` : 'M'}${X(t).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
  const grid = niceTicks(lo, hi);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => {
    const d = new Date(from + k * (to - from));
    return { left: k * 100, label: k === 1 ? 'today' : (to - from) > 200 * DAY ? d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) };
  });
  const dots = lines.flatMap((l) => (l.races ?? []).flatMap((date) => {
    const t = Date.parse(date) + 1.5 * DAY;
    const v = valueAt(l.pts, new Date(t).toISOString());
    return t - 1.5 * DAY >= from && v !== null ? [{ x: (X(Math.min(t, to)) / CW) * 100, y: (Y(v) / CH) * 100, color: l.color, date }] : [];
  }));
  const a = lines[0].xy;
  return (
    <section class="panel rp-box" aria-label={`${title} progression`}>
      <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>{title}</span><span class="rp-sub">{sub}</span></div>
      <div class="rp-chart">
        <svg viewBox={`0 0 ${CW} ${CH}`} preserveAspectRatio="none" class="rp-svg" role="img"
          aria-label={`${what} over the ${range === null ? 'whole history' : `last ${range} days`}${a.length ? `: from ${f(a[0][1])} to ${f(a[a.length - 1][1])}` : ''}`}>
          {grid.map((g) => <line key={g} x1="0" y1={Y(g)} x2={CW} y2={Y(g)} stroke="#FFFFFF" stroke-opacity="0.07" vector-effect="non-scaling-stroke" />)}
          {a.length > 0 && <path d={`${path(a)} L${CW} ${CH} L${X(a[0][0]).toFixed(1)} ${CH} Z`} fill={A} fill-opacity="0.12" />}
          {lines.map((l) => l.xy.length > 0 && <path key={l.color} d={path(l.xy)} fill="none" stroke={l.color} stroke-width="2.5" vector-effect="non-scaling-stroke" />)}
        </svg>
        {dots.map((d) => <span key={`${d.color}${d.date}`} class="rp-dot" style={{ left: `${d.x}%`, top: `${d.y}%`, background: d.color }} title={fmt.date(d.date)} />)}
        {grid.map((g) => <span key={g} class="rp-yl" style={{ top: `${(Y(g) / CH) * 100}%` }}>{f(g)}</span>)}
        {ticks.map((x) => <span key={x.left} class="rp-xl" style={{ left: `${x.left}%`, transform: x.left === 0 ? 'none' : x.left === 100 ? 'translateX(-100%)' : undefined }}>{x.label}</span>)}
      </div>
    </section>
  );
}

/** Round values for gridlines: three to five of them inside [lo, hi], at 1, 2, 2.5 or 5 × a power of ten. */
function niceTicks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v < hi; v += step) if (v > lo) out.push(+v.toFixed(6));
  return out;
}

export function PowerRadar({ a, b, gender, from = 'their ladder races in the range' }: { a: Bests; b: Bests | null; gender: Gender; from?: string }) {
  const cx = 210, cy = 152, R = 96, n = AXES.length;
  const med = AXES.map(({ secs }) => reference(gender, 'wkg', secs).find(([p]) => p === 50)![1]);
  const va = AXES.map(({ secs }) => a.wkg[secs] ?? null), vb = b ? AXES.map(({ secs }) => b.wkg[secs] ?? null) : null;
  const outer = AXES.map((_, k) => Math.max(med[k] * 1.25, (va[k] ?? 0) * 1.05, (vb?.[k] ?? 0) * 1.05));
  const pt = (k: number, f: number): [number, number] => { const ang = -Math.PI / 2 + (k * 2 * Math.PI) / n; return [cx + Math.cos(ang) * R * f, cy + Math.sin(ang) * R * f]; };
  const poly = (vals: (number | null)[]) => vals.map((v, k) => pt(k, Math.min(1.05, (v ?? 0) / outer[k])).map((x) => x.toFixed(1)).join(',')).join(' ');
  const f = (v: number | null) => (v === null ? '—' : v < 4 ? v.toFixed(2) : v.toFixed(1));
  const has = va.some((v) => v !== null);
  const strong = AXES.filter((_, k) => va[k] !== null && va[k]! >= med[k] * 1.03).map((x) => x.label);
  const weak = AXES.filter((_, k) => va[k] !== null && va[k]! <= med[k] * 0.97).map((x) => x.label);
  return (
    <section class="panel rp-box" aria-label="Power profile">
      <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>Power profile</span><span class="rp-sub">best W/kg in {from} · dashed = median cyclist ({gender === 'female' ? 'women' : 'men'})</span></div>
      {has ? (
        <>
          <svg width="100%" viewBox="0 0 420 300" class="rp-radar" role="img" aria-label={`Power profile in W/kg: ${AXES.map((x, k) => `${x.label} ${f(va[k])} (median ${f(med[k])})`).join(', ')}`}>
            {[0.25, 0.5, 0.75, 1].map((r) => <polygon key={r} points={AXES.map((_, k) => pt(k, r).map((x) => x.toFixed(1)).join(',')).join(' ')} fill="none" stroke="#1E3550" stroke-width="1" />)}
            {AXES.map((x, k) => {
              const e = pt(k, 1), l = pt(k, 1.3);
              return (
                <g key={x.secs}>
                  <line x1={cx} y1={cy} x2={e[0]} y2={e[1]} stroke="#1E3550" stroke-width="1" />
                  <text x={l[0]} y={l[1] - 4} text-anchor="middle" font-family="Chakra Petch, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">{x.label}</text>
                  <text x={l[0]} y={l[1] + 12} text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700">
                    <tspan fill={A_LIGHT}>{f(va[k])}</tspan>{vb && <><tspan fill="#5F7290"> · </tspan><tspan fill={B_LIGHT}>{f(vb[k])}</tspan></>}
                  </text>
                </g>
              );
            })}
            <polygon points={poly(med)} fill="none" stroke="#E6EEF8" stroke-opacity="0.7" stroke-width="1.5" stroke-dasharray="4 4" />
            <polygon points={poly(va)} fill={A} fill-opacity="0.22" stroke={A} stroke-width="2" />
            {vb && <polygon points={poly(vb)} fill={B} fill-opacity="0.12" stroke={B} stroke-width="2" />}
          </svg>
          <div class="rp-note" style={{ textAlign: 'center' }}>Above the median at {strong.length ? strong.join(', ') : 'no duration'}{weak.length ? ` · below at ${weak.join(', ')}` : ''}</div>
        </>
      ) : <p class="rp-hint">No power data from ladder races in this range.</p>}
    </section>
  );
}

export function PowerCurve({ a, all, b, from }: { a: Bests; all: Bests; b: Bests | null; from?: string }) {
  const secs = [...new Set([...Object.keys(all.wkg), ...Object.keys(b?.wkg ?? {})].map(Number))].filter((s) => s >= 5).sort((x, y) => x - y);
  if (secs.length < 2) {
    return (
      <section class="panel rp-box" aria-label="Power curve">
        <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>Power curve</span></div>
        <p class="rp-hint">No power data from ladder races.</p>
      </section>
    );
  }
  const s0 = secs[0], s1 = secs[secs.length - 1];
  const X = (s: number) => ((Math.log(s) - Math.log(s0)) / (Math.log(s1) - Math.log(s0))) * CW;
  const top = Math.max(...[all, a, ...(b ? [b] : [])].flatMap((x) => Object.values(x.wkg))) * 1.1;
  const Y = (v: number) => CH - (v / top) * CH;
  const line = (x: Bests) => secs.filter((s) => x.wkg[s]).map((s, k) => `${k ? 'L' : 'M'}${X(s).toFixed(1)} ${Y(x.wkg[s]).toFixed(1)}`).join(' ');
  const grid = [0.25, 0.5, 0.75].map((k) => top * k);
  const label = (s: number) => (s < 60 ? `${s}s` : `${Math.round(s / 60)}m`);
  // Labels far enough apart not to run into each other.
  const marks = secs.filter((s) => [5, 15, 60, 300, 1200, 3600].includes(s) || s === s1);
  if (marks.length > 1 && X(marks[marks.length - 1]) - X(marks[marks.length - 2]) <= 70) marks.splice(marks.length - 2, 1);
  const v = (s: number) => a.wkg[s]?.toFixed(1) ?? '—';
  return (
    <section class="panel rp-box" aria-label="Power curve">
      <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>Power curve</span><span class="rp-sub">{from ? `best W/kg per duration in ${from}` : 'best W/kg per duration in the range · dashed = all their ladder races'}</span></div>
      <div class="rp-chart">
        <svg viewBox={`0 0 ${CW} ${CH}`} preserveAspectRatio="none" class="rp-svg" role="img" aria-label={`Power curve: 5 s ${v(5)}, 1 min ${v(60)}, 5 min ${v(300)}, 20 min ${v(1200)} W/kg`}>
          {grid.map((g) => <line key={g} x1="0" y1={Y(g)} x2={CW} y2={Y(g)} stroke="#FFFFFF" stroke-opacity="0.07" vector-effect="non-scaling-stroke" />)}
          {all !== a && <path d={line(all)} fill="none" stroke={A} stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" />}
          <path d={line(a)} fill="none" stroke={A} stroke-width="2.5" vector-effect="non-scaling-stroke" />
          {b && <path d={line(b)} fill="none" stroke={B} stroke-width="2.5" vector-effect="non-scaling-stroke" />}
        </svg>
        {grid.map((g) => <span key={g} class="rp-yl" style={{ top: `${(Y(g) / CH) * 100}%` }}>{g.toFixed(1)}</span>)}
        {marks.map((s) => <span key={s} class="rp-xl" style={{ left: `${(X(s) / CW) * 100}%`, transform: s === s0 ? 'none' : s === s1 ? 'translateX(-100%)' : undefined }}>{label(s)}</span>)}
      </div>
    </section>
  );
}

export function RiderTypes({ a, b, gender }: { a: { type: string; score: number | null }[]; b: { type: string; score: number | null }[] | null; gender: Gender }) {
  return (
    <section class="panel rp-box" aria-label="Rider type">
      <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>Rider type</span><span class="rp-sub">percentile among cyclists ({gender === 'female' ? 'women' : 'men'}), 0–100, from the bests in the range</span></div>
      <div class="rp-types">
        {a.map((t, k) => (
          <div key={t.type} class="rp-typerow">
            <span>{t.type}</span>
            <div class="rp-typebars">
              <div class="rp-tbar"><i style={{ width: `${t.score ?? 0}%`, background: A }} /></div>
              {b && <div class="rp-tbar"><i style={{ width: `${b[k].score ?? 0}%`, background: B }} /></div>}
            </div>
            <span class="mono rp-typev">{t.score === null ? '—' : Math.round(t.score)}{b && <span style={{ color: B_LIGHT }}> {b[k].score === null ? '—' : Math.round(b[k].score!)}</span>}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ── Races ── */

const TAG_BG: Record<ReturnType<typeof raceTags>[number]['kind'], string> = { attack: MARK.attack, follow: MARK.follow, sprint: MARK.sprint, solo: '#FFB020', dropped: MARK.dropped };

function RacesTable({ me, races, digestOf, rangeWord, onWatch }: { me: RiderProfile; races: RiderProfile['races']; digestOf: Map<number, RaceDigest>; rangeWord: string; onWatch(eventId: number): void }) {
  const [all, setAll] = useState(false);
  const shown = all ? races : races.slice(0, RACE_ROWS);
  return (
    <section class="panel rp-box" aria-label="Recent races">
      <div class="rp-sh">
        <span class="lbl" style={{ color: '#fff' }}>Recent races</span>
        <span class="rp-sub">{races.length} in the {rangeWord}{races.length > shown.length ? ` · showing ${shown.length}` : ''} · tactics for the scouted ones</span>
        {races.length > RACE_ROWS && <button class="btn sm" style={{ marginLeft: 'auto' }} onClick={() => setAll(!all)}>{all ? 'Fewer' : 'Show all'}</button>}
      </div>
      {races.length ? (
        <div class="rp-tscroll">
          <div class="rp-table" role="table" aria-label="Races">
            <div class="rp-trow rp-thead" role="row">
              {['Date', 'Race', 'Route', 'Place', 'W/kg', 'vELO Δ', 'Tactics', ''].map((h, k) => <span key={k} role="columnheader" class={k >= 3 && k <= 5 ? 'tr' : ''}>{h}</span>)}
            </div>
            {shown.map((r) => {
              const d = r.eventId ? digestOf.get(r.eventId) : undefined;
              const dv = veloDelta(me, r.date);
              const ev = `${r.team} vs ${r.opponent}`;
              return (
                <div key={r.resultId} class="rp-trow" role="row">
                  <span class="mono dim" role="cell">{new Date(r.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' })}</span>
                  <span class="rp-ev" role="cell" title={ev}>{ev}{r.result && <span class="mono" style={{ color: r.result === 'W' ? '#5BD08A' : r.result === 'L' ? '#FF6B81' : undefined }}> {r.result} {r.teamScore}–{r.opponentScore}</span>}</span>
                  <span class="rp-rt" role="cell" title={`${r.route} · ${r.world}`}>{r.route}<span class="dim"> · {r.world}</span></span>
                  <span class="mono tr" role="cell" style={{ fontWeight: 700, color: r.position === 1 ? '#FFD34D' : r.position !== null && r.position <= 3 ? '#fff' : '#B9C6D8' }}>{r.position !== null ? (d ? `${r.position} / ${d.finishers}` : `P${r.position}`) : '—'}</span>
                  <span class="mono tr" role="cell" style={{ color: '#fff' }}>{r.avgWkg?.toFixed(1) ?? '—'}</span>
                  <span class="mono tr" role="cell" style={{ fontWeight: 700, color: dv === null ? '#8EA0BA' : dv >= 0 ? '#4ADE80' : '#FF6B81' }}>{dv === null ? '—' : `${dv >= 0 ? '+' : '−'}${Math.abs(Math.round(dv))}`}</span>
                  <span class="rp-tags" role="cell">{d ? raceTags(d).map((t) => <span key={t.text} class="rp-tag" style={{ background: TAG_BG[t.kind] }}>{t.text}</span>) : <span class="dim">—</span>}</span>
                  <span class="rp-links" role="cell">
                    {r.eventId && (
                      <button class="rp-rlink" onClick={() => onWatch(r.eventId!)} aria-label={`Open the replay of ${ev}`}>
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>
                        Replay
                      </button>
                    )}
                    {r.eventId && <a class="rp-rlink" href={`${LADDER}/resultForResult/${r.eventId}`} target="_blank" rel="noopener" aria-label={`Results of ${ev} on the ladder site`}>Results</a>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : <p class="rp-hint">No ladder races in this range.</p>}
    </section>
  );
}

/* ── Icons ── */

export const ICON = {
  Scout: ['M11 17a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM20 20l-4.5-4.5', 'M8.5 11h5M11 8.5v5'],
  Attacks: ['M13 3 5 13.5h6L10 21l8-10.5h-6z', 'M2 8h3M1.5 12h3M2 16h3'],
  Counters: ['M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z', 'M9 12l2.2 2.2L15.5 10'],
  Sprint: ['M5 21V4M5 4h12l-2.5 4L17 12H5', 'M9 4v4M13 8v4M9 8h4'],
  Energy: ['M3 8h15v8H3zM18 11h2.5v2H18', 'M11.5 9.5 9 12.5h3l-2 3'],
  Clock: ['M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M12 9v4l3 2'],
  Wheel: ['M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M12 4v16M4 12h16'],
} as const;

const INSIGHT_ICON: Record<string, readonly [string, string]> = {
  attacks: ICON.Attacks, timing: ICON.Clock, sprint: ICON.Sprint, counters: ICON.Counters, dropped: ICON.Energy, riding: ICON.Wheel, terrain: ICON.Attacks,
};

export function Ico({ d, bare = false }: { d: readonly [string, string]; bare?: boolean }) {
  const svg = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={d[0]} stroke="#E6EEF8" />
      <path d={d[1]} stroke={A} />
    </svg>
  );
  return bare ? svg : <span class="rp-ico" aria-hidden="true">{svg}</span>;
}

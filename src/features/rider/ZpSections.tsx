import { useState } from 'preact/hooks';
import type { ZpRace, ZpRider } from '../../kernel/zwiftpower/rider';
import { zpPath } from '../../kernel/zwiftpower/routes';
import { CATEGORY_COLOR } from '../../ui/kit/theme';
import { RiderPageLink } from '../scout/RiderCard';

// The rider page's ZwiftPower parts: what ZwiftPower ranks them as, every race it has of theirs
// (not only the ladder's), and the riders they meet most with their wins and losses against them.

const ROWS = 12;

/** ZwiftPower's view of the rider in one strip: category, racing score, ranking, zFTP, weight. */
export function ZpStrip({ zp }: { zp: ZpRider }) {
  const i = zp.info;
  const parts: [string, string, string?][] = [];
  if (i?.category) parts.push(['Category', i.category, i.categoryRaces ? `pace group · ${i.categoryRaces} races` : 'pace group']);
  if (i?.racingScore) parts.push(['Racing score', `${Math.round(i.racingScore)}`, 'Zwift']);
  if (i?.rank) parts.push(['ZP ranking', `${i.rank.toLocaleString('en-GB')}.`, i.rankPoints ? `${i.rankPoints.toFixed(1)} pts` : undefined]);
  if (i?.zftp) parts.push(['zFTP', `${Math.round(i.zftp)} W`, i.weightKg ? `${(i.zftp / i.weightKg).toFixed(2)} W/kg` : undefined]);
  parts.push(['Races', `${zp.races.length}`, 'on ZwiftPower']);
  return (
    <section class="panel rp-box" aria-label="On ZwiftPower">
      <div class="rp-sh">
        <span class="lbl" style={{ color: '#fff' }}>On ZwiftPower</span>
        <span class="rp-sub">{[i?.team, i?.country].filter(Boolean).join(' · ')}</span>
        <a class="rp-rlink" style={{ marginLeft: 'auto' }} href={`https://zwiftpower.com/profile.php?z=${zp.id}`} target="_blank" rel="noopener">Open on ZwiftPower</a>
      </div>
      <div class="rp-kpis" style={{ flex: 'none' }}>
        {parts.map(([l, v, d]) => (
          <div key={l} class="rp-kpi">
            <span class="lbl" style={{ fontSize: '10px' }}>{l}</span>
            <span class="rp-kv">{v}</span>
            {d && <span class="rp-kd">{d}</span>}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Every race ZwiftPower has of theirs in the range, newest first. */
export function ZpRaces({ races, rangeWord, ladder, onWatch }: {
  races: ZpRace[];
  rangeWord: string;
  ladder?: Set<number>;
  /** Opens the race's replay: the ladder's (first, for ladder races), else zwift.com's; false when neither is in reach. */
  onWatch(eventId: number, ladder: boolean): Promise<boolean>;
}) {
  const [all, setAll] = useState(false);
  // Races whose replay couldn't be had from here: their button becomes a link to the race on zwift.com.
  const [away, setAway] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<number | null>(null);
  const isLadder = (r: ZpRace) => ladder?.has(r.eventId) ?? /club ladder/i.test(r.title);
  const watch = async (r: ZpRace) => {
    setBusy(r.eventId);
    const ok = await onWatch(r.eventId, isLadder(r)).catch(() => false);
    setBusy(null);
    if (!ok) setAway((x) => new Set(x).add(r.eventId));
  };
  const shown = all ? races : races.slice(0, ROWS);
  const cols = '96px minmax(0,1.8fr) 40px 64px 56px 56px 56px 56px 56px 50px 190px';
  const wk = (r: ZpRace, s: number) => (r.wkg[s] ? r.wkg[s].toFixed(1) : '—');
  return (
    <section class="panel rp-box" aria-label="All races on ZwiftPower">
      <div class="rp-sh">
        <span class="lbl" style={{ color: '#fff' }}>All races</span>
        <span class="rp-sub">{races.length} on ZwiftPower in the {rangeWord}{races.length > shown.length ? ` · showing ${shown.length}` : ''}{ladder ? ' · ladder races marked' : ''}</span>
        {races.length > ROWS && <button class="btn sm" style={{ marginLeft: 'auto' }} onClick={() => setAll(!all)}>{all ? 'Fewer' : 'Show all'}</button>}
      </div>
      {races.length ? (
        <div class="rp-tscroll">
          <div class="rp-table" style={{ minWidth: '1100px' }} role="table" aria-label="Races on ZwiftPower">
            <div class="rp-trow rp-thead" role="row" style={{ gridTemplateColumns: cols }}>
              {['Date', 'Race', 'Cat', 'Place', 'Avg', 'NP', '1 m', '5 m', '20 m', 'HR', ''].map((h, k) => <span key={k} role="columnheader" class={k >= 3 && k <= 9 ? 'tr' : ''}>{h}</span>)}
            </div>
            {shown.map((r) => (
              <div key={r.eventId} class="rp-trow" role="row" style={{ gridTemplateColumns: cols }}>
                <span class="mono dim" role="cell">{new Date(r.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' })}</span>
                <span class="rp-ev" role="cell" title={r.title}>{isLadder(r) && <span class="rp-tag" style={{ background: '#FC6719' }}>LADDER</span>}{r.title}</span>
                <span class="mono" role="cell" style={{ fontWeight: 700, color: CATEGORY_COLOR[r.category] ?? '#B9C6D8' }}>{r.category || '—'}</span>
                <span class="mono tr" role="cell" style={{ fontWeight: 700, color: r.posInCat === 1 ? '#FFD34D' : r.posInCat > 0 && r.posInCat <= 3 ? '#fff' : '#B9C6D8' }}>{r.posInCat ? `${r.posInCat}.` : '—'}</span>
                <span class="mono tr" role="cell" style={{ color: '#fff' }} title={r.avgW ? `${Math.round(r.avgW)} W` : undefined}>{r.avgWkg?.toFixed(1) ?? '—'}</span>
                <span class="mono tr" role="cell">{r.np ? Math.round(r.np) : '—'}</span>
                <span class="mono tr" role="cell">{wk(r, 60)}</span>
                <span class="mono tr" role="cell">{wk(r, 300)}</span>
                <span class="mono tr" role="cell">{wk(r, 1200)}</span>
                <span class="mono tr" role="cell">{r.avgHr ? Math.round(r.avgHr) : '—'}</span>
                <span class="rp-links" role="cell">
                  {away.has(r.eventId) ? (
                    <a class="rp-rlink" href={`https://www.zwift.com/events/view/${r.eventId}`} target="_blank" rel="noopener" style={{ borderColor: '#FC6719' }}
                      title="Not in this browser yet: open the race on zwift.com and click the Race Replay bookmark there" aria-label={`Open ${r.title} on zwift.com, then click the bookmark there`}>On zwift.com ↗</a>
                  ) : (
                    <button class="rp-rlink" onClick={() => void watch(r)} disabled={busy !== null} aria-label={`Open the replay of ${r.title}`}>
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>
                      {busy === r.eventId ? '…' : 'Replay'}
                    </button>
                  )}
                  <a class="rp-rlink" href={zpPath.event(r.eventId)} target="_blank" rel="noopener" aria-label={`Results of ${r.title} on ZwiftPower`}>Results</a>
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : <p class="rp-hint">No races on ZwiftPower in this range.</p>}
      <p class="rp-note" style={{ fontSize: '12px', color: '#9AABC2' }}>W/kg as ZwiftPower has them: average, then best 1, 5 and 20 minutes; NP in watts. Replay: the ladder's replay for ladder races, else the race from zwift.com, from this browser's cache or a tab connected to zwift.com; races not in reach link to zwift.com, where the bookmark replays them.</p>
    </section>
  );
}

/** The riders they meet most: who beats them, who they beat. */
export function ZpRivals({ zp }: { zp: ZpRider }) {
  if (!zp.rivals.length) return null;
  const rows = [...zp.rivals].sort((a, b) => b.total - a.total);
  return (
    <section class="panel rp-box" aria-label="Rivals">
      <div class="rp-sh"><span class="lbl" style={{ color: '#fff' }}>Rivals</span><span class="rp-sub">the riders they race most, from ZwiftPower · wins and losses against each</span></div>
      <div class="rp-rivals">
        {rows.map((r) => {
          const lead = r.wins - r.losses;
          return (
            <div key={r.id} class="rp-rival">
              <span class="rp-rival-n" title={r.name}>{r.name}<RiderPageLink id={r.id} name={r.name} /></span>
              <span class="dim rp-rival-t">{r.team ?? ''}</span>
              <span class="mono" style={{ fontWeight: 700, color: lead > 0 ? '#4ADE80' : lead < 0 ? '#FF6B81' : '#B9C6D8' }}>{r.wins}–{r.losses}</span>
              <span class="mono dim">{r.total} {r.total === 1 ? 'race' : 'races'}{r.margin ? ` · ${r.margin}` : ''}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

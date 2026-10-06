import { useState } from 'preact/hooks';
import type { Analysis } from '../../kernel/analysis';
import type { RaceData, Rider } from '../../kernel/model/types';
import { TEAM_COLOR, type ColorOf } from '../../ui/kit/theme';
import * as fmt from '../../ui/kit/format';
import { Info, INFO } from '../../ui/kit/Info';

interface Props {
  race: RaceData;
  analysis: Analysis;
  colorOf: ColorOf;
  tracked: number;
  left: number;
  right: number;
  onPick(rider: number): void;
  onClose(): void;
}

type Totals = NonNullable<Analysis['summary'][number]['totals']>;
type Summary = Analysis['summary'][number];
interface Row { r: Rider; s: Summary | undefined; t: Totals | null; atk: number; fol: number }

/** A sortable column: the value it sorts by (null sorts last either way) and the direction of the first click. */
interface Col { key: string; label: string; info?: { title: string; text: string }; value(x: Row): number | string | null; first: 'asc' | 'desc' }

const COLS: Col[] = [
  { key: 'pos', label: '#', value: (x) => x.r.finishPos ?? null, first: 'asc' },
  { key: 'rider', label: 'Rider', value: (x) => x.r.name.toLowerCase(), first: 'asc' },
  { key: 'time', label: 'Time', info: { title: 'Time', text: 'Finish time for the winner; for everyone else the gap to the winner.' }, value: (x) => x.r.finishTime ?? null, first: 'asc' },
  { key: 'pts', label: 'Pts', info: { title: 'Points', text: 'Ladder points for the finishing place: the most for P1, one less for each place behind; DQ and DNF score none.' }, value: (x) => x.r.points, first: 'desc' },
  { key: 'avgW', label: 'Avg W', info: { title: 'Average power', text: 'Average power from the start to the line, W.' }, value: (x) => x.t?.avgW ?? null, first: 'desc' },
  { key: 'wkg', label: 'W/kg', info: { title: 'W/kg', text: 'Average power per kg of the rider\'s weight in this race.' }, value: (x) => x.t?.avgWkg ?? null, first: 'desc' },
  { key: 'np', label: 'NP', info: { title: 'Normalized Power', text: INFO.np }, value: (x) => x.t?.np ?? null, first: 'desc' },
  { key: 'smooth', label: 'Smooth', info: { title: 'Smoothness', text: INFO.smoothness }, value: (x) => x.t?.smoothnessPct ?? null, first: 'desc' },
  { key: 'max', label: 'Max W/kg 5 s/1 m', info: { title: 'Max W/kg', text: 'Best 5 s and best 1 min power in the race, per kg; sorts by the 5 s value.' }, value: (x) => (x.t && x.r.weightKg ? x.t.best5sW / x.r.weightKg : null), first: 'desc' },
  { key: 'hr', label: 'HR avg/max', info: { title: 'Heart rate', text: 'Average and highest heart rate in the race, bpm.' }, value: (x) => x.t?.avgHr || null, first: 'desc' },
  { key: 'kmh', label: 'km/h', info: { title: 'Speed', text: 'Average speed from the start to the line.' }, value: (x) => x.t?.avgKmh ?? null, first: 'desc' },
  { key: 'kj', label: 'kJ', info: { title: 'Work', text: 'Total work in the race, kJ; the bar splits it into aerobic and anaerobic work.' }, value: (x) => x.t?.kj ?? null, first: 'desc' },
  { key: 'aer', label: 'Aer kJ/kg', info: { title: 'Aerobic work', text: INFO.aerobic }, value: (x) => x.t?.kjAerobicPerKg ?? null, first: 'desc' },
  { key: 'ana', label: 'Anaer kJ/kg', info: { title: 'Anaerobic work', text: INFO.anaerobic }, value: (x) => x.t?.kjAnaerobicPerKg ?? null, first: 'desc' },
  { key: 'lead', label: 'Leading', info: { title: 'Leading', text: INFO.leading }, value: (x) => x.t?.leadingPct ?? null, first: 'desc' },
  { key: 'shel', label: 'Shelter', info: { title: 'Sheltered', text: INFO.sheltered }, value: (x) => x.t?.shelteredPct ?? null, first: 'desc' },
  { key: 'atk', label: 'Atk/Fol', info: { title: 'Attacks / follows', text: INFO.attacks }, value: (x) => (x.t ? x.atk * 1000 + x.fol : null), first: 'desc' },
  { key: 'wmin', label: 'W′ min', info: { title: 'W′ low point', text: INFO.wmin }, value: (x) => x.s?.wbalMin?.pct ?? null, first: 'asc' },
];

/** In an open race, the category takes the points' place. */
const CAT_COL: Col = { key: 'cat', label: 'Cat', info: { title: 'Category', text: 'The category the rider raced in; places and gaps count within it.' }, value: (x) => x.r.category ?? null, first: 'asc' };

const AER = '#7FE3FF', ANA = '#FF8DA1';

/** End-of-race numbers for every rider, in finishing order; any column sorts. */
export function Tally({ race, analysis: a, colorOf, tracked, left, right, onPick, onClose }: Props) {
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: 'pos', dir: 'asc' });
  const sum = new Map(a.summary.map((s) => [s.rider, s]));
  const cats = race.categories;
  const cols = cats ? COLS.map((c) => (c.key === 'pts' ? CAT_COL : c)) : COLS;
  // Gaps run to the winner of the rider's own category.
  const winnerOf = (r: Rider) => race.riders.find((x) => x.finishPos === 1 && x.category === r.category);
  const winner = race.riders.find((r) => r.finishPos === 1);
  const { home, away } = race.teams;
  const result = home.score === away.score ? 'Draw' : `${(home.score > away.score ? home : away).name} win`;

  const catIdx = (r: Rider) => (cats && r.category ? cats.indexOf(r.category) : 0);
  const finishOrder = (x: Rider, y: Rider) => catIdx(x) - catIdx(y) || (x.finishPos ?? Infinity) - (y.finishPos ?? Infinity) || Number(x.dq) - Number(y.dq) || x.id - y.id;
  const rows: Row[] = race.riders.map((r) => {
    const s = sum.get(r.id);
    return { r, s, t: s?.totals ?? null, atk: s?.attacks ?? 0, fol: s?.follows ?? 0 };
  });
  const col = cols.find((c) => c.key === sort.key) ?? cols[0];
  rows.sort((x, y) => {
    // Places count per category: by place is category by category.
    if (cats && col.key === 'pos') return (sort.dir === 'asc' ? 1 : -1) * finishOrder(x.r, y.r);
    const vx = col.value(x), vy = col.value(y);
    if (vx === null || vy === null) return vx === vy ? finishOrder(x.r, y.r) : vx === null ? 1 : -1;
    const c = typeof vx === 'string' ? vx.localeCompare(vy as string) : vx - (vy as number);
    return (sort.dir === 'asc' ? c : -c) || finishOrder(x.r, y.r);
  });
  const clickSort = (c: Col) => setSort((s) => (s.key === c.key ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: c.first }));

  // Bar scales: the biggest value in the race fills the cell.
  const max = (f: (t: Totals) => number | null) => Math.max(1e-9, ...rows.map((x) => (x.t ? f(x.t) ?? 0 : 0)));
  const maxKj = max((t) => t.kj), maxAer = max((t) => t.kjAerobicPerKg), maxAna = max((t) => t.kjAnaerobicPerKg);
  const pct = (v: number, m: number) => `${Math.min(100, (v / m) * 100)}%`;

  return (
    <section class="panel analysis tally" style={{ left: `${left}px`, right: `${right}px` }} aria-label="Final tally">
      <div class="an-head">
        <span class="stitle">{cats ? 'RESULTS' : 'FINAL TALLY'}</span>
        {cats ? (
          <CategoryChips race={race} colorOf={colorOf} />
        ) : (
          <>
            <span class="tname" style={{ color: TEAM_COLOR.home }}>{home.tag}</span>
            <span class="mono tscore" style={{ fontSize: '22px', color: home.score >= away.score ? '#fff' : '#6B7A90' }}>{home.score}</span>
            <span class="mono tscore" style={{ fontSize: '22px', color: away.score >= home.score ? '#fff' : '#6B7A90' }}>{away.score}</span>
            <span class="tname" style={{ color: TEAM_COLOR.away }}>{away.tag}</span>
            <span class="mono" style={{ fontSize: '11px', color: '#8EA0BA' }}>{result}{winner?.finishTime ? ` · won in ${fmt.clock(winner.finishTime)}` : ''}</span>
          </>
        )}
        <button class="minbtn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close final tally" title="Close (Esc)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <div class="an-scroll">
        <table class="an-table">
          <thead>
            <tr>
              {cols.map((c) => {
                const on = sort.key === c.key;
                return (
                  <th key={c.key} class={c.key === 'rider' ? '' : 'num'} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" class={`thsort${on ? ' on' : ''}`} onClick={() => clickSort(c)} aria-label={`Sort by ${c.label}`}>
                      {c.label}{on && <span class="sortarrow" aria-hidden="true">{sort.dir === 'asc' ? '▲' : '▼'}</span>}
                    </button>
                    {c.info && <Info title={c.info.title} text={c.info.text} />}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ r, s, t, atk, fol }) => {
              const first = cats ? winnerOf(r) : winner;
              const time = r.finishPos === 1 && r.finishTime ? fmt.clock(r.finishTime) : r.finishTime && first?.finishTime ? `+${fmt.clock(r.finishTime - first.finishTime)}` : r.dq ? 'DQ' : 'DNF';
              const aer = t?.kjAerobic ?? null, ana = t?.kjAnaerobic ?? null;
              const thr = t?.threshold ? `threshold ${t.threshold.w} W (${t.threshold.source === 'cp' ? "W' model CP" : 'FTP'})` : '';
              return (
                <tr key={r.id} tabIndex={0} class={r.id === tracked ? 'me' : ''} onClick={() => onPick(r.id)} onKeyDown={(k) => { if (k.key === 'Enter') onPick(r.id); }}>
                  <td class="num mono">{r.finishPos ?? (r.dq ? 'DQ' : '—')}</td>
                  <td><span class="an-who"><i style={{ background: colorOf(r) }} />{r.isViewer ? `${r.name} (you)` : r.name}</span></td>
                  <td class="num mono">{time}</td>
                  <td class="num mono" style={cats ? { color: colorOf(r), fontWeight: 700 } : undefined}>{cats ? r.category : r.points}</td>
                  {t ? (
                    <>
                      <td class="num mono hi">{t.avgW}</td>
                      <td class="num mono">{t.avgWkg?.toFixed(2) ?? '—'}</td>
                      <td class="num mono">{t.np}</td>
                      <td class="num mono" title={`VI ${t.vi.toFixed(2)}`}>{Math.round(t.smoothnessPct)}%</td>
                      <td class="num mono" title={`${t.best5sW} W / ${t.best1mW} W`}>{r.weightKg ? `${(t.best5sW / r.weightKg).toFixed(1)} / ${(t.best1mW / r.weightKg).toFixed(1)}` : `${t.best5sW} / ${t.best1mW} W`}</td>
                      <td class="num mono">{t.avgHr ? `${t.avgHr} / ${t.maxHr}` : '—'}</td>
                      <td class="num mono">{t.avgKmh.toFixed(1)}</td>
                      <td class="num mono hi" title={aer !== null && ana !== null ? `${Math.round(aer)} kJ aerobic + ${Math.round(ana)} kJ anaerobic` : ''}>
                        {Math.round(t.kj)}
                        <span class="ebar" aria-hidden="true">
                          {aer !== null && ana !== null
                            ? <><i style={{ width: pct(aer, maxKj), background: AER }} /><i style={{ width: pct(ana, maxKj), background: ANA }} /></>
                            : <i style={{ width: pct(t.kj, maxKj), background: '#8EA0BA' }} />}
                        </span>
                      </td>
                      <td class="num mono" style={{ color: AER }} title={aer !== null ? `${Math.round(aer)} kJ · ${thr}` : 'Needs CP or FTP'}>
                        {t.kjAerobicPerKg !== null ? t.kjAerobicPerKg.toFixed(2) : '—'}
                        {t.kjAerobicPerKg !== null && <span class="ebar" aria-hidden="true"><i style={{ width: pct(t.kjAerobicPerKg, maxAer), background: AER }} /></span>}
                      </td>
                      <td class="num mono" style={{ color: ANA }} title={ana !== null ? `${ana.toFixed(1)} kJ · ${thr}` : 'Needs CP or FTP'}>
                        {t.kjAnaerobicPerKg !== null ? t.kjAnaerobicPerKg.toFixed(2) : '—'}
                        {t.kjAnaerobicPerKg !== null && <span class="ebar" aria-hidden="true"><i style={{ width: pct(t.kjAnaerobicPerKg, maxAna), background: ANA }} /></span>}
                      </td>
                      <td class="num mono" style={{ color: '#7DD3FC' }}>{Math.round(t.leadingPct)}%</td>
                      <td class="num mono">{Math.round(t.shelteredPct)}%</td>
                      <td class="num mono">{atk} / {fol}</td>
                      <td class="num mono" title={s!.wbalMin ? `at ${fmt.clock(s!.wbalMin.t)}` : ''}>{s!.wbalMin ? `${s!.wbalMin.pct}%` : '—'}</td>
                    </>
                  ) : <td colSpan={14} style={{ color: '#6F819B' }}>no ride data</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        <div class="an-legend">
          <span>Click a column to sort, again to reverse · bars: kJ split <b style={{ color: AER }}>aerobic</b> / <b style={{ color: ANA }}>anaerobic</b>, scaled to the race's biggest value · aerobic = work at or below threshold, anaerobic = above it, per kg of rider weight · threshold = the W' model's CP, else FTP as of the race · totals run from the start to the line</span>
        </div>
      </div>
    </section>
  );
}

/** An open race's categories with their colour and rider count, in place of the team score. */
export function CategoryChips({ race, colorOf }: { race: RaceData; colorOf: ColorOf }) {
  return (
    <span class="catchips">
      {(race.categories ?? []).map((c) => {
        const riders = race.riders.filter((r) => r.category === c);
        return (
          <span key={c} class="catchip" title={`${riders.length} riders in ${c}`}>
            <b style={{ color: riders[0] ? colorOf(riders[0]) : undefined }}>{c}</b>
            <span class="mono">{riders.length}</span>
          </span>
        );
      })}
    </span>
  );
}

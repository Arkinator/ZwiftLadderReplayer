import { useState } from 'preact/hooks';
import type { Bests } from '../../kernel/model/types';
import { AXES, scores, type Gender, type Unit } from '../../kernel/scout/phenotype';

// Power radar: the rider's bests at 5 s … 20 min in W/kg or watts (one choice for the whole page,
// UnitSwitch), the 90 days filled and the last 30 days as an outline. Each spoke runs from zero to
// the best of any rider on the page at that duration, so a spoke's length is the power itself:
// 15 % less power, a 15 % shorter spoke. Percentiles of cyclists of the rider's gender are in the
// spokes' hover text; the rider type reads them.

const SIZE = 260;
const C = SIZE / 2;
const R = 92;
/** Rings as fractions of the page's best at each duration. */
const RINGS = [0.25, 0.5, 0.75, 1];

/** Per unit, the best at each of the radar's durations (AXES order): the outer ring of every spoke. */
export type RadarScale = Record<Unit, number[]>;

/** The page's radar scale: the best of all these bests at each duration, per unit. */
export function radarScale(all: Bests[]): RadarScale {
  const top = (unit: Unit) => AXES.map(({ secs }) => Math.max(1e-9, ...all.map((b) => b[unit][secs] || 0)));
  return { wkg: top('wkg'), w: top('w') };
}

/** Where a share of the spoke (0 centre, 1 outer ring) sits on axis k; past 1 only for placing labels. */
function point(k: number, frac: number, outside = false): [number, number] {
  const a = -Math.PI / 2 + (k * 2 * Math.PI) / AXES.length;
  const r = (outside ? frac : Math.max(0, Math.min(1, frac))) * R;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

function poly(fracs: number[]): string {
  return fracs.map((f, k) => point(k, f).map((x) => x.toFixed(1)).join(',')).join(' ');
}

/** A rider's bests as shares of the page's best per duration (0 where there is none). */
function shares(b: Bests, unit: Unit, top: number[]): number[] {
  return AXES.map(({ secs }, k) => (b[unit][secs] || 0) / top[k]);
}

const val = (unit: Unit, v: number | undefined) => (v ? (unit === 'wkg' ? `${v.toFixed(2)} W/kg` : `${Math.round(v)} W`) : '—');
const short = (unit: Unit, v: number) => (unit === 'wkg' ? v.toFixed(1) : `${Math.round(v)}`);

/** The rings and spokes, and each spoke's label with the outer ring's value under it. */
function Web({ unit, top, title }: { unit: Unit; top: number[]; title(k: number): string }) {
  return (
    <>
      {RINGS.map((f) => <polygon key={f} points={poly(AXES.map(() => f))} fill="none" stroke={f === 1 ? '#4A6A8E' : '#24405F'} stroke-width="1" />)}
      {AXES.map((_, k) => { const [x, y] = point(k, 1); return <line key={k} x1={C} y1={C} x2={x} y2={y} stroke="#24405F" stroke-width="1" />; })}
      {/* Colours and fonts also as attributes: the card's image copy doesn't carry the CSS onto SVG text. */}
      {AXES.map((a, k) => {
        const [x, y] = point(k, 1.22, true);
        return (
          <text key={a.secs} x={x} y={y} text-anchor="middle" class="radar-axis" fill="#B9C6D8" font-family="JetBrains Mono, monospace" font-size="11">
            <title>{title(k)}</title>
            <tspan x={x} dy="0">{a.label}</tspan>
            <tspan x={x} dy="11" fill="#6F819B" font-size="8.5">{short(unit, top[k])}</tspan>
          </text>
        );
      })}
    </>
  );
}

/** W/kg or watts; every switch on the page shows and sets the same choice. */
export function UnitSwitch({ unit, onUnit, class: cls = '' }: { unit: Unit; onUnit(u: Unit): void; class?: string }) {
  return (
    <div class={'seg ' + cls} role="group" aria-label="Power unit for all radars">
      {([['wkg', 'W/kg'], ['w', 'Watts']] as [Unit, string][]).map(([u, t]) => (
        <button key={u} class={u === unit ? 'on' : ''} aria-pressed={u === unit} onClick={() => onUnit(u)}>{t}</button>
      ))}
    </div>
  );
}

export function PowerRadar({ d90, d30, gender, color, scale, unit, onUnit }: {
  d90: Bests;
  d30: Bests;
  gender: Gender;
  color: string;
  scale: RadarScale;
  unit: Unit;
  onUnit(u: Unit): void;
}) {
  const top = scale[unit];
  const p90 = scores(d90, gender, unit), p30 = scores(d30, gender, unit);
  const has30 = AXES.some(({ secs }) => d30[unit][secs]);
  const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v)}th pct`);
  return (
    <div class="radar">
      <UnitSwitch unit={unit} onUnit={onUnit} class="radar-unit" />
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width="100%" style={{ maxWidth: `${SIZE}px` }} role="img"
        aria-label={`Power bests, last 90 days, ${unit === 'wkg' ? 'W/kg' : 'watts'}: ${AXES.map((a) => `${a.label} ${val(unit, d90[unit][a.secs])}`).join(', ')}`}>
        <Web unit={unit} top={top} title={(k) => `${AXES[k].label}: 90 d ${val(unit, d90[unit][AXES[k].secs])} (${pct(p90[k])}), 30 d ${val(unit, d30[unit][AXES[k].secs])} (${pct(p30[k])}) · outer ring ${val(unit, top[k])}, the best on this page`} />
        <polygon points={poly(shares(d90, unit, top))} fill={color} fill-opacity="0.32" stroke={color} stroke-width="1.6" />
        {has30 && <polygon points={poly(shares(d30, unit, top))} fill="none" stroke="#FFFFFF" stroke-width="1.2" stroke-dasharray="3 3" />}
      </svg>
      <div class="mono dim radar-legend">
        <span style={{ color }}>■</span> 90 days {has30 && <><span style={{ color: '#fff' }}>┅</span> 30 days</>} · {unit === 'wkg' ? 'W/kg' : 'watts'} · outer ring: the best on this page
      </div>
    </div>
  );
}

/**
 * Two riders on one radar, each in their team's colour: their 90-day bests filled, the last 30 days
 * as their own dashed outline. With `hover`, pointing at a spoke (or tapping it) shows both riders'
 * bests there in W/kg and watts.
 */
export function PairRadar({ riders, scale, unit, onUnit, hover = false, note, what = '90-day best' }: {
  riders: { name: string; d90: Bests; d30: Bests; gender: Gender; color: string }[];
  scale: RadarScale;
  unit: Unit;
  onUnit(u: Unit): void;
  hover?: boolean;
  /** In place of the unit switch and the legend: one line under the radar (the hover box covers it). */
  note?: string;
  /** What the values are, for the hover box: "90-day best", or "team average". */
  what?: string;
}) {
  const [at, setAt] = useState<number | null>(null);
  const top = scale[unit];
  const series = riders.map((r) => ({ ...r, p90: scores(r.d90, r.gender, unit) }));
  const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v)}th pct`);
  return (
    <div class="radar">
      {note === undefined && <UnitSwitch unit={unit} onUnit={onUnit} class="radar-unit" />}
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width="100%" style={{ maxWidth: `${SIZE}px` }} role="img"
        aria-label={`Power bests, last 90 days, ${unit === 'wkg' ? 'W/kg' : 'watts'}: ${series.map((r) => `${r.name}: ${AXES.map((a) => `${a.label} ${val(unit, r.d90[unit][a.secs])}`).join(', ')}`).join('; ')}`}>
        <Web unit={unit} top={top} title={(k) => `${AXES[k].label}: ${series.map((r) => `${r.name} ${val(unit, r.d90[unit][AXES[k].secs])} (${pct(r.p90[k])})`).join(' · ')} · outer ring ${val(unit, top[k])}, the best on this page`} />
        {series.map((r) => <polygon key={r.name} points={poly(shares(r.d90, unit, top))} fill={r.color} fill-opacity="0.22" stroke={r.color} stroke-width="1.8" />)}
        {series.filter((r) => AXES.some(({ secs }) => r.d30[unit][secs])).map((r) => <polygon key={r.name + '30'} points={poly(shares(r.d30, unit, top))} fill="none" stroke={r.color} stroke-width="1.1" stroke-dasharray="3 3" />)}
        {at !== null && (
          <g pointer-events="none">
            <line x1={C} y1={C} x2={point(at, 1)[0]} y2={point(at, 1)[1]} stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="1.2" />
            {series.map((r) => { const [x, y] = point(at, (r.d90[unit][AXES[at].secs] || 0) / top[at]); return <circle key={r.name} cx={x} cy={y} r="3.5" fill={r.color} stroke="#05080F" stroke-width="1.5" />; })}
          </g>
        )}
        {/* Hit areas: a wedge per spoke. */}
        {hover && AXES.map((_, k) => {
          const half = Math.PI / AXES.length, a0 = -Math.PI / 2 + (k * 2 * Math.PI) / AXES.length;
          const p = (a: number) => `${(C + R * 1.35 * Math.cos(a)).toFixed(1)},${(C + R * 1.35 * Math.sin(a)).toFixed(1)}`;
          return <polygon key={k} points={`${C},${C} ${p(a0 - half)} ${p(a0)} ${p(a0 + half)}`} fill="transparent" onPointerEnter={() => setAt(k)} onPointerDown={() => setAt(k)} onPointerLeave={() => setAt(null)} />;
        })}
      </svg>
      {at !== null && (
        <div class="radar-tip" role="status">
          <div class="lbl">{AXES[at].label} · {what}</div>
          {series.map((r) => (
            <div key={r.name} class="radar-tip-row">
              <span class="radar-tip-who" style={{ color: r.color }}>{r.name}</span>
              <b class="mono">{r.d90.wkg[AXES[at].secs] ? `${r.d90.wkg[AXES[at].secs].toFixed(2)} W/kg` : '—'}</b>
              <span class="mono dim">{r.d90.w[AXES[at].secs] ? `${Math.round(r.d90.w[AXES[at].secs])} W` : ''}</span>
            </div>
          ))}
        </div>
      )}
      {note !== undefined ? <div class="radar-note" style={at !== null ? { visibility: 'hidden' } : undefined}>{note}</div> : (
        <div class="mono dim radar-legend" style={at !== null ? { visibility: 'hidden' } : undefined}>
        {series.map((r) => <span key={r.name}><span style={{ color: r.color }}>■</span> {r.name} </span>)}· 90 days filled, 30 dashed · {unit === 'wkg' ? 'W/kg' : 'watts'} · outer ring: the best on this page
      </div>
      )}
    </div>
  );
}

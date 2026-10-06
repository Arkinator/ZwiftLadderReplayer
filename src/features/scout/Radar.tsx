import type { Bests } from '../../kernel/model/types';
import { AXES, scores, type Gender, type Unit } from '../../kernel/scout/phenotype';

// Power radar: the rider's bests at 5 s … 20 min as percentiles of cyclists of their gender, the
// 90 days filled and the last 30 days as an outline. W/kg or watts, one choice for the whole page
// (UnitSwitch). The outer ring is the scale the
// page passes in (the highest percentile of any rider shown), so the cards compare with each other
// and a team of lower-category riders doesn't shrink to dots.

const SIZE = 260;
const C = SIZE / 2;
const R = 92;
/** Rings as fractions of the scale. */
const RINGS = [0.25, 0.5, 0.75, 1];

/** Outer ring for a highest percentile: rounded up to a multiple of 4 (whole-number rings), 4 to 100. */
export function radarScale(maxPct: number): number {
  return Math.max(4, Math.min(100, Math.ceil(maxPct / 4) * 4));
}

/** Where a percentile sits on axis k with `max` on the outer ring; past it only for placing labels. */
function point(k: number, pct: number, max: number, outside = false): [number, number] {
  const a = -Math.PI / 2 + (k * 2 * Math.PI) / AXES.length;
  const r = ((outside ? pct : Math.max(0, Math.min(max, pct))) / max) * R;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

function poly(values: (number | null)[], max: number): string {
  return values.map((v, k) => point(k, v ?? 0, max).map((x) => x.toFixed(1)).join(',')).join(' ');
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
  scale: Record<Unit, number>;
  unit: Unit;
  onUnit(u: Unit): void;
}) {
  const max = scale[unit];
  const s90 = scores(d90, gender, unit), s30 = scores(d30, gender, unit);
  const has30 = s30.some((v) => v !== null);
  const label = (v: number | null) => (v === null ? '—' : Math.round(v));
  const fmt = (b: Bests, secs: number) => {
    const v = b[unit][secs];
    return v ? (unit === 'wkg' ? `${v.toFixed(2)} W/kg` : `${Math.round(v)} W`) : '—';
  };

  return (
    <div class="radar">
      <UnitSwitch unit={unit} onUnit={onUnit} class="radar-unit" />
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width="100%" style={{ maxWidth: `${SIZE}px` }} role="img"
        aria-label={`Power percentiles vs ${gender === 'female' ? 'women' : 'men'}, ${unit === 'wkg' ? 'W/kg' : 'watts'}, last 90 days: ${AXES.map((a, k) => `${a.label} ${label(s90[k])}`).join(', ')}; outer ring ${max}`}>
        {RINGS.map((f) => <polygon key={f} points={poly(AXES.map(() => f * max), max)} fill="none" stroke={f === 1 ? '#4A6A8E' : '#24405F'} stroke-width="1" />)}
        {AXES.map((_, k) => { const [x, y] = point(k, max, max); return <line key={k} x1={C} y1={C} x2={x} y2={y} stroke="#24405F" stroke-width="1" />; })}
        {/* Colours and fonts also as attributes: the card's image copy doesn't carry the CSS onto SVG text. */}
        {RINGS.filter((f) => f < 1).map((f) => { const [x, y] = point(0, f * max, max); return <text key={f} x={x + 4} y={y + 3} class="radar-ring" fill="#6F819B" font-family="JetBrains Mono, monospace" font-size="8">{Math.round(f * max)}</text>; })}
        <polygon points={poly(s90, max)} fill={color} fill-opacity="0.32" stroke={color} stroke-width="1.6" />
        {has30 && <polygon points={poly(s30, max)} fill="none" stroke="#FFFFFF" stroke-width="1.2" stroke-dasharray="3 3" />}
        {AXES.map((a, k) => {
          const [x, y] = point(k, max * 1.18, max, true);
          return (
            <text key={a.secs} x={x} y={y + 4} text-anchor="middle" class="radar-axis" fill="#B9C6D8" font-family="JetBrains Mono, monospace" font-size="11">
              <title>{`${a.label}: 90 d ${fmt(d90, a.secs)} (${label(s90[k])}th pct), 30 d ${fmt(d30, a.secs)} (${label(s30[k])}th pct)`}</title>
              {a.label}
            </text>
          );
        })}
      </svg>
      <div class="mono dim radar-legend">
        <span style={{ color }}>■</span> 90 days {has30 && <><span style={{ color: '#fff' }}>┅</span> 30 days</>} · percentile vs {gender === 'female' ? 'women' : 'men'} · outer ring {max}
      </div>
    </div>
  );
}

/** Two riders on one radar, each in their team's colour: their 90-day bests filled, the last 30 days as their own dashed outline. */
export function PairRadar({ riders, scale, unit, onUnit }: {
  riders: { name: string; d90: Bests; d30: Bests; gender: Gender; color: string }[];
  scale: Record<Unit, number>;
  unit: Unit;
  onUnit(u: Unit): void;
}) {
  const max = scale[unit];
  const series = riders.map((r) => ({ ...r, s90: scores(r.d90, r.gender, unit), s30: scores(r.d30, r.gender, unit) }));
  const label = (v: number | null) => (v === null ? '—' : Math.round(v));
  const genders = new Set(riders.map((r) => r.gender));
  return (
    <div class="radar">
      <UnitSwitch unit={unit} onUnit={onUnit} class="radar-unit" />
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width="100%" style={{ maxWidth: `${SIZE}px` }} role="img"
        aria-label={`Power percentiles, ${unit === 'wkg' ? 'W/kg' : 'watts'}, last 90 days: ${series.map((r) => `${r.name}: ${AXES.map((a, k) => `${a.label} ${label(r.s90[k])}`).join(', ')}`).join('; ')}; outer ring ${max}`}>
        {RINGS.map((f) => <polygon key={f} points={poly(AXES.map(() => f * max), max)} fill="none" stroke={f === 1 ? '#4A6A8E' : '#24405F'} stroke-width="1" />)}
        {AXES.map((_, k) => { const [x, y] = point(k, max, max); return <line key={k} x1={C} y1={C} x2={x} y2={y} stroke="#24405F" stroke-width="1" />; })}
        {RINGS.filter((f) => f < 1).map((f) => { const [x, y] = point(0, f * max, max); return <text key={f} x={x + 4} y={y + 3} class="radar-ring" fill="#6F819B" font-family="JetBrains Mono, monospace" font-size="8">{Math.round(f * max)}</text>; })}
        {series.map((r) => <polygon key={r.name} points={poly(r.s90, max)} fill={r.color} fill-opacity="0.22" stroke={r.color} stroke-width="1.8" />)}
        {series.filter((r) => r.s30.some((v) => v !== null)).map((r) => <polygon key={r.name + '30'} points={poly(r.s30, max)} fill="none" stroke={r.color} stroke-width="1.1" stroke-dasharray="3 3" />)}
        {AXES.map((a, k) => {
          const [x, y] = point(k, max * 1.18, max, true);
          return (
            <text key={a.secs} x={x} y={y + 4} text-anchor="middle" class="radar-axis" fill="#B9C6D8" font-family="JetBrains Mono, monospace" font-size="11">
              <title>{`${a.label}: ${series.map((r) => `${r.name} ${label(r.s90[k])}th pct`).join(' · ')} (90 days)`}</title>
              {a.label}
            </text>
          );
        })}
      </svg>
      <div class="mono dim radar-legend">
        {series.map((r) => <span key={r.name}><span style={{ color: r.color }}>■</span> {r.name} </span>)}· 90 days filled, 30 dashed · percentile vs {genders.size > 1 ? 'their gender' : riders[0]?.gender === 'female' ? 'women' : 'men'} · outer ring {max}
      </div>
    </div>
  );
}

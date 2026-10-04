import { interp } from '../../kernel/model/course';
import type { RiderFrame } from '../../kernel/model/frame';
import type { Course, Side } from '../../kernel/model/types';

/** Fill colour of a profile stretch by gradient, %. */
export function bandColor(g: number): string {
  return g >= 8 ? '#FF3B5C' : g >= 5 ? '#FF7A2F' : g >= 2.5 ? '#F2B630' : g >= -1 ? '#3D5F86' : '#2BA3C9';
}

/** Text colour for a gradient readout; flat stays neutral so only real slopes stand out. */
export function gradeTextColor(g: number): string {
  return g >= 8 ? '#FF3B5C' : g >= 5 ? '#FF7A2F' : g >= 2.5 ? '#F2B630' : g < -1 ? '#3FD7FF' : '#E6EEF8';
}

export const GRADE_LEGEND: [string, string][] = [['#2BA3C9', 'down'], ['#3D5F86', 'flat'], ['#F2B630', '2.5%'], ['#FF7A2F', '5%'], ['#FF3B5C', '8%+']];

interface Sample { x: number; y: number; g: number }

/** Profile samples merged into one filled polygon per run of the same gradient colour. */
function bands(smp: Sample[], floor: number): { d: string; color: string }[] {
  const runs: { color: string; top: [number, number][] }[] = [];
  for (let k = 0; k + 1 < smp.length; k++) {
    const a = smp[k], b = smp[k + 1];
    const color = bandColor(b.g);
    let cur = runs[runs.length - 1];
    if (!cur || cur.color !== color) runs.push((cur = { color, top: [[a.x, a.y]] }));
    cur.top.push([b.x, b.y]);
  }
  return runs.map(({ color, top }) => {
    const f = top[0], l = top[top.length - 1];
    return { color, d: 'M' + top.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L') + ` L${l[0].toFixed(1)} ${floor} L${f[0].toFixed(1)} ${floor} Z` };
  });
}

function sampleCourse(c: Course, from: number, len: number, n: number, width: number, y: (e: number) => number): Sample[] {
  const out: Sample[] = [];
  let prev = 0;
  for (let k = 0; k <= n; k++) {
    const d = from + (k * len) / n;
    const e = interp(c.d, c.ele, d);
    out.push({ x: (k * width) / n, y: y(e), g: k ? ((e - prev) / (len / n)) * 100 : 0 });
    prev = e;
  }
  return out;
}

const STRIP_SAMPLES = 400;

export interface StripGeometry {
  line: string;
  bands: { d: string; color: string }[];
}

/** Whole-race profile in a 1000×70 box; static per course. */
export function buildStrip(c: Course): StripGeometry {
  let e0 = Infinity, e1 = -Infinity;
  for (const e of c.ele) { e0 = Math.min(e0, e); e1 = Math.max(e1, e); }
  const smp = sampleCourse(c, 0, c.total, STRIP_SAMPLES, 1000, (e) => 66 - ((e - e0) / Math.max(1, e1 - e0)) * 56);
  return { line: smp.map((p, k) => (k ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' '), bands: bands(smp, 70) };
}

export const ZOOM_WINDOW_M = 3000;
const ZOOM_BEHIND_M = 600;
/** Zoom profile sample spacing along the course. */
const ZOOM_STEP_M = 25;
/** Minimum elevation span of the zoom box, so flat stretches don't get blown up into hills. */
const ZOOM_MIN_SPAN_M = 30;

export function zoomStart(d: number): number {
  return d - ZOOM_BEHIND_M;
}

export function RaceProfile(props: { course: Course; strip: StripGeometry; rows: RiderFrame[]; tracked: RiderFrame | undefined; teamColor: Record<Side, string> }) {
  const { course: c, strip, rows, tracked, teamColor } = props;
  const sx = (d: number) => (d / c.total) * 1000;
  const z0 = tracked ? Math.max(0, zoomStart(tracked.d)) : 0;
  return (
    <svg viewBox="0 0 1000 70" width="100%" height="64" preserveAspectRatio="none" style={{ display: 'block' }} aria-hidden="true">
      {c.climbs.map((cl, i) => <rect key={i} x={sx(cl.from)} y="0" width={sx(cl.to) - sx(cl.from)} height="70" fill="#FF4D6D" fill-opacity="0.1" />)}
      {c.lapStarts.map((d, i) => <line key={i} x1={sx(d)} y1="0" x2={sx(d)} y2="70" stroke="#3FD7FF" stroke-opacity="0.3" stroke-dasharray="2 3" />)}
      {strip.bands.map((b, i) => <path key={i} d={b.d} fill={b.color} />)}
      <path d={strip.line} fill="none" stroke="#DCEBFA" stroke-opacity="0.55" stroke-width="1" vector-effect="non-scaling-stroke" />
      {tracked && <rect x={sx(z0)} y="0" width={sx(ZOOM_WINDOW_M)} height="70" fill="#FFFFFF" fill-opacity="0.08" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="1" vector-effect="non-scaling-stroke" />}
      {rows.map((r) => {
        const me = r === tracked;
        return <rect key={r.rider.id} x={(sx(Math.max(0, r.d)) - 1.5).toFixed(1)} y={me ? 0 : 8} width="3" height={me ? 70 : 20} fill={me ? '#FFFFFF' : teamColor[r.rider.side]} />;
      })}
    </svg>
  );
}

export function ZoomProfile(props: { course: Course; rows: RiderFrame[]; tracked: RiderFrame; teamColor: Record<Side, string> }) {
  const { course: c, rows, tracked, teamColor } = props;
  const z0 = zoomStart(tracked.d);
  const px = (d: number) => ((d - z0) / ZOOM_WINDOW_M) * 600;

  // Sample on a grid fixed to the course, not to the window edge: the window slides every frame,
  // and window-relative samples would re-measure each gradient over shifting stretches, making
  // band edges jump instead of scrolling.
  const grid0 = Math.floor(z0 / ZOOM_STEP_M) * ZOOM_STEP_M;
  const ds: number[] = [];
  for (let d = grid0; d <= z0 + ZOOM_WINDOW_M + ZOOM_STEP_M; d += ZOOM_STEP_M) ds.push(d);
  const eles = ds.map((d) => interp(c.d, c.ele, d));
  let emin = Infinity, emax = -Infinity;
  ds.forEach((d, k) => {
    if (d < z0 || d > z0 + ZOOM_WINDOW_M) return;
    emin = Math.min(emin, eles[k]);
    emax = Math.max(emax, eles[k]);
  });
  const span = Math.max(ZOOM_MIN_SPAN_M, emax - emin);
  const base = emin - span * 0.25, top = emin + span * 1.15;
  const zy = (e: number) => 72 - ((e - base) / (top - base)) * 72;
  const smp: Sample[] = ds.map((d, k) => ({ x: px(d), y: zy(eles[k]), g: k ? ((eles[k] - eles[k - 1]) / ZOOM_STEP_M) * 100 : 0 }));
  const line = smp.map((p, k) => (k ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');

  const zones = c.climbs
    .map((cl) => [Math.max(cl.from, z0), Math.min(cl.to, z0 + ZOOM_WINDOW_M)])
    .filter(([a, b]) => b > a);
  const ticks = [0, 1000, 2000].map((o) => ({ o, x: px(tracked.d + o) }));
  const finX = px(c.total);
  const dots = rows
    .filter((r) => r.d >= z0 && r.d <= z0 + ZOOM_WINDOW_M)
    .sort((a, b) => Number(a === tracked) - Number(b === tracked));

  return (
    <div class="zbox" role="img" aria-label="Zoomed elevation profile around the tracked rider">
      <svg viewBox="0 0 600 72" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden="true">
        {zones.map(([a, b], i) => <rect key={i} x={px(a).toFixed(1)} y="0" width={(px(b) - px(a)).toFixed(1)} height="72" fill="#FF4D6D" fill-opacity="0.14" />)}
        {bands(smp, 72).map((b, i) => <path key={i} d={b.d} fill={b.color} />)}
        <path d={line} fill="none" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="1.2" vector-effect="non-scaling-stroke" />
        {ticks.map((k) => <line key={k.o} x1={k.x} y1="0" x2={k.x} y2="72" stroke="#FFFFFF" stroke-opacity={k.o ? 0.25 : 0.7} stroke-dasharray="2 3" vector-effect="non-scaling-stroke" />)}
        {finX >= 0 && finX <= 600 && <line x1={finX} y1="0" x2={finX} y2="72" stroke="#F5F5F5" stroke-width="3" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" />}
      </svg>
      {dots.map((r) => {
        const me = r === tracked;
        return (
          <span
            key={r.rider.id}
            class={me ? 'zdot me' : 'zdot'}
            style={{ left: `${((px(r.d) / 600) * 100).toFixed(2)}%`, top: `${((zy(interp(c.d, c.ele, r.d)) / 72) * 100 - 6).toFixed(2)}%`, background: me ? '#FFFFFF' : teamColor[r.rider.side] }}
          />
        );
      })}
      {ticks.map((k) => <span key={k.o} class="ztick" style={{ left: `${((k.x / 600) * 100).toFixed(2)}%` }}>{k.o ? `+${k.o / 1000} km` : 'NOW'}</span>)}
      <span class="zalt" style={{ top: '2px' }}>{Math.round(emax)} m</span>
      <span class="zalt" style={{ bottom: '2px' }}>{Math.round(emin)} m</span>
    </div>
  );
}

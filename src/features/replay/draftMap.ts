import { gradeAt, pointAt } from '../../kernel/model/course';
import { DRAFT_AHEAD_M, draftNet, draftShare } from '../../kernel/model/draft';
import type { Era } from '../../kernel/model/era';
import type { RiderFrame } from '../../kernel/model/frame';
import type { Course } from '../../kernel/model/types';

// The draft on the map: for every patch of road behind the riders, the air drag a rider there would
// save, from the riders ahead as they are now (model/draft.ts: how many within DRAFT_AHEAD_M, the gap
// to the nearest and how far to the side of them, as much of it as shows in the speed). Two wheels
// ahead give what Zwift gives for two, not two cones stacked.

/** Grid along the road and across it, m; across, this far either side of the course line. */
const STEP_M = 1, SIDE_STEP_M = 0.5, HALF_ROAD_M = 4;
/** Steps of the saving shown, share of the air drag, and their colours (light to strong). */
export const DRAFT_STEPS = [0.03, 0.06, 0.1, 0.14];
export const DRAFT_COLORS = ['#E9D5FF', '#C084FC', '#9333EA', '#5B21B6'];
/** Opacity of the drawn draft. */
export const DRAFT_OPACITY = 0.8;

type Geo = { toView(x: number, y: number): [number, number] };

/** The course line at d in map coords, and the unit normal to its left. */
function frameAt(c: Course, d: number) {
  const [x0, y0] = pointAt(c, Math.max(0, d - 3)), [x1, y1] = pointAt(c, Math.min(c.total, d + 3)), [x, y] = pointAt(c, d);
  const l = Math.hypot(x1 - x0, y1 - y0) || 1;
  return { x, y, nx: -(y1 - y0) / l, ny: (x1 - x0) / l };
}

/**
 * One SVG path per step of DRAFT_STEPS (view units), the patches of road where the draft is at least
 * that strong; only from riders `shown` (on screen). Cheap enough for every frame for a group on
 * screen; the grid moves with the front rider, so it slides along with the riders instead of stepping.
 */
export function draftPaths(c: Course, geo: Geo, rows: RiderFrame[], era: Era, shown: (r: RiderFrame) => boolean = () => true): string[] {
  // Riders on the road: distance and how far left of the course line, front first.
  const riders = rows
    .filter((r) => r.state === 'racing' && r.d > 0 && r.d < c.total && shown(r))
    .map((r) => { const f = frameAt(c, r.d); return { d: r.d, side: (r.x - f.x) * f.nx + (r.y - f.y) * f.ny }; })
    .sort((a, b) => b.d - a.d);
  const out = DRAFT_STEPS.map(() => [] as string[]);
  if (riders.length < 1) return out.map(() => '');
  // Rows of the grid, back from the front rider, wherever someone is within reach ahead.
  const front = riders[0].d, rowsD = new Set<number>();
  for (const r of riders) for (let k = Math.max(0, Math.floor((front - r.d) / STEP_M)); front - k * STEP_M > r.d - DRAFT_AHEAD_M - STEP_M; k++) if (front - k * STEP_M >= STEP_M) rowsD.add(k);
  const nSide = Math.round((2 * HALF_ROAD_M) / SIDE_STEP_M);
  const corner = (f: ReturnType<typeof frameAt>, s: number) => geo.toView(f.x + f.nx * s, f.y + f.ny * s);
  let lo = 0;
  for (const k of [...rowsD].sort((a, b) => a - b)) {
    const d = front - (k + 1) * STEP_M;
    // Riders ahead of this row within DRAFT_AHEAD_M: a window in the front-first list.
    const mid = d + STEP_M / 2;
    while (lo < riders.length && riders[lo].d - mid > DRAFT_AHEAD_M) lo++;
    let ahead = 0, near = -1;
    for (let i = lo; i < riders.length && riders[i].d > mid; i++) { ahead++; near = i; }
    if (!ahead) continue;
    const gap = riders[near].d - mid, net = draftNet(era, gradeAt(c, mid));
    const f0 = frameAt(c, d), f1 = frameAt(c, d + STEP_M);
    // Across the road: runs of the same step become one quad.
    let runStep = -1, runFrom = 0;
    const flush = (to: number) => {
      if (runStep < 0) return;
      const s0 = -HALF_ROAD_M + runFrom * SIDE_STEP_M, s1 = -HALF_ROAD_M + to * SIDE_STEP_M;
      const q = [corner(f0, s0), corner(f1, s0), corner(f1, s1), corner(f0, s1)];
      out[runStep].push('M' + q.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join('L') + 'Z');
    };
    for (let j = 0; j <= nSide; j++) {
      let step = -1;
      if (j < nSide) {
        const s = -HALF_ROAD_M + (j + 0.5) * SIDE_STEP_M;
        const share = draftShare(ahead, gap, Math.abs(s - riders[near].side)) * net;
        for (let k = DRAFT_STEPS.length - 1; k >= 0; k--) if (share >= DRAFT_STEPS[k]) { step = k; break; }
      }
      if (step !== runStep) { flush(j); runStep = step; runFrom = j; }
    }
  }
  return out.map((p) => p.join(''));
}

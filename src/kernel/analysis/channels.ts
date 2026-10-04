import { gradeAt, interp } from '../model/course';
import { timeAtDistance } from '../model/frame';
import type { RaceData, Rider } from '../model/types';
import type { AnalysisConfig } from './config';

// Derived per-second channels on a shared 1 s grid, t = 0 … T. Every rider array is indexed by t;
// NaN (or -1 for ids) where the rider isn't racing: before their data starts, after they finish
// or after their data ends.

export interface RiderChannels {
  rider: Rider;
  racing: Uint8Array;
  d: Float64Array; // course distance, m
  power: Float64Array; // W, raw 1 s
  /** Centred rolling average of power over config.powerSmoothS, W. */
  powerSmooth: Float64Array;
  /** 30 s trailing average of power, for NP and VI. */
  power30: Float64Array;
  hr: Float64Array;
  speed: Float64Array; // m/s
  grade: Float64Array; // %, course gradient at the rider
  /** Rider directly ahead on the road among racing riders; -1 for the leader. */
  wheel: Int32Array;
  wheelGapM: Float64Array;
  /** Time gap to the rider ahead: how long ago they were where this rider is now, s. */
  wheelGapS: Float64Array;
  group: Int32Array; // index into Channels.groups[t]
  groupRank: Int32Array; // 1-based position within the group
  groupSize: Int32Array;
}

export interface Channels {
  T: number;
  riders: RiderChannels[];
  byId: Map<number, RiderChannels>;
  /** Groups at each second: rider ids front to back. */
  groups: number[][][];
}

export function buildChannels(race: RaceData, config: AnalysisConfig): Channels {
  let T = 0;
  for (const r of race.riders) if (r.stream) T = Math.max(T, Math.ceil(r.lineTime ?? r.stream.t[r.stream.t.length - 1]));
  const n = T + 1;
  const riders: RiderChannels[] = [];
  for (const rider of race.riders) {
    const s = rider.stream;
    if (!s) continue;
    const end = rider.lineTime ?? s.t[s.t.length - 1];
    const c: RiderChannels = {
      rider,
      racing: new Uint8Array(n),
      d: nan(n), power: nan(n), powerSmooth: nan(n), power30: nan(n), hr: nan(n), speed: nan(n), grade: nan(n),
      wheel: new Int32Array(n).fill(-1), wheelGapM: nan(n), wheelGapS: nan(n),
      group: new Int32Array(n).fill(-1), groupRank: new Int32Array(n), groupSize: new Int32Array(n),
    };
    for (let t = 0; t < n; t++) {
      if (t < s.t[0] || t > end) continue;
      c.racing[t] = 1;
      c.d[t] = interp(s.t, s.d, t);
      c.power[t] = interp(s.t, s.power, t);
      c.hr[t] = interp(s.t, s.hr, t);
      c.speed[t] = interp(s.t, s.speed, t);
      c.grade[t] = gradeAt(race.course, c.d[t]);
    }
    smooth(c.power, c.racing, config.powerSmoothS, c.powerSmooth, true);
    smooth(c.power, c.racing, 30, c.power30, false);
    riders.push(c);
  }

  const groups: number[][][] = [];
  for (let t = 0; t < n; t++) {
    const on = riders.filter((c) => c.racing[t]).sort((a, b) => b.d[t] - a.d[t] || a.rider.id - b.rider.id);
    const gs: number[][] = [];
    on.forEach((c, k) => {
      if (k > 0) {
        const a = on[k - 1];
        c.wheel[t] = a.rider.id;
        c.wheelGapM[t] = a.d[t] - c.d[t];
        const ta = timeAtDistance(a.rider.stream!, c.d[t]);
        c.wheelGapS[t] = Number.isNaN(ta) ? NaN : Math.max(0, t - ta);
      }
      if (k === 0 || !(c.wheelGapS[t] <= config.groupGapS)) gs.push([]);
      gs[gs.length - 1].push(c.rider.id);
      c.group[t] = gs.length - 1;
      c.groupRank[t] = gs[gs.length - 1].length;
    });
    for (const c of on) c.groupSize[t] = gs[c.group[t]].length;
    groups.push(gs);
  }
  return { T, riders, byId: new Map(riders.map((c) => [c.rider.id, c])), groups };
}

/** Time gap from `ahead` back to `behind` at t, s; negative if `behind` is actually in front. */
export function gapBetween(ahead: RiderChannels, behind: RiderChannels, t: number): number {
  if (!ahead.racing[t] || !behind.racing[t]) return NaN;
  if (ahead.d[t] >= behind.d[t]) {
    const ta = timeAtDistance(ahead.rider.stream!, behind.d[t]);
    return Number.isNaN(ta) ? NaN : t - ta;
  }
  const tb = timeAtDistance(behind.rider.stream!, ahead.d[t]);
  return Number.isNaN(tb) ? NaN : -(t - tb);
}

function nan(n: number): Float64Array {
  return new Float64Array(n).fill(NaN);
}

/** Rolling mean over racing seconds only; centred or trailing. */
function smooth(src: Float64Array, racing: Uint8Array, w: number, out: Float64Array, centred: boolean) {
  const lo = centred ? Math.floor((w - 1) / 2) : w - 1, hi = centred ? w - 1 - lo : 0;
  for (let t = 0; t < src.length; t++) {
    if (!racing[t]) continue;
    let sum = 0, cnt = 0;
    for (let k = Math.max(0, t - lo); k <= Math.min(src.length - 1, t + hi); k++) if (racing[k]) { sum += src[k]; cnt++; }
    out[t] = sum / cnt;
  }
}

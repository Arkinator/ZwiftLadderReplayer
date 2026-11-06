import type { RaceData } from '../model/types';
import { aeroShare, resistance } from './engine';
import { cdaOf, type SimRider } from './rider';

// Two things the sim takes from a rider's past races (TASK-32, TASK-33), read off each race's
// streams for the digests (scout/digest.ts):
//
// - Their best 20 minutes in the race: for a rider the scouting has no power bests for, their CP.
// - What they pay to ride in a group against what the sim's physics says it costs them: real groups
//   are never even, the same riders pay more than their share race after race (habit from the last
//   10 races predicts the next at R² 0.29 in 104k crawled rider-races), and a better CP doesn't
//   take it away. Against the race's riders (the race's own speed, wind and model error cancel).

/** Seconds of a race the best power is taken over; races shorter than this give none. */
export const BEST_S = 1200;
/** Riders closer than this, s at their speed, are one group (racing.ts GROUP_GAP_S). */
const GAP_S = 2;
/** Counted: groups of this many or more, grades within ±FLAT (fraction), speeds from V_MIN, m/s, from START_M to END of the race. */
const MIN_GROUP = 3, FLAT = 0.02, V_MIN = 6, START_M = 300, END = 0.9;
/** A rider's offset needs this many counted seconds. */
export const MIN_S = 120;
/** Grade over this much road either side, m. */
const GRADE_M = 50;

export interface RaceEffort {
  /** Best BEST_S average power, W; null: a shorter race or no power. */
  best20W: number | null;
  /** Their power in groups over what the physics says it costs them, against the race's median (0: as the physics says, 0.05: 5 % more); null: too few seconds. */
  offset: number | null;
  /** Seconds it rests on. */
  seconds: number;
}

/** Per rider id with a stream. */
export function raceEfforts(race: RaceData): Map<number, RaceEffort> {
  const total = race.course.total, rs = race.riders.filter((r) => r.stream && r.stream.t.length > 1);
  const T = Math.ceil(Math.max(0, ...rs.map((r) => r.stream!.t[r.stream!.t.length - 1])));
  // Per second: distance, speed, power, altitude.
  const at = rs.map((r) => {
    const s = r.stream!, d = new Float64Array(T + 1).fill(NaN), v = new Float64Array(T + 1).fill(NaN), p = new Float64Array(T + 1).fill(NaN), alt = new Float64Array(T + 1).fill(NaN);
    let k = 0;
    for (let t = 0; t <= T; t++) {
      while (k + 1 < s.t.length && s.t[k + 1] <= t) k++;
      if (s.t[k] > t || k + 1 >= s.t.length) continue;
      const u = (t - s.t[k]) / Math.max(1e-6, s.t[k + 1] - s.t[k]);
      d[t] = s.d[k] + (s.d[k + 1] - s.d[k]) * u;
      v[t] = s.speed[k];
      p[t] = s.power[k];
      alt[t] = s.alt[k] + (s.alt[k + 1] - s.alt[k]) * u;
    }
    return { d, v, p, alt };
  });
  const sims = rs.map((r) => {
    const kg = r.weightKg ?? 75;
    return { weightKg: kg, cda: cdaOf(kg, r.profile?.heightCm) } as SimRider;
  });
  const real = new Float64Array(rs.length), phys = new Float64Array(rs.length), secs = new Float64Array(rs.length);
  // Grade where each rider is: altitude over ±GRADE_M of their own track.
  const gradeOf = (j: number, t: number) => {
    const { d, alt } = at[j];
    let a = t, b = t;
    while (a > 0 && Number.isFinite(d[a - 1]) && d[t] - d[a] < GRADE_M) a--;
    while (b < T && Number.isFinite(d[b + 1]) && d[b] - d[t] < GRADE_M) b++;
    return d[b] - d[a] > 20 ? (alt[b] - alt[a]) / (d[b] - d[a]) : NaN;
  };
  for (let t = 1; t < T; t++) {
    const ids = [...rs.keys()].filter((j) => Number.isFinite(at[j].d[t]) && Number.isFinite(at[j].d[t + 1]) && at[j].d[t] > START_M && at[j].d[t] < END * total)
      .sort((a, b) => at[b].d[t] - at[a].d[t]);
    let g: number[] = [];
    const flush = () => {
      if (g.length >= MIN_GROUP) for (const j of g) {
        const v = at[j].v[t], p = at[j].p[t], grade = gradeOf(j, t);
        if (!(v >= V_MIN) || !(p >= 0) || !(Math.abs(grade) <= FLAT)) continue;
        const acc = at[j].v[t + 1] - at[j].v[t - 1];
        const need = (resistance(sims[j], v, grade, aeroShare(g.length, grade)) + (sims[j].weightKg + 8) * (acc / 2)) * v;
        real[j] += p; phys[j] += need; secs[j]++;
      }
      g = [];
    };
    for (const j of ids) {
      const last = g[g.length - 1];
      if (last !== undefined && at[last].d[t] - at[j].d[t] > GAP_S * Math.max(5, at[j].v[t] || 5)) flush();
      g.push(j);
    }
    flush();
  }
  const ratio = [...rs.keys()].map((j) => (secs[j] >= MIN_S && phys[j] > 0 && real[j] > 0 ? real[j] / phys[j] : NaN));
  const ok = ratio.filter(Number.isFinite).sort((a, b) => a - b), mid = ok.length >= MIN_GROUP ? ok[ok.length >> 1] : NaN;
  const out = new Map<number, RaceEffort>();
  rs.forEach((r, j) => {
    const p = at[j].p;
    let best: number | null = null;
    if (T > BEST_S) {
      let sum = 0, n = 0, max = -1;
      for (let t = 0; t <= T; t++) {
        sum += Number.isFinite(p[t]) ? p[t] : 0; n++;
        if (n > BEST_S) { sum -= Number.isFinite(p[t - BEST_S]) ? p[t - BEST_S] : 0; n--; }
        if (n === BEST_S) max = Math.max(max, sum / BEST_S);
      }
      best = max > 0 ? max : null;
    }
    out.set(r.id, { best20W: best, offset: Number.isFinite(ratio[j]) && Number.isFinite(mid) ? ratio[j] / mid - 1 : null, seconds: secs[j] });
  });
  return out;
}

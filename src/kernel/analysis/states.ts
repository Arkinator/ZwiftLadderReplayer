import type { Channels, RiderChannels } from './channels';
import type { AnalysisConfig } from './config';

// One state per rider per racing second:
//   solo      – alone: no other racing rider within config.groupGapS
//   following – in a group, with a wheel ahead within config.states.followMaxGapM
//   front     – in a group, with no wheel that close ahead (at the front, or in the wind)

export type RiderState = 'following' | 'front' | 'solo';
export const STATES: RiderState[] = ['following', 'front', 'solo'];

export interface StateRun {
  state: RiderState;
  t0: number; // first second
  t1: number; // last second, inclusive
}

/** Per-second state for one rider, null while not racing; short runs folded into the one before. */
export function riderStates(c: RiderChannels, config: AnalysisConfig): (RiderState | null)[] {
  const raw: (RiderState | null)[] = Array.from(c.racing, (on, t) => {
    if (!on) return null;
    if (c.groupSize[t] <= 1) return 'solo';
    return c.wheelGapM[t] <= config.states.followMaxGapM && c.groupRank[t] > 1 ? 'following' : 'front';
  });
  return debounce(raw, config.states.minRunS);
}

export function toRuns(states: (RiderState | null)[]): StateRun[] {
  const runs: StateRun[] = [];
  states.forEach((s, t) => {
    if (s === null) return;
    const last = runs[runs.length - 1];
    if (last && last.state === s && last.t1 === t - 1) last.t1 = t;
    else runs.push({ state: s, t0: t, t1: t });
  });
  return runs;
}

export function allStates(ch: Channels, config: AnalysisConfig): Map<number, (RiderState | null)[]> {
  return new Map(ch.riders.map((c) => [c.rider.id, riderStates(c, config)]));
}

/** Runs shorter than minRun take the state of the run before them (the first run is kept). */
function debounce(raw: (RiderState | null)[], minRun: number): (RiderState | null)[] {
  const out = raw.slice();
  let prev: RiderState | null = null;
  let t = 0;
  while (t < out.length) {
    const s = raw[t];
    let e = t;
    while (e + 1 < out.length && raw[e + 1] === s) e++;
    if (s !== null && prev !== null && e - t + 1 < minRun) {
      for (let k = t; k <= e; k++) out[k] = prev;
    } else if (s !== null) {
      prev = s;
    } else {
      prev = null;
    }
    t = e + 1;
  }
  return out;
}

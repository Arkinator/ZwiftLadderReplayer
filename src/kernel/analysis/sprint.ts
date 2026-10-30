import type { RaceData } from '../model/types';
import type { Channels, RiderChannels } from './channels';
import type { AnalysisConfig } from './config';
import { round, type RaceEvent } from './events';

// The sprints at the line: every group of riders who arrived together, and for each rider where
// they jumped, where they came out of the draft for good, and how hard they went.

export interface SprintRow {
  rider: number;
  /** Finishing position in the race, 1-based; null for a DQ'd rider, who rides in their group but takes no place. */
  pos: number | null;
  /** Official finish time, s. */
  finishT: number;
  /** When the rider reached the line in the replay, s. */
  lineT: number;
  /** Behind the first rider of the group, s. */
  gapS: number;
  /** Start of the surge or sprint event that carried the rider to the line. */
  jump: { t: number; toLineM: number; event: string } | null;
  /** Start of the last unbroken stretch with no wheel within the draft distance, up to the line; null = on a wheel at the line. */
  wind: { t: number; toLineM: number; seconds: number } | null;
  /** Best 1 s power from the jump (or the last 40 s) to the line. */
  peak: { w: number; wkg: number | null; t: number };
}

export interface SprintGroup {
  /** Index among all arrival groups, solo arrivals included. */
  idx: number;
  /** The race winner is in it. */
  forWin: boolean;
  /** Best place in the group; null if all of it was DQ'd. */
  forPos: number | null;
  /** Finish time of the group's first rider, s. */
  headT: number;
  /** Behind the race winner, s. */
  gapToWinnerS: number;
  /** Earliest jump in the group (or 30 s before its first rider finished), s. */
  startT: number;
  riders: SprintRow[];
}

export interface FinalSprint {
  /** The sprint view shows this last stretch: at least finalSprint.windowM, longer to fit the earliest jump, m. */
  windowM: number;
  draftM: number;
  arriveGapS: number;
  /** Groups of two or more that arrived together, in finishing order. */
  groups: SprintGroup[];
}

export function finalSprint(race: RaceData, ch: Channels, events: RaceEvent[], config: AnalysisConfig): FinalSprint | null {
  const cfg = config.finalSprint;
  const draftM = config.states.followMaxGapM;
  // DQ'd riders who crossed the line arrived with someone too; they take no place.
  const fin = ch.riders
    .filter((c) => c.rider.finishTime !== null && (!c.rider.dq || c.rider.lineTime !== null))
    .sort((a, b) => a.rider.finishTime! - b.rider.finishTime! || a.rider.id - b.rider.id);
  const placed = fin.filter((c) => !c.rider.dq);
  if (!placed.length) return null;
  const winner = placed[0].rider.finishTime!;
  const total = race.course.total;

  // Arrival groups: a new group starts wherever consecutive finishers are more than arriveGapS apart.
  const arrivals: RiderChannels[][] = [];
  fin.forEach((c, k) => {
    if (!k || c.rider.finishTime! - fin[k - 1].rider.finishTime! > cfg.arriveGapS) arrivals.push([]);
    arrivals[arrivals.length - 1].push(c);
  });

  const exposed = (c: RiderChannels, t: number) => {
    if (!c.racing[t]) return false;
    for (const o of ch.riders) {
      if (o === c || !o.racing[t]) continue;
      const gap = o.d[t] - c.d[t];
      if (gap > cfg.sideBySideM && gap <= draftM) return false;
    }
    return true;
  };

  const row = (c: RiderChannels, head: number): SprintRow => {
    // Riding ends on the line; official times only set the order and gaps (analysis.md).
    const F = c.rider.lineTime ?? c.rider.finishTime!;
    const last = Math.min(Math.floor(F), ch.T);
    const effort = events.filter((e) => e.rider === c.rider.id && e.type === 'sprint').sort((a, b) => b.t0 - a.t0)[0];
    const jump = effort ? { t: effort.t0, toLineM: round(total - c.d[effort.t0], 0)!, event: effort.id } : null;

    let wind: SprintRow['wind'] = null;
    if (exposed(c, last)) {
      let t = last;
      while (t - 1 >= Math.max(0, last - cfg.windLookbackS) && exposed(c, t - 1)) t--;
      wind = { t, toLineM: round(total - c.d[t], 0)!, seconds: round(F - t, 1)! };
    }

    let pw = 0, pt = last;
    for (let t = Math.max(0, jump ? jump.t : last - 40); t <= last; t++) if (c.power[t] > pw) { pw = c.power[t]; pt = t; }
    const kg = c.rider.weightKg;
    return {
      rider: c.rider.id,
      pos: c.rider.dq ? null : placed.indexOf(c) + 1,
      finishT: c.rider.finishTime!,
      lineT: F,
      gapS: round(c.rider.finishTime! - head, 2)!,
      jump,
      wind,
      peak: { w: Math.round(pw), wkg: kg ? round(pw / kg, 1) : null, t: pt },
    };
  };

  const groups: SprintGroup[] = [];
  arrivals.forEach((g, idx) => {
    if (g.length < 2) return;
    const head = g[0].rider.finishTime!;
    const riders = g.map((c) => row(c, head));
    const jumps = riders.map((r) => r.jump?.t).filter((x): x is number => x !== undefined);
    const forPos = riders.find((r) => r.pos !== null)?.pos ?? null;
    groups.push({ idx, forWin: forPos === 1, forPos, headT: head, gapToWinnerS: round(head - winner, 1)!, startT: jumps.length ? Math.min(...jumps) : Math.max(0, head - 30), riders });
  });
  // A rider who goes from far out and holds it to the line never starts a separate sprint: that long
  // effort is their sprint, so stretch the window to show where it started.
  const jumps = groups.flatMap((g) => g.riders.map((r) => r.jump?.toLineM ?? 0));
  const windowM = Math.min(cfg.maxWindowM, Math.max(cfg.windowM, Math.ceil((Math.max(0, ...jumps) + 25) / 100) * 100));
  return { windowM, draftM, arriveGapS: cfg.arriveGapS, groups };
}

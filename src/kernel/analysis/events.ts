import { interp } from '../model/course';
import type { Course, RaceData, Side } from '../model/types';
import { gapBetween, type Channels, type RiderChannels } from './channels';
import type { AnalysisConfig } from './config';
import type { RefPower } from './reference';

// Events are named after what was measured: a power surge, a sprint (a surge to the line), a
// time gap opening inside a group, a time gap to the riders ahead closing. Anything that reads
// intent into them ("attack") lives in interpret.ts as a combination of these.

export type EventType = 'surge' | 'sprint' | 'gap_open' | 'gap_close';

export interface TeamSplit { home: number[]; away: number[] }

/** Riding alone: `dropped` behind the group last ridden in, or `away` ahead of it. */
export type SoloSide = 'dropped' | 'away';

export interface RaceEvent {
  id: string;
  type: EventType;
  rider: number;
  t0: number; // first second of the event window
  t1: number; // last second, inclusive
  routeKm: number; // where it started
  gradePct: number; // mean course gradient over the stretch covered
  power: {
    avg: number;
    peak1: number;
    peak5: number;
    /** Reference power the surge thresholds scale with, and where it came from. */
    ref: number;
    refSource: RefPower['source'];
    avgPctRef: number;
    /** avg / the rider's profile best for the window's duration, %. */
    avgPctPb: number | null;
    peak5PctPb: number | null;
  };
  hr: { avg: number; max: number; start: number; end: number } | null;
  /** Position in the rider's group the second before the event, and who was in it. */
  groupBefore: { rank: number; size: number; riders: number[] } | null;
  /** What `gaps` measure, and the second they're measured from. */
  gapMeasure: 'former_group' | 'target' | 'split';
  gapRefT: number;
  gaps: { afterS: number; gapS: number | null }[];
  responders: { rider: number; latencyS: number }[];
  /** Surges and sprints: where the rider rode relative to the others (interpret.ts reads intent from it). */
  position?: {
    /** Best place in a group of two or more from t0 to attack.rankAfterS after t1 (1 = first); null if never in one. */
    bestRank: number | null;
    /**
     * The second the rider's smoothed power first reached surge.startRatio × reference: the jump.
     * An effort starts earlier, where the ramp-up began, which on a climb is the same second for
     * everyone who rides it hard.
     */
    onsetT: number;
    /**
     * Alone the second before: whether the group the rider last rode in is now ahead of them
     * (`dropped`) or behind them (`away`); null when not alone, or never in a group yet.
     */
    alone: SoloSide | null;
  };
  close?: {
    gapStartS: number;
    target: { kind: 'rider' | 'group'; riders: number[]; size: number; teams: TeamSplit; teammates: number; loneTeammate: boolean };
    /** Riders on the closer's wheel for at least config.gap.towedMinShare of the close. */
    towed: { rider: number; share: number }[];
  };
  open?: {
    ahead: number;
    behind: number;
    front: TeamSplit;
    back: TeamSplit;
    /**
     * The back side lost the group: nobody on the front side jumped (a surge's onsetT) from t0 to
     * the split, and the back side is no bigger than the front. Else the front rode away.
     */
    dropped: boolean;
    /** The last second the back side was still on the front side's wheel (within states.followMaxGapM). */
    lostT: number;
  };
}

interface Ctx {
  race: RaceData;
  ch: Channels;
  config: AnalysisConfig;
  refs: Map<number, RefPower>;
  pbs: Map<number, ((secs: number) => number | null) | null>;
}

export function detectEvents(ctx: Ctx): RaceEvent[] {
  const out: RaceEvent[] = [];
  const moves = new Map(ctx.ch.riders.map((c) => [c.rider.id, efforts(ctx, c)]));
  for (const c of ctx.ch.riders) out.push(...surges(ctx, c, moves));
  out.push(...gapOpens(ctx, out), ...gapCloses(ctx));
  return out.sort((a, b) => a.t0 - b.t0 || a.rider - b.rider || a.type.localeCompare(b.type));
}

/** A rider's efforts from their power alone: qualifying surges, extended and merged across breathers. */
export function efforts(ctx: Ctx, c: RiderChannels): [number, number][] {
  const { config } = ctx;
  const ref = ctx.refs.get(c.rider.id);
  if (!ref) return [];
  const R = ref.watts, n = c.racing.length;
  // Runs above the end threshold, merged across short dips.
  const runs: [number, number][] = [];
  for (let t = 0; t < n; t++) {
    if (!(c.powerSmooth[t] >= config.surge.endRatio * R)) continue;
    const last = runs[runs.length - 1];
    if (last && t - last[1] <= config.surge.mergeS) last[1] = t;
    else runs.push([t, t]);
  }
  const found: [number, number][] = [];
  for (const [a, b] of runs) {
    if (b - a + 1 < config.surge.minS) continue;
    let peak = 0;
    for (let t = a; t <= b; t++) peak = Math.max(peak, c.powerSmooth[t] || 0);
    if (peak < config.surge.startRatio * R) continue;
    // The rise is measured from the riding since the rider's last surge, not from that surge: going
    // again after a breather is a rise.
    const prev = found.length ? found[found.length - 1][1] : -1;
    const base = mean(c.power, Math.max(a - config.surge.baseWindowS, prev + 1), a - 1);
    if (base !== null && peak < config.surge.riseRatio * base) continue;
    // The effort starts where the rider went above surge.extendRatio × reference, not where they
    // crossed the higher bar that qualifies it: on a climb the ramp-up is part of the move.
    let a0 = a, b0 = b, gap = 0;
    for (let t = a - 1; t >= 0 && c.racing[t]; t--) {
      if (c.powerSmooth[t] >= config.surge.extendRatio * R) { a0 = t; gap = 0; } else if (++gap > config.surge.mergeS) break;
    }
    gap = 0;
    for (let t = b + 1; t < n && c.racing[t]; t++) {
      if (c.powerSmooth[t] >= config.surge.extendRatio * R) { b0 = t; gap = 0; } else if (++gap > config.surge.mergeS) break;
    }
    found.push([a0, b0]);
  }
  // Extended efforts may now touch; merge them. So do efforts with only a short lull between them
  // that never drops far below threshold: one move with a breath in it, not two.
  found.sort((x, y) => x[0] - y[0]);
  const lullHeld = (a: number, b: number) => {
    for (let t = a; t <= b; t++) if (!(c.powerSmooth[t] >= config.surge.bridgeFloorRatio * R)) return false;
    return (mean(c.power, a, b) ?? 0) >= config.surge.bridgeRatio * R;
  };
  for (let k = found.length - 1; k > 0; k--) {
    const prevEnd = found[k - 1][1], start = found[k][0];
    if (start <= prevEnd + config.surge.mergeS || (start - prevEnd - 1 <= config.surge.bridgeS && lullHeld(prevEnd + 1, start - 1))) {
      found[k - 1][1] = Math.max(prevEnd, found[k][1]);
      found.splice(k, 1);
    }
  }
  return found;
}

/** Surges and the sprint: the rider's efforts, joined where the race situation says the move went on. */
function surges(ctx: Ctx, c: RiderChannels, moves: Map<number, [number, number][]>): RaceEvent[] {
  const { config } = ctx;
  const ref = ctx.refs.get(c.rider.id);
  if (!ref) return [];
  const R = ref.watts, n = c.racing.length;
  const found = (moves.get(c.rider.id) ?? []).map(([a, b]): [number, number] => [a, b]);
  // The race situation says the move went on, whatever the power did (easing in a draft, coasting
  // downhill, losing the wheel for a moment): after an effort the rider stayed in one group behind a
  // rider whose own effort began at most attack.followWindowS before theirs and is still going, and didn't drop back from them by more
  // than moveLoseS. The effort lasts while that holds, up to the end of theirs, taking in the
  // rider's later efforts in which they stay in that rider's group; one that splits it starts a new move.
  for (let k = 0; k < found.length; k++) {
    const [a, b] = found[k];
    if (!c.racing[b]) continue;
    for (const m of groupMates(ctx.ch, c, b)) {
      const move = (moves.get(m.rider.id) ?? []).find(([x0, x1]) => x0 <= a && a - x0 <= config.attack.followWindowS && x1 > b);
      if (!(gapBetween(m, c, b) > 0) || !move) continue;
      const together = (t: number) => !!c.racing[t] && !!m.racing[t] && m.group[t] === c.group[t];
      let end = b, g0 = gapBetween(m, c, b);
      for (let t = b + 1; t <= move[1]; t++) {
        const next = found[k + 1];
        if (next && next[0] === t) {
          let along = true;
          for (let u = t; u <= Math.min(next[1], move[1]) && along; u++) along = together(u) && gapBetween(m, c, u) > 0;
          if (!along) break;
          // Their own effort, still with the other rider and behind them: part of this move (going
          // past them is a move of their own). Losing ground is measured again from its end.
          found.splice(k + 1, 1);
          end = t = next[1];
          g0 = gapBetween(m, c, t);
          continue;
        }
        const g = gapBetween(m, c, t);
        if (!together(t) || !(g > 0 && g <= g0 + config.surge.moveLoseS)) break;
        end = t;
      }
      found[k][1] = end;
      if (end > b) break;
    }
  }

  // The sprint: the effort the rider held to the line. Walking back from the line over the stretch
  // ridden at or above sprint.holdRatio × reference, every surge in it is part of one effort, from
  // the first surge's start to the line. An attack held to the line is the sprint. So is a last
  // surge that ended within sprint.toLineS of the line: a sprint the rider faded or sat up in, which
  // then ends where the effort did. A rider who sat up earlier has none.
  const out: RaceEvent[] = [];
  let sprint: [number, number] | null = null;
  const line = c.rider.lineTime;
  if (line !== null) {
    const L = Math.min(Math.floor(line), n - 1);
    const held = (t: number) => (mean(c.power, t - config.sprint.holdSmoothS + 1, t) ?? 0) >= config.sprint.holdRatio * R;
    let start = L + 1, dip = 0;
    for (let t = L; t >= 0 && c.racing[t]; t--) {
      if (held(t)) { start = t; dip = 0; }
      else if (++dip > config.sprint.holdMergeS) break;
    }
    const inside = found.filter(([, b]) => b >= start || b >= L - config.sprint.toLineS);
    if (inside.length) sprint = [Math.min(...inside.map(([a]) => a)), start <= L ? L : Math.max(...inside.map(([, b]) => b))];
  }
  if (sprint) found.splice(0, found.length, ...found.filter(([, b]) => b < sprint![0]), sprint);

  for (const [a, b] of found) {
    const isSprint = !!sprint && a === sprint[0] && b === sprint[1];
    const ev = describe(ctx, c, isSprint ? 'sprint' : 'surge', a, b);
    const mates = groupMates(ctx.ch, c, a - 1);
    ev.gapMeasure = 'former_group';
    ev.gapRefT = a;
    ev.gaps = config.gapProbesS.map((k) => ({ afterS: k, gapS: round(formerGroupGap(ctx.ch, c, mates, a + k), 1) }));
    ev.responders = responders(ctx, mates, a);
    let onset = a;
    while (onset < b && !(c.powerSmooth[onset] >= config.surge.startRatio * R)) onset++;
    ev.position = { bestRank: bestRank(c, a, Math.min(ctx.ch.T, b + config.attack.rankAfterS)), onsetT: onset, alone: a > 0 && c.racing[a - 1] && c.groupSize[a - 1] <= 1 ? soloSide(ctx.ch, c, a - 1) : null };
    out.push(ev);
  }
  return out;
}

function gapOpens(ctx: Ctx, surges: RaceEvent[]): RaceEvent[] {
  const { ch, config } = ctx;
  const out: RaceEvent[] = [];
  for (let t = config.gap.minTogetherS; t + config.gap.persistS <= ch.T; t++) {
    const gs = ch.groups[t];
    for (let g = 0; g + 1 < gs.length; g++) {
      const a = ch.byId.get(gs[g][gs[g].length - 1])!, b = ch.byId.get(gs[g + 1][0])!;
      if (!together(a, b, t - config.gap.minTogetherS, t - 1)) continue;
      if (!apart(a, b, t, t + config.gap.persistS - 1)) continue;
      // Window starts where the gap was smallest (latest such second) in the lookback.
      let t0 = t, minGap = Infinity;
      for (let k = Math.max(0, t - config.gap.openLookbackS); k <= t; k++) {
        const v = gapBetween(a, b, k);
        if (v <= minGap) { minGap = v; t0 = k; }
      }
      const former = ch.groups[t - 1][a.group[t - 1]];
      const front: number[] = [], back: number[] = [];
      for (const id of former) (ch.byId.get(id)!.d[t] >= a.d[t] ? front : back).push(id);
      const ev = describe(ctx, a, 'gap_open', t0, t);
      ev.gapMeasure = 'split';
      ev.gapRefT = t;
      ev.gaps = config.gapProbesS.map((k) => ({ afterS: k, gapS: round(gapBetween(a, b, t + k), 1) }));
      ev.responders = responders(ctx, back.filter((id) => id !== a.rider.id), t0);
      const jumped = surges.some((e) => e.position && front.includes(e.rider) && e.position.onsetT >= t0 && e.position.onsetT <= t);
      let lostT = t0;
      for (let k = t; k >= t0; k--) if (a.d[k] - b.d[k] <= config.states.followMaxGapM) { lostT = k; break; }
      ev.open = { ahead: a.rider.id, behind: b.rider.id, front: bySide(ctx.race, front), back: bySide(ctx.race, back), dropped: !jumped && back.length <= front.length, lostT };
      out.push(ev);
    }
  }
  return out;
}

function gapCloses(ctx: Ctx): RaceEvent[] {
  const { ch, config, race } = ctx;
  const out: RaceEvent[] = [];
  for (let t = config.gap.persistS; t + config.gap.persistS <= ch.T; t++) {
    const gs = ch.groups[t - 1];
    for (let g = 0; g + 1 < gs.length; g++) {
      const x = ch.byId.get(gs[g][gs[g].length - 1])!, c = ch.byId.get(gs[g + 1][0])!;
      if (!apart(x, c, t - config.gap.persistS, t - 1)) continue;
      if (!together(x, c, t, t + config.gap.persistS - 1)) continue;
      let t0 = t, maxGap = -Infinity;
      for (let k = Math.max(0, t - config.gap.closeLookbackS); k <= t; k++) {
        const v = gapBetween(x, c, k);
        if (v > maxGap) { maxGap = v; t0 = k; }
      }
      const target = gs[g];
      const teams = bySide(race, target);
      const side = c.rider.side;
      const teammates = teams[side].length;
      const span = t - t0 + 1;
      const towed = ch.riders
        .filter((o) => o !== c && o.group[t] === c.group[t])
        .map((o) => {
          let on = 0;
          for (let k = t0; k <= t; k++) if (o.wheel[k] === c.rider.id && o.wheelGapM[k] <= config.states.followMaxGapM) on++;
          return { rider: o.rider.id, share: round(on / span, 2)! };
        })
        .filter((o) => o.share >= config.gap.towedMinShare);
      const ev = describe(ctx, c, 'gap_close', t0, t);
      ev.gapMeasure = 'target';
      ev.gapRefT = t;
      ev.gaps = config.gapProbesS.map((k) => ({ afterS: k, gapS: round(gapBetween(x, c, t + k), 1) }));
      ev.close = {
        gapStartS: round(maxGap, 1)!,
        target: { kind: target.length === 1 ? 'rider' : 'group', riders: target, size: target.length, teams, teammates, loneTeammate: target.length === 1 && teammates === 1 },
        towed,
      };
      out.push(ev);
    }
  }
  return out;
}

/** The fields every event has, over [t0, t1]; gaps and responders are filled in by the caller. */
function describe(ctx: Ctx, c: RiderChannels, type: EventType, t0: number, t1: number): RaceEvent {
  const ref = ctx.refs.get(c.rider.id);
  const pb = ctx.pbs.get(c.rider.id) ?? null;
  const avg = mean(c.power, t0, t1) ?? 0;
  let peak1 = 0;
  for (let t = t0; t <= t1; t++) peak1 = Math.max(peak1, c.power[t] || 0);
  const peak5 = best5(c, t0, t1);
  const hrs: number[] = [];
  for (let t = t0; t <= t1; t++) if (c.hr[t] > 0) hrs.push(c.hr[t]);
  const before = t0 > 0 && c.racing[t0 - 1] ? { rank: c.groupRank[t0 - 1], size: c.groupSize[t0 - 1], riders: ctx.ch.groups[t0 - 1][c.group[t0 - 1]] } : null;
  const pbAvg = pb?.(t1 - t0 + 1) ?? null, pb5 = pb?.(5) ?? null;
  return {
    id: `${type}:${c.rider.id}:${t0}-${t1}`,
    type,
    rider: c.rider.id,
    t0,
    t1,
    routeKm: round(c.d[t0] / 1000, 2)!,
    gradePct: round(meanGrade(ctx.race.course, c.d[t0], c.d[t1]), 1)!,
    power: {
      avg: Math.round(avg),
      peak1: Math.round(peak1),
      peak5: Math.round(peak5),
      ref: Math.round(ref?.watts ?? 0),
      refSource: ref?.source ?? 'race20',
      avgPctRef: ref ? round((avg / ref.watts) * 100, 1)! : 0,
      avgPctPb: pbAvg ? round((avg / pbAvg) * 100, 1) : null,
      peak5PctPb: pb5 ? round((peak5 / pb5) * 100, 1) : null,
    },
    hr: hrs.length ? { avg: Math.round(hrs.reduce((s, v) => s + v, 0) / hrs.length), max: Math.max(...hrs), start: hrs[0], end: hrs[hrs.length - 1] } : null,
    groupBefore: before,
    gapMeasure: 'former_group',
    gapRefT: t0,
    gaps: [],
    responders: [],
  };
}

/** Best place in a group of two or more over [from, to]; null if the rider was never in one. */
function bestRank(c: RiderChannels, from: number, to: number): number | null {
  let best: number | null = null;
  for (let t = from; t <= to; t++) if (c.racing[t] && c.groupSize[t] > 1) best = Math.min(best ?? Infinity, c.groupRank[t]);
  return best;
}

/**
 * A rider alone at t: is the group they last rode in ahead of them (dropped) or behind them (away)?
 * Judged by most of its riders still racing at t; null if the rider hasn't been in a group yet.
 */
export function soloSide(ch: Channels, c: RiderChannels, t: number): SoloSide | null {
  for (let k = t; k >= 0; k--) {
    if (!c.racing[k] || c.groupSize[k] <= 1) continue;
    const mates = groupMates(ch, c, k).filter((m) => m.racing[t]);
    if (!mates.length) return null;
    const ahead = mates.filter((m) => gapBetween(m, c, t) > 0).length; // >0: m ahead of c
    return ahead * 2 >= mates.length ? 'dropped' : 'away';
  }
  return null;
}

/** Riders in c's group at t, other than c. */
function groupMates(ch: Channels, c: RiderChannels, t: number): RiderChannels[] {
  if (t < 0 || !c.racing[t]) return [];
  return ch.groups[t][c.group[t]].filter((id) => id !== c.rider.id).map((id) => ch.byId.get(id)!);
}

/**
 * Signed gap from c to its former group-mates at t, s: positive when c is ahead of all of them
 * (by the smallest margin), negative when behind all of them, 0 while some are ahead and some behind.
 */
function formerGroupGap(ch: Channels, c: RiderChannels, mates: RiderChannels[], t: number): number | null {
  if (t > ch.T || !c.racing[t]) return null;
  const gaps = mates.map((m) => gapBetween(m, c, t)).filter((g) => !Number.isNaN(g)); // >0: m ahead of c
  if (!gaps.length) return null;
  if (gaps.every((g) => g < 0)) return Math.min(...gaps.map((g) => -g));
  if (gaps.every((g) => g > 0)) return -Math.min(...gaps);
  return 0;
}

/** Riders whose smoothed power rises to config.response.riseRatio × their own base within the window. */
function responders(ctx: Ctx, riders: (RiderChannels | number)[], t0: number): { rider: number; latencyS: number }[] {
  const { config, ch } = ctx;
  const out: { rider: number; latencyS: number }[] = [];
  for (const r of riders) {
    const m = typeof r === 'number' ? ch.byId.get(r)! : r;
    const base = mean(m.power, t0 - config.surge.baseWindowS, t0 - 1);
    if (base === null || base <= 0) continue;
    const thr = config.response.riseRatio * base;
    if (m.powerSmooth[t0] >= thr) continue; // already pushing: the terrain or their own effort, not a response
    for (let t = t0 + 1; t <= Math.min(ch.T, t0 + config.response.windowS); t++) {
      if (m.powerSmooth[t] >= thr) { out.push({ rider: m.rider.id, latencyS: t - t0 }); break; }
    }
  }
  return out.sort((a, b) => a.latencyS - b.latencyS || a.rider - b.rider);
}

function together(a: RiderChannels, b: RiderChannels, from: number, to: number): boolean {
  for (let t = Math.max(0, from); t <= to; t++) if (!a.racing[t] || !b.racing[t] || a.group[t] !== b.group[t]) return false;
  return from >= 0;
}

function apart(a: RiderChannels, b: RiderChannels, from: number, to: number): boolean {
  for (let t = Math.max(0, from); t <= to; t++) if (!a.racing[t] || !b.racing[t] || a.group[t] === b.group[t]) return false;
  return from >= 0;
}

function bySide(race: RaceData, ids: number[]): TeamSplit {
  const side = new Map(race.riders.map((r) => [r.id, r.side] as [number, Side]));
  return { home: ids.filter((id) => side.get(id) === 'home'), away: ids.filter((id) => side.get(id) === 'away') };
}

/** Mean of the non-NaN values over [from, to]; null if there are none. */
export function mean(xs: Float64Array, from: number, to: number): number | null {
  let s = 0, n = 0;
  for (let t = Math.max(0, from); t <= Math.min(xs.length - 1, to); t++) if (!Number.isNaN(xs[t])) { s += xs[t]; n++; }
  return n ? s / n : null;
}

/** Best 5 s average power within [from, to] (the whole window's average if shorter). */
function best5(c: RiderChannels, from: number, to: number): number {
  if (to - from + 1 < 5) return mean(c.power, from, to) ?? 0;
  let best = 0;
  for (let t = from; t + 4 <= to; t++) best = Math.max(best, mean(c.power, t, t + 4) ?? 0);
  return best;
}

function meanGrade(course: Course, d0: number, d1: number): number {
  if (d1 - d0 < 50) { const m = (d0 + d1) / 2; d0 = Math.max(0, m - 25); d1 = Math.min(course.total, m + 25); }
  return d1 > d0 ? ((interp(course.d, course.ele, d1) - interp(course.d, course.ele, d0)) / (d1 - d0)) * 100 : 0;
}

export function round(v: number | null, digits: number): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

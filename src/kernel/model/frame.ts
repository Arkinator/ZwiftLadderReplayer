import { interp } from './course';
import type { RaceData, Rider, Side, Stream } from './types';
import { shownBattery } from './wbal';

/** A time gap above this between consecutive riders splits them into separate groups. */
export const GROUP_GAP_S = 2;
/** Power is shown as a trailing average over this many seconds; raw 1 Hz power is too jumpy to read. */
export const POWER_AVG_S = 3;

export type RiderState = 'racing' | 'finished' | 'out';

export interface RiderFrame {
  rider: Rider;
  state: RiderState;
  d: number; // course distance, m
  /** Raw Zwift distance; only breaks ties (e.g. everyone at 0 in the start pen). */
  rawD: number;
  x: number;
  y: number;
  power: number; // W, trailing average
  wkg: number | null;
  speed: number; // m/s
  hr: number;
  cad: number;
  /** The battery shown, 0–1 (the effort battery, or W' left behind the switch: battery.ts); null without an estimate. */
  wbal: number | null;
  pos: number; // 1-based among riders with data
  points: number; // ladder points if the order held; DQ'd riders take no place and score 0
  gapLeader: number; // s
  gapAhead: number; // s, 0 for the leader
  group: number;
}

export type GroupKind = 'lead' | 'solo' | 'break' | 'peloton' | 'chase' | 'dropped' | 'finished' | 'out';

export interface GroupFrame {
  idx: number;
  kind: GroupKind;
  members: RiderFrame[];
  /** Gap from the last rider of the group ahead to this group's first rider, s. */
  gapPrev: number;
}

export interface Frame {
  t: number;
  rows: RiderFrame[]; // ranked
  groups: GroupFrame[];
  /** Riders with no stream (e.g. DNF before the data was recorded). */
  missing: Rider[];
  score: Record<Side, number>;
  finished: Record<Side, number>;
}

/** Index of the last sample at or before t. */
function idxAt(s: Stream, t: number): number {
  const ts = s.t;
  if (t <= ts[0]) return 0;
  if (t >= ts[ts.length - 1]) return ts.length - 1;
  let lo = 0, hi = ts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ts[mid] <= t) lo = mid; else hi = mid;
  }
  return lo;
}

/** First time the stream reaches course distance dv (NaN if it never does). */
export function timeAtDistance(s: Stream, dv: number): number {
  const d = s.d;
  const n = d.length;
  if (dv <= d[0]) return s.t[0];
  if (dv > d[n - 1]) return NaN;
  let lo = 0, hi = n - 1; // invariant: d[lo] < dv <= d[hi]
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (d[mid] < dv) lo = mid; else hi = mid;
  }
  const span = d[hi] - d[lo];
  return s.t[lo] + (s.t[hi] - s.t[lo]) * (span > 0 ? (dv - d[lo]) / span : 0);
}

export function streamEnd(s: Stream): number {
  return s.t[s.t.length - 1];
}

/** Points for the winner; P2 gets one less, and so on down to 0. */
export function topPoints(race: RaceData): number {
  return Math.max(10, ...race.riders.map((r) => r.points));
}

/** Until the last rider reaches the line (or their data ends, for riders who didn't finish). */
export function raceDuration(race: RaceData): number {
  let end = 0;
  for (const r of race.riders) if (r.stream) end = Math.max(end, r.lineTime ?? streamEnd(r.stream));
  return Math.ceil(end);
}

export function computeFrame(race: RaceData, t: number): Frame {
  const total = race.course.total;
  const rows: RiderFrame[] = [];
  const missing: Rider[] = [];
  for (const rider of race.riders) {
    const s = rider.stream;
    if (!s) { missing.push(rider); continue; }
    const state: RiderState =
      rider.lineTime !== null && t >= rider.lineTime ? 'finished' : rider.lineTime === null && t > streamEnd(s) ? 'out' : 'racing';
    const i = idxAt(s, t);
    // Over the line, a rider stays where they crossed it: the data runs on, and Zwift may move them back to the start.
    const at = state === 'finished' ? rider.lineTime! : t;
    let p = 0, c = 0;
    for (let k = Math.max(0, i - POWER_AVG_S + 1); k <= i; k++) { p += s.power[k]; c++; }
    const power = state === 'racing' ? p / c : 0;
    rows.push({
      rider,
      state,
      d: state === 'finished' ? total : interp(s.t, s.d, t),
      rawD: interp(s.t, s.rawD, at),
      x: interp(s.t, s.x, at),
      y: interp(s.t, s.y, at),
      power,
      wkg: rider.weightKg ? power / rider.weightKg : null,
      speed: state === 'racing' ? s.speed[i] : 0,
      hr: s.hr[i],
      cad: state === 'racing' ? s.cad[i] : 0,
      wbal: rider.energy ? interp(s.t, shownBattery(rider.energy), t) : null,
      pos: 0,
      points: 0,
      gapLeader: 0,
      gapAhead: 0,
      group: 0,
    });
  }

  const rank = (r: RiderFrame) => (r.state === 'finished' ? 0 : r.state === 'racing' ? 1 : 2);
  rows.sort((a, b) => rank(a) - rank(b) || (a.state === 'finished' ? a.rider.finishTime! - b.rider.finishTime! : b.d - a.d || b.rawD - a.rawD));

  const top = topPoints(race);
  const score: Record<Side, number> = { home: 0, away: 0 };
  const finished: Record<Side, number> = { home: 0, away: 0 };
  const groups: GroupFrame[] = [];
  let place = 0; // scoring place, skipping DQ'd riders
  rows.forEach((r, k) => {
    r.pos = k + 1;
    if (!r.rider.dq && r.state !== 'out') place++;
    r.points = r.rider.dq || r.state === 'out' ? 0 : Math.max(0, top + 1 - place);
    score[r.rider.side] += r.points;
    if (r.state === 'finished') finished[r.rider.side]++;
    if (k > 0) {
      r.gapLeader = gapBetween(rows[0], r, t);
      r.gapAhead = gapBetween(rows[k - 1], r, t);
    }
    const prev = rows[k - 1];
    // Everyone over the line is one group, in finishing order; racing riders split on gaps.
    const split = k === 0 || r.state !== prev.state || (r.state === 'racing' && r.gapAhead > GROUP_GAP_S);
    if (split) groups.push({ idx: groups.length, kind: 'peloton', members: [], gapPrev: k === 0 ? 0 : r.gapAhead });
    r.group = groups.length - 1;
    groups[groups.length - 1].members.push(r);
  });
  labelGroups(groups);
  return { t, rows, groups, missing, score, finished };
}

/** Seconds `behind` trails `ahead`: when it reaches the line, or how long ago `ahead` was where `behind` is now. */
function gapBetween(ahead: RiderFrame, behind: RiderFrame, t: number): number {
  if (behind.state === 'out' || ahead.state === 'out') return NaN;
  if (behind.state === 'finished') return behind.rider.finishTime! - ahead.rider.finishTime!;
  const ta = timeAtDistance(ahead.rider.stream!, behind.d);
  return Number.isNaN(ta) ? NaN : Math.max(0, t - ta);
}

/**
 * The biggest live group of 2+ is the peloton; groups ahead of it are breaks (solo: an attack),
 * groups behind are chases (solo: dropped). With no peloton, the front group leads.
 */
function labelGroups(groups: GroupFrame[]) {
  let peloton: GroupFrame | null = null;
  for (const g of groups) {
    if (g.members[0].state === 'racing' && g.members.length > 1 && (!peloton || g.members.length > peloton.members.length)) peloton = g;
  }
  for (const g of groups) {
    const solo = g.members.length === 1;
    const state = g.members[0].state;
    if (state === 'finished') g.kind = 'finished';
    else if (state === 'out') g.kind = 'out';
    else if (g === peloton) g.kind = 'peloton';
    else if (peloton) g.kind = g.idx < peloton.idx ? (solo ? 'solo' : 'break') : solo ? 'dropped' : 'chase';
    else g.kind = g.idx === 0 ? 'lead' : solo ? 'dropped' : 'chase';
  }
}

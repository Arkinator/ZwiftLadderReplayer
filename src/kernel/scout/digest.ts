import { analyzeRace, buildChannels, type Analysis } from '../analysis';
import type { RaceData, RiderProfile, Side } from '../model/types';
import { smoothness } from '../model/power';
import { withEnergy } from '../model/wbal';
import { attachProfiles } from '../ladder/profile';
import { parseReplay } from '../ladder/replay';
import { raceEfforts, type RaceEffort } from '../plan/effort';

// One rider in one past race, boiled down to what the scouting view combines across races. Built
// from the same analysis the replay viewer shows, so every number here has a moment to watch.

/** Where in the race something happened: share of the race distance, 0–1. */
type Frac = number;

export interface AttackMark {
  t: number;
  frac: Frac;
  gradePct: number;
  durS: number;
  avgWkg: number | null;
  /** Average power as % of the rider's reference power (FTP or the race estimate). */
  pctRef: number;
  /** Ahead of everyone from the group they attacked out of, 60 s after the start; null if unknown. */
  stuck: boolean | null;
  /** Riders who followed it. */
  followers: number;
}

export interface FollowMark {
  t: number;
  frac: Frac;
  latencyS: number;
  /** The attack followed was by a rider of the other team. */
  ofOpponent: boolean;
}

/** A defensive surge: hanging on to the pace in a group, or chasing after being dropped. */
export interface MoveMark {
  t: number;
  frac: Frac;
}

export interface CloseMark {
  t: number;
  frac: Frac;
  /** Riders on the closer's wheel for most of it. */
  towed: number;
}

export interface SprintMark {
  /** Start of the sprint; null if no sprint effort was found. */
  t: number | null;
  toLineM: number | null;
  peakW: number;
  peakWkg: number | null;
  /** Place within the group that sprinted together, 1-based, and its size. */
  place: number;
  groupSize: number;
  /** The group sprinting for the win. */
  forWin: boolean;
  /** Distance to the line ridden without a wheel; 0 = on a wheel at the line. */
  windM: number;
}

/** A stretch ridden at sweet spot or harder: the 30 s average at or above PRESSURE.share of FTP. */
export interface PressureSpell {
  t: number;
  durS: number;
  /** Smoothness inside the spell, % (average ÷ NP, mirrored around 1). */
  smoothPct: number;
}

/** Races are cut into this many equal stretches of distance for the team's heat bar and curves. */
export const CURVE_BINS = 50;

/** Sweet spot starts at 88 % of FTP; dips up to bridgeS are bridged; spells shorter than minS are dropped. */
export const PRESSURE = { share: 0.88, bridgeS: 10, minS: 30 };

export interface RaceDigest {
  eventId: number;
  date: string;
  name: string;
  distanceM: number;
  rider: number;
  gender: 'MALE' | 'FEMALE' | null;
  side: Side;
  team: string;
  opponent: string;
  result: 'W' | 'L' | 'D';
  finishPos: number | null;
  /** Riders who finished (DQs left out). */
  finishers: number;
  dq: boolean;
  /** Never crossed the line. */
  dnf: boolean;
  weightKg: number | null;
  attacks: AttackMark[];
  follows: FollowMark[];
  closes: CloseMark[];
  holds: MoveMark[];
  chases: MoveMark[];
  sprint: SprintMark | null;
  /** When the rider lost the front group for good, before the first rider finished; null = never. */
  dropped: { t: number; frac: Frac } | null;
  /** Share of racing time leading a group, on a wheel, and alone, %. */
  leadingPct: number;
  shelteredPct: number;
  soloPct: number;
  /** Opponents' attacks launched from the rider's group, and how many of them the rider followed. */
  oppAttacksSeen: number;
  oppAttacksFollowed: number;
  /** Share of the race's work done above threshold (CP, else FTP), %. */
  anaerobicPct: number | null;
  /** Smoothness over the whole race, %. */
  smoothPct: number;
  pressure: PressureSpell[];
  /** Through the race in CURVE_BINS stretches of distance: mean HR (bpm) and W′ balance (% of W′); null where there's no data. */
  curve: { hr: (number | null)[]; wbalPct: (number | null)[] };
  /** Highest and average HR in the race, bpm. */
  maxHr: number | null;
  avgHr: number | null;
  anaerobicKjKg: number | null;
  driftPct: number | null;
  avgWkg: number | null;
  best5sWkg: number | null;
  best1mWkg: number | null;
  /** Best 20 minutes in the race, W (plan/effort.ts); null: a shorter race. */
  best20W: number | null;
  /** What they paid to ride in groups against what the sim's physics says it costs them, against the race's riders (0.05: 5 % more); null: too little time in groups. */
  effortOffset: number | null;
}

/**
 * A digest as today's code reads it, from one an older version shared (scouting reports keep their
 * digests): what it didn't have yet is empty rather than missing, so the views never meet undefined.
 */
export function normalizeDigest(d: Partial<RaceDigest> & Pick<RaceDigest, 'eventId' | 'rider'>): RaceDigest {
  const nulls = () => new Array<number | null>(CURVE_BINS).fill(null);
  const fit = (a: (number | null)[] | undefined) => (Array.isArray(a) && a.length === CURVE_BINS ? a : nulls());
  return {
    date: '', name: '', distanceM: 0, gender: null, side: 'home', team: '', opponent: '', result: 'D',
    finishPos: null, finishers: 0, dq: false, dnf: false, weightKg: null,
    sprint: null, dropped: null, leadingPct: 0, shelteredPct: 0, soloPct: 0, oppAttacksSeen: 0, oppAttacksFollowed: 0,
    anaerobicPct: null, smoothPct: 0, maxHr: null, avgHr: null, anaerobicKjKg: null, driftPct: null, avgWkg: null, best5sWkg: null, best1mWkg: null, best20W: null, effortOffset: null,
    ...d,
    attacks: d.attacks ?? [], follows: d.follows ?? [], closes: d.closes ?? [], holds: d.holds ?? [], chases: d.chases ?? [], pressure: d.pressure ?? [],
    curve: { hr: fit(d.curve?.hr), wbalPct: fit(d.curve?.wbalPct) },
  };
}

/** Parses and analyses a replay page the way the viewer does, with whatever profiles are known. */
export function analyseReplay(html: string, profiles: RiderProfile[]): { race: RaceData; analysis: Analysis } {
  const parsed = parseReplay(html);
  const riders = withEnergy(attachProfiles(parsed.riders, profiles, parsed.date), parsed.date);
  const race = { ...parsed, riders };
  return { race, analysis: analyzeRace(race) };
}

/** Digests for the given riders who have data in this race. */
export function digestRace(race: RaceData, a: Analysis, riderIds: number[]): RaceDigest[] {
  const total = race.course.total;
  const frac = (routeKm: number) => clamp01((routeKm * 1000) / total);
  const events = new Map(a.events.map((e) => [e.id, e]));
  const side = new Map(race.riders.map((r) => [r.id, r.side]));
  // Counter-attacks are attacks too: the rider took the initiative.
  const attacks = a.interpretations.filter((i) => i.type === 'attack' || i.type === 'counter');
  const follows = a.interpretations.filter((i) => i.type === 'follow');
  const ch = buildChannels(race, a.config);
  const finishers = race.riders.filter((r) => r.finishPos !== null && !r.dq).length;
  const firstLine = Math.min(...race.riders.map((r) => r.lineTime ?? r.finishTime ?? Infinity));
  const out: RaceDigest[] = [];
  // Read once for the race: every rider's is against the others'.
  let eff: Map<number, RaceEffort> | null = null;
  try { eff = raceEfforts(race); } catch { eff = null; }

  for (const id of riderIds) {
    const r = race.riders.find((x) => x.id === id);
    const c = ch.byId.get(id);
    const s = a.summary.find((x) => x.rider === id);
    if (!r || !c || !s) continue;
    const kg = r.weightKg;
    const wkg = (w: number | null | undefined) => (kg && w != null ? w / kg : null);
    const own = r.side, other: Side = own === 'home' ? 'away' : 'home';
    const us = race.teams[own].score, them = race.teams[other].score;

    const myAttacks: AttackMark[] = attacks.filter((i) => i.rider === id).map((i) => {
      const e = events.get(i.events[0])!;
      const g60 = e.gaps.find((g) => g.afterS === 60)?.gapS;
      return {
        t: i.t0,
        frac: frac(e.routeKm),
        gradePct: e.gradePct,
        durS: e.t1 - e.t0 + 1,
        avgWkg: wkg(e.power.avg),
        pctRef: e.power.avgPctRef,
        stuck: g60 == null ? null : g60 > 0,
        followers: follows.filter((f) => f.of === i.id).length,
      };
    });
    const myFollows: FollowMark[] = follows.filter((i) => i.rider === id).map((i) => {
      const e = events.get(i.events[0])!;
      const of = attacks.find((x) => x.id === i.of);
      return { t: i.t0, frac: frac(e.routeKm), latencyS: i.latencyS ?? 0, ofOpponent: !!of && side.get(of.rider) !== own };
    });
    const marks = (type: 'hold' | 'chase'): MoveMark[] => a.interpretations
      .filter((i) => i.type === type && i.rider === id)
      .map((i) => ({ t: i.t0, frac: frac(events.get(i.events[0])!.routeKm) }));
    const closes: CloseMark[] = a.events
      .filter((e) => e.type === 'gap_close' && e.rider === id)
      .map((e) => ({ t: e.t0, frac: frac(e.routeKm), towed: e.close?.towed.length ?? 0 }));

    // Opponents' attacks out of the rider's own group: the chances to follow.
    const seen = attacks.filter((i) => side.get(i.rider) === other && events.get(i.events[0])?.groupBefore?.riders.includes(id));
    const followed = seen.filter((i) => follows.some((f) => f.rider === id && f.of === i.id));

    let sprint: SprintMark | null = null;
    for (const g of a.finalSprint?.groups ?? []) {
      const k = g.riders.findIndex((x) => x.rider === id);
      if (k < 0) continue;
      const row = g.riders[k];
      sprint = {
        t: row.jump?.t ?? null,
        toLineM: row.jump?.toLineM ?? null,
        peakW: row.peak.w,
        peakWkg: row.peak.wkg,
        place: k + 1,
        groupSize: g.riders.length,
        forWin: g.idx === 0,
        windM: row.wind?.toLineM ?? 0,
      };
    }

    // The front group: the first group of two or more (a lone rider ahead of it is a breakaway).
    // Dropped = the last second in or ahead of it, if the rider wasn't there when the first rider finished.
    let dropped: RaceDigest['dropped'] = null;
    const end = Math.min(Math.floor(firstLine) - 1, ch.T);
    let lastIn = -1, first = -1;
    for (let t = 0; t <= end; t++) {
      if (!c.racing[t]) continue;
      if (first < 0) first = t;
      const gs = ch.groups[t];
      let front = gs.findIndex((g) => g.length >= 2);
      if (front < 0) front = 0;
      if (c.group[t] <= front) lastIn = t;
    }
    if (first >= 0 && lastIn < end && !(r.finishPos === 1)) {
      const t = Math.max(first, lastIn + 1);
      // A rider whose data ends early (DNF) is placed where it ended.
      const d = c.racing[t] ? c.d[t] : c.d[Math.max(first, lastIn)];
      dropped = { t, frac: clamp01(d / total) };
    }

    const span = s.window[1] - s.window[0] + 1;
    const tot = s.totals;
    const work = (tot.kjAerobic ?? 0) + (tot.kjAnaerobic ?? 0);

    // Pressure spells: runs of the 30 s average at sweet spot or above, short dips bridged.
    const pressure: PressureSpell[] = [];
    const ftp = r.ftp ?? tot.threshold?.w ?? null;
    if (ftp && r.stream) {
      const floor = PRESSURE.share * ftp;
      const runs: [number, number][] = [];
      for (let t = 0; t <= ch.T; t++) {
        if (!c.racing[t] || !(c.power30[t] >= floor)) continue;
        const last = runs[runs.length - 1];
        if (last && t - last[1] <= PRESSURE.bridgeS + 1) last[1] = t;
        else runs.push([t, t]);
      }
      for (const [t0, t1] of runs) {
        if (t1 - t0 + 1 < PRESSURE.minS) continue;
        const sm = smoothness(r.stream, t0 - 1, t1);
        if (sm) pressure.push({ t: t0, durS: t1 - t0 + 1, smoothPct: sm.pct });
      }
    }
    out.push({
      eventId: race.eventId,
      date: race.date,
      name: race.eventName,
      distanceM: total,
      rider: id,
      gender: r.gender,
      side: own,
      team: race.teams[own].name,
      opponent: race.teams[other].name,
      result: us > them ? 'W' : us < them ? 'L' : 'D',
      finishPos: r.dq ? null : r.finishPos,
      finishers,
      dq: r.dq,
      dnf: r.finishTime === null,
      weightKg: kg,
      attacks: myAttacks,
      follows: myFollows,
      closes,
      holds: marks('hold'),
      chases: marks('chase'),
      sprint,
      dropped,
      leadingPct: tot.leadingPct,
      shelteredPct: tot.shelteredPct,
      soloPct: span > 0 ? (s.states.solo.seconds / span) * 100 : 0,
      oppAttacksSeen: seen.length,
      oppAttacksFollowed: followed.length,
      curve: curves(r, total),
      maxHr: tot.maxHr,
      avgHr: tot.avgHr,
      anaerobicPct: work > 0 && tot.kjAnaerobic !== null ? (tot.kjAnaerobic / work) * 100 : null,
      smoothPct: tot.smoothnessPct,
      pressure,
      anaerobicKjKg: tot.kjAnaerobicPerKg,
      driftPct: s.drift?.pct ?? null,
      avgWkg: tot.avgWkg,
      best5sWkg: wkg(tot.best5sW),
      best1mWkg: wkg(tot.best1mW),
      best20W: eff?.get(id)?.best20W ?? null,
      effortOffset: eff?.get(id)?.offset ?? null,
    });
  }
  return out;
}

/** Mean HR and W′ balance per stretch of distance, up to where the rider reached the line. */
function curves(r: RaceData['riders'][number], total: number): RaceDigest['curve'] {
  const hr = new Array<number | null>(CURVE_BINS).fill(null), wbalPct = new Array<number | null>(CURVE_BINS).fill(null);
  const s = r.stream;
  if (!s || total <= 0) return { hr, wbalPct };
  const sum = new Float64Array(CURVE_BINS), n = new Float64Array(CURVE_BINS), wsum = new Float64Array(CURVE_BINS), wn = new Float64Array(CURVE_BINS);
  const end = r.lineTime ?? Infinity;
  const bal = r.energy?.balance, wp = r.energy?.wPrime;
  for (let i = 0; i < s.t.length && s.t[i] <= end; i++) {
    const k = Math.min(CURVE_BINS - 1, Math.max(0, Math.floor((s.d[i] / total) * CURVE_BINS)));
    if (s.hr[i] > 0) { sum[k] += s.hr[i]; n[k]++; }
    if (bal && wp) { wsum[k] += (bal[i] / wp) * 100; wn[k]++; }
  }
  for (let k = 0; k < CURVE_BINS; k++) {
    if (n[k]) hr[k] = sum[k] / n[k];
    if (wn[k]) wbalPct[k] = wsum[k] / wn[k];
  }
  return { hr, wbalPct };
}

function clamp01(x: number): number {
  return Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0;
}


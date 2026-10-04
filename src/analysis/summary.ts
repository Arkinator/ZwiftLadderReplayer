import { smoothPct } from '../model/power';
import { meanMaxPower } from '../model/wbal';
import type { RaceData, Side } from '../model/types';
import type { Channels, RiderChannels } from './channels';
import type { AnalysisConfig } from './config';
import { round, type RaceEvent } from './events';
import type { Interpretation } from './interpret';
import type { RiderState, StateRun } from './states';

export interface RiderSummary {
  rider: number;
  /** Racing seconds the summary covers, inclusive. */
  window: [number, number];
  states: Record<RiderState, { seconds: number; avgPower: number | null; vi: number | null }>;
  surges: number;
  sprints: number;
  /** Surges read as attacks (counter-attacks included), and as following someone else's attack. */
  attacks: number;
  follows: number;
  /** Surges read as keeping up with the pace inside a group, and as chasing after being dropped. */
  holds: number;
  chases: number;
  /** Work above the W' model's CP, kJ; null without the model. */
  kjAboveCp: { kj: number; cp: number } | null;
  /** Highest race best as % of the profile best, over config.pbDurations. */
  peakPctPb: { pct: number; durationS: number; watts: number; pb: number } | null;
  wbalMin: { kj: number; pct: number; t: number } | null;
  /** Power:HR decoupling between the halves of the trimmed race: (EF1 − EF2) / EF1 with EF = P/HR, %; positive = HR drifted up relative to power. */
  drift: { pct: number; window: [number, number]; split: number } | null;
  frontSpells: { t0: number; t1: number; behind: { teammates: number[]; opponents: number[] } }[];
  /** Whole-race totals over `window` (start to the line), for the final tally. */
  totals: {
    durationS: number;
    distanceM: number;
    avgKmh: number;
    avgW: number;
    avgWkg: number | null;
    np: number;
    /** Average power ÷ NP over the race, % (the inverse of the Variability Index). */
    smoothnessPct: number;
    /** Variability Index: NP ÷ average power. */
    vi: number;
    best5sW: number;
    best1mW: number;
    avgHr: number | null;
    maxHr: number | null;
    kj: number;
    /** Work split at the threshold: at or below it aerobic, above it anaerobic, kJ. */
    kjAerobic: number | null;
    kjAnaerobic: number | null;
    /** The same per kg of rider weight, kJ/kg; null without a weight. */
    kjAerobicPerKg: number | null;
    kjAnaerobicPerKg: number | null;
    /** The threshold used: the W' model's CP, else FTP as of the race. */
    threshold: { w: number; source: 'cp' | 'ftp' } | null;
    leadingPct: number;
    shelteredPct: number;
  };
}

export function summarize(
  race: RaceData,
  ch: Channels,
  c: RiderChannels,
  states: (RiderState | null)[],
  runs: StateRun[],
  events: RaceEvent[],
  readings: Interpretation[],
  leadingS: number,
  pb: ((secs: number) => number | null) | null,
  config: AnalysisConfig,
): RiderSummary {
  const on: number[] = [];
  c.racing.forEach((v, t) => { if (v) on.push(t); });
  const window: [number, number] = [on[0] ?? 0, on[on.length - 1] ?? 0];
  const id = c.rider.id;

  const per = {} as RiderSummary['states'];
  for (const s of ['following', 'front', 'solo'] as RiderState[]) {
    let n = 0, sum = 0, sum4 = 0;
    states.forEach((x, t) => {
      if (x !== s) return;
      n++; sum += c.power[t]; sum4 += c.power30[t] ** 4;
    });
    const avg = n ? sum / n : null;
    per[s] = { seconds: n, avgPower: avg === null ? null : Math.round(avg), vi: avg && n >= config.states.viMinS ? round((sum4 / n) ** 0.25 / avg, 2) : null };
  }

  const e = c.rider.energy;
  let kj: RiderSummary['kjAboveCp'] = null, wmin: RiderSummary['wbalMin'] = null;
  if (e) {
    let above = 0;
    for (const t of on) above += Math.max(0, c.power[t] - e.cp);
    kj = { kj: round(above / 1000, 1)!, cp: Math.round(e.cp) };
    const s = c.rider.stream!;
    let bi = -1;
    for (let i = 0; i < s.t.length; i++) if (s.t[i] >= window[0] && s.t[i] <= window[1] && (bi < 0 || e.balance[i] < e.balance[bi])) bi = i;
    if (bi >= 0) wmin = { kj: round(Math.max(0, e.balance[bi]) / 1000, 1)!, pct: round((Math.max(0, e.balance[bi]) / e.wPrime) * 100, 0)!, t: Math.round(s.t[bi]) };
  }

  let peak: RiderSummary['peakPctPb'] = null;
  if (pb && c.rider.stream) {
    const mmp = meanMaxPower(c.rider.stream, config.pbDurations);
    for (const d of config.pbDurations) {
      const p = pb(d);
      if (!p || !mmp[d]) continue;
      const pct = (mmp[d] / p) * 100;
      if (!peak || pct > peak.pct) peak = { pct: round(pct, 1)!, durationS: d, watts: Math.round(mmp[d]), pb: Math.round(p) };
    }
  }

  return {
    rider: id,
    window,
    states: per,
    surges: events.filter((x) => x.rider === id && x.type === 'surge').length,
    sprints: events.filter((x) => x.rider === id && x.type === 'sprint').length,
    attacks: readings.filter((x) => x.rider === id && (x.type === 'attack' || x.type === 'counter')).length,
    follows: readings.filter((x) => x.rider === id && x.type === 'follow').length,
    holds: readings.filter((x) => x.rider === id && x.type === 'hold').length,
    chases: readings.filter((x) => x.rider === id && x.type === 'chase').length,
    kjAboveCp: kj,
    peakPctPb: peak,
    wbalMin: wmin,
    drift: drift(c, window, config),
    frontSpells: frontSpells(race, ch, c, runs, config),
    totals: totals(c, on, per.following.seconds, leadingS),
  };
}

function drift(c: RiderChannels, window: [number, number], config: AnalysisConfig): RiderSummary['drift'] {
  const a = window[0] + config.drift.trimStartS, b = window[1] - config.drift.trimEndS;
  if (b - a < config.drift.minS) return null;
  const split = Math.floor((a + b) / 2);
  const ef = (from: number, to: number) => {
    let p = 0, h = 0;
    for (let t = from; t <= to; t++) if (c.racing[t] && c.hr[t] > 0) { p += c.power[t]; h += c.hr[t]; }
    return h > 0 ? p / h : null;
  };
  const e1 = ef(a, split), e2 = ef(split + 1, b);
  if (!e1 || !e2) return null;
  return { pct: round(((e1 - e2) / e1) * 100, 1)!, window: [a, b], split };
}

/** Front runs with the riders behind in the group for most of the run, split into teammates and opponents. */
function frontSpells(race: RaceData, ch: Channels, c: RiderChannels, runs: StateRun[], config: AnalysisConfig): RiderSummary['frontSpells'] {
  const side = new Map(race.riders.map((r) => [r.id, r.side] as [number, Side]));
  return runs
    .filter((r) => r.state === 'front' && r.t1 - r.t0 + 1 >= config.states.frontSpellMinS)
    .map((r) => {
      const len = r.t1 - r.t0 + 1;
      const counts = new Map<number, number>();
      for (let t = r.t0; t <= r.t1; t++) {
        const g = ch.groups[t][c.group[t]] ?? [];
        for (const id of g.slice(g.indexOf(c.rider.id) + 1)) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      const behind = [...counts].filter(([, n]) => n * 2 >= len).map(([id]) => id).sort((x, y) => x - y);
      const mine = side.get(c.rider.id);
      return { t0: r.t0, t1: r.t1, behind: { teammates: behind.filter((x) => side.get(x) === mine), opponents: behind.filter((x) => side.get(x) !== mine) } };
    });
}

function totals(c: RiderChannels, on: number[], followingS: number, leadingS: number): RiderSummary['totals'] {
  const r = c.rider;
  const n = on.length || 1;
  const thr = r.energy ? { w: Math.round(r.energy.cp), source: 'cp' as const } : r.ftp ? { w: Math.round(r.ftp), source: 'ftp' as const } : null;
  let sum = 0, sum4 = 0, aer = 0, ana = 0, hrSum = 0, hrN = 0, hrMax = 0;
  for (const t of on) {
    const p = c.power[t];
    sum += p;
    sum4 += (c.power30[t] || 0) ** 4;
    if (thr) { aer += Math.min(p, thr.w); ana += Math.max(0, p - thr.w); }
    if (c.hr[t] > 0) { hrSum += c.hr[t]; hrN++; hrMax = Math.max(hrMax, c.hr[t]); }
  }
  const best = (w: number) => {
    let b = 0, run = 0;
    for (let k = 0; k < on.length; k++) {
      run += c.power[on[k]];
      if (k >= w) run -= c.power[on[k - w]];
      if (k >= w - 1) b = Math.max(b, run / w);
    }
    return Math.round(b);
  };
  const dist = on.length ? c.d[on[on.length - 1]] - c.d[on[0]] : 0;
  const avg = sum / n;
  return {
    durationS: on.length,
    distanceM: Math.round(dist),
    avgKmh: round(on.length ? (dist / on.length) * 3.6 : 0, 1)!,
    avgW: Math.round(avg),
    avgWkg: r.weightKg ? round(avg / r.weightKg, 2) : null,
    np: Math.round((sum4 / n) ** 0.25),
    smoothnessPct: round(smoothPct(avg, (sum4 / n) ** 0.25), 1)!,
    vi: round((sum4 / n) ** 0.25 / Math.max(1, avg), 2)!,
    best5sW: best(5),
    best1mW: best(60),
    avgHr: hrN ? Math.round(hrSum / hrN) : null,
    maxHr: hrN ? Math.round(hrMax) : null,
    kj: round(sum / 1000, 1)!,
    kjAerobic: thr ? round(aer / 1000, 1) : null,
    kjAnaerobic: thr ? round(ana / 1000, 1) : null,
    kjAerobicPerKg: thr && r.weightKg ? round(aer / 1000 / r.weightKg, 2) : null,
    kjAnaerobicPerKg: thr && r.weightKg ? round(ana / 1000 / r.weightKg, 3) : null,
    threshold: thr,
    leadingPct: round((leadingS / n) * 100, 1)!,
    shelteredPct: round((followingS / n) * 100, 1)!,
  };
}

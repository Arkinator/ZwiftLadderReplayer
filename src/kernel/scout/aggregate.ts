import type { RaceDigest } from './digest';

// A rider's scouted races combined into one profile. Every number carries its sample size, so the
// view can flag the ones resting on too little.

/** Below this many races or events a number gets a (!) warning. */
export const SMALL_SAMPLE = 3;

export interface Stat {
  value: number | null;
  /** How many races or events it rests on. */
  n: number;
  /** What n counts, for the warning. */
  of: 'races' | 'attacks' | 'follows' | 'sprints' | 'chances' | 'drops' | 'spells';
}

export interface RiderScout {
  rider: number;
  races: RaceDigest[]; // newest first
  record: { w: number; l: number; d: number };
  avgPos: Stat;
  wins: number;
  attacks: {
    total: number;
    perRace: Stat;
    /** Still clear of their group 60 s later, %. */
    stuckPct: Stat;
    durS: Stat;
    wkg: Stat;
    pctRef: Stat;
    /** On a gradient of 2 % or more, %. */
    climbPct: Stat;
    /** Where in the race: first, second and last third, and the last 10 %. */
    where: [number, number, number, number];
  };
  follows: {
    total: number;
    perRace: Stat;
    latencyS: Stat;
    /** Opponents' attacks from their group they went with, %. */
    responsePct: Stat;
  };
  closes: { total: number; perRace: Stat };
  /** Defensive surges: hanging on to the pace in a group, and chasing after being dropped. */
  holds: { total: number; perRace: Stat };
  chases: { total: number; perRace: Stat };
  sprint: {
    /** Races that ended in a group sprint with this rider in it. */
    n: number;
    /** Won the sprint of their group. */
    won: number;
    forWin: number;
    toLineM: Stat;
    peakWkg: Stat;
    windM: Stat;
  };
  /**
   * Shares of racing time, averaged over races; and behindPct, the share of the race (by distance)
   * ridden behind the front group after losing it for good (0 in races where they kept it).
   */
  style: { leadingPct: Stat; shelteredPct: Stat; soloPct: Stat; behindPct: Stat };
  dropped: { pct: Stat; frac: Stat };
  energy: {
    /** Share of the work above threshold, median over races, %. */
    anaerobicPct: Stat;
    anaerobicKjKg: Stat;
    driftPct: Stat;
    /** Smoothness over whole races, median, %. */
    smoothPct: Stat;
    /** Smoothness in pressure spells, each spell weighted the same however long, %. */
    pressureSmoothPct: Stat;
    /** Pressure spells per race. */
    pressurePerRace: Stat;
  };
  power: { avgWkg: Stat; best5sWkg: Stat; best1mWkg: Stat };
}

export function aggregate(rider: number, digests: RaceDigest[]): RiderScout {
  const races = digests.filter((d) => d.rider === rider).sort((a, b) => b.date.localeCompare(a.date));
  const n = races.length;
  const atk = races.flatMap((r) => r.attacks);
  const fol = races.flatMap((r) => r.follows);
  const spr = races.flatMap((r) => (r.sprint ? [r.sprint] : []));
  // Every pressure spell counts once, so one long solo doesn't outweigh many short fights.
  const spells = races.flatMap((r) => r.pressure);
  const dropped = races.filter((r) => r.dropped);
  const seen = races.reduce((s, r) => s + r.oppAttacksSeen, 0);
  const went = races.reduce((s, r) => s + r.oppAttacksFollowed, 0);
  const placed = races.filter((r) => r.finishPos !== null);
  const where: [number, number, number, number] = [0, 0, 0, 0];
  for (const a of atk) {
    if (a.frac >= 0.9) where[3]++;
    else where[Math.min(2, Math.floor(a.frac * 3))]++;
  }
  const stuck = atk.filter((a) => a.stuck !== null);
  const races_ = (value: number | null): Stat => ({ value, n, of: 'races' });

  return {
    rider,
    races,
    record: { w: races.filter((r) => r.result === 'W').length, l: races.filter((r) => r.result === 'L').length, d: races.filter((r) => r.result === 'D').length },
    avgPos: { value: mean(placed.map((r) => r.finishPos!)), n: placed.length, of: 'races' },
    wins: races.filter((r) => r.finishPos === 1).length,
    attacks: {
      total: atk.length,
      perRace: races_(n ? atk.length / n : null),
      stuckPct: { value: stuck.length ? (stuck.filter((a) => a.stuck).length / stuck.length) * 100 : null, n: stuck.length, of: 'attacks' },
      durS: { value: median(atk.map((a) => a.durS)), n: atk.length, of: 'attacks' },
      wkg: { value: median(atk.flatMap((a) => (a.avgWkg === null ? [] : [a.avgWkg]))), n: atk.filter((a) => a.avgWkg !== null).length, of: 'attacks' },
      pctRef: { value: median(atk.map((a) => a.pctRef)), n: atk.length, of: 'attacks' },
      climbPct: { value: atk.length ? (atk.filter((a) => a.gradePct >= 2).length / atk.length) * 100 : null, n: atk.length, of: 'attacks' },
      where,
    },
    follows: {
      total: fol.length,
      perRace: races_(n ? fol.length / n : null),
      latencyS: { value: median(fol.map((f) => f.latencyS)), n: fol.length, of: 'follows' },
      responsePct: { value: seen ? (went / seen) * 100 : null, n: seen, of: 'chances' },
    },
    closes: { total: races.reduce((s, r) => s + r.closes.length, 0), perRace: races_(n ? races.reduce((s, r) => s + r.closes.length, 0) / n : null) },
    holds: { total: races.reduce((s, r) => s + r.holds.length, 0), perRace: races_(n ? races.reduce((s, r) => s + r.holds.length, 0) / n : null) },
    chases: { total: races.reduce((s, r) => s + r.chases.length, 0), perRace: races_(n ? races.reduce((s, r) => s + r.chases.length, 0) / n : null) },
    sprint: {
      n: spr.length,
      won: spr.filter((s) => s.place === 1).length,
      forWin: spr.filter((s) => s.forWin).length,
      toLineM: { value: median(spr.flatMap((s) => (s.toLineM === null ? [] : [s.toLineM]))), n: spr.filter((s) => s.toLineM !== null).length, of: 'sprints' },
      peakWkg: { value: median(spr.flatMap((s) => (s.peakWkg === null ? [] : [s.peakWkg]))), n: spr.filter((s) => s.peakWkg !== null).length, of: 'sprints' },
      windM: { value: median(spr.map((s) => s.windM)), n: spr.length, of: 'sprints' },
    },
    style: {
      leadingPct: races_(mean(races.map((r) => r.leadingPct))),
      shelteredPct: races_(mean(races.map((r) => r.shelteredPct))),
      soloPct: races_(mean(races.map((r) => r.soloPct))),
      behindPct: races_(mean(races.map((r) => (r.dropped ? (1 - r.dropped.frac) * 100 : 0)))),
    },
    dropped: {
      pct: races_(n ? (dropped.length / n) * 100 : null),
      frac: { value: median(dropped.map((r) => r.dropped!.frac)), n: dropped.length, of: 'drops' },
    },
    energy: {
      anaerobicPct: races_(median(nums(races.map((r) => r.anaerobicPct)))),
      smoothPct: races_(median(races.map((r) => r.smoothPct))),
      pressureSmoothPct: { value: mean(spells.map((x) => x.smoothPct)), n: spells.length, of: 'spells' },
      pressurePerRace: races_(n ? spells.length / n : null),
      anaerobicKjKg: races_(median(nums(races.map((r) => r.anaerobicKjKg)))),
      driftPct: races_(median(nums(races.map((r) => r.driftPct)))),
    },
    power: {
      avgWkg: races_(median(nums(races.map((r) => r.avgWkg)))),
      best5sWkg: races_(max(nums(races.map((r) => r.best5sWkg)))),
      best1mWkg: races_(max(nums(races.map((r) => r.best1mWkg)))),
    },
  };
}

/** True when a number rests on fewer than SMALL_SAMPLE races or events. */
export function isSmall(s: Stat): boolean {
  return s.value !== null && s.n < SMALL_SAMPLE;
}

function nums(xs: (number | null)[]): number[] {
  return xs.filter((x): x is number => x !== null && Number.isFinite(x));
}

function mean(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function max(xs: number[]): number | null {
  return xs.length ? Math.max(...xs) : null;
}

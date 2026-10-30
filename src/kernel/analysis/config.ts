// Every threshold the analysis uses. The report carries ANALYSIS_VERSION plus a hash of this
// config, so the same version on the same replay always gives the same numbers, and a changed
// threshold shows up as a different version. Definitions: analysis.md.

/** Bump when a definition changes (not just a threshold value). */
export const ANALYSIS_VERSION = '10';

export interface AnalysisConfig {
  /** A time gap above this splits riders into separate groups, s. */
  groupGapS: number;
  states: {
    /** A wheel ahead within this distance counts as following, m. */
    followMaxGapM: number;
    /** State runs shorter than this are folded into the run before them, s. */
    minRunS: number;
    /** Front runs at least this long are reported with the group behind, s. */
    frontSpellMinS: number;
    /** VI per state needs at least this many seconds in the state, s. */
    viMinS: number;
    /** Solo runs at least this long show as actions on the timeline, s. */
    soloSpellMinS: number;
  };
  /** Rolling window for power used by surge detection, s (centred). */
  powerSmoothS: number;
  surge: {
    /** Smoothed power must reach this × reference power somewhere in the surge. */
    startRatio: number;
    /** The surge lasts while smoothed power stays at or above this × reference power. */
    endRatio: number;
    /** Peak smoothed power must be at least this × the average of the base window before it (from the rider's last surge on). */
    riseRatio: number;
    /** Base window before the surge, s. */
    baseWindowS: number;
    minS: number;
    /** Surges this close together are merged, s. */
    mergeS: number;
    /** A qualifying surge extends outwards over the riding at or above this × reference power, with dips up to mergeS. */
    extendRatio: number;
    /**
     * Two surges with a lull of at most bridgeS between them are one effort when the lull averages
     * at least bridgeRatio × reference and its smoothed power never drops below bridgeFloorRatio ×
     * reference (an easy spin ends the move), s.
     */
    bridgeS: number;
    bridgeRatio: number;
    bridgeFloorRatio: number;
    /**
     * After an effort, the move goes on while the rider stays in one group behind a rider whose
     * own effort began at most attack.followWindowS before theirs and is still going, dropping back from them by at most this, s (judged
     * on time gaps, not power: easing in the draft or coasting downhill doesn't end a move).
     */
    moveLoseS: number;
  };
  sprint: {
    /** A surge ending this close to the rider's line crossing (or later) is their sprint, faded or not, s. */
    toLineS: number;
    /** Power (holdSmoothS average) held at or above this × reference counts as still sprinting, … */
    holdRatio: number;
    holdSmoothS: number;
    /** … with dips below it up to this long, s. */
    holdMergeS: number;
  };
  gap: {
    /** Riders must have been in one group this long before a gap_open, s. */
    minTogetherS: number;
    /** A gap_open/gap_close must hold this long to count, s. */
    persistS: number;
    /** gap_open window starts at the smallest gap within this many seconds before the split, s. */
    openLookbackS: number;
    /** gap_close window starts at the largest gap within this many seconds before the join, s. */
    closeLookbackS: number;
    /** A rider counts as towed when on the closer's wheel for at least this share of the close. */
    towedMinShare: number;
  };
  response: {
    /** Group-mates whose power rises within this many seconds after an event starts responded (not those already above it at the start), s. */
    windowS: number;
    /** A response is smoothed power reaching this × the responder's own base window average. */
    riseRatio: number;
  };
  /** Gaps reported this many seconds after the event's reference time. */
  gapProbesS: number[];
  /** Durations for "% of profile best" and peak-of-PB, s. */
  pbDurations: number[];
  /** Profile races this many days before the race count as personal bests. */
  pbHistoryDays: number;
  draft: {
    /** Upper edges of the gap-to-wheel histogram bins, m (last bin is open-ended). */
    binsM: number[];
    rho: number; // air density, kg/m³
    crr: number;
    bikeKg: number;
    drivetrainEff: number;
    /** Power and physics terms are averaged over non-overlapping windows of this length, s. */
    windowS: number;
    /** Fewer solo seconds than this: fit on solo + front instead. */
    minSoloFitS: number;
  };
  drift: {
    /** Seconds left out at the start and the end before splitting the race in halves. */
    trimStartS: number;
    trimEndS: number;
    /** Shorter races (after trimming) get no drift figure, s. */
    minS: number;
  };
  finalSprint: {
    /** The stretch before the line the sprint view covers at least, m … */
    windowM: number;
    /** … stretched (in 100 m steps) to fit the earliest jump, up to this, m. */
    maxWindowM: number;
    /** Consecutive finishers this close together arrived as one group and sprinted it out, s. */
    arriveGapS: number;
    /** How far back to look for the move into the wind, s. */
    windLookbackS: number;
    /** A rider less than this far ahead is alongside, not a wheel to sit on, m. */
    sideBySideM: number;
  };
  attack: {
    /** A surge starting within this many seconds after a group-mate's attack follows it, s. */
    followWindowS: number;
    /** Clear of the group: ahead of every rider from it by at least this much 10 or 30 s after the start, s. */
    clearS: number;
    /** The rider's best place in the group is looked for until this long after the surge ends, s. */
    rankAfterS: number;
    /**
     * A group effort: at least this share of the rider's group-mates jump within followWindowS of
     * the rider's jump (a climb everyone rides hard). Only groups of three or more.
     */
    groupShare: number;
    /** In a group effort, clear means ahead of every rider from the group by this much 30 or 60 s after the start, s. */
    groupClearS: number;
  };
}

export const DEFAULT_CONFIG: AnalysisConfig = {
  groupGapS: 2,
  states: { followMaxGapM: 6, minRunS: 3, frontSpellMinS: 10, viMinS: 60, soloSpellMinS: 30 },
  powerSmoothS: 5,
  surge: { startRatio: 1.5, endRatio: 1.15, riseRatio: 1.3, baseWindowS: 30, minS: 5, mergeS: 5, extendRatio: 1.0, bridgeS: 15, bridgeRatio: 0.9, bridgeFloorRatio: 0.75, moveLoseS: 0.5 },
  sprint: { toLineS: 15, holdRatio: 1.0, holdSmoothS: 10, holdMergeS: 5 },
  gap: { minTogetherS: 10, persistS: 10, openLookbackS: 60, closeLookbackS: 180, towedMinShare: 0.5 },
  response: { windowS: 15, riseRatio: 1.3 },
  gapProbesS: [10, 30, 60],
  pbDurations: [5, 15, 30, 60, 120, 300, 600, 1200],
  pbHistoryDays: 90,
  draft: { binsM: [1, 2, 3, 5, 10], rho: 1.225, crr: 0.004, bikeKg: 8, drivetrainEff: 0.976, windowS: 10, minSoloFitS: 120 },
  drift: { trimStartS: 60, trimEndS: 60, minS: 600 },
  finalSprint: { windowM: 500, maxWindowM: 2000, arriveGapS: 3, windLookbackS: 90, sideBySideM: 0.5 },
  attack: { followWindowS: 15, clearS: 0.5, rankAfterS: 10, groupShare: 2 / 3, groupClearS: 1.5 },
};

/** "1+3f2a9c01": definition version plus a hash of the thresholds. */
export function versionOf(config: AnalysisConfig): string {
  return `${ANALYSIS_VERSION}+${fnv1a(stableJson(config))}`;
}

function stableJson(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stableJson).join(',') + ']';
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + stableJson(o[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

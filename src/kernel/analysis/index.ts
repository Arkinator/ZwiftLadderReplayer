import type { RaceData, Side } from '../model/types';
import { buildChannels, type Channels, type RiderChannels } from './channels';
import { DEFAULT_CONFIG, versionOf, type AnalysisConfig } from './config';
import { draftStats, type DraftStats } from './draft';
import { detectEvents, soloSide, type RaceEvent, type SoloSide } from './events';
import { interpret, RULES, type Interpretation } from './interpret';
import { profileBests, refPower, type RefPower } from './reference';
import { allStates, toRuns, type StateRun } from './states';
import { finalSprint, type FinalSprint } from './sprint';
import { summarize, type RiderSummary } from './summary';

export type { RaceEvent, SoloSide } from './events';
export type { RiderSummary } from './summary';
export type { DraftStats } from './draft';
export type { Interpretation, Reading } from './interpret';
export { OFFENSIVE, DEFENSIVE } from './interpret';
/** The per-second channels the analysis runs on, for scouting digests that read the same signals. */
export { buildChannels } from './channels';
export type { RiderState, StateRun } from './states';
export type { FinalSprint, SprintGroup, SprintRow } from './sprint';

export interface Analysis {
  /** Definition version + threshold hash; the same version on the same replay gives the same output. */
  version: string;
  config: AnalysisConfig;
  rules: typeof RULES;
  race: { eventId: number; name: string; date: string; durationS: number; teams: Record<Side, { name: string; tag: string }> };
  riders: { id: number; name: string; side: Side; weightKg: number | null; ref: RefPower | null; finishPos: number | null; dq: boolean }[];
  states: Record<number, StateRun[]>;
  events: RaceEvent[];
  interpretations: Interpretation[];
  summary: RiderSummary[];
  draft: DraftStats[];
  finalSprint: FinalSprint | null;
  /** Per rider, stretches spent leading a group of two or more (first in it), s. */
  leading: Record<number, { t0: number; t1: number; groupSize: number }[]>;
  /** Per rider, solo runs of at least states.soloSpellMinS: ahead of the group last ridden in, or dropped from it. */
  solo: Record<number, { t0: number; t1: number; side: SoloSide | null }[]>;
}

/** Everything about a race the tactics view and the export need. Deterministic for a given config. */
export function analyzeRace(race: RaceData, config: AnalysisConfig = DEFAULT_CONFIG): Analysis {
  const ch: Channels = buildChannels(race, config);
  const refs = new Map<number, RefPower>();
  const pbs = new Map<number, ((secs: number) => number | null) | null>();
  for (const c of ch.riders) {
    const ref = refPower(c.rider);
    if (ref) refs.set(c.rider.id, ref);
    pbs.set(c.rider.id, profileBests(c.rider, race.date, config));
  }
  const states = allStates(ch, config);
  const runs = new Map(ch.riders.map((c) => [c.rider.id, toRuns(states.get(c.rider.id)!)]));
  const events = detectEvents({ race, ch, config, refs, pbs });
  const interpretations = interpret(events, config);
  const leading = Object.fromEntries(ch.riders.map((c) => [c.rider.id, leadingRuns(c, config)]));
  const solo = Object.fromEntries(ch.riders.map((c) => [c.rider.id, runs.get(c.rider.id)!
    .filter((r) => r.state === 'solo' && r.t1 - r.t0 + 1 >= config.states.soloSpellMinS)
    .map((r) => ({ t0: r.t0, t1: r.t1, side: soloSide(ch, c, r.t0) }))]));
  return {
    version: versionOf(config),
    config,
    rules: RULES,
    race: {
      eventId: race.eventId,
      name: race.eventName,
      date: race.date,
      durationS: ch.T,
      teams: { home: { name: race.teams.home.name, tag: race.teams.home.tag }, away: { name: race.teams.away.name, tag: race.teams.away.tag } },
    },
    riders: race.riders.map((r) => ({ id: r.id, name: r.name, side: r.side, weightKg: r.weightKg, ref: refs.get(r.id) ?? null, finishPos: r.finishPos, dq: r.dq })),
    states: Object.fromEntries(runs),
    events,
    interpretations,
    summary: ch.riders.map((c) => summarize(race, ch, c, states.get(c.rider.id)!, runs.get(c.rider.id)!, events, interpretations, leading[c.rider.id].reduce((n, x) => n + x.t1 - x.t0 + 1, 0), pbs.get(c.rider.id) ?? null, config)),
    draft: ch.riders.map((c) => draftStats(c, states.get(c.rider.id)!, config)),
    finalSprint: finalSprint(race, ch, events, config),
    leading,
    solo,
  };
}

/**
 * Seconds a rider was first in a group of two or more, as runs. Gaps up to states.minRunS are
 * bridged and runs shorter than that dropped, like the states. groupSize is the largest group led.
 */
function leadingRuns(c: RiderChannels, config: AnalysisConfig): { t0: number; t1: number; groupSize: number }[] {
  const out: { t0: number; t1: number; groupSize: number }[] = [];
  for (let t = 0; t < c.racing.length; t++) {
    if (!c.racing[t] || c.groupRank[t] !== 1 || c.groupSize[t] < 2) continue;
    const last = out[out.length - 1];
    if (last && t - last.t1 <= config.states.minRunS) { last.t1 = t; last.groupSize = Math.max(last.groupSize, c.groupSize[t]); }
    else out.push({ t0: t, t1: t, groupSize: c.groupSize[t] });
  }
  return out.filter((r) => r.t1 - r.t0 + 1 >= config.states.minRunS);
}

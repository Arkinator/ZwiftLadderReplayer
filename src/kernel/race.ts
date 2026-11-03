import { analyzeRace, type Analysis } from './analysis';
import { log, logError, logProfile, stage } from './debug';
import { attachProfiles, parseProfile } from './ladder/profile';
import { parseReplay } from './ladder/replay';
import { withEnergy } from './model/wbal';
import { rememberMe, rememberRiders } from './pages/riders';
import type { RaceData, RiderProfile } from './model/types';
import type { PowerRace } from './zwiftpower/history';

// A replay page read the way every view needs it: parsed, with rider profiles attached and W′
// estimated, then analysed. The replay view, a scouting card's "watch" and the scouting digests
// all go through here.

/** A profile page as it arrived: its html, or why it couldn't be fetched. */
export interface RawProfile {
  id: number;
  html?: string;
  error?: string;
}

/** Parses a replay page and attaches profiles and W′ estimates; `zp`: the riders' ZwiftPower races, for those too. */
export function readRace(html: string, profiles: RiderProfile[], zp?: Map<number, PowerRace[]>): RaceData {
  const parsed = stage('parse replay', () => parseReplay(html));
  const withProfiles = stage('attach profiles', () => attachProfiles(parsed.riders, profiles, parsed.date));
  const riders = stage("estimate W'", () => withEnergy(withProfiles, parsed.date, zp));
  const unmatched = profiles.filter((p) => !riders.some((r) => r.id === p.id));
  if (unmatched.length) log(`profiles not in this race: ${unmatched.map((p) => p.id).join(', ')}`);
  // The ladder marks the logged-in rider: the rider page's "Me".
  const me = riders.find((r) => r.isViewer);
  if (me) rememberMe({ id: me.id, name: me.name });
  return { ...parsed, riders };
}

/** The race with W′ estimated again, the riders' ZwiftPower races counting too. */
export function withZp(race: RaceData, zp: Map<number, PowerRace[]>): RaceData {
  return { ...race, riders: stage("estimate W'", () => withEnergy(race.riders, race.date, zp)) };
}

/** The race's analysis, or null if it fails: the replay still works, just without an analysis panel. */
export function analyseRace(race: RaceData): Analysis | null {
  try {
    const an = stage('analyse', () => analyzeRace(race));
    log(`analysis v${an.version}: ${an.events.length} events, ${an.interpretations.length} interpretations`);
    return an;
  } catch (e) {
    logError('analysis', e);
    return null;
  }
}

/** Profiles from raw pages; the ones that fail are counted and skipped. */
export function readProfiles(raw: RawProfile[]): { profiles: RiderProfile[]; skipped: number } {
  const profiles: RiderProfile[] = [];
  let skipped = 0;
  for (const p of raw) {
    try {
      if (typeof p.html !== 'string') throw new Error(p.error ?? 'no page');
      const profile = parseProfile(p.html, p.id);
      logProfile(profile);
      profiles.push(profile);
    } catch (err) {
      skipped++;
      console.warn('[wattson]', `skipped profile ${p.id}:`, err);
    }
  }
  rememberRiders(profiles);
  return { profiles, skipped };
}

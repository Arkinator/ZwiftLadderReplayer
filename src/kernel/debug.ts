import type { RaceData, RiderProfile } from './model/types';

// Console diagnostics, always on: loading problems are otherwise hard to report. Everything stays
// in this browser tab; zraDebug.download() saves the last input so a failure can be reproduced.

const PREFIX = '[race-replay]';

export function log(...args: unknown[]) {
  console.info(PREFIX, ...args);
}

/** An error tagged with the loading stage it happened in. */
export class StageError extends Error {
  constructor(readonly stage: string, readonly cause: unknown) {
    super(`${stage}: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

/** Runs one loading stage, tagging any error with its name. */
export function stage<T>(name: string, fn: () => T): T {
  const t0 = performance.now();
  try {
    const out = fn();
    log(`${name}: ${Math.round(performance.now() - t0)} ms`);
    return out;
  } catch (e) {
    throw e instanceof StageError ? e : new StageError(name, e);
  }
}

export function logError(what: string, e: unknown) {
  const cause = e instanceof StageError ? e.cause : e;
  console.error(PREFIX, `Loading ${what} failed${e instanceof StageError ? ` in stage "${e.stage}"` : ''}:`, cause);
  console.info(PREFIX, 'The input is kept: run zraDebug.download() to save it as a file (it holds the race and profile pages; share it only if you mean to).');
}

export interface DebugInput {
  source: string;
  replay: string;
  profiles: { id: number; html?: string; error?: string }[];
}

/** Keeps the last input on window.zraDebug, with download() to save it as JSON. */
export function keepInput(input: DebugInput) {
  const at = new Date().toISOString();
  (window as unknown as { zraDebug: unknown }).zraDebug = {
    ...input,
    at,
    download() {
      const blob = new Blob([JSON.stringify({ ...input, at })], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `race-replay-debug-${Date.now()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
  };
}

export function logProfile(p: RiderProfile) {
  log(`profile ${p.id} "${p.name}": ${p.races.length} races, FTP ${p.ftp.at(-1)?.value ?? '—'}, vELO ${Math.round(p.velo1.at(-1)?.value ?? 0) || '—'}, cat ${p.category ?? '—'}`);
}

export function logRace(race: RaceData) {
  const c = race.course;
  log(`race ${race.eventId} "${race.eventName}" ${race.routeName} (${race.world}), ${race.laps} laps, stated ${race.distance} m, course ${Math.round(c.total)} m, lap starts ${c.lapStarts.map(Math.round).join('/')}, ${c.climbs.length} climbs, ${c.marks.length} marks`);
  if (race.categories) log(`open race, categories ${race.categories.join(', ')}`);
  else log(`${race.teams.home.name} [${race.teams.home.tag}] ${race.teams.home.score} : ${race.teams.away.score} ${race.teams.away.name} [${race.teams.away.tag}]`);
  console.table(
    race.riders.map((r) => ({
      id: r.id,
      name: r.name,
      side: r.side,
      pos: r.finishPos ?? 'DNF',
      time: r.finishTime?.toFixed(1) ?? '',
      kg: r.weightKg ?? '',
      samples: r.stream?.t.length ?? 'none',
      profile: r.profile ? `${r.profile.races.length} races` : '',
      ftp: r.ftp ?? '',
      cp: r.energy ? Math.round(r.energy.cp) : '',
      wPrimeKJ: r.energy ? (r.energy.wPrime / 1000).toFixed(1) : '',
    })),
  );
}

import { behaviours } from '../../kernel/plan/behaviour';
import { RACE_SPREAD } from '../../kernel/plan/hardtest';
import { simOptions } from '../../kernel/plan/options';
import { PANEL_RUNS, panelRun, panelSeed, type PanelJob, type PanelRun } from '../../kernel/scout/routePanel';
import { SimClient, worker } from '../plan/simClient';

// The route panel's sim jobs (kernel/scout/routePanel.ts) off the page's thread: a pool of plain sim
// workers (no helpers each), one job at a time per worker. A job is one route against one of their
// line-ups, PANEL_RUNS runs: a fraction of a second, so the pool keeps every core busy where the
// planner's one-request-at-a-time sharing out would leave most idle between the small requests.

/** Workers for the panel: every core but the page's, at most 8. */
export const panelWorkers = (cores: number) => Math.max(1, Math.min(8, cores - 1));

/**
 * Rides every job, `onRun(i, run)` as each comes in (in the jobs' order per worker: the screen's best
 * routes first). Resolves false when stopped (`signal`) before the end. `make`: the sim client (tests: in-thread).
 */
export async function ridePanel(jobs: PanelJob[], onRun: (i: number, run: PanelRun) => void, signal?: AbortSignal,
  make: () => SimClient = () => new SimClient(() => worker(0)), n = panelWorkers(typeof navigator === 'undefined' ? 1 : navigator.hardwareConcurrency || 1)): Promise<boolean> {
  const spread = simOptions().raceSpread ?? RACE_SPREAD;
  const clients = Array.from({ length: Math.min(n, jobs.length) }, make);
  const stop = () => clients.forEach((c) => c.cancel());
  signal?.addEventListener('abort', stop);
  let next = 0;
  try {
    await Promise.all(clients.map(async (c) => {
      while (next < jobs.length && !signal?.aborted) {
        const i = next++, j = jobs[i];
        // Typical behaviour for everyone, as the route check rode it (TASK-100): the scouted riders' digests would make routes depend on who was scouted.
        c.race(j.course, j.riders, behaviours(j.riders, []));
        const d = await c.baseline(PANEL_RUNS, spread, panelSeed(j.riders, j.seed));
        if (d && !signal?.aborted) onRun(i, panelRun(d.result));
      }
    }));
  } finally {
    signal?.removeEventListener('abort', stop);
    clients.forEach((c) => c.dispose());
  }
  return !signal?.aborted;
}

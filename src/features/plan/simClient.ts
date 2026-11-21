import type { Behaviour } from '../../kernel/plan/behaviour';
import type { Baseline } from '../../kernel/plan/baseline';
import type { SimCourse } from '../../kernel/plan/course';
import type { Plan, PlanResult } from '../../kernel/plan/plan';
import type { LiveJob } from '../../kernel/plan/live';
import type { Start } from '../../kernel/plan/racing';
import type { SimRider } from '../../kernel/plan/rider';
import type { GenReport, SearchConfig, SearchResult } from '../../kernel/plan/search';
import { helpersFor, serve, type Link, type SimReply, type SimRequest } from '../../kernel/plan/runner';
import SimWorker from './sim.worker?worker&inline';

// The page's side of the sim worker (kernel/plan/runner.ts). One request runs at a time: a new one
// cancels the one running, whose promise then resolves to null. Besides the sim's worker, a few
// helper workers of the same script ride runs for it (one per spare core, runner.ts helpersFor),
// each linked to it by a message channel of its own: the page only starts them. Without workers (or
// if one can't be started) the same code runs on the page's thread, still in steps.

export interface Port {
  postMessage(q: SimRequest): void;
  onmessage: ((e: { data: SimReply }) => void) | null;
  terminate(): void;
}

/** The same sim on this thread, for pages without workers and for tests; with `helpers` in-thread helpers (for tests of the sharing out). */
export function inThread(helpers = 0): Port {
  const port: Port = {
    onmessage: null,
    postMessage: (q) => handle(q),
    terminate: () => { port.onmessage = null; },
  };
  const handle = serve((r) => port.onmessage?.({ data: r }));
  if (helpers) {
    handle({
      type: 'helpers',
      links: Array.from({ length: helpers }, () => {
        // Replies a macrotask later, as a worker's would come.
        const link: Link = { onmessage: null, postMessage: (q) => { setTimeout(() => helper(q), 0); } };
        const helper = serve((r) => link.onmessage?.({ data: r }));
        return link;
      }),
    });
  }
  return port;
}

/** A worker with `extra` helpers (default: one per spare core); worker(0) for a pool of plain workers (route mode's panel). */
export function worker(extra = helpersFor(navigator.hardwareConcurrency || 1)): Port {
  let sim: Worker;
  try {
    if (typeof Worker === 'undefined') return inThread();
    sim = new SimWorker();
  } catch {
    // A page whose rules forbid blob workers: fall through.
    return inThread();
  }
  const helpers: Worker[] = [];
  try {
    for (let k = 0; k < extra; k++) helpers.push(new SimWorker());
  } catch {
    // Fewer helpers, or none: the sim's worker rides what they'd have ridden.
  }
  if (helpers.length) {
    const ports = helpers.map((h) => {
      const ch = new MessageChannel();
      h.postMessage({ type: 'serve' }, [ch.port2]);
      return ch.port1;
    });
    sim.postMessage({ type: 'helpers' }, ports);
  }
  return {
    postMessage: (q) => sim.postMessage(q),
    get onmessage() { return sim.onmessage as Port['onmessage']; },
    set onmessage(f) { sim.onmessage = f as Worker['onmessage']; },
    terminate: () => { sim.terminate(); for (const h of helpers) h.terminate(); },
  };
}

export interface Done<T> {
  result: T;
  ms: number;
  /** The baseline runs were already worked out. */
  reused: boolean;
}

type Pending = { resolve: (d: Done<never> | null) => void; reject: (e: Error) => void; onProgress?: (done: number, runs: number) => void; onGen?: (r: GenReport) => void };

export class SimClient {
  private port: Port;
  private ctx = 0;
  private id = 0;
  private pending = new Map<number, Pending>();

  constructor(make: () => Port = () => worker()) {
    this.port = make();
    this.port.onmessage = (e) => this.reply(e.data);
  }

  /** The race the next requests are about; drops the baseline runs kept for the last one. */
  race(course: SimCourse, riders: SimRider[], bs: Behaviour[]) {
    this.cancel();
    this.port.postMessage({ type: 'context', ctx: ++this.ctx, course, riders, bs });
  }

  baseline(runs: number, spread: number, seed = 1, onProgress?: Pending['onProgress']): Promise<Done<Baseline> | null> {
    return this.ask({ type: 'baseline', id: 0, ctx: this.ctx, runs, spread, seed }, onProgress);
  }

  plan(plan: Plan, runs: number, spread: number, seed = 1, onProgress?: Pending['onProgress']): Promise<Done<PlanResult> | null> {
    return this.ask({ type: 'plan', id: 0, ctx: this.ctx, plan, runs, spread, seed }, onProgress);
  }

  /** A race ridden, judged as it went: every job's runs, each run's team points [home, away] (live.ts). */
  live(starts: Start[], jobs: LiveJob[], runs: number, spread: number, seed = 1, onProgress?: Pending['onProgress']): Promise<Done<Float64Array> | null> {
    return this.ask({ type: 'live', id: 0, ctx: this.ctx, starts, jobs, runs, spread, seed }, onProgress);
  }

  /**
   * Find a plan (kernel/plan/search.ts) from the plan in the builder: a report after every
   * generation, progress while the contenders are ridden again at the end. Runs until stopSearch()
   * (or its time is up); cancel() gives up with no result.
   */
  search(plan: Plan, cfg: SearchConfig, onGen?: (r: GenReport) => void, onCheck?: Pending['onProgress']): Promise<Done<SearchResult> | null> {
    this.cancel();
    const id = ++this.id;
    return new Promise<Done<SearchResult> | null>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as Pending['resolve'], reject, onProgress: onCheck, onGen });
      this.port.postMessage({ type: 'search', id, ctx: this.ctx, cfg, plan });
    });
  }

  /** Stops the search running: it rides its contenders again and resolves with them. */
  stopSearch() {
    for (const id of this.pending.keys()) this.port.postMessage({ type: 'searchStop', id });
  }

  /** Stops the request running, if any; its promise resolves to null. */
  cancel() {
    for (const [id, p] of this.pending) {
      this.port.postMessage({ type: 'cancel', id });
      p.resolve(null);
    }
    this.pending.clear();
  }

  dispose() {
    this.cancel();
    this.port.terminate();
  }

  private ask<T>(q: Extract<SimRequest, { type: 'baseline' | 'plan' | 'live' }>, onProgress?: Pending['onProgress']): Promise<Done<T> | null> {
    this.cancel();
    const id = ++this.id;
    return new Promise<Done<T> | null>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as Pending['resolve'], reject, onProgress });
      this.port.postMessage({ ...q, id });
    });
  }

  private reply(r: SimReply) {
    const p = this.pending.get(r.id);
    if (!p) return;
    if (r.type === 'rode' || r.type === 'lived' || r.type === 'scored') return;
    if (r.type === 'progress') { p.onProgress?.(r.done, r.runs); return; }
    if (r.type === 'searchGen') { p.onGen?.(r.report); return; }
    this.pending.delete(r.id);
    if (r.type === 'error') p.reject(new Error(r.message));
    else if (r.type === 'live') p.resolve({ result: r.pts as never, ms: r.ms, reused: false });
    else if (r.type === 'searchDone') p.resolve({ result: r.result as never, ms: r.ms, reused: false });
    else p.resolve({ result: r.result as never, ms: r.ms, reused: r.reused });
  }
}

import type { Behaviour } from '../../kernel/plan/behaviour';
import type { Baseline } from '../../kernel/plan/baseline';
import type { SimCourse } from '../../kernel/plan/course';
import type { Plan, PlanResult } from '../../kernel/plan/plan';
import type { SimRider } from '../../kernel/plan/rider';
import { serve, type SimReply, type SimRequest } from '../../kernel/plan/runner';
import SimWorker from './sim.worker?worker&inline';

// The page's side of the sim worker (kernel/plan/runner.ts). One request runs at a time: a new one
// cancels the one running, whose promise then resolves to null. Without workers (or if one can't be
// started) the same code runs on the page's thread, still in steps.

export interface Port {
  postMessage(q: SimRequest): void;
  onmessage: ((e: { data: SimReply }) => void) | null;
  terminate(): void;
}

/** The same sim on this thread, for pages without workers and for tests. */
export function inThread(): Port {
  const port: Port = {
    onmessage: null,
    postMessage: (q) => handle(q),
    terminate: () => { port.onmessage = null; },
  };
  const handle = serve((r) => port.onmessage?.({ data: r }));
  return port;
}

function worker(): Port {
  try {
    if (typeof Worker !== 'undefined') return new SimWorker() as unknown as Port;
  } catch {
    // A page whose rules forbid blob workers: fall through.
  }
  return inThread();
}

export interface Done<T> {
  result: T;
  ms: number;
  /** The baseline runs were already worked out. */
  reused: boolean;
}

type Pending = { resolve: (d: Done<never> | null) => void; reject: (e: Error) => void; onProgress?: (done: number, runs: number) => void };

export class SimClient {
  private port: Port;
  private ctx = 0;
  private id = 0;
  private pending = new Map<number, Pending>();

  constructor(make: () => Port = worker) {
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

  private ask<T>(q: Extract<SimRequest, { type: 'baseline' | 'plan' }>, onProgress?: Pending['onProgress']): Promise<Done<T> | null> {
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
    if (r.type === 'progress') { p.onProgress?.(r.done, r.runs); return; }
    this.pending.delete(r.id);
    if (r.type === 'error') p.reject(new Error(r.message));
    else p.resolve({ result: r.result as never, ms: r.ms, reused: r.reused });
  }
}

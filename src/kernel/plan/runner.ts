import type { Behaviour } from './behaviour';
import type { SimCourse } from './course';
import { summarize, type Baseline } from './baseline';
import { baseRunSteps, keyOf, planSteps, type BaseRuns, type Plan, type PlanResult } from './plan';
import type { SimRider } from './rider';

// The sim off the page's thread: what the page and the worker (features/plan/sim.worker.ts) say to
// each other, and the worker's side of it. The race (course, riders, behaviour) is sent once as a
// context; baseline and plan requests then name it. Runs go in steps of a few dozen milliseconds,
// with a progress message after each; a newer request, or a cancel, stops the one running at its
// next step. Baseline runs are kept per context, so editing a plan only rides the plan's half.

export type SimRequest =
  | { type: 'context'; ctx: number; course: SimCourse; riders: SimRider[]; bs: Behaviour[] }
  | { type: 'baseline'; id: number; ctx: number; runs: number; spread: number; seed: number }
  | { type: 'plan'; id: number; ctx: number; plan: Plan; runs: number; spread: number; seed: number }
  | { type: 'cancel'; id: number };

export type SimReply =
  | { type: 'progress'; id: number; done: number; runs: number }
  | { type: 'baseline'; id: number; result: Baseline; ms: number; reused: boolean }
  | { type: 'plan'; id: number; result: PlanResult; ms: number; reused: boolean }
  | { type: 'error'; id: number; message: string };

/** Baseline runs kept per context: each is a few MB (every rider's time at every checkpoint, every run). */
export const KEEP_BASES = 4;

/** Lets the worker's other messages in: a macrotask, without setTimeout's 4 ms clamp where MessageChannel exists. */
export function yielder(): () => Promise<void> {
  if (typeof MessageChannel === 'undefined') return () => new Promise((r) => setTimeout(r, 0));
  const ch = new MessageChannel(), waiting: (() => void)[] = [];
  ch.port1.onmessage = () => waiting.shift()?.();
  // Node keeps a port with a listener alive; the page and worker don't care.
  (ch.port1 as { unref?: () => void }).unref?.();
  return () => new Promise((r) => { waiting.push(r); ch.port2.postMessage(0); });
}

/** The worker's side: returns the message handler; replies go to `post`. */
export function serve(post: (r: SimReply) => void, pause = yielder(), now = () => performance.now()): (q: SimRequest) => void {
  let ctx: Extract<SimRequest, { type: 'context' }> | null = null;
  let bases: { key: string; base: BaseRuns }[] = [];
  let current = -1;
  const keyOfBase = (keyM: number | null, runs: number, spread: number, seed: number) => `${keyM}|${runs}|${spread}|${seed}`;
  const keep = (key: string, base: BaseRuns) => { bases = [{ key, base }, ...bases.filter((b) => b.key !== key)].slice(0, KEEP_BASES); };
  const find = (key: string) => bases.find((b) => b.key === key)?.base;

  /** Steps through `g`, reporting progress; null when superseded or cancelled. */
  async function step<T>(id: number, runs: number, g: Generator<number, T>): Promise<T | null> {
    for (;;) {
      const x = g.next();
      if (x.done) return x.value;
      post({ type: 'progress', id, done: x.value, runs });
      await pause();
      if (current !== id) return null;
    }
  }

  async function run(q: Extract<SimRequest, { type: 'baseline' | 'plan' }>) {
    current = q.id;
    const c = ctx;
    if (!c || c.ctx !== q.ctx) { post({ type: 'error', id: q.id, message: `no race ${q.ctx} sent` }); return; }
    const t0 = now();
    try {
      if (q.type === 'baseline') {
        const key = keyOfBase(null, q.runs, q.spread, q.seed), had = find(key);
        const base = had ?? await step(q.id, q.runs, baseRunSteps(c.course, c.riders, c.bs, null, q.runs, q.spread, q.seed));
        if (!base || current !== q.id || ctx !== c) return;
        keep(key, base);
        post({ type: 'baseline', id: q.id, result: summarize(c.riders, base.runs), ms: now() - t0, reused: !!had });
      } else {
        const key = keyOfBase(keyOf(q.plan, c.riders, c.course.lengthM), q.runs, q.spread, q.seed), had = find(key);
        const out = await step(q.id, q.runs, planSteps(c.course, c.riders, c.bs, q.plan, q.runs, q.spread, q.seed, had));
        if (!out || current !== q.id || ctx !== c) return;
        keep(key, out.base);
        post({ type: 'plan', id: q.id, result: out.result, ms: now() - t0, reused: !!had });
      }
    } catch (e) {
      if (current === q.id) post({ type: 'error', id: q.id, message: e instanceof Error ? e.message : String(e) });
    }
  }

  return (q) => {
    if (q.type === 'context') { ctx = q; bases = []; current = -1; }
    else if (q.type === 'cancel') { if (current === q.id) current = -1; }
    else void run(q);
  };
}

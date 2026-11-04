import type { Behaviour } from './behaviour';
import type { SimCourse } from './course';
import { summarize, type Baseline } from './baseline';
import { baseSig, keyOf, ownMoves, planResult, rideRange, STEP_RUNS, type BaseRuns, type Plan, type PlanResult } from './plan';
import type { Run, Start } from './racing';
import { liveRange, strideOf, type LiveJob } from './live';
import type { SimRider } from './rider';
import { scoreRange, search, spaceOf, type GenReport, type ScoreJob, type Scored, type SearchConfig, type SearchResult } from './search';

// The sim off the page's thread: what the page and the worker (features/plan/sim.worker.ts) say to
// each other, and the worker's side of it. The race (course, riders, behaviour) is sent once as a
// context; baseline and plan requests then name it. Runs go in chunks of a few dozen milliseconds,
// with a progress message after each; a newer request, or a cancel, stops the one running at its
// next chunk. Baseline runs are kept per context, so editing a plan only rides the plan's half.
//
// With helpers (more workers of the same script, linked by a message channel each), the chunks are
// shared out: every helper rides a chunk or two at a time, this worker too, and the runs are put
// back in order before they're summed up. Run k is the same whoever rides it (plan.ts rideRange),
// so the result doesn't depend on how many helpers there are.

/** What a helper is reached by: a MessagePort, or (in tests and without workers) the same in-thread. */
export interface Link {
  postMessage(q: SimRequest): void;
  onmessage: ((e: { data: SimReply }) => void) | null;
}

export type SimRequest =
  | { type: 'context'; ctx: number; course: SimCourse; riders: SimRider[]; bs: Behaviour[] }
  | { type: 'baseline'; id: number; ctx: number; runs: number; spread: number; seed: number }
  | { type: 'plan'; id: number; ctx: number; plan: Plan; runs: number; spread: number; seed: number }
  /** A race ridden, judged as it went (live.ts): every job ridden `runs` times on from its start; replies each run's team and rider points (live.ts strideOf). */
  | { type: 'live'; id: number; ctx: number; starts: Start[]; jobs: LiveJob[]; runs: number; spread: number; seed: number }
  | { type: 'cancel'; id: number }
  /** Find a plan (search.ts): runs until stopped (or its time is up), then rides the contenders again. */
  | { type: 'search'; id: number; ctx: number; cfg: SearchConfig; plan: Plan }
  /** Stop searching: the contenders found so far are ridden again and the result sent. */
  | { type: 'searchStop'; id: number }
  /** To a helper: one of a search's jobs (search.ts scoreRange). */
  | { type: 'score'; id: number; ctx: number; tag: number; job: ScoreJob }
  /** To a helper: units u0 to u1 of a live request (live.ts liveRange). */
  | { type: 'liveRide'; id: number; ctx: number; starts: Start[]; jobs: LiveJob[]; runs: number; spread: number; seed: number; u0: number; u1: number }
  /** To a helper: runs k0 to k1 of the draws (plan.ts rideRange). */
  | { type: 'ride'; id: number; ctx: number; plan: Plan | null; keyM: number | null; spread: number; seed: number; k0: number; k1: number; base: boolean }
  /** The helpers this worker shares runs out to. */
  | { type: 'helpers'; links: Link[] };

export type SimReply =
  | { type: 'progress'; id: number; done: number; runs: number }
  | { type: 'baseline'; id: number; result: Baseline; ms: number; reused: boolean }
  | { type: 'plan'; id: number; result: PlanResult; ms: number; reused: boolean }
  | { type: 'live'; id: number; pts: Float64Array; ms: number }
  | { type: 'error'; id: number; message: string }
  | { type: 'lived'; id: number; u0: number; pts: Float64Array | null; error?: string }
  | { type: 'rode'; id: number; k0: number; base: Run[] | null; mine: Run[] | null; error?: string }
  | { type: 'searchGen'; id: number; report: GenReport }
  | { type: 'searchDone'; id: number; result: SearchResult; ms: number }
  | { type: 'scored'; id: number; tag: number; res: Scored | null; error?: string };

/** Baseline runs kept per context: each is a few MB (every rider's time at every checkpoint, every run). */
export const KEEP_BASES = 4;
/** Runs per chunk shared out to a helper, and chunks a helper is given ahead (so it isn't left waiting). */
const HELP_RUNS = 10, AHEAD = 2;

/** Helper workers to start besides the sim's own: the cores but one for the page and one for the sim, at most 7. */
export const helpersFor = (cores: number) => Math.max(0, Math.min(7, cores - 2));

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
  let helpers: { link: Link; busy: number }[] = [];
  /** Chunks out with a helper: `${id}|${k0}` → what to do with the runs. */
  const out = new Map<string, (r: Extract<SimReply, { type: 'rode' }>) => void>();
  const liveOut = new Map<string, (r: Extract<SimReply, { type: 'lived' }>) => void>();
  const scoreOut = new Map<string, (r: Extract<SimReply, { type: 'scored' }>) => void>();
  let tags = 0, stopping = -1;
  /** Gives a free helper more of the request running (a helper back from a superseded one too). */
  let feedActive: ((h: (typeof helpers)[number]) => void) | null = null;
  const keyOfBase = (keyM: number | null, runs: number, spread: number, seed: number, rivals = baseSig(null)) => `${keyM}|${runs}|${spread}|${seed}|${rivals}`;
  const keep = (key: string, base: BaseRuns) => { bases = [{ key, base }, ...bases.filter((b) => b.key !== key)].slice(0, KEEP_BASES); };
  const find = (key: string) => bases.find((b) => b.key === key)?.base;

  /** Every run of a request, from this worker and its helpers, in order; null when superseded or cancelled. */
  function rideAll(id: number, c: Extract<SimRequest, { type: 'context' }>, plan: Plan | null, keyM: number | null, runs: number, spread: number, seed: number, withBase: boolean): Promise<{ base: Run[] | null; mine: Run[] | null } | null> {
    const base: Run[] | null = withBase ? new Array<Run>(runs) : null, mine: Run[] | null = ownMoves(plan) ? new Array<Run>(runs) : null;
    const chunk = helpers.length ? HELP_RUNS : STEP_RUNS;
    let next = 0, done = 0, settled = false;
    return new Promise((resolve, reject) => {
      const end = (v: { base: Run[] | null; mine: Run[] | null } | null, e?: Error) => {
        if (settled) return;
        settled = true;
        if (e) reject(e); else resolve(v);
      };
      const take = (): [number, number] | null => {
        if (next >= runs || current !== id) return null;
        const k0 = next;
        next = Math.min(runs, next + chunk);
        return [k0, next];
      };
      const put = (k0: number, k1: number, r: { base: Run[] | null; mine: Run[] | null }) => {
        if (settled) return;
        for (let k = k0; k < k1; k++) {
          if (base) base[k] = r.base![k - k0];
          if (mine) mine[k] = r.mine![k - k0];
        }
        done += k1 - k0;
        if (current !== id) end(null);
        else if (done === runs) end({ base, mine });
        else post({ type: 'progress', id, done, runs });
      };
      const feed = (h: (typeof helpers)[number]) => {
        while (h.busy < AHEAD) {
          const r = take();
          if (!r) break;
          h.busy++;
          out.set(`${id}|${r[0]}`, (x) => {
            if (x.error !== undefined) end(null, new Error(x.error));
            else put(r[0], r[1], x);
          });
          h.link.postMessage({ type: 'ride', id, ctx: c.ctx, plan, keyM, spread, seed, k0: r[0], k1: r[1], base: withBase });
        }
      };
      feedActive = feed;
      helpers.forEach(feed);
      // This worker rides too, a chunk at a time, letting messages (helpers' runs, a newer request) in between.
      void (async () => {
        for (;;) {
          await pause();
          if (settled) return;
          if (current !== id) { end(null); return; }
          const r = take();
          if (!r) return;
          try {
            put(r[0], r[1], rideRange(c.course, c.riders, c.bs, plan, keyM, spread, seed, r[0], r[1], withBase));
          } catch (e) {
            end(null, e instanceof Error ? e : new Error(String(e)));
            return;
          }
        }
      })();
    });
  }

  /** A live request's units, shared out as rideAll does runs: each run's team points, in order; null when superseded. */
  function liveAll(q: Extract<SimRequest, { type: 'live' }>, c: Extract<SimRequest, { type: 'context' }>): Promise<Float64Array | null> {
    const S = strideOf(c.riders.length), total = q.jobs.length * q.runs, pts = new Float64Array(S * total);
    const chunk = helpers.length ? HELP_RUNS : STEP_RUNS;
    let next = 0, done = 0, settled = false;
    return new Promise((resolve, reject) => {
      const end = (v: Float64Array | null, e?: Error) => { if (!settled) { settled = true; if (e) reject(e); else resolve(v); } };
      const take = (): [number, number] | null => {
        if (next >= total || current !== q.id) return null;
        const u0 = next;
        next = Math.min(total, next + chunk);
        return [u0, next];
      };
      const put = (u0: number, part: Float64Array) => {
        if (settled) return;
        pts.set(part, S * u0);
        done += part.length / S;
        if (current !== q.id) end(null);
        else if (done === total) end(pts);
        else post({ type: 'progress', id: q.id, done, runs: total });
      };
      const feed = (h: (typeof helpers)[number]) => {
        while (h.busy < AHEAD) {
          const r = take();
          if (!r) break;
          h.busy++;
          liveOut.set(`${q.id}|${r[0]}`, (x) => {
            if (x.error !== undefined || !x.pts) end(null, new Error(x.error ?? 'no runs'));
            else put(r[0], x.pts);
          });
          h.link.postMessage({ type: 'liveRide', id: q.id, ctx: c.ctx, starts: q.starts, jobs: q.jobs, runs: q.runs, spread: q.spread, seed: q.seed, u0: r[0], u1: r[1] });
        }
      };
      feedActive = feed;
      helpers.forEach(feed);
      void (async () => {
        for (;;) {
          await pause();
          if (settled) return;
          if (current !== q.id) { end(null); return; }
          const r = take();
          if (!r) return;
          try {
            put(r[0], liveRange(c.course, c.riders, c.bs, q.starts, q.jobs, q.runs, q.spread, q.seed, r[0], r[1]));
          } catch (e) {
            end(null, e instanceof Error ? e : new Error(String(e)));
            return;
          }
        }
      })();
    });
  }

  /** A search's jobs, shared out as rideAll does runs: their results in order; null when superseded or cancelled. */
  function farm(id: number, c: Extract<SimRequest, { type: 'context' }>, jobs: ScoreJob[]): Promise<Scored[] | null> {
    const res = new Array<Scored>(jobs.length);
    let next = 0, done = 0, settled = false;
    return new Promise((resolve, reject) => {
      const end = (v: Scored[] | null, e?: Error) => { if (!settled) { settled = true; if (e) reject(e); else resolve(v); } };
      if (!jobs.length) { end(res); return; }
      const take = () => (next < jobs.length && current === id ? next++ : -1);
      const put = (i: number, r: Scored) => {
        if (settled) return;
        res[i] = r;
        done++;
        if (current !== id) end(null);
        else if (done === jobs.length) end(res);
      };
      const feed = (h: (typeof helpers)[number]) => {
        while (h.busy < AHEAD) {
          const i = take();
          if (i < 0) break;
          h.busy++;
          const tag = ++tags;
          scoreOut.set(`${id}|${tag}`, (x) => {
            if (x.error !== undefined || !x.res) end(null, new Error(x.error ?? 'no runs'));
            else put(i, x.res);
          });
          h.link.postMessage({ type: 'score', id, ctx: c.ctx, tag, job: jobs[i] });
        }
      };
      feedActive = feed;
      helpers.forEach(feed);
      void (async () => {
        for (;;) {
          await pause();
          if (settled) return;
          if (current !== id) { end(null); return; }
          const i = take();
          if (i < 0) return;
          try {
            put(i, scoreRange(c.course, c.riders, c.bs, jobs[i]));
          } catch (e) {
            end(null, e instanceof Error ? e : new Error(String(e)));
            return;
          }
        }
      })();
    });
  }

  async function searchRun(q: Extract<SimRequest, { type: 'search' }>) {
    current = q.id;
    const c = ctx;
    if (!c || c.ctx !== q.ctx) { post({ type: 'error', id: q.id, message: `no race ${q.ctx} sent` }); return; }
    const t0 = now();
    try {
      const r = await search(q.cfg, spaceOf(c.course, c.riders, q.plan.side, q.cfg), q.plan, {
        ride: (jobs) => farm(q.id, c, jobs),
        stopped: () => stopping === q.id,
        cancelled: () => current !== q.id || ctx !== c,
        onGen: (report) => { if (current === q.id) post({ type: 'searchGen', id: q.id, report }); },
        onCheck: (done, of) => { if (current === q.id) post({ type: 'progress', id: q.id, done, runs: of }); },
        now,
      });
      if (r && current === q.id) post({ type: 'searchDone', id: q.id, result: r, ms: now() - t0 });
    } catch (e) {
      if (current === q.id) post({ type: 'error', id: q.id, message: e instanceof Error ? e.message : String(e) });
    }
  }

  /** As a helper: one search job, straight away. */
  function score(q: Extract<SimRequest, { type: 'score' }>) {
    const c = ctx;
    try {
      if (!c || c.ctx !== q.ctx) throw new Error(`no race ${q.ctx} sent`);
      post({ type: 'scored', id: q.id, tag: q.tag, res: scoreRange(c.course, c.riders, c.bs, q.job) });
    } catch (e) {
      post({ type: 'scored', id: q.id, tag: q.tag, res: null, error: e instanceof Error ? e.message : String(e) });
    }
  }

  async function live(q: Extract<SimRequest, { type: 'live' }>) {
    current = q.id;
    const c = ctx;
    if (!c || c.ctx !== q.ctx) { post({ type: 'error', id: q.id, message: `no race ${q.ctx} sent` }); return; }
    const t0 = now();
    try {
      const pts = await liveAll(q, c);
      if (pts && current === q.id) post({ type: 'live', id: q.id, pts, ms: now() - t0 });
    } catch (e) {
      if (current === q.id) post({ type: 'error', id: q.id, message: e instanceof Error ? e.message : String(e) });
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
        const rode = had ? null : await rideAll(q.id, c, null, null, q.runs, q.spread, q.seed, true);
        if ((!had && !rode) || current !== q.id || ctx !== c) return;
        const base = had ?? { keyM: null, spread: q.spread, seed: q.seed, rivals: baseSig(null), runs: rode!.base! };
        keep(key, base);
        post({ type: 'baseline', id: q.id, result: summarize(c.riders, base.runs), ms: now() - t0, reused: !!had });
      } else {
        // A plan it can't ride (a rider not in the race) throws here, before any riding.
        const keyM = keyOf(q.plan, c.riders, c.course.lengthM);
        const sig = baseSig(q.plan), key = keyOfBase(keyM, q.runs, q.spread, q.seed, sig), had = find(key);
        const rode = await rideAll(q.id, c, q.plan, keyM, q.runs, q.spread, q.seed, !had);
        if (!rode || current !== q.id || ctx !== c) return;
        const base = had ?? { keyM, spread: q.spread, seed: q.seed, rivals: sig, runs: rode.base! };
        keep(key, base);
        // No moves of its own: the plan is the baseline (with the other team's tactics), run for run.
        post({ type: 'plan', id: q.id, result: planResult(c.course, c.riders, q.plan, base.runs, rode.mine ?? base.runs), ms: now() - t0, reused: !!had });
      }
    } catch (e) {
      if (current === q.id) post({ type: 'error', id: q.id, message: e instanceof Error ? e.message : String(e) });
    }
  }

  /** As a helper: one chunk of a live request's units. */
  function liveRide(q: Extract<SimRequest, { type: 'liveRide' }>) {
    const c = ctx;
    try {
      if (!c || c.ctx !== q.ctx) throw new Error(`no race ${q.ctx} sent`);
      post({ type: 'lived', id: q.id, u0: q.u0, pts: liveRange(c.course, c.riders, c.bs, q.starts, q.jobs, q.runs, q.spread, q.seed, q.u0, q.u1) });
    } catch (e) {
      post({ type: 'lived', id: q.id, u0: q.u0, pts: null, error: e instanceof Error ? e.message : String(e) });
    }
  }

  /** As a helper: one chunk of runs, straight away. */
  function ride(q: Extract<SimRequest, { type: 'ride' }>) {
    const c = ctx;
    try {
      if (!c || c.ctx !== q.ctx) throw new Error(`no race ${q.ctx} sent`);
      post({ type: 'rode', id: q.id, k0: q.k0, ...rideRange(c.course, c.riders, c.bs, q.plan, q.keyM, q.spread, q.seed, q.k0, q.k1, q.base) });
    } catch (e) {
      post({ type: 'rode', id: q.id, k0: q.k0, base: null, mine: null, error: e instanceof Error ? e.message : String(e) });
    }
  }

  return (q) => {
    if (q.type === 'context') {
      ctx = q; bases = []; current = -1;
      for (const h of helpers) h.link.postMessage(q);
    } else if (q.type === 'helpers') {
      helpers = q.links.map((link) => {
        const h = { link, busy: 0 };
        link.onmessage = (e) => {
          const r = e.data;
          if (r.type === 'rode') {
            const k = `${r.id}|${r.k0}`, then = out.get(k);
            out.delete(k);
            h.busy--;
            then?.(r);
          } else if (r.type === 'scored') {
            const k = `${r.id}|${r.tag}`, then = scoreOut.get(k);
            scoreOut.delete(k);
            h.busy--;
            then?.(r);
          } else if (r.type === 'lived') {
            const k = `${r.id}|${r.u0}`, then = liveOut.get(k);
            liveOut.delete(k);
            h.busy--;
            then?.(r);
          } else return;
          feedActive?.(h);
        };
        if (ctx) link.postMessage(ctx);
        return h;
      });
    } else if (q.type === 'cancel') { if (current === q.id) current = -1; }
    else if (q.type === 'searchStop') stopping = q.id;
    else if (q.type === 'score') score(q);
    else if (q.type === 'search') void searchRun(q);
    else if (q.type === 'ride') ride(q);
    else if (q.type === 'liveRide') liveRide(q);
    else if (q.type === 'live') void live(q);
    else void run(q);
  };
}

/// <reference lib="webworker" />
import { serve, type SimReply, type SimRequest } from '../../kernel/plan/runner';

// The planner's sim, off the page's thread. Imported with ?worker&inline, so it travels inside the
// single-file page (and through the bookmarklet) as a blob.

const scope = self as unknown as DedicatedWorkerGlobalScope;
const handle = serve((r: SimReply) => scope.postMessage(r));
scope.onmessage = (e: MessageEvent<SimRequest>) => handle(e.data);

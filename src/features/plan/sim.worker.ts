/// <reference lib="webworker" />
import { serve, type Link, type SimReply, type SimRequest } from '../../kernel/plan/runner';

// The planner's sim, off the page's thread. Imported with ?worker&inline, so it travels inside the
// single-file page (and through the bookmarklet) as a blob. The same script is the sim's helpers
// (runner.ts): told to serve on a port, it rides the runs the sim sends there.

const scope = self as unknown as DedicatedWorkerGlobalScope;
const handle = serve((r: SimReply) => scope.postMessage(r));
scope.onmessage = (e: MessageEvent<SimRequest | { type: 'serve' }>) => {
  const q = e.data;
  if (q.type === 'serve') {
    const port = e.ports[0], helper = serve((r) => port.postMessage(r));
    port.onmessage = (m: MessageEvent<SimRequest>) => helper(m.data);
  } else if (q.type === 'helpers') handle({ type: 'helpers', links: e.ports as unknown as Link[] });
  else handle(q);
};

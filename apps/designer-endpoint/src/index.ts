import type { Env } from './env';
import { createEndpointDeps } from './endpointDeps';
import { handleRequest } from './handleRequest';

/** The platform finds the Durable Object class on the entry module (`wrangler.jsonc`'s `exports`). */
export { DesignerLedger } from './ledger/designerLedger';

const noop = () => {};

/**
 * The composition root (RFC-009 Decision 2): it builds the pipeline's dependencies from `env` per
 * request and holds no logic, no module state and no singleton of its own. The one clock of the
 * request path is passed in here (`createEndpointDeps` and everything after it take time as a
 * parameter).
 *
 * `waitUntil` keeps the invocation alive until the pipeline has finished, whether or not the client
 * is still there: the ledger settle, the month's counts and the log line all run inside it, and a
 * reservation whose settle was cut off would count against the caps for good.
 */
export default {
  fetch(request: Request, env: Env, ctx: Pick<ExecutionContext, 'waitUntil'>): Promise<Response> {
    const response = handleRequest(
      request,
      createEndpointDeps(env, () => Date.now()),
    );
    ctx.waitUntil(response.then(noop, noop));
    return response;
  },
};

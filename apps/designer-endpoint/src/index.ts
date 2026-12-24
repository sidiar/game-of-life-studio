import type { Env } from './env';
import { createEndpointDeps } from './endpointDeps';
import { handleRequest } from './handleRequest';

/** The platform finds the Durable Object class on the entry module (`wrangler.jsonc`'s `exports`). */
export { DesignerLedger } from './ledger/designerLedger';

/**
 * The composition root (RFC-009 Decision 2): it builds the pipeline's dependencies from `env` per
 * request and holds no logic, no module state and no singleton of its own. The one clock of the
 * request path is passed in here (`createEndpointDeps` and everything after it take time as a
 * parameter).
 */
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(
      request,
      createEndpointDeps(env, () => Date.now()),
    );
  },
};

import { createEndpointDeps } from '../src/endpointDeps';
import type { Env } from '../src/env';
import { handleRequest } from '../src/handleRequest';
import { recordedFetch } from './recordedAnswer';

// The CPU measurement's entry (Story 8.4): the committed pipeline with another entry module and an
// injected `fetch` under the provider's SDK, so the SDK's own building of the request and parsing
// of the answer are inside the CPU measured and the run makes no paid call. Deployed only to
// development, only through the gitignored `wrangler.measure.jsonc` (`scripts/measurementConfig.ts`).
// Outside `src/`: `test/importGraph.test.ts` keeps it out of the committed Worker.

export { DesignerLedger } from '../src/ledger/designerLedger';

/** In place of `env`'s key: this deploy never holds the real one, whatever secret is set. */
export const PLACEHOLDER_KEY = 'measurement-placeholder-not-a-key-0123456789';

const noop = () => {};

export default {
  fetch(request: Request, env: Env, ctx: Pick<ExecutionContext, 'waitUntil'>): Promise<Response> {
    const response = handleRequest(
      request,
      createEndpointDeps(
        { ...env, ANTHROPIC_API_KEY: PLACEHOLDER_KEY },
        () => Date.now(),
        recordedFetch,
      ),
    );
    ctx.waitUntil(response.then(noop, noop));
    return response;
  },
};

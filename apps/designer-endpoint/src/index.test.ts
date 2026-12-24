import { describe, expect, it } from 'vitest';
import { assertEveryResponse, minimalRequests, postDesign } from '../test/requests';
import type { Env } from './env';
import worker from './index';

describe('the composition root', () => {
  it('reads ALLOWED_ORIGINS from env and answers with the canned designer', async () => {
    const response = assertEveryResponse(
      await worker.fetch(
        postDesign(JSON.stringify(minimalRequests().names), { origin: 'http://localhost:3000' }),
        { ALLOWED_ORIGINS: 'http://localhost:3000' },
      ),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ outcome: 'ok', promptVersion: 'canned@0' });
  });

  it('refuses every origin when ALLOWED_ORIGINS is not set', async () => {
    const response = assertEveryResponse(
      await worker.fetch(postDesign('{}', { origin: 'http://localhost:3000' }), {}),
    );
    expect(response.status).toBe(403);
  });

  it('refuses every origin, and does not throw, when ALLOWED_ORIGINS is not a string', async () => {
    // What `wrangler.jsonc` would deliver for `"ALLOWED_ORIGINS": ["http://localhost:3000"]`.
    const env: unknown = { ALLOWED_ORIGINS: ['http://localhost:3000'] };
    const response = assertEveryResponse(
      await worker.fetch(postDesign('{}', { origin: 'http://localhost:3000' }), env as Env),
    );
    expect(response.status).toBe(403);
  });
});

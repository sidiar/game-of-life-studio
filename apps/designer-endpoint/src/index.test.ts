import { describe, expect, it } from 'vitest';
import { createFakeLedger, createFakeThrottle, TEST_SALT } from '../test/fakePorts';
import { assertEveryResponse, minimalRequests, postDesign, URL_BASE } from '../test/requests';
import type { Env } from './env';
import worker, { DesignerLedger } from './index';

/** A configured development `env`, with in-memory stand-ins for the two bindings. */
function configured(overrides: Record<string, unknown> = {}): Env {
  const env: unknown = {
    ALLOWED_ORIGINS: 'http://localhost:3000',
    MONTHLY_CAP_USD: '5',
    DAILY_CAP_USD: '0.50',
    VISITOR_LIMIT_10_MIN: '10',
    VISITOR_LIMIT_DAY: '60',
    VISITOR_SALT: TEST_SALT,
    LEDGER: createFakeLedger(),
    IP_THROTTLE: createFakeThrottle(),
    ...overrides,
  };
  return env as Env;
}

describe('the composition root', () => {
  it('exports the Durable Object class the platform looks for', () => {
    expect(typeof DesignerLedger).toBe('function');
  });

  it('reads env and answers with the gated canned designer', async () => {
    const env = configured();
    const response = assertEveryResponse(
      await worker.fetch(
        postDesign(JSON.stringify(minimalRequests().names), { origin: 'http://localhost:3000' }),
        env,
      ),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ outcome: 'ok', promptVersion: 'canned@0' });
    const ledger = env.LEDGER as unknown as ReturnType<typeof createFakeLedger>;
    // The one clock is the real one: the month instance is named from it.
    const month = new Date().toISOString().slice(0, 7);
    expect(ledger.calls.map((c) => c.instance)).toEqual([
      'visitors',
      `ledger:${month}`,
      `ledger:${month}`,
    ]);
  });

  it('answers status from env', async () => {
    const response = assertEveryResponse(
      await worker.fetch(
        new Request(`${URL_BASE}/v1/status`, { headers: { Origin: 'http://localhost:3000' } }),
        configured(),
      ),
    );
    expect(await response.json()).toEqual({ status: 'available' });
  });

  it('starts, and answers unavailable, with no limits, salt or bindings at all', async () => {
    const response = assertEveryResponse(
      await worker.fetch(
        postDesign(JSON.stringify(minimalRequests().names), { origin: 'http://localhost:3000' }),
        { ALLOWED_ORIGINS: 'http://localhost:3000' },
      ),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ outcome: 'unavailable' });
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

  it('allows any localhost port only when ALLOW_ANY_LOCALHOST_PORT is "true"', async () => {
    const body = JSON.stringify(minimalRequests().names);
    const send = async (env: Env) =>
      assertEveryResponse(
        await worker.fetch(postDesign(body, { origin: 'http://localhost:5173' }), env),
      );
    expect((await send({ ALLOWED_ORIGINS: 'http://localhost:3000' })).status).toBe(403);
    const on = await send(configured({ ALLOWED_ORIGINS: '', ALLOW_ANY_LOCALHOST_PORT: 'true' }));
    expect(on.status).toBe(200);
    expect(on.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
  });

  // However the switch arrives (`wrangler.jsonc`, the dashboard, `--var ALLOW_ANY_LOCALHOST_PORT:true`
  // or a secret of that name), the Worker sees one `env` value; beside the real origins it is
  // ignored (owner decision, Sidiar, 2026-12-24, second review).
  it('never allows localhost on a Worker that serves the real origins, switch or not', async () => {
    const env = configured({
      ALLOWED_ORIGINS: 'https://game-of-life-studio.com,https://www.game-of-life-studio.com',
      ALLOW_ANY_LOCALHOST_PORT: 'true',
    });
    const body = JSON.stringify(minimalRequests().names);
    for (const origin of ['http://localhost', 'http://localhost:3000', 'http://localhost:5173']) {
      const post = assertEveryResponse(await worker.fetch(postDesign(body, { origin }), env));
      expect(post.status).toBe(403);
      expect(post.headers.get('Access-Control-Allow-Origin')).toBeNull();
      const preflight = assertEveryResponse(
        await worker.fetch(
          new Request('https://endpoint.example/v1/design', {
            method: 'OPTIONS',
            headers: { origin, 'access-control-request-method': 'POST' },
          }),
          env,
        ),
      );
      expect(preflight.status).toBe(403);
      expect(preflight.headers.get('Access-Control-Allow-Origin')).toBeNull();
    }
    const real = assertEveryResponse(
      await worker.fetch(postDesign(body, { origin: 'https://game-of-life-studio.com' }), env),
    );
    expect(real.status).toBe(200);
    expect(real.headers.get('Access-Control-Allow-Origin')).toBe('https://game-of-life-studio.com');
  });
});

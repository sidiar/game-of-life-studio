import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeLedger, createFakeThrottle, TEST_KEY, TEST_SALT } from '../test/fakePorts';
import { assertEveryResponse, minimalRequests, postDesign, URL_BASE } from '../test/requests';
import type { Env } from './env';
import worker, { DesignerLedger } from './index';

/**
 * A configured development `env`, with in-memory stand-ins for the two bindings. ⚠️ No provider key:
 * the composition root passes no `fetch` of its own, so a design request through it with a key
 * would call the real provider. `endpointDeps.test.ts` covers the configured designer. The one test
 * here that has a key asks for the status only, with the network stubbed to reject.
 */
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

/** The entry as the platform calls it, with what it kept alive. */
function call(request: Request, env: Env) {
  const kept: Promise<unknown>[] = [];
  const response = worker.fetch(request, env, {
    waitUntil: (promise) => {
      kept.push(promise);
    },
  });
  return { response, kept };
}

const answer = async (request: Request, env: Env) =>
  assertEveryResponse(await call(request, env).response);

const DEV = 'http://localhost:3000';
const names = (origin: string) => postDesign(JSON.stringify(minimalRequests().names), { origin });
const statusRequest = () => new Request(`${URL_BASE}/v1/status`, { headers: { Origin: DEV } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the composition root', () => {
  it('exports the Durable Object class the platform looks for', () => {
    expect(typeof DesignerLedger).toBe('function');
  });

  it('answers unavailable, design and status, on a Worker with no provider key', async () => {
    const env = configured();
    expect(await (await answer(names(DEV), env)).json()).toEqual({ outcome: 'unavailable' });
    expect(await (await answer(statusRequest(), env)).json()).toEqual({ status: 'unavailable' });
    const ledger = env.LEDGER as unknown as ReturnType<typeof createFakeLedger>;
    expect(ledger.calls).toEqual([]);
  });

  it('reads env, the key included, and the real clock', async () => {
    const network = vi.fn(() => Promise.reject(new Error('no network in a test')));
    vi.stubGlobal('fetch', network);
    const env = configured({ ANTHROPIC_API_KEY: TEST_KEY });
    expect(await (await answer(statusRequest(), env)).json()).toEqual({ status: 'available' });
    expect(network).not.toHaveBeenCalled();
    const ledger = env.LEDGER as unknown as ReturnType<typeof createFakeLedger>;
    const month = new Date().toISOString().slice(0, 7);
    expect(ledger.calls.map((c) => c.instance)).toEqual([`ledger:${month}`]);
  });

  it('keeps the invocation alive until the pipeline has finished', async () => {
    const { response, kept } = call(names(DEV), configured());
    expect(kept).toHaveLength(1);
    let finished = false;
    void response.then(() => {
      finished = true;
    });
    // Resolves to nothing, and only after the answer, so whatever the pipeline awaits is inside it.
    // No key here: this request ends `unavailable` with a log line, and no settle or count to wait for.
    expect(await kept[0]).toBeUndefined();
    expect(finished).toBe(true);
  });

  it('starts, and answers unavailable, with no limits, secrets or bindings at all', async () => {
    const response = await answer(names(DEV), { ALLOWED_ORIGINS: DEV });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ outcome: 'unavailable' });
  });

  it('refuses every origin when ALLOWED_ORIGINS is not set', async () => {
    expect((await answer(names(DEV), {})).status).toBe(403);
  });

  it('refuses every origin, and does not throw, when ALLOWED_ORIGINS is not a string', async () => {
    // What `wrangler.jsonc` would deliver for `"ALLOWED_ORIGINS": ["http://localhost:3000"]`.
    const env: unknown = { ALLOWED_ORIGINS: [DEV] };
    expect((await answer(names(DEV), env as Env)).status).toBe(403);
  });

  it('allows any localhost port only when ALLOW_ANY_LOCALHOST_PORT is "true"', async () => {
    const other = 'http://localhost:5173';
    expect((await answer(names(other), { ALLOWED_ORIGINS: DEV })).status).toBe(403);
    const on = await answer(
      names(other),
      configured({ ALLOWED_ORIGINS: '', ALLOW_ANY_LOCALHOST_PORT: 'true' }),
    );
    expect(on.status).toBe(200);
    expect(on.headers.get('Access-Control-Allow-Origin')).toBe(other);
  });

  // However the switch arrives (`wrangler.jsonc`, the dashboard, `--var ALLOW_ANY_LOCALHOST_PORT:true`
  // or a secret of that name), the Worker sees one `env` value; beside the real origins it is
  // ignored (owner decision, Sidiar, 2026-12-24, second review).
  it('never allows localhost on a Worker that serves the real origins, switch or not', async () => {
    const env = configured({
      ALLOWED_ORIGINS: 'https://game-of-life-studio.com,https://www.game-of-life-studio.com',
      ALLOW_ANY_LOCALHOST_PORT: 'true',
    });
    for (const origin of ['http://localhost', 'http://localhost:3000', 'http://localhost:5173']) {
      const post = await answer(names(origin), env);
      expect(post.status).toBe(403);
      expect(post.headers.get('Access-Control-Allow-Origin')).toBeNull();
      const preflight = await answer(
        new Request('https://endpoint.example/v1/design', {
          method: 'OPTIONS',
          headers: { origin, 'access-control-request-method': 'POST' },
        }),
        env,
      );
      expect(preflight.status).toBe(403);
      expect(preflight.headers.get('Access-Control-Allow-Origin')).toBeNull();
    }
    const real = await answer(names('https://game-of-life-studio.com'), env);
    expect(real.status).toBe(200);
    expect(real.headers.get('Access-Control-Allow-Origin')).toBe('https://game-of-life-studio.com');
  });
});

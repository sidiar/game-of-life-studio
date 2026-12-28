import { describe, expect, it } from 'vitest';
import {
  createFakeLedger,
  createFakeThrottle,
  TEST_KEY,
  TEST_OPS_TOKEN,
  TEST_SALT,
} from '../test/fakePorts';
import {
  ALLOWED,
  assertEveryResponse,
  minimalRequests,
  postDesign,
  URL_BASE,
} from '../test/requests';
import { createScriptedFetch, namesAnswer } from '../test/scriptedFetch';
import { createEndpointDeps, MIN_SALT_LENGTH } from './endpointDeps';
import type { Env } from './env';
import { handleRequest } from './handleRequest';

const NOW = () => Date.parse('2026-12-24T12:00:00.000Z');

function env(overrides: Record<string, unknown> = {}): Env {
  const value: unknown = {
    ALLOWED_ORIGINS: ALLOWED,
    MONTHLY_CAP_USD: '5',
    DAILY_CAP_USD: '0.50',
    VISITOR_LIMIT_10_MIN: '10',
    VISITOR_LIMIT_DAY: '60',
    VISITOR_SALT: TEST_SALT,
    ANTHROPIC_API_KEY: TEST_KEY,
    OPS_TOKEN: TEST_OPS_TOKEN,
    LEDGER: createFakeLedger(),
    IP_THROTTLE: createFakeThrottle(),
    ...overrides,
  };
  return value as Env;
}

/** ⚠️ Always with a `fetch` of its own: with a key and without one, the SDK would call out. */
const depsOf = (e: Env, provider = createScriptedFetch(namesAnswer())) => ({
  ...createEndpointDeps(e, NOW, provider.fetch),
  // Not to the test's output; `requestLog.test.ts` covers the writer.
  log: () => {},
});

async function designOutcome(e: Env) {
  const response = assertEveryResponse(
    await handleRequest(postDesign(JSON.stringify(minimalRequests().names)), depsOf(e)),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { outcome: string }).outcome;
}

async function statusValue(e: Env) {
  const response = assertEveryResponse(
    await handleRequest(
      new Request(`${URL_BASE}/v1/status`, { headers: { Origin: ALLOWED } }),
      depsOf(e),
    ),
  );
  return ((await response.json()) as { status: string }).status;
}

describe('createEndpointDeps', () => {
  it('answers ok and available when everything is configured', async () => {
    expect(await designOutcome(env())).toBe('ok');
    expect(await statusValue(env())).toBe('available');
  });

  it.each([
    ['MONTHLY_CAP_USD missing', { MONTHLY_CAP_USD: undefined }],
    ['DAILY_CAP_USD off', { DAILY_CAP_USD: 'off' }],
    ['VISITOR_LIMIT_10_MIN zero', { VISITOR_LIMIT_10_MIN: '0' }],
    ['VISITOR_LIMIT_DAY invalid', { VISITOR_LIMIT_DAY: '60 a day' }],
    ['LEDGER missing', { LEDGER: undefined }],
    ['LEDGER not a namespace', { LEDGER: 'LEDGER' }],
    ['IP_THROTTLE missing', { IP_THROTTLE: undefined }],
    ['IP_THROTTLE not a binding', { IP_THROTTLE: { limit: 30 } }],
  ])('fails closed when %s: design and status are unavailable', async (_label, override) => {
    expect(await designOutcome(env(override))).toBe('unavailable');
    expect(await statusValue(env(override))).toBe('unavailable');
  });

  it.each([
    ['missing', undefined],
    ['shorter than the minimum', 'x'.repeat(MIN_SALT_LENGTH - 1)],
    ['not a string', 12345],
  ])(
    'fails closed when the salt is %s: design and status are unavailable',
    async (_label, salt) => {
      expect(await designOutcome(env({ VISITOR_SALT: salt }))).toBe('unavailable');
      expect(await statusValue(env({ VISITOR_SALT: salt }))).toBe('unavailable');
    },
  );

  it('accepts a salt of exactly the minimum length', async () => {
    expect(await designOutcome(env({ VISITOR_SALT: 'x'.repeat(MIN_SALT_LENGTH) }))).toBe('ok');
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['too short to be one', 'sk-short'],
    ['pasted with a line break', `${TEST_KEY}\n`],
    ['pasted with a space', `${TEST_KEY} x`],
    ['not a string', 12345],
  ])(
    'fails closed when the provider key is %s: design and status are unavailable',
    async (_label, ANTHROPIC_API_KEY) => {
      expect(await designOutcome(env({ ANTHROPIC_API_KEY }))).toBe('unavailable');
      expect(await statusValue(env({ ANTHROPIC_API_KEY }))).toBe('unavailable');
      expect(depsOf(env({ ANTHROPIC_API_KEY })).designer).toBeNull();
    },
  );

  it('meters the designer it builds, one meter per call', async () => {
    const e = env();
    const first = depsOf(e);
    await handleRequest(postDesign(JSON.stringify(minimalRequests().names)), first);
    expect(first.meter.snapshot()).toMatchObject({ promptVersion: 'names@1', modelCalls: 1 });
    expect(depsOf(e).meter.snapshot()).toMatchObject({ promptVersion: null, modelCalls: 0 });
  });

  it('has an operator token only when the secret is long enough', () => {
    expect(depsOf(env()).opsToken).toBe(TEST_OPS_TOKEN);
    expect(depsOf(env({ OPS_TOKEN: undefined })).opsToken).toBeNull();
    expect(depsOf(env({ OPS_TOKEN: 'x'.repeat(31) })).opsToken).toBeNull();
  });
});

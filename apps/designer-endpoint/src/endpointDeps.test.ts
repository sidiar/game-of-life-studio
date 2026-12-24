import { describe, expect, it } from 'vitest';
import { createFakeLedger, createFakeThrottle, TEST_SALT } from '../test/fakePorts';
import {
  ALLOWED,
  assertEveryResponse,
  minimalRequests,
  postDesign,
  URL_BASE,
} from '../test/requests';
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
    LEDGER: createFakeLedger(),
    IP_THROTTLE: createFakeThrottle(),
    ...overrides,
  };
  return value as Env;
}

async function designOutcome(e: Env) {
  const response = assertEveryResponse(
    await handleRequest(
      postDesign(JSON.stringify(minimalRequests().names)),
      createEndpointDeps(e, NOW),
    ),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { outcome: string }).outcome;
}

async function statusValue(e: Env) {
  const response = assertEveryResponse(
    await handleRequest(
      new Request(`${URL_BASE}/v1/status`, { headers: { Origin: ALLOWED } }),
      createEndpointDeps(e, NOW),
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
});

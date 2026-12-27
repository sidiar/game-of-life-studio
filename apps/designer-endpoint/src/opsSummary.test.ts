import { describe, expect, it } from 'vitest';
import {
  createFailingLedger,
  createFailingThrottle,
  createTestDeps,
  TEST_OPS_TOKEN,
} from '../test/fakePorts';
import { ALLOWED, assertEveryResponse, URL_BASE } from '../test/requests';
import { handleRequest, type EndpointDeps } from './handleRequest';
import { createRequestCounts } from './ledger/requestCounts';
import { isOperator, MIN_OPS_TOKEN_LENGTH, parseOpsToken } from './opsToken';

const IP = '203.0.113.7';

async function get(
  deps: EndpointDeps,
  {
    query = '?month=2026-12',
    authorization = `Bearer ${TEST_OPS_TOKEN}`,
    method = 'GET',
  }: { query?: string; authorization?: string | null; method?: string } = {},
) {
  const response = assertEveryResponse(
    await handleRequest(
      new Request(`${URL_BASE}/v1/ops/summary${query}`, {
        method,
        headers: {
          'CF-Connecting-IP': IP,
          ...(authorization === null ? {} : { Authorization: authorization }),
        },
      }),
      deps,
    ),
  );
  return { status: response.status, body: (await response.json()) as unknown, response };
}

describe('GET /v1/ops/summary', () => {
  it("answers the month's totals to the operator, writing no line and calling no model", async () => {
    const { deps, ledger, records, provider, throttle } = createTestDeps();
    ledger.storage('ledger:2026-11').put('day:2026-11-30', { spentMicroUsd: 7, open: { a: 5 } });
    const { status, body } = await get(deps, { query: '?month=2026-11' });
    expect(status).toBe(200);
    expect(body).toEqual({
      month: '2026-11',
      spentMicroUsd: 7,
      reservedMicroUsd: 5,
      days: { '2026-11-30': { spentMicroUsd: 7, reservedMicroUsd: 5 } },
      requests: {},
      modelCalls: 0,
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    });
    expect(throttle.keys).toEqual([`ops:${IP}`]);
    expect(ledger.calls).toEqual([
      { instance: 'ledger:2026-11', method: 'summary', args: ['2026-11'] },
    ]);
    expect(records).toEqual([]);
    expect(provider.requests).toEqual([]);
  });

  it.each([
    ['no header', null],
    ['another scheme', `Basic ${TEST_OPS_TOKEN}`],
    ['an empty token', 'Bearer '],
    ['a wrong token', `Bearer ${TEST_OPS_TOKEN.slice(0, -1)}x`],
    ['a prefix of the token', `Bearer ${TEST_OPS_TOKEN.slice(0, -1)}`],
  ])('answers %s with one same 401, before reading the month', async (_label, authorization) => {
    const { deps, ledger } = createTestDeps();
    const { status, body } = await get(deps, { authorization, query: '?month=x' });
    expect(status).toBe(401);
    expect(body).toEqual({ error: 'unauthorized' });
    expect(ledger.calls).toEqual([]);
  });

  it('answers 401 when the Worker has no token, whatever is sent', async () => {
    const { deps } = createTestDeps();
    expect((await get({ ...deps, opsToken: null })).status).toBe(401);
  });

  it.each([
    '',
    '?month=',
    '?month=2026-13',
    '?month=2026-00',
    '?month=2026-1',
    '?month=2026-12-24',
  ])('answers 400 for the query %j', async (query) => {
    const { deps, ledger } = createTestDeps();
    const { status, body } = await get(deps, { query });
    expect(status).toBe(400);
    expect(body).toEqual({ error: 'bad_request' });
    expect(ledger.calls).toEqual([]);
  });

  it('answers another method with 405 and Allow: GET, OPTIONS', async () => {
    const { deps, throttle } = createTestDeps();
    const { status, response } = await get(deps, { method: 'POST' });
    expect(status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET, OPTIONS');
    expect(throttle.keys).toEqual([]);
  });

  it('holds guesses to the IP throttle, before the token is looked at', async () => {
    const { deps } = createTestDeps({ throttleLimit: 1 });
    expect((await get(deps, { authorization: 'Bearer guess' })).status).toBe(401);
    const { status, body } = await get(deps);
    expect(status).toBe(429);
    expect(body).toEqual({ error: 'too_many_requests' });
  });

  it.each([
    ['no throttle binding', { ipThrottle: null }],
    ['a throwing throttle', { ipThrottle: createFailingThrottle() }],
    ['no ledger', { counts: null }],
    ['a throwing ledger', { counts: createRequestCounts(createFailingLedger()) }],
  ])('answers 500 with %s', async (_label, override) => {
    const { deps } = createTestDeps();
    const { status, body } = await get({ ...deps, ...override });
    expect(status).toBe(500);
    expect(body).toEqual({ error: 'internal_error' });
  });

  it('keeps the CORS rules of every route', async () => {
    const { deps } = createTestDeps();
    const response = await handleRequest(
      new Request(`${URL_BASE}/v1/ops/summary`, { headers: { Origin: ALLOWED } }),
      deps,
    );
    expect(response.status).toBe(401);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED);
  });
});

describe('the operator token', () => {
  it('is configured only as a string of the minimum length', () => {
    const minimum = 'x'.repeat(MIN_OPS_TOKEN_LENGTH);
    expect(parseOpsToken(minimum)).toBe(minimum);
    for (const raw of [undefined, '', minimum.slice(1), 7]) expect(parseOpsToken(raw)).toBeNull();
  });

  it('never matches when it is not configured', async () => {
    expect(await isOperator('Bearer ', null)).toBe(false);
    expect(await isOperator('Bearer null', null)).toBe(false);
  });
});

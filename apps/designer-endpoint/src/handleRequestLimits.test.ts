import { DesignerStatusResponseSchema, MAX_REQUEST_BODY_BYTES } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import {
  createFailingLedger,
  createFailingThrottle,
  createTestDeps,
  TEST_LIMITS,
  TEST_NOW,
  TEST_SALT,
  type FakeLedger,
} from '../test/fakePorts';
import {
  ALLOWED,
  assertEveryResponse,
  minimalRequests,
  postDesign,
  URL_BASE,
  VISITOR,
} from '../test/requests';
import { createCannedDesigner } from './cannedDesigner';
import { RESPONSE_SCHEMAS } from './dispatch';
import { handleRequest, IP_THROTTLE_RETRY_SECONDS, type EndpointDeps } from './handleRequest';
import { CANNED_CALL_SPEC, gateDesigner } from './ledger/gateDesigner';
import { createLedgerGate } from './ledger/spendGate';
import { createVisitorWindows } from './visitors/visitorWindows';

const IP = '203.0.113.7';
const names = () => JSON.stringify(minimalRequests().names);
const at = (iso: string) => Date.parse(iso);

function design(body: string, headers: Record<string, string> = {}) {
  return postDesign(body, { headers: { 'CF-Connecting-IP': IP, ...headers } });
}

function status(init: { method?: string; ip?: string | null } = {}) {
  const { method = 'GET', ip = IP } = init;
  return new Request(`${URL_BASE}/v1/status`, {
    method,
    headers: { Origin: ALLOWED, ...(ip === null ? {} : { 'CF-Connecting-IP': ip }) },
  });
}

async function send(request: Request, deps: EndpointDeps) {
  const response = assertEveryResponse(await handleRequest(request, deps));
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED);
  return response;
}

/** A 200 failure answer: valid under all four response schemas (it is sent before the type is known). */
async function outcomeOf(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
  const body: unknown = await response.json();
  for (const schema of Object.values(RESPONSE_SCHEMAS))
    expect(schema.safeParse(body).success).toBe(true);
  return body;
}

async function statusOf(response: Response) {
  expect(response.status).toBe(200);
  const body: unknown = await response.json();
  expect(DesignerStatusResponseSchema.safeParse(body).success).toBe(true);
  return body;
}

/** Nothing that crossed to the Durable Object carries the raw token or the client IP. */
function expectNoTokenOrIp(ledger: FakeLedger) {
  const crossed = JSON.stringify(ledger.calls);
  expect(crossed).not.toContain(VISITOR);
  expect(crossed).not.toContain(VISITOR.replaceAll('-', ''));
  expect(crossed).not.toContain(IP);
  expect(crossed).not.toContain(TEST_SALT);
}

describe('POST /v1/design, the order of the checks', () => {
  it('answers ok through the throttle, the visitor windows and the ledger, in that order', async () => {
    const { deps, ledger, throttle } = createTestDeps();
    for (const [type, body] of Object.entries(minimalRequests())) {
      const response = await send(design(JSON.stringify(body)), deps);
      const json: unknown = await response.json();
      expect(RESPONSE_SCHEMAS[type as keyof typeof RESPONSE_SCHEMAS].safeParse(json).success).toBe(
        true,
      );
      expect(json).toMatchObject({ outcome: 'ok', promptVersion: 'canned@0' });
    }
    expect(throttle.keys).toEqual(Array(4).fill(`design:${IP}`));
    // One visit, one reservation and one settle per request, the canned call settled to zero.
    expect(ledger.calls.map(({ instance, method }) => `${instance}.${method}`)).toEqual(
      Array(4)
        .fill(['visitors.recordVisit', 'ledger:2026-12.reserve', 'ledger:2026-12.settle'])
        .flat(),
    );
    expect(ledger.storage('ledger:2026-12').get('day:2026-12-24')).toEqual({
      spentMicroUsd: 0,
      open: {},
    });
    expectNoTokenOrIp(ledger);
  });

  it('row 1: refuses a throttled address with rate_limited and the binding period, before anything else', async () => {
    const { deps, ledger, throttle } = createTestDeps({ throttleLimit: 2 });
    await send(design(names()), deps);
    await send(design(names()), deps);
    // Even a body that would fail every later check: the throttle answers first.
    const response = await send(design('{', { 'Content-Type': 'text/plain' }), deps);
    expect(await outcomeOf(response)).toEqual({
      outcome: 'rate_limited',
      retryAfterSeconds: IP_THROTTLE_RETRY_SECONDS,
    });
    expect(throttle.keys).toHaveLength(3);
    expect(ledger.calls.filter((c) => c.method === 'recordVisit')).toHaveLength(2);
  });

  it('row 1: keys a request without CF-Connecting-IP to one shared key', async () => {
    const { deps, throttle } = createTestDeps();
    await send(postDesign(names()), deps);
    expect(throttle.keys).toEqual(['design:no-ip']);
  });

  it.each([
    ['absent', null],
    ['throwing', createFailingThrottle()],
  ])('row 1: answers unavailable when the throttle binding is %s', async (_label, ipThrottle) => {
    const { deps, ledger } = createTestDeps();
    const response = await send(design(names()), { ...deps, ipThrottle });
    expect(await outcomeOf(response)).toEqual({ outcome: 'unavailable' });
    expect(ledger.calls).toEqual([]);
  });

  it.each([
    ['row 2: 415', design(names(), { 'Content-Type': 'text/plain' }), 415],
    ['row 2: 413', design('x'.repeat(MAX_REQUEST_BODY_BYTES + 1)), 413],
    ['row 2: 400, not JSON', design('{'), 400],
    ['row 3: 400, an array', design(JSON.stringify([minimalRequests().names])), 400],
    [
      'row 5: 400, a bad shape with a good token',
      design(JSON.stringify({ ...minimalRequests().names, organism: 7 })),
      400,
    ],
  ])(
    '%s consumes no visitor quota and reaches no Durable Object',
    async (_label, request, code) => {
      const { deps, ledger, throttle } = createTestDeps();
      const response = await send(request, deps);
      expect(response.status).toBe(code);
      expect(throttle.keys).toHaveLength(1);
      expect(ledger.calls).toEqual([]);
    },
  );

  it.each([
    ['missing', { ...minimalRequests().names, visitor: undefined }],
    ['malformed', { ...minimalRequests().names, visitor: 'nope' }],
    [
      'not a v4 UUID',
      { ...minimalRequests().names, visitor: '4f9d8c3e-2b1a-1c5d-8e7f-6a5b4c3d2e1f' },
    ],
    ['a number', { ...minimalRequests().names, visitor: 7 }],
    // Row 4 comes before row 5: a bad token in an otherwise malformed body is still rate_limited.
    ['bad, in a body that fails the shape check', { type: 'names', visitor: 'nope' }],
  ])(
    'row 4: answers a %s token rate_limited with no retryAfterSeconds, before any model call',
    async (_label, body) => {
      const { deps, ledger } = createTestDeps();
      const response = await send(design(JSON.stringify(body)), deps);
      expect(await outcomeOf(response)).toEqual({ outcome: 'rate_limited' });
      expect(ledger.calls).toEqual([]);
    },
  );

  it('row 6: answers unavailable when a setting, the salt or the binding is missing', async () => {
    const { deps, ledger } = createTestDeps();
    for (const missing of [{ limits: null }, { visitors: null }, { designer: null }] as const) {
      const response = await send(design(names()), { ...deps, ...missing });
      expect(await outcomeOf(response)).toEqual({ outcome: 'unavailable' });
    }
    expect(ledger.calls).toEqual([]);
  });

  it('rows 4 and 5 come before row 6: an unconfigured Worker still answers a bad token and a bad shape as such', async () => {
    const { deps } = createTestDeps();
    const unconfigured = { ...deps, limits: null, visitors: null, budget: null, designer: null };
    const badToken = await send(
      design(JSON.stringify({ ...minimalRequests().names, visitor: 'nope' })),
      unconfigured,
    );
    expect(await outcomeOf(badToken)).toEqual({ outcome: 'rate_limited' });
    const { visitor } = minimalRequests().names;
    const badShape = await send(design(JSON.stringify({ type: 'names', visitor })), unconfigured);
    expect(badShape.status).toBe(400);
    expect(await badShape.json()).toEqual({ error: 'bad_request' });
  });

  it('row 7: refuses the 11th request in 10 minutes as rate_limited, before the ledger', async () => {
    let now = TEST_NOW;
    const { deps, ledger } = createTestDeps({ now: () => now });
    for (let i = 0; i < 10; i++) {
      expect(await (await send(design(names()), deps)).json()).toMatchObject({ outcome: 'ok' });
      now += 1000;
    }
    const refused = await send(design(names()), deps);
    expect(await outcomeOf(refused)).toEqual({ outcome: 'rate_limited', retryAfterSeconds: 590 });
    expect(ledger.calls.filter((c) => c.method === 'reserve')).toHaveLength(10);
    expectNoTokenOrIp(ledger);
  });

  it('row 7: answers unavailable when the visitor windows throw', async () => {
    const { deps } = createTestDeps();
    const visitors = createVisitorWindows(
      createFailingLedger(),
      TEST_SALT,
      TEST_LIMITS,
      () => TEST_NOW,
    );
    expect(await outcomeOf(await send(design(names()), { ...deps, visitors }))).toEqual({
      outcome: 'unavailable',
    });
  });

  it('row 8: refuses a call past the daily cap as budget_exhausted, after counting the visit', async () => {
    // 61,440 micro-USD per canned reservation: eight fit under 0.50 USD at once, a ninth does not.
    const { deps, ledger } = createTestDeps({ limits: { ...TEST_LIMITS, visitorLimit10Min: 100 } });
    ledger.storage('ledger:2026-12').put('day:2026-12-24', { spentMicroUsd: 8 * 61_440, open: {} });
    const response = await send(design(names()), deps);
    expect(await outcomeOf(response)).toEqual({
      outcome: 'budget_exhausted',
      retryAfterSeconds: 12 * 3600,
    });
    expect(ledger.calls.map((c) => c.method)).toEqual(['recordVisit', 'reserve']);
  });

  it('row 8: answers unavailable when the ledger throws, and calls no designer', async () => {
    const { deps } = createTestDeps();
    let called = false;
    const canned = createCannedDesigner();
    const watched = {
      ...canned,
      suggestNames: (...args: Parameters<typeof canned.suggestNames>) => (
        (called = true),
        canned.suggestNames(...args)
      ),
    };
    const gate = createLedgerGate(createFailingLedger(), TEST_LIMITS, () => TEST_NOW);
    const designer = gateDesigner(watched, gate, CANNED_CALL_SPEC);
    expect(await outcomeOf(await send(design(names()), { ...deps, designer }))).toEqual({
      outcome: 'unavailable',
    });
    expect(called).toBe(false);
  });
});

describe('GET /v1/status', () => {
  it('reports available, without a visitor token, recording nothing', async () => {
    const { deps, ledger, throttle } = createTestDeps();
    expect(await statusOf(await send(status(), deps))).toEqual({ status: 'available' });
    expect(throttle.keys).toEqual([`status:${IP}`]);
    expect(ledger.calls.map((c) => `${c.instance}.${c.method}`)).toEqual(['ledger:2026-12.peek']);
    expect(ledger.storage('ledger:2026-12').entries()).toEqual([]);
    expectNoTokenOrIp(ledger);
  });

  it('reports budget_exhausted once the smallest call no longer fits, with the wait', async () => {
    const { deps, ledger } = createTestDeps();
    // The probe is the canned spec, the only call this Worker makes: 61,440 micro-USD. Below it,
    // every design request would be refused, so status must not say `available`.
    ledger
      .storage('ledger:2026-12')
      .put('day:2026-12-24', { spentMicroUsd: 500_000 - 61_440, open: {} });
    expect(await statusOf(await send(status(), deps))).toEqual({ status: 'available' });
    // With exactly that room a design request is granted (the canned call settles to zero).
    expect(await (await send(design(names()), deps)).json()).toMatchObject({ outcome: 'ok' });
    ledger
      .storage('ledger:2026-12')
      .put('day:2026-12-24', { spentMicroUsd: 500_000 - 61_439, open: {} });
    expect(await statusOf(await send(status(), deps))).toEqual({
      status: 'budget_exhausted',
      retryAfterSeconds: 12 * 3600,
    });
    // At the same room a design request is refused too: status and design agree at the boundary.
    expect(await outcomeOf(await send(design(names()), deps))).toEqual({
      outcome: 'budget_exhausted',
      retryAfterSeconds: 12 * 3600,
    });
  });

  it("gives the month's wait when the monthly cap refuses", async () => {
    const { deps, ledger } = createTestDeps({ now: () => at('2026-12-31T23:00:00Z') });
    ledger.storage('ledger:2026-12').put('day:2026-12-01', { spentMicroUsd: 5_000_000, open: {} });
    expect(await statusOf(await send(status(), deps))).toEqual({
      status: 'budget_exhausted',
      retryAfterSeconds: 3600,
    });
  });

  it('keys the throttle apart from design, and answers a throttled status unavailable', async () => {
    const { deps, throttle } = createTestDeps({ throttleLimit: 1 });
    await send(design(names()), deps);
    expect(await statusOf(await send(status(), deps))).toEqual({ status: 'available' });
    expect(await statusOf(await send(status(), deps))).toEqual({ status: 'unavailable' });
    expect(await statusOf(await send(status({ ip: null }), deps))).toEqual({ status: 'available' });
    expect(throttle.keys).toEqual([`design:${IP}`, `status:${IP}`, `status:${IP}`, 'status:no-ip']);
  });

  it.each([
    ['the throttle is absent', { ipThrottle: null }],
    ['the throttle throws', { ipThrottle: createFailingThrottle() }],
    ['a setting is missing', { limits: null }],
    ['the salt is missing', { visitors: null }],
    ['the gated designer is missing', { designer: null }],
    ['the ledger is missing', { budget: null }],
    [
      'the ledger throws',
      { budget: createLedgerGate(createFailingLedger(), TEST_LIMITS, () => TEST_NOW) },
    ],
  ])('reports unavailable when %s', async (_label, override) => {
    const { deps } = createTestDeps();
    expect(await statusOf(await send(status(), { ...deps, ...override }))).toEqual({
      status: 'unavailable',
    });
  });

  it('answers another method with 405 and Allow: GET, OPTIONS', async () => {
    const { deps, throttle } = createTestDeps();
    const response = await send(status({ method: 'POST' }), deps);
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET, OPTIONS');
    expect(await response.json()).toEqual({ error: 'method_not_allowed' });
    expect(throttle.keys).toEqual([]);
  });

  it('answers a preflight before any limit, costing no quota', async () => {
    const { deps, throttle } = createTestDeps();
    const preflight = new Request(`${URL_BASE}/v1/status`, {
      method: 'OPTIONS',
      headers: { Origin: ALLOWED, 'Access-Control-Request-Method': 'GET' },
    });
    expect((await send(preflight, deps)).status).toBe(204);
    expect(throttle.keys).toEqual([]);
  });
});

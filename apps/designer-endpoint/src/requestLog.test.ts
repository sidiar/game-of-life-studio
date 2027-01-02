import type { ActivePrompts } from './prompts/promptVersion';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFailingLedger, createFakeLedger, createTestDeps } from '../test/fakePorts';
import {
  ALLOWED,
  assertEveryResponse,
  minimalRequests,
  postDesign,
  URL_BASE,
  VISITOR,
} from '../test/requests';
import {
  describeAnswer,
  explainAnswer,
  FIVE_NAMES,
  namesAnswer,
  providerError,
  type Step,
} from '../test/scriptedFetch';
import { handleRequest as handle, type EndpointDeps } from './handleRequest';
import { createRequestCounts } from './ledger/requestCounts';
import { writeRequestLog, type RequestRecord } from './requestLog';

// The CAP-7 record and the month's counts of `POST /v1/design`, through the whole pipeline.

const handleRequest = async (request: Request, deps: EndpointDeps) =>
  assertEveryResponse(await handle(request, deps));

const FIELDS = [
  'record',
  'type',
  'traitRepair',
  'promptVersion',
  'model',
  'modelCalls',
  'inputTokens',
  'outputTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
  'latencyMs',
  'outcome',
];
const CLAIMS = [{ fact: 'trend', value: 'stable' }];
const names = () => JSON.stringify(minimalRequests().names);
const badThen = (second: Step) => [namesAnswer(['x']), second];

const NOTHING_USED = {
  modelCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};
const NO_VERSION = { promptVersion: null, model: null, ...NOTHING_USED };
const DESCRIBE_VERSION = {
  promptVersion: 'describe@1',
  model: 'claude-sonnet-5-5',
  outcome: 'invalid_output',
};
const VERSION = { promptVersion: 'names@1', model: 'claude-sonnet-5-5' };

afterEach(() => {
  vi.restoreAllMocks();
});

it('writes the record as one JSON line', () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const record: RequestRecord = {
    record: 'design',
    type: 'names',
    traitRepair: false,
    promptVersion: 'names@1',
    model: 'claude-sonnet-5-5',
    ...NOTHING_USED,
    latencyMs: 5,
    outcome: 'ok',
  };
  writeRequestLog(record);
  expect(log.mock.calls).toEqual([[JSON.stringify(record)]]);
});

describe('one record per 200', () => {
  it('carries exactly the CAP-7 fields, the usage summed over the calls and the latency', async () => {
    let now = Date.parse('2026-12-24T12:00:00.000Z');
    const { deps, records } = createTestDeps({
      now: () => now,
      script: badThen(async () => {
        now += 1500;
        return namesAnswer()();
      }),
    });
    await handleRequest(postDesign(names()), deps);
    expect(records).toEqual([
      {
        record: 'design',
        type: 'names',
        traitRepair: false,
        ...VERSION,
        modelCalls: 2,
        inputTokens: 2000,
        outputTokens: 400,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        latencyMs: 1500,
        outcome: 'ok',
      },
    ]);
    expect(Object.keys(records[0] ?? {})).toEqual(FIELDS);
  });

  it.each([
    [
      'a refine, its schema repair included',
      minimalRequests().refine,
      {
        type: 'refine',
        traitRepair: false,
        ...DESCRIBE_VERSION,
        promptVersion: 'refine@1',
        modelCalls: 2,
      },
    ],
    [
      'a first describe, its schema repair included',
      minimalRequests().describe,
      { type: 'describe', traitRepair: false, ...DESCRIBE_VERSION, modelCalls: 2 },
    ],
    [
      'a trait repair, one model call whatever its answer',
      {
        ...minimalRequests().describe,
        traitRepair: {
          draft: {
            kind: 'organism',
            name: 'Blob',
            dominance: 50,
            agingEnabled: false,
            rules: minimalRequests().names.organism.rules,
            claims: CLAIMS,
          },
          claims: CLAIMS,
          measured: { trend: 'grows', oscillation: ['none'], maxAge: 4 },
        },
      },
      { type: 'describe', traitRepair: true, ...DESCRIBE_VERSION, modelCalls: 1 },
    ],
  ])('for %s', async (_label, body, expected) => {
    const { deps, records } = createTestDeps({ script: describeAnswer({ kind: 'organism' }) });
    const response = await handleRequest(postDesign(JSON.stringify(body)), deps);
    expect(response.status).toBe(200);
    expect(records).toMatchObject([expected]);
  });

  it('for explain, with its version', async () => {
    const { deps, records } = createTestDeps({ script: explainAnswer() });
    await handleRequest(postDesign(JSON.stringify(minimalRequests().explain)), deps);
    expect(records).toMatchObject([
      { ...VERSION, type: 'explain', promptVersion: 'explain@1', modelCalls: 1, outcome: 'ok' },
    ]);
  });

  it('names the version when the ledger refused the call', async () => {
    const { deps, ledger, records } = createTestDeps();
    ledger.storage('ledger:2026-12').put('day:2026-12-24', { spentMicroUsd: 499_999, open: {} });
    await handleRequest(postDesign(names()), deps);
    expect(records).toMatchObject([{ ...VERSION, ...NOTHING_USED, outcome: 'budget_exhausted' }]);
  });

  it('says timeout, with no call and nothing reserved, for a deadline too short to answer in', async () => {
    const { deps, ledger, records } = createTestDeps();
    const body = JSON.stringify({ ...minimalRequests().names, deadlineMs: 1000 });
    const response = await handleRequest(postDesign(body), deps);
    expect(response.status).toBe(200);
    expect(records).toMatchObject([{ ...VERSION, ...NOTHING_USED, outcome: 'timeout' }]);
    expect(ledger.calls.map((c) => c.method)).toEqual(['recordVisit', 'recordRequest']);
  });

  // Answered before the designer: a line, and nothing written to the Durable Object's counts.
  it.each<[string, Partial<EndpointDeps>, string, string | null, string]>([
    [
      'the IP throttle',
      { ipThrottle: { limit: async () => ({ success: false }) } },
      names(),
      null,
      'rate_limited',
    ],
    ['no throttle binding', { ipThrottle: null }, names(), null, 'unavailable'],
    [
      'a bad token',
      {},
      JSON.stringify({ ...minimalRequests().names, visitor: 'x' }),
      null,
      'rate_limited',
    ],
    ['no configuration', { designer: null }, names(), 'names', 'unavailable'],
    [
      'the visitor window',
      { visitors: { record: async () => ({ allowed: false, retryAfterSeconds: 9 }) } },
      names(),
      'names',
      'rate_limited',
    ],
  ])('for a request held by %s, uncounted', async (_label, override, body, type, outcome) => {
    const { deps, records, ledger } = createTestDeps();
    const response = await handleRequest(postDesign(body), { ...deps, ...override });
    expect(response.status).toBe(200);
    expect(records).toMatchObject([{ type, traitRepair: false, ...NO_VERSION, outcome }]);
    expect(Object.keys(records[0] ?? {})).toEqual(FIELDS);
    expect(ledger.calls).toEqual([]);
  });

  it.each([
    ['403', postDesign(names(), { origin: 'https://other.example' }), 403],
    ['404', new Request(`${URL_BASE}/v1/other`, { headers: { Origin: ALLOWED } }), 404],
    ['405', new Request(`${URL_BASE}/v1/design`, { headers: { Origin: ALLOWED } }), 405],
    ['415', postDesign(names(), { headers: { 'Content-Type': 'text/plain' } }), 415],
    ['413', postDesign(' '.repeat(98_305)), 413],
    ['400, the body', postDesign('{'), 400],
    ['400, the query string', new Request(`${URL_BASE}/v1/design?q=x`, postDesign(names())), 400],
  ])('and none for a %s', async (_label, request, status) => {
    const { deps, records, ledger } = createTestDeps();
    expect((await handleRequest(request, deps)).status).toBe(status);
    expect(records).toEqual([]);
    expect(ledger.calls).toEqual([]);
  });

  it('and none, and no count, for a 500 with no model call', async () => {
    const { deps, records, ledger } = createTestDeps();
    const lying = { outcome: 'ok', result: { names: ['one'] } };
    const designer = { ...deps.designer, suggestNames: async () => lying };
    const response = await handleRequest(postDesign(names()), {
      ...deps,
      designer: designer as unknown as EndpointDeps['designer'],
    });
    expect(response.status).toBe(500);
    expect(records).toEqual([]);
    expect(ledger.calls.map((c) => c.method)).toEqual(['recordVisit']);
  });

  // Our own bug after a paid call (owner decision on Story 8.4's review, 2026-12-27).
  describe('and one for a 500 after a model call, counted', () => {
    const breaks: [string, () => unknown][] = [
      ['an answer that does not parse', () => ({ outcome: 'ok', result: { names: ['one'] } })],
      [
        'a throw after the settled call',
        () => {
          throw new Error('a bug');
        },
      ],
    ];
    /** The real designer makes and settles its call; then the request breaks. */
    const broken = (then: () => unknown) => {
      const test = createTestDeps();
      const { designer } = test.deps;
      if (designer === null) throw new Error('the test needs a designer');
      const suggestNames: typeof designer.suggestNames = async (input, signal) => {
        await designer.suggestNames(input, signal);
        return then() as never;
      };
      return { ...test, deps: { ...test.deps, designer: { ...designer, suggestNames } } };
    };
    const expect500 = async (deps: EndpointDeps) => {
      const response = await handleRequest(postDesign(names()), deps);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'internal_error' });
    };

    it.each(breaks)('%s', async (_label, then) => {
      const { deps, records, ledger } = broken(then);
      await expect500(deps);
      expect(records).toMatchObject([
        { type: 'names', ...VERSION, modelCalls: 1, inputTokens: 1000, outcome: 'unavailable' },
      ]);
      expect(Object.keys(records[0] ?? {})).toEqual(FIELDS);
      expect(ledger.calls.filter((c) => c.method === 'recordRequest')).toHaveLength(1);
      expect(ledger.storage('ledger:2026-12').get('counts')).toMatchObject({
        requests: { 'names@1': { unavailable: 1 } },
        modelCalls: 1,
      });
    });

    it.each(breaks)('%s, when the count and the log fail too', async (_label, then) => {
      const { deps } = broken(then);
      const log = vi.fn(() => {
        throw new Error('no log');
      });
      await expect500({ ...deps, counts: createRequestCounts(createFailingLedger()), log });
      expect(log).toHaveBeenCalledTimes(1);
    });
  });

  it('refuses a query string before the throttle', async () => {
    const { deps, throttle } = createTestDeps();
    await handleRequest(new Request(`${URL_BASE}/v1/design?q=x`, postDesign(names())), deps);
    expect(throttle.keys).toEqual([]);
  });
});

describe('the counts', () => {
  it('adds each request that reached the designer to the month it started in', async () => {
    const ledger = createFakeLedger();
    const start = Date.parse('2026-12-31T23:59:59.000Z');
    let now = start;
    const send = (body: string, script?: Step | Step[], prompts?: ActivePrompts) => {
      now = start;
      return handleRequest(
        postDesign(body),
        createTestDeps({ ledger, now: () => now, script, prompts }).deps,
      );
    };
    await send(names(), async () => {
      now += 5000;
      return namesAnswer()();
    });
    await send(names(), badThen(namesAnswer()));
    await send(names(), providerError(529));
    await send(JSON.stringify(minimalRequests().explain), explainAnswer());
    await send(JSON.stringify(minimalRequests().refine), describeAnswer());
    // A type with no version is counted under `none`.
    await send(JSON.stringify(minimalRequests().refine), undefined, {});
    expect(ledger.storage('ledger:2026-12').get('counts')).toEqual({
      requests: {
        'names@1': { ok: 2, unavailable: 1 },
        'explain@1': { ok: 1 },
        'refine@1': { ok: 1 },
        none: { unavailable: 1 },
      },
      modelCalls: 6,
      tokens: { input: 5000, output: 1000, cacheRead: 0, cacheWrite: 0 },
    });
    expect(ledger.storage('ledger:2027-01').entries()).toEqual([]);
  });

  it('that fail do not fail the answer or its record', async () => {
    const { deps, records } = createTestDeps();
    const response = await handleRequest(postDesign(names()), {
      ...deps,
      counts: createRequestCounts(createFailingLedger()),
    });
    expect(await response.json()).toMatchObject({ outcome: 'ok' });
    expect(records).toHaveLength(1);
  });

  // Counted as `ok` already: a 500 here would leave the month saying one thing and the client another.
  it('stand, and so does the answer, when the log fails', async () => {
    const { deps, ledger } = createTestDeps();
    const log = vi.fn(() => {
      throw new Error('no log');
    });
    const response = await handleRequest(postDesign(names()), { ...deps, log });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ outcome: 'ok' });
    expect(log).toHaveBeenCalledTimes(1);
    expect(ledger.storage('ledger:2026-12').get('counts')).toMatchObject({
      requests: { 'names@1': { ok: 1 } },
    });
  });
});

it('puts no request value in the line, nor in the counts', async () => {
  // Marked, so that a value cannot be a substring of the line by chance (`a`, `1`).
  const text = fc.string({ minLength: 1 }).map((value) => `\u00a7${value}`);
  await fc.assert(
    fc.asyncProperty(
      text,
      text,
      text,
      text,
      text,
      async (name, description, summary, library, ip) => {
        const request = minimalRequests().names;
        const [rule] = request.organism.rules;
        const body = {
          ...request,
          organism: { name, description, rules: [{ ...rule, summary }] },
          libraryNames: [library],
          exclude: [library],
        };
        // A header carries ASCII only; the value is still one of the request's own.
        const address = `ip-${encodeURIComponent(ip.replace(/[\ud800-\udfff]/g, ''))}`;
        const { deps, records, ledger } = createTestDeps();
        const response = await handleRequest(
          postDesign(JSON.stringify(body), { headers: { 'CF-Connecting-IP': address } }),
          deps,
        );
        expect(response.status).toBe(200);
        // Every call to the ledger object, not the counts alone: the visit and the reservation too.
        const kept = JSON.stringify([records, ledger.calls]);
        expect(ledger.calls.map((c) => c.method)).toContain('recordRequest');
        expect(records).toHaveLength(1);
        for (const value of [
          name,
          description,
          summary,
          library,
          address,
          VISITOR,
          ...FIVE_NAMES,
        ]) {
          expect(kept).not.toContain(JSON.stringify(value).slice(1, -1));
        }
      },
    ),
  );
});

it('puts no visitor value in the line, whatever was sent as one', async () => {
  // Any JSON value: one that is not a token is refused `rate_limited`, which is a logged 200 too.
  const visitor = fc.oneof(
    fc.string({ minLength: 1 }).map((value) => `\u00a7${value}`),
    fc.constant(VISITOR),
  );
  await fc.assert(
    fc.asyncProperty(visitor, async (value) => {
      const { deps, records, ledger } = createTestDeps();
      const body = JSON.stringify({ ...minimalRequests().names, visitor: value });
      const response = await handleRequest(postDesign(body), deps);
      expect(response.status).toBe(200);
      expect(records).toHaveLength(1);
      expect(records[0]?.outcome).toBe(value === VISITOR ? 'ok' : 'rate_limited');
      expect(JSON.stringify([records, ledger.calls])).not.toContain(
        JSON.stringify(value).slice(1, -1),
      );
    }),
  );
});

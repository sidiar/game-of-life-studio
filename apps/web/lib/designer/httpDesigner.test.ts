import {
  DesignerRequestSchema,
  MAX_DEADLINE_MS,
  MAX_EXCLUDED_NAMES,
  MAX_LIBRARY_NAMES,
  MAX_RULES_PER_ORGANISM,
  type DescribeInput,
  type DesignerAbortSignal,
  type ExplainInput,
  type NamesInput,
  type OrganismDesigner,
  type RefineInput,
} from '@gol/designer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createHttpDesigner,
  MIN_SEND_DEADLINE_MS,
  STATUS_TIMEOUT_MS,
  type DesignerDiagnostic,
} from './httpDesigner';

const ENDPOINT = 'https://designer.example';
const VISITOR = '3f2b8c1e-9d4a-4b6f-8a7c-1e2d3c4b5a69';

const rule = {
  conditions: [{ property: 'neighborCount' as const, operator: 'eq' as const, pattern: 3 }],
  action: 'born' as const,
  summary: 'Born on three',
};
const draft = {
  name: 'Coral',
  dominance: 5,
  agingEnabled: true,
  colorToken: 'coral-red',
  rules: [{ ...rule, id: 'rule-0' }],
};
const NAMES_INPUT: NamesInput = {
  deadlineMs: MAX_DEADLINE_MS,
  organism: { name: '', description: 'Grows in rings', rules: [rule] },
  libraryNames: ["Conway's Classic"],
  exclude: [],
};
const DESCRIBE_INPUT: DescribeInput = {
  deadlineMs: MAX_DEADLINE_MS,
  prompt: 'A coral that grows in rings',
  palette: ['coral-red'],
};
const REFINE_INPUT: RefineInput = {
  deadlineMs: MAX_DEADLINE_MS,
  draft,
  history: ['A coral that grows in rings'],
  instruction: 'Make it slower',
  palette: [],
};
const EXPLAIN_INPUT: ExplainInput = {
  deadlineMs: MAX_DEADLINE_MS,
  organism: { name: 'Coral', rules: draft.rules },
  facts: {
    solo: {
      extinction: ['none'],
      trend: 'stable',
      oscillation: ['none'],
      maxAge: { atLeast: 7 },
      ruleFired: { 'rule-0': 3 },
    },
    neverFired: [],
    needsRival: [],
    needsTarget: [],
  },
  warnings: [],
};

const DESCRIBE_RESULT = {
  kind: 'organism',
  name: 'Coral Bloom',
  dominance: 5,
  agingEnabled: false,
  rules: [rule],
  claims: [],
};
const NAMES_RESULT = { names: ['Reef', 'Bloom', 'Polyp', 'Fan', 'Atoll'] };
const EXPLAIN_RESULT = {
  sentences: [{ text: 'It grows.', tag: { kind: 'rule', ruleId: 'rule-0' } }],
};

/** One row per request method: how to call it, the wire's `type`, and a result it accepts. */
const REQUESTS = [
  {
    method: 'describe',
    type: 'describe',
    input: DESCRIBE_INPUT,
    result: DESCRIBE_RESULT,
    call: (d: OrganismDesigner, s: DesignerAbortSignal) => d.describe(DESCRIBE_INPUT, s),
  },
  {
    method: 'refine',
    type: 'refine',
    input: REFINE_INPUT,
    result: DESCRIBE_RESULT,
    call: (d: OrganismDesigner, s: DesignerAbortSignal) => d.refine(REFINE_INPUT, s),
  },
  {
    method: 'suggestNames',
    type: 'names',
    input: NAMES_INPUT,
    result: NAMES_RESULT,
    call: (d: OrganismDesigner, s: DesignerAbortSignal) => d.suggestNames(NAMES_INPUT, s),
  },
  {
    method: 'explain',
    type: 'explain',
    input: EXPLAIN_INPUT,
    result: EXPLAIN_RESULT,
    call: (d: OrganismDesigner, s: DesignerAbortSignal) => d.explain(EXPLAIN_INPUT, s),
  },
] as const;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A `fetch` that never answers and, like the real one, rejects when it is cancelled. */
const hangingFetch: typeof fetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')));
  });

function setup(answer: typeof fetch = async () => json({ outcome: 'ok', result: NAMES_RESULT })) {
  const fetchSpy = vi.fn<typeof fetch>(answer);
  const visitorToken = vi.fn(async () => VISITOR);
  const diagnostics: DesignerDiagnostic[] = [];
  const designer = createHttpDesigner({
    endpoint: ENDPOINT,
    visitorToken,
    fetch: fetchSpy,
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
  });
  const controller = new AbortController();
  return { designer, fetchSpy, visitorToken, diagnostics, controller, signal: controller.signal };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('what is sent (RFC-009 Decision 4)', () => {
  it.each(REQUESTS)('$method posts its input with type "$type" and the visitor', async (row) => {
    const { designer, fetchSpy, diagnostics, signal } = setup(async () =>
      json({ outcome: 'ok', promptVersion: 'v@1', result: row.result }),
    );

    expect(await row.call(designer, signal)).toEqual({
      outcome: 'ok',
      promptVersion: 'v@1',
      result: row.result,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://designer.example/v1/design');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error' });
    // The Worker's CORS policy allows this header and no other.
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init?.body as string)).toEqual({
      type: row.type,
      visitor: VISITOR,
      ...row.input,
    });
    expect(diagnostics).toEqual([]);
  });

  it('sends the contract’s fields only, whatever else the caller’s object holds', async () => {
    const { designer, fetchSpy, signal } = setup();
    const wider = {
      ...NAMES_INPUT,
      organism: { ...NAMES_INPUT.organism, id: 'private-id' },
      note: 'private-note',
    };
    await designer.suggestNames(wider, signal);
    expect(fetchSpy.mock.calls[0][1]?.body).not.toContain('private');
  });

  it('uses the global fetch when none is injected', async () => {
    const global = vi.fn(async () => json({ status: 'available' }));
    vi.stubGlobal('fetch', global);
    const designer = createHttpDesigner({ endpoint: ENDPOINT, visitorToken: async () => VISITOR });
    expect(await designer.status(new AbortController().signal)).toEqual({ status: 'available' });
    expect(global).toHaveBeenCalledTimes(1);
  });
});

describe('a failure outcome of the endpoint’s is returned as it is', () => {
  it.each([
    { outcome: 'budget_exhausted', retryAfterSeconds: 3600 },
    { outcome: 'rate_limited', retryAfterSeconds: 60 },
    { outcome: 'off_topic', promptVersion: 'names@1' },
  ])('$outcome', async (body) => {
    const { designer, diagnostics, signal } = setup(async () => json(body));
    expect(await designer.suggestNames(NAMES_INPUT, signal)).toEqual(body);
    expect(diagnostics).toEqual([]);
  });
});

describe('failures resolve, each with its own cause (AC3)', () => {
  it.each(REQUESTS)('$method: every kind of failed exchange', async (row) => {
    const failures: [string, typeof fetch][] = [
      ['network', () => Promise.reject(new TypeError('Failed to fetch'))],
      [
        'network',
        () => {
          throw new TypeError('synchronous');
        },
      ],
      ['http_status', async () => json({ error: 'bad_request' }, 400)],
      ['http_status', async () => json({ outcome: 'ok', result: row.result }, 201)],
      ['bad_response', async () => new Response('<html>', { status: 200 })],
      ['bad_response', async () => json({ outcome: 'ok' })],
      ['bad_response', async () => json({ outcome: 'ok_mismatch', result: row.result })],
      ['bad_response', async () => json(null)],
    ];
    for (const [cause, answer] of failures) {
      const { designer, diagnostics, signal } = setup(answer);
      expect(await row.call(designer, signal)).toEqual({ outcome: 'unavailable' });
      expect(diagnostics).toEqual([expect.objectContaining({ method: row.method, cause })]);
    }
  });

  it('resolves timeout once the deadline passes, and cancels the request', async () => {
    const { designer, fetchSpy, diagnostics, signal } = setup(hangingFetch);
    const answer = designer.suggestNames({ ...NAMES_INPUT, deadlineMs: 9_000 }, signal);
    let settled = false;
    void answer.then(() => (settled = true));

    await vi.advanceTimersByTimeAsync(8_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(await answer).toEqual({ outcome: 'timeout' });
    expect(diagnostics).toEqual([{ method: 'suggestNames', cause: 'deadline' }]);
    expect(fetchSpy.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it('resolves timeout when the headers came in time and the body did not', async () => {
    const response = json({});
    vi.spyOn(response, 'json').mockReturnValue(new Promise(() => {}));
    const { designer, signal } = setup(async () => response);
    const answer = designer.suggestNames(NAMES_INPUT, signal);
    await vi.advanceTimersByTimeAsync(MAX_DEADLINE_MS);
    expect(await answer).toEqual({ outcome: 'timeout' });
  });

  it('resolves unavailable when the caller aborts, and cancels the request', async () => {
    const { designer, fetchSpy, diagnostics, controller, signal } = setup(hangingFetch);
    const answer = designer.suggestNames(NAMES_INPUT, signal);
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    expect(await answer).toEqual({ outcome: 'unavailable' });
    expect(diagnostics).toEqual([{ method: 'suggestNames', cause: 'aborted' }]);
    expect(fetchSpy.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it('sends nothing and reads no token when the signal is already aborted', async () => {
    const { designer, fetchSpy, visitorToken, diagnostics, controller, signal } = setup();
    controller.abort();
    expect(await designer.suggestNames(NAMES_INPUT, signal)).toEqual({ outcome: 'unavailable' });
    expect(await designer.status(signal)).toEqual({ status: 'unavailable' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(visitorToken).not.toHaveBeenCalled();
    expect(diagnostics.map((d) => d.cause)).toEqual(['aborted', 'aborted']);
  });

  it('sends nothing when the caller aborts while the token is read', async () => {
    const { designer, fetchSpy, visitorToken, controller, signal } = setup();
    visitorToken.mockImplementation(async () => {
      controller.abort();
      return VISITOR;
    });
    expect(await designer.suggestNames(NAMES_INPUT, signal)).toEqual({ outcome: 'unavailable' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['an answer', async () => json({ outcome: 'ok', result: NAMES_RESULT })],
    ['a network failure', () => Promise.reject(new TypeError('x'))],
    ['an error status', async () => json({}, 500)],
  ] as [string, typeof fetch][])('leaves no timer and no listener after %s', async (_l, answer) => {
    const { designer, signal } = setup(answer);
    const add = vi.spyOn(signal, 'addEventListener');
    const remove = vi.spyOn(signal, 'removeEventListener');
    await designer.suggestNames(NAMES_INPUT, signal);
    expect(vi.getTimerCount()).toBe(0);
    expect(add).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith('abort', add.mock.calls[0][1]);
  });

  it('cancels an answer whose body it does not read', async () => {
    const { designer, fetchSpy, signal } = setup(async () => json({ error: 'bad_request' }, 500));
    await designer.suggestNames(NAMES_INPUT, signal);
    expect(fetchSpy.mock.calls[0][1]?.signal?.aborted).toBe(true);
    // The caller's own signal is not the one cancelled.
    expect(signal.aborted).toBe(false);
  });
});

describe('a request that is a certain timeout is not sent', () => {
  it('has the floor of each request type', () => {
    expect(MIN_SEND_DEADLINE_MS).toEqual({
      describe: 4_000,
      refine: 4_000,
      names: 4_000,
      explain: 6_000,
    });
  });

  const suggestNames = (designer: OrganismDesigner, deadlineMs: number, signal: AbortSignal) =>
    designer.suggestNames({ ...NAMES_INPUT, deadlineMs }, signal);
  const explain = (designer: OrganismDesigner, deadlineMs: number, signal: AbortSignal) =>
    designer.explain({ ...EXPLAIN_INPUT, deadlineMs }, signal);

  it.each([
    ['suggestNames', MIN_SEND_DEADLINE_MS.names - 1, suggestNames],
    ['suggestNames', 0, suggestNames],
    ['suggestNames', -5, suggestNames],
    ['explain', MIN_SEND_DEADLINE_MS.explain - 1, explain],
    // Enough for a names request, and a certain refusal for this one.
    ['explain', MIN_SEND_DEADLINE_MS.names, explain],
  ] as const)('%s with %d ms left', async (method, deadlineMs, call) => {
    const { designer, fetchSpy, visitorToken, diagnostics, signal } = setup();
    expect(await call(designer, deadlineMs, signal)).toEqual({ outcome: 'timeout' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(visitorToken).not.toHaveBeenCalled();
    expect(diagnostics).toEqual([{ method, cause: 'deadline_too_short' }]);
  });

  it.each([
    ['suggestNames', MIN_SEND_DEADLINE_MS.names, suggestNames],
    ['explain', MIN_SEND_DEADLINE_MS.explain, explain],
  ] as const)('%s with exactly its minimum, %d ms, is sent', async (_method, deadlineMs, call) => {
    const { designer, fetchSpy, signal } = setup();
    await call(designer, deadlineMs, signal);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe('the client-side refusal (AC6, owner decision 2026-12-24)', () => {
  const withName = (name: string): NamesInput => ({
    ...NAMES_INPUT,
    organism: { ...NAMES_INPUT.organism, name },
  });

  it.each([
    ['a control character', withName('secret\u0000text')],
    ['a name over its length', withName('secret'.repeat(20))],
    ['a deadline over the maximum', { ...NAMES_INPUT, deadlineMs: MAX_DEADLINE_MS + 1 }],
    ['a deadline that is not a number', { ...NAMES_INPUT, deadlineMs: Number.NaN }],
  ])('refuses %s: unavailable, its own cause, no request', async (_label, input) => {
    const { designer, fetchSpy, visitorToken, diagnostics, signal } = setup();
    expect(await designer.suggestNames(input, signal)).toEqual({ outcome: 'unavailable' });
    expect(fetchSpy).not.toHaveBeenCalled();
    // A refused request needs no token, so none is read, minted or stored (AC7).
    expect(visitorToken).not.toHaveBeenCalled();
    expect(diagnostics).toEqual([
      expect.objectContaining({ method: 'suggestNames', cause: 'refused_request' }),
    ]);
  });

  it('reports each issue’s path and code, and no message, value or token (Decision L.4)', async () => {
    const { designer, diagnostics, signal } = setup();
    await designer.suggestNames(withName('secret'.repeat(20)), signal);
    expect(diagnostics[0].issues).toEqual([{ path: ['organism', 'name'], code: 'too_big' }]);
    expect(JSON.stringify(diagnostics)).not.toContain('secret');
    expect(JSON.stringify(diagnostics)).not.toContain(VISITOR);
  });

  it('refuses a body over the byte cap although every field is within its own bound', async () => {
    const wide = '漢'.repeat(50);
    const input: NamesInput = {
      ...NAMES_INPUT,
      organism: {
        name: wide,
        rules: Array.from({ length: MAX_RULES_PER_ORGANISM }, () => ({
          ...rule,
          summary: '漢'.repeat(100),
        })),
      },
      libraryNames: Array.from({ length: MAX_LIBRARY_NAMES }, () => wide),
      exclude: Array.from({ length: MAX_EXCLUDED_NAMES }, () => wide),
    };
    // The schema alone lets it through, so only the size check can refuse it.
    expect(
      DesignerRequestSchema.safeParse({ ...input, type: 'names', visitor: VISITOR }).success,
    ).toBe(true);
    const { designer, fetchSpy, visitorToken, diagnostics, signal } = setup();
    expect(await designer.suggestNames(input, signal)).toEqual({ outcome: 'unavailable' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(visitorToken).not.toHaveBeenCalled();
    expect(diagnostics[0].cause).toBe('refused_request');
  });

  it.each([
    ['cannot be read', () => Promise.reject(new Error('no token'))],
    ['is not a UUID v4', async () => 'nope'],
  ] as [string, () => Promise<string>][])('refuses when the token %s', async (_label, token) => {
    const { designer, fetchSpy, visitorToken, diagnostics, signal } = setup();
    visitorToken.mockImplementation(token);
    expect(await designer.suggestNames(NAMES_INPUT, signal)).toEqual({ outcome: 'unavailable' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(diagnostics[0].cause).toBe('refused_request');
    expect(JSON.stringify(diagnostics)).not.toContain('nope');
  });

  it('never sends the placeholder the request is checked with', async () => {
    const { designer, fetchSpy, signal } = setup();
    await designer.suggestNames(NAMES_INPUT, signal);
    expect(JSON.parse(fetchSpy.mock.calls[0][1]?.body as string).visitor).toBe(VISITOR);
  });
});

describe('a diagnostic writer that throws', () => {
  it('does not turn an outcome into a rejection', async () => {
    const designer = createHttpDesigner({
      endpoint: ENDPOINT,
      visitorToken: async () => VISITOR,
      fetch: async () => json({}, 503),
      onDiagnostic: () => {
        throw new Error('writer');
      },
    });
    const { signal } = new AbortController();
    await expect(designer.suggestNames(NAMES_INPUT, signal)).resolves.toEqual({
      outcome: 'unavailable',
    });
    await expect(designer.status(signal)).resolves.toEqual({ status: 'unavailable' });
  });
});

describe('status()', () => {
  it.each([
    { status: 'available' },
    { status: 'unavailable' },
    { status: 'budget_exhausted', retryAfterSeconds: 60 },
  ])('answers $status, from a bare GET with no visitor token', async (body) => {
    const { designer, fetchSpy, visitorToken, diagnostics, signal } = setup(async () => json(body));
    expect(await designer.status(signal)).toEqual(body);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://designer.example/v1/status');
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit' });
    expect(init?.headers).toBeUndefined();
    expect(init?.body).toBeUndefined();
    expect(visitorToken).not.toHaveBeenCalled();
    expect(diagnostics).toEqual([]);
  });

  it.each([
    ['network', () => Promise.reject(new TypeError('x'))],
    ['http_status', async () => json({ status: 'available' }, 503)],
    // An endpoint that answers is configured: only the unconfigured port says this.
    ['bad_response', async () => json({ status: 'not_configured' })],
    ['bad_response', async () => new Response('', { status: 200 })],
  ] as [string, typeof fetch][])('is unavailable on %s', async (cause, answer) => {
    const { designer, diagnostics, signal } = setup(answer);
    expect(await designer.status(signal)).toEqual({ status: 'unavailable' });
    expect(diagnostics).toEqual([expect.objectContaining({ method: 'status', cause })]);
  });

  it('gives up after its own timeout', async () => {
    const { designer, diagnostics, signal } = setup(hangingFetch);
    const answer = designer.status(signal);
    await vi.advanceTimersByTimeAsync(STATUS_TIMEOUT_MS);
    expect(await answer).toEqual({ status: 'unavailable' });
    expect(diagnostics).toEqual([{ method: 'status', cause: 'deadline' }]);
  });
});

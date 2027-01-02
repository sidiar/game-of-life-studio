import { MAX_REQUEST_BODY_BYTES } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import {
  accessControlHeaders,
  ALLOWED,
  assertEveryResponse,
  DISALLOWED,
  minimalRequests,
  postDesign,
  URL_BASE,
} from '../test/requests';
import { createTestDeps } from '../test/fakePorts';
import {
  DESCRIBED,
  describeAnswer,
  EXPLANATION,
  explainAnswer,
  FIVE_NAMES,
  type Step,
} from '../test/scriptedFetch';
import { parseOriginPolicy } from './cors';
import { NAMES_1 } from './prompts/names1';
import { RESPONSE_SCHEMAS, type EndpointDesigner } from './dispatch';
import { handleRequest, type EndpointDeps } from './handleRequest';

// Generous limits, and a provider that answers every call with five good names: these tests are about the pipeline around the limits, which
// `handleRequestLimits.test.ts` covers.
const GENEROUS = {
  limits: {
    monthlyCapMicroUsd: 1_000_000_000,
    dailyCapMicroUsd: 1_000_000_000,
    visitorLimit10Min: 100_000,
    visitorLimitDay: 100_000,
  },
};
const { deps } = createTestDeps(GENEROUS);

async function send(request: Request, with_: EndpointDeps = deps): Promise<Response> {
  return assertEveryResponse(await handleRequest(request, with_));
}

function request(path: string, init: RequestInit & { origin?: string | null } = {}): Request {
  const { origin = ALLOWED, headers, ...rest } = init;
  return new Request(`${URL_BASE}${path}`, {
    ...rest,
    headers: { ...(origin === null ? {} : { Origin: origin }), ...(headers as object) },
  });
}

const throwingDesigner: EndpointDesigner = {
  describe: () => Promise.reject(new Error('boom')),
  refine: () => Promise.reject(new Error('boom')),
  suggestNames: () => Promise.reject(new Error('boom')),
  explain: () => Promise.reject(new Error('boom')),
};

describe('POST /v1/design, understood', () => {
  it.each(Object.entries(minimalRequests()))(
    'answers %s with HTTP 200 and a body its response schema accepts',
    async (type, body) => {
      const scripts: Record<string, Step> = {
        describe: describeAnswer(),
        refine: describeAnswer(),
        explain: explainAnswer(),
      };
      const answers = { ...GENEROUS, ...(scripts[type] && { script: scripts[type] }) };
      const response = await send(postDesign(JSON.stringify(body)), createTestDeps(answers).deps);
      expect(response.status).toBe(200);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED);
      expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
      const json: unknown = await response.json();
      const schema = RESPONSE_SCHEMAS[type as keyof typeof RESPONSE_SCHEMAS];
      expect(schema.safeParse(json).success).toBe(true);
      const served: Record<string, unknown> = {
        names: { outcome: 'ok', result: { names: FIVE_NAMES }, promptVersion: 'names@1' },
        describe: { outcome: 'ok', result: DESCRIBED, promptVersion: 'describe@1' },
        explain: { outcome: 'ok', result: EXPLANATION, promptVersion: 'explain@1' },
        // A refined draft is never measured, so it carries no claims.
        refine: { outcome: 'ok', result: { ...DESCRIBED, claims: [] }, promptVersion: 'refine@1' },
      };
      expect(json).toEqual(served[type]);
    },
  );

  it('calls the provider for a served type only', async () => {
    const { names, refine } = minimalRequests();
    const { deps, provider } = createTestDeps({ ...GENEROUS, prompts: { names: NAMES_1 } });
    await send(postDesign(JSON.stringify(refine)), deps);
    expect(provider.requests).toHaveLength(0);
    await send(postDesign(JSON.stringify(names)), deps);
    expect(provider.requests).toHaveLength(1);
  });

  it('accepts a Content-Type with parameters', async () => {
    const body = JSON.stringify(minimalRequests().names);
    const response = await send(
      postDesign(body, { headers: { 'Content-Type': 'Application/JSON; charset=utf-8' } }),
    );
    expect(response.status).toBe(200);
  });

  it('passes the port an input without type and visitor, and the request signal', async () => {
    const seen: unknown[] = [];
    const recording: EndpointDesigner = {
      ...throwingDesigner,
      suggestNames: async (input, signal) => {
        seen.push(input, signal.aborted);
        return { outcome: 'unavailable' };
      },
    };
    const { type, visitor, ...input } = minimalRequests().names;
    await send(postDesign(JSON.stringify(minimalRequests().names)), {
      ...deps,
      designer: recording,
    });
    expect(seen).toEqual([input, false]);
    expect(type).toBe('names');
    expect(visitor).toBeDefined();
  });

  it('answers a request with no Origin, without any CORS header', async () => {
    const response = await send(
      postDesign(JSON.stringify(minimalRequests().names), { origin: null }),
    );
    expect(response.status).toBe(200);
    expect(accessControlHeaders(response)).toEqual([]);
  });
});

describe('CORS', () => {
  it('answers a preflight from an allowed origin with 204 and the four headers', async () => {
    const response = await send(
      request('/v1/design', {
        method: 'OPTIONS',
        headers: { 'Access-Control-Request-Method': 'POST' },
      }),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED);
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST, GET, OPTIONS');
    expect(response.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
    expect(response.headers.get('Access-Control-Max-Age')).toBe('86400');
    expect(await response.text()).toBe('');
  });

  it.each([
    [
      'a preflight',
      request('/v1/design', {
        method: 'OPTIONS',
        origin: DISALLOWED,
        headers: { 'Access-Control-Request-Method': 'POST' },
      }),
    ],
    ['a POST', postDesign(JSON.stringify(minimalRequests().names), { origin: DISALLOWED })],
    ['a request to another path', request('/v1/status', { origin: DISALLOWED })],
    ['the literal origin null', postDesign('{}', { origin: 'null' })],
  ])('refuses %s from a disallowed origin with 403 and no Access-Control header', async (_l, r) => {
    const response = await send(r);
    expect(response.status).toBe(403);
    expect(accessControlHeaders(response)).toEqual([]);
    expect(await response.json()).toEqual({ error: 'origin_not_allowed' });
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['malformed', 'game-of-life-studio.com'],
  ])('refuses every origin when ALLOWED_ORIGINS is %s', async (_l, raw) => {
    const response = await send(postDesign(JSON.stringify(minimalRequests().names)), {
      ...deps,
      allowedOrigins: parseOriginPolicy({ ALLOWED_ORIGINS: raw }),
    });
    expect(response.status).toBe(403);
  });

  // Any localhost port, development only (owner decision, Sidiar, 2026-12-24): the origin is in no
  // list, so these prove the whole pipeline (preflight, answers, errors) echoes it, not only a 200.
  describe('with the any-localhost-port switch on', () => {
    const development: EndpointDeps = {
      ...deps,
      allowedOrigins: parseOriginPolicy({ ALLOWED_ORIGINS: '', ALLOW_ANY_LOCALHOST_PORT: 'true' }),
    };
    const LOCAL = 'http://localhost:5173';

    it('answers a preflight from an unlisted localhost port with 204 and its origin', async () => {
      const response = await send(
        request('/v1/design', {
          method: 'OPTIONS',
          origin: LOCAL,
          headers: { 'Access-Control-Request-Method': 'POST' },
        }),
        development,
      );
      expect(response.status).toBe(204);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe(LOCAL);
      expect(response.headers.get('Access-Control-Max-Age')).toBe('86400');
    });

    it('carries the CORS header on an error answer to that origin', async () => {
      const response = await send(postDesign('{', { origin: LOCAL }), development);
      expect(response.status).toBe(400);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe(LOCAL);
    });

    it('still refuses a lookalike host and a preflight from one', async () => {
      for (const origin of ['http://localhost.evil.example', 'https://localhost:5173']) {
        const post = await send(
          postDesign(JSON.stringify(minimalRequests().names), { origin }),
          development,
        );
        expect(post.status).toBe(403);
        expect(accessControlHeaders(post)).toEqual([]);
        const preflight = await send(
          request('/v1/design', {
            method: 'OPTIONS',
            origin,
            headers: { 'Access-Control-Request-Method': 'POST' },
          }),
          development,
        );
        expect(preflight.status).toBe(403);
      }
    });
  });

  it('matches the origin exactly, never by suffix', async () => {
    const response = await send(
      postDesign(JSON.stringify(minimalRequests().names), { origin: `${ALLOWED}.evil.example` }),
    );
    expect(response.status).toBe(403);
  });
});

const overCap = 'x'.repeat(MAX_REQUEST_BODY_BYTES + 1);

// Every non-200 status of FD5, each for an allowed origin: every one must carry the CORS header,
// or the browser hides the status from the page and it sees a network error instead.
describe.each([
  ['404, another path', () => request('/v1/other'), 404, 'not_found'],
  ['404, the status path with a trailing slash', () => request('/v1/status/'), 404, 'not_found'],
  [
    '404, a path with a trailing slash',
    () => request('/v1/design/', { method: 'POST' }),
    404,
    'not_found',
  ],
  // The platform stores the full URL beside the request's log line (Decision L.4).
  [
    '400, a query string',
    () =>
      new Request(`${URL_BASE}/v1/design?q=x`, postDesign(JSON.stringify(minimalRequests().names))),
    400,
    'bad_request',
  ],
  ['405, GET', () => request('/v1/design'), 405, 'method_not_allowed'],
  [
    '405, an OPTIONS that is not a preflight',
    () => request('/v1/design', { method: 'OPTIONS' }),
    405,
    'method_not_allowed',
  ],
  [
    '415, text/plain',
    () => postDesign('{}', { headers: { 'Content-Type': 'text/plain' } }),
    415,
    'unsupported_media_type',
  ],
  [
    '415, no Content-Type',
    () => request('/v1/design', { method: 'POST', body: new Uint8Array([123, 125]) }),
    415,
    'unsupported_media_type',
  ],
  [
    '413, with Content-Length',
    () => postDesign(overCap, { headers: { 'Content-Length': String(overCap.length) } }),
    413,
    'payload_too_large',
  ],
  ['413, without Content-Length', () => postDesign(overCap), 413, 'payload_too_large'],
  ['400, unparseable JSON', () => postDesign('{"type":'), 400, 'bad_request'],
  ['400, a JSON value that is not an object', () => postDesign('[1]'), 400, 'bad_request'],
  ['400, JSON null', () => postDesign('null'), 400, 'bad_request'],
  [
    '400, a structurally malformed body (rules is not a list)',
    () =>
      postDesign(
        JSON.stringify({
          ...minimalRequests().names,
          organism: { name: 'Blob', rules: { length: 1 } },
        }),
      ),
    400,
    'bad_request',
  ],
  [
    '400, an unknown type',
    () => postDesign(JSON.stringify({ ...minimalRequests().names, type: 'status' })),
    400,
    'bad_request',
  ],
  [
    '400, bytes that are not UTF-8',
    () =>
      request('/v1/design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: new Uint8Array([0xff]),
      }),
    400,
    'bad_request',
  ],
] as const)('%s', (_label, build, status, error) => {
  it(`answers ${status} with a fixed body and the CORS header`, async () => {
    const built = build();
    expect(built.headers.get('Origin')).toBe(ALLOWED);
    const response = await send(built);
    expect(response.status).toBe(status);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED);
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(await response.json()).toEqual({ error });
  });
});

describe('the cap boundary', () => {
  it('accepts a body of exactly MAX_REQUEST_BODY_BYTES', async () => {
    const body = JSON.stringify(minimalRequests().names);
    const padded = body + ' '.repeat(MAX_REQUEST_BODY_BYTES - body.length);
    expect(new TextEncoder().encode(padded).byteLength).toBe(MAX_REQUEST_BODY_BYTES);
    const response = await send(postDesign(padded));
    expect(response.status).toBe(200);
  });
});

it('advertises the allowed methods on a 405', async () => {
  const response = await send(request('/v1/design'));
  expect(response.headers.get('Allow')).toBe('POST, OPTIONS');
});

describe('a failure inside the pipeline', () => {
  it('answers a thrown designer with 500 and the CORS header', async () => {
    const response = await send(postDesign(JSON.stringify(minimalRequests().explain)), {
      ...deps,
      designer: throwingDesigner,
    });
    expect(response.status).toBe(500);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED);
    expect(await response.json()).toEqual({ error: 'internal_error' });
  });

  it('answers an outgoing body that fails its schema with 500, never sending it', async () => {
    const lying: EndpointDesigner = {
      ...throwingDesigner,
      // A decline is never an `ok` result on the wire (Story 8.1).
      describe: async () =>
        ({ outcome: 'ok', result: { kind: 'decline', reason: 'unsafe' } }) as never,
    };
    const response = await send(postDesign(JSON.stringify(minimalRequests().describe)), {
      ...deps,
      designer: lying,
    });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'internal_error' });
  });

  it('answers 500 without CORS headers when there was no Origin', async () => {
    const response = await send(
      postDesign(JSON.stringify(minimalRequests().refine), { origin: null }),
      {
        ...deps,
        designer: throwingDesigner,
      },
    );
    expect(response.status).toBe(500);
    expect(accessControlHeaders(response)).toEqual([]);
  });
});

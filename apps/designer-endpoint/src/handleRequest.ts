import {
  DesignerStatusResponseSchema,
  MAX_REQUEST_BODY_BYTES,
  VisitorTokenSchema,
  type DesignerFailureOutcome,
  type DesignerStatusResponse,
} from '@gol/designer';
import { corsHeaders, isAllowedOrigin, preflightHeaders, type OriginPolicy } from './cors';
import { dispatch, RESPONSE_SCHEMAS, type EndpointDesigner } from './dispatch';
import { STATUS_PROBE } from './ledger/gateDesigner';
import type { BudgetStatus } from './ledger/spendGate';
import type { Limits } from './limits';
import { readBody } from './readBody';
import { checkRequestShape } from './requestShape';
import type { VisitVerdict } from './visitors/visitorCore';
import type { VisitorWindows } from './visitors/visitorWindows';

/** The rate-limiting binding as the pipeline calls it (structurally `env.IP_THROTTLE`). */
export interface IpThrottle {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/**
 * Everything the pipeline needs, built per request by `createEndpointDeps` from `env` (RFC-009
 * Decision 2's seam, applied to the endpoint). `null` means "not configured", and every `null`
 * is answered `unavailable` (Decision L.5: fail closed). `designer` is the gated one: every call
 * it makes is reserved in the ledger first. Story 8.4 swaps the canned designer for the provider
 * one behind the same gate, without editing `handleRequest`.
 */
export interface EndpointDeps {
  allowedOrigins: OriginPolicy;
  limits: Limits | null;
  ipThrottle: IpThrottle | null;
  visitors: VisitorWindows | null;
  budget: BudgetStatus | null;
  designer: EndpointDesigner | null;
}

export const DESIGN_PATH = '/v1/design';
export const STATUS_PATH = '/v1/status';

/**
 * What a throttled request is told to wait. Pinned to the `IP_THROTTLE` binding's `period` in
 * `wrangler.jsonc` by `test/configPins.test.ts`: the binding counts per period, so a client that
 * waits one period is counted afresh.
 */
export const IP_THROTTLE_RETRY_SECONDS = 60;

/**
 * The fixed error classes of a non-200 answer. A body never echoes input and never carries Zod
 * issues: 200 is for a request the endpoint understood, and anything else is not an outcome of the
 * designer, so it must not reach Story 8.4's per-outcome counts as `unavailable`.
 */
type ErrorClass =
  | 'origin_not_allowed'
  | 'not_found'
  | 'method_not_allowed'
  | 'unsupported_media_type'
  | 'payload_too_large'
  | 'bad_request'
  | 'internal_error';

const JSON_CONTENT_TYPE = 'application/json; charset=utf-8';

/**
 * `POST /v1/design` and `GET /v1/status` (RFC-009 Decision 4). A pure function of its arguments. The whole body is
 * wrapped so that no exception escapes: an escaped one becomes Cloudflare's own error page, which
 * has no CORS headers, so the browser would hide the status from the page (RFC-009 Decision 1,
 * "errors included").
 */
export async function handleRequest(request: Request, deps: EndpointDeps): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (origin !== null && !isAllowedOrigin(deps.allowedOrigins, origin)) {
    return errorResponse(403, 'origin_not_allowed', {});
  }
  // A request with NO `Origin` proceeds without CORS headers: RFC-009 refuses an origin that is
  // present and not allowed, and CORS does not stop a script anyway; the caps do.
  const cors = origin === null ? {} : corsHeaders(origin);

  try {
    if (
      request.method === 'OPTIONS' &&
      origin !== null &&
      request.headers.has('Access-Control-Request-Method')
    ) {
      return new Response(null, { status: 204, headers: baseHeaders(preflightHeaders(origin)) });
    }
    // Exact match, one route per path.
    const { pathname } = new URL(request.url);
    if (pathname === STATUS_PATH) return await handleStatus(request, deps, cors);
    if (pathname !== DESIGN_PATH) return errorResponse(404, 'not_found', cors);
    return await handleDesign(request, deps, cors);
  } catch {
    return errorResponse(500, 'internal_error', cors);
  }
}

/**
 * `POST /v1/design` after the routing, in the order of Story 8.3's FD9. A malformed request (415,
 * 413, 400) consumes no visitor quota and reaches no Durable Object: only the IP throttle meets
 * it. A request refused by a cap has consumed visitor quota (every request type counts toward the
 * same limits). The answers before the request type is known (`rate_limited`, `unavailable`) carry
 * the failure branch, which is the same in all four response schemas.
 */
async function handleDesign(
  request: Request,
  deps: EndpointDeps,
  cors: Record<string, string>,
): Promise<Response> {
  if (request.method !== 'POST') {
    return errorResponse(405, 'method_not_allowed', { ...cors, Allow: 'POST, OPTIONS' });
  }
  const throttle = await throttled(deps.ipThrottle, 'design', request);
  if (throttle === 'unavailable') return outcomeResponse({ outcome: 'unavailable' }, cors);
  if (throttle === 'throttled') {
    return outcomeResponse(
      { outcome: 'rate_limited', retryAfterSeconds: IP_THROTTLE_RETRY_SECONDS },
      cors,
    );
  }
  if (!isJsonContentType(request.headers.get('Content-Type'))) {
    return errorResponse(415, 'unsupported_media_type', cors);
  }

  const body = await readBody(request, MAX_REQUEST_BODY_BYTES);
  if (body.kind === 'too_large') return errorResponse(413, 'payload_too_large', cors);
  if (body.kind === 'not_text') return errorResponse(400, 'bad_request', cors);

  const json = parseJson(body.text);
  if (json === NOT_JSON || !isObject(json)) return errorResponse(400, 'bad_request', cors);
  // The token on its own, BEFORE the shape check (RFC-009 Decision 4, Story 8.1): a missing or
  // malformed token is `rate_limited` before any model call (RFC-009 Decision 1). No
  // `retryAfterSeconds`: waiting fixes nothing.
  const token = VisitorTokenSchema.safeParse(json.visitor);
  if (!token.success) return outcomeResponse({ outcome: 'rate_limited' }, cors);
  // Structure only, not `DesignerRequestSchema`: the app parses every request with the full
  // contract before sending it, and the Worker checks what cost, abuse and the prompt builder
  // need (owner decision, 2026-12-24; `requestShape.ts` says what is and is not checked). It
  // re-checks the token, which keeps it complete on its own.
  const parsed = checkRequestShape(json);
  if (parsed === null) return errorResponse(400, 'bad_request', cors);

  const { limits, visitors, designer } = deps;
  if (limits === null || visitors === null || designer === null) {
    return outcomeResponse({ outcome: 'unavailable' }, cors);
  }
  let visit: VisitVerdict;
  try {
    visit = await visitors.record(token.data);
  } catch {
    return outcomeResponse({ outcome: 'unavailable' }, cors);
  }
  if (!visit.allowed) {
    return outcomeResponse(
      { outcome: 'rate_limited', retryAfterSeconds: visit.retryAfterSeconds },
      cors,
    );
  }

  const result = await dispatch(parsed, designer, request.signal);
  // Every ANSWER is still parsed with its full result schema: that is where correctness lives.
  const outgoing = RESPONSE_SCHEMAS[parsed.type].safeParse(result);
  if (!outgoing.success) return errorResponse(500, 'internal_error', cors);
  return jsonResponse(outgoing.data, cors);
}

/**
 * `GET /v1/status` (RFC-009 Decision 10): `available`, `budget_exhausted` with the ledger's
 * `retryAfterSeconds`, or `unavailable`. It calls no model, takes no visitor token and records
 * nothing. Behind the IP throttle under its own key prefix, so polling cannot eat a visitor's
 * design quota, and one address reaches the ledger object through it about as often as the
 * throttle allows (30 reads a minute, counted per Cloudflare location and approximately; it limits
 * that, it does not prevent it). A throttled status
 * says `unavailable`, the closest value the vocabulary has.
 */
async function handleStatus(
  request: Request,
  deps: EndpointDeps,
  cors: Record<string, string>,
): Promise<Response> {
  if (request.method !== 'GET') {
    return errorResponse(405, 'method_not_allowed', { ...cors, Allow: 'GET, OPTIONS' });
  }
  return statusResponse(await currentStatus(request, deps), cors);
}

async function currentStatus(
  request: Request,
  deps: EndpointDeps,
): Promise<DesignerStatusResponse> {
  if ((await throttled(deps.ipThrottle, 'status', request)) !== 'allowed') {
    return { status: 'unavailable' };
  }
  // The same configuration as design needs, salt included: status must not say `available` for a
  // Worker whose every design request would answer `unavailable`.
  const { limits, budget, visitors, designer } = deps;
  if (limits === null || budget === null || visitors === null || designer === null) {
    return { status: 'unavailable' };
  }
  try {
    const verdict = await budget.peek(STATUS_PROBE);
    return verdict.allowed
      ? { status: 'available' }
      : { status: 'budget_exhausted', retryAfterSeconds: verdict.retryAfterSeconds };
  } catch {
    return { status: 'unavailable' };
  }
}

/**
 * The IP throttle (RFC-009 Decision 1). The client IP is used as the throttle's key and NOWHERE
 * else: not passed to any other dependency, not in a body, never logged (Decision L.4). No
 * `CF-Connecting-IP` (a request that did not come through Cloudflare's edge) shares one key per
 * route. The binding absent or throwing is `unavailable`, never "proceed".
 */
async function throttled(
  throttle: IpThrottle | null,
  route: 'design' | 'status',
  request: Request,
): Promise<'allowed' | 'throttled' | 'unavailable'> {
  if (throttle === null) return 'unavailable';
  const ip = request.headers.get('CF-Connecting-IP') ?? 'no-ip';
  try {
    const { success } = await throttle.limit({ key: `${route}:${ip}` });
    return success ? 'allowed' : 'throttled';
  } catch {
    return 'unavailable';
  }
}

const NOT_JSON = Symbol('not JSON');

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return NOT_JSON;
  }
}

/** `application/json`, with or without parameters (`; charset=utf-8`), case-insensitively. */
function isJsonContentType(value: string | null): boolean {
  if (value === null) return false;
  const [mediaType = ''] = value.split(';');
  return mediaType.trim().toLowerCase() === 'application/json';
}

/**
 * On every response: `Vary: Origin` because the CORS header depends on it, and `no-store` because
 * an answer is for one request and must never be replayed by a cache to another visitor.
 */
function baseHeaders(extra: Record<string, string>): Headers {
  return new Headers({ Vary: 'Origin', 'Cache-Control': 'no-store', ...extra });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A failure answered before the request type is known: valid under every response schema. */
function outcomeResponse(
  body: { outcome: DesignerFailureOutcome; retryAfterSeconds?: number },
  cors: Record<string, string>,
): Response {
  return jsonResponse(body, cors);
}

/** The status body is parsed on the way out, as every design answer is. */
function statusResponse(status: DesignerStatusResponse, cors: Record<string, string>): Response {
  return jsonResponse(DesignerStatusResponseSchema.parse(status), cors);
}

function jsonResponse(body: unknown, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: baseHeaders({ ...cors, 'Content-Type': JSON_CONTENT_TYPE }),
  });
}

function errorResponse(status: number, error: ErrorClass, extra: Record<string, string>): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: baseHeaders({ ...extra, 'Content-Type': JSON_CONTENT_TYPE }),
  });
}

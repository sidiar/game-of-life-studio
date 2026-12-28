import {
  DESIGN_PATH,
  DesignerStatusResponseSchema,
  MAX_REQUEST_BODY_BYTES,
  STATUS_PATH,
  VisitorTokenSchema,
  type DesignerFailureOutcome,
  type DesignerOutcome,
  type DesignerRequest,
  type DesignerRequestType,
  type DesignerStatusResponse,
} from '@gol/designer';
import { corsHeaders, isAllowedOrigin, preflightHeaders, type OriginPolicy } from './cors';
import { dispatch, RESPONSE_SCHEMAS, type EndpointDesigner } from './dispatch';
import type { ModelCallSpec } from './ledger/cost';
import type { RequestCounts } from './ledger/requestCounts';
import type { BudgetStatus } from './ledger/spendGate';
import type { Limits } from './limits';
import { isOperator } from './opsToken';
import { readBody } from './readBody';
import type { RequestRecord } from './requestLog';
import type { RequestMeter } from './requestMeter';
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
 * is answered `unavailable` (Decision L.5: fail closed), `opsToken` apart (a 401). `designer`
 * reserves every model call in the ledger before making it, and reports what it used to `meter`,
 * which is one request's and is read when its record is written.
 */
export interface EndpointDeps {
  allowedOrigins: OriginPolicy;
  limits: Limits | null;
  ipThrottle: IpThrottle | null;
  visitors: VisitorWindows | null;
  budget: BudgetStatus | null;
  designer: EndpointDesigner | null;
  /** The smallest call the Worker could make; `null` when it could make none. */
  statusProbe: ModelCallSpec | null;
  counts: RequestCounts | null;
  opsToken: string | null;
  meter: Pick<RequestMeter, 'snapshot'>;
  now: () => number;
  log: (record: RequestRecord) => void;
}

// The app's two routes are the contract's (Story 8.6); the operator's is this Worker's own.
export { DESIGN_PATH, STATUS_PATH };
export const OPS_SUMMARY_PATH = '/v1/ops/summary';

/**
 * What a throttled request is told to wait. Pinned to the `IP_THROTTLE` binding's `period` in
 * `wrangler.jsonc` by `test/configPins.test.ts`: the binding counts per period, so a client that
 * waits one period is counted afresh.
 */
export const IP_THROTTLE_RETRY_SECONDS = 60;

/**
 * The fixed error classes of a non-200 answer. A body never echoes input and never carries Zod
 * issues: 200 is for a request the endpoint understood, and anything else is not an outcome of the
 * designer, so it gets no log record and no count, but for a 500 after a model call (`failed` in
 * `DesignAnswer`).
 */
type ErrorClass =
  | 'origin_not_allowed'
  | 'not_found'
  | 'method_not_allowed'
  | 'unsupported_media_type'
  | 'payload_too_large'
  | 'bad_request'
  | 'unauthorized'
  | 'too_many_requests'
  | 'internal_error';

const JSON_CONTENT_TYPE = 'application/json; charset=utf-8';

/**
 * `POST /v1/design` and `GET /v1/status` (RFC-009 Decision 4), and the operator's
 * `GET /v1/ops/summary` (Decision 9). A function of its arguments alone. The whole body is wrapped so that no exception escapes: an escaped one becomes Cloudflare's own error page, which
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
    if (pathname === OPS_SUMMARY_PATH) return await handleOpsSummary(request, deps, cors);
    if (pathname !== DESIGN_PATH) return errorResponse(404, 'not_found', cors);
    return await handleDesign(request, deps, cors);
  } catch {
    return errorResponse(500, 'internal_error', cors);
  }
}

/** The two facts of a request the log record carries; `type` is `null` until it is known. */
interface RequestKind {
  type: DesignerRequestType | null;
  traitRepair: boolean;
}

/** What the pipeline decided: a fixed error, a failure of ours, or a 200 body with its outcome. */
type DesignAnswer =
  | { kind: 'error'; status: number; error: ErrorClass }
  /** The designer threw, or its answer does not parse with its own schema: a bug of ours, a 500. */
  | { kind: 'failed'; request: RequestKind }
  | {
      kind: 'outcome';
      request: RequestKind;
      outcome: DesignerOutcome;
      body: unknown;
      /** The designer was reached: the request is counted in the month's ledger. */
      dispatched: boolean;
    };

/**
 * `POST /v1/design` after the routing: the answer, and then what is kept of it (RFC-009 Decision 9).
 * Every HTTP 200, wherever it was decided, writes one log record; a non-200 is not an outcome of
 * the designer and writes none, with one exception: a 500 after a model call is counted and logged
 * as `unavailable`, what the client makes of it, so that the spend it left has its calls and tokens
 * beside it (owner decision, 2026-12-27, Story 8.4's review). Only a request that reached the designer is also counted in the
 * ledger, so that one held by the throttle or the visitor window cannot spend Durable Object
 * writes through the counts.
 */
async function handleDesign(
  request: Request,
  deps: EndpointDeps,
  cors: Record<string, string>,
): Promise<Response> {
  const startedAt = deps.now();
  if (request.method !== 'POST') {
    return errorResponse(405, 'method_not_allowed', { ...cors, Allow: 'POST, OPTIONS' });
  }
  // The platform stores the request's full URL beside a log line (Story 8.2's probe), so whatever a
  // script put in a query string would be stored with it (Decision L.4). The app sends none.
  if (new URL(request.url).search !== '') return errorResponse(400, 'bad_request', cors);

  const answer = await answerDesign(request, deps);
  if (answer.kind === 'error') return errorResponse(answer.status, answer.error, cors);

  if (answer.kind === 'failed') {
    if (deps.meter.snapshot().modelCalls > 0) {
      await keep(deps, startedAt, answer.request, 'unavailable', true);
    }
    return errorResponse(500, 'internal_error', cors);
  }

  await keep(deps, startedAt, answer.request, answer.outcome, answer.dispatched);
  return jsonResponse(answer.body, cors);
}

/**
 * What is kept of a request: its count, when it is to be counted, and its log record. Neither can
 * change the answer: a 200 whose record failed is still a 200, and a 500 still a 500.
 */
async function keep(
  deps: EndpointDeps,
  startedAt: number,
  request: RequestKind,
  outcome: DesignerOutcome,
  counted: boolean,
): Promise<void> {
  const { promptVersion, model, modelCalls, tokens } = deps.meter.snapshot();
  if (counted) {
    try {
      await deps.counts?.record(startedAt, { promptVersion, outcome, modelCalls, tokens });
    } catch {
      // The answer is worth more than its count.
    }
  }
  try {
    deps.log({
      record: 'design',
      ...request,
      promptVersion,
      model,
      modelCalls,
      ...tokens,
      latencyMs: deps.now() - startedAt,
      outcome,
    });
  } catch {
    // Nor is it worth less than its record: a 200 made a 500 here would stay counted as it was.
  }
}

/**
 * The checks and the designer, in the order of Story 8.3's FD9. A malformed request (415, 413,
 * 400) consumes no visitor quota and reaches no Durable Object: only the IP throttle meets it. A
 * request refused by a cap has consumed visitor quota (every request type counts toward the same
 * limits). The answers before the request type is known (`rate_limited`, `unavailable`) carry the
 * failure branch, which is the same in all four response schemas.
 */
async function answerDesign(request: Request, deps: EndpointDeps): Promise<DesignAnswer> {
  let kind: RequestKind = { type: null, traitRepair: false };
  const error = (status: number, error: ErrorClass) => ({ kind: 'error', status, error }) as const;
  const refused = (outcome: DesignerFailureOutcome, retryAfterSeconds?: number) =>
    ({
      kind: 'outcome',
      request: kind,
      outcome,
      body: { outcome, retryAfterSeconds },
      dispatched: false,
    }) as const;

  const throttle = await throttled(deps.ipThrottle, 'design', request);
  if (throttle === 'unavailable') return refused('unavailable');
  if (throttle === 'throttled') return refused('rate_limited', IP_THROTTLE_RETRY_SECONDS);
  if (!isJsonContentType(request.headers.get('Content-Type'))) {
    return error(415, 'unsupported_media_type');
  }

  const body = await readBody(request, MAX_REQUEST_BODY_BYTES);
  if (body.kind === 'too_large') return error(413, 'payload_too_large');
  if (body.kind === 'not_text') return error(400, 'bad_request');

  const json = parseJson(body.text);
  if (json === NOT_JSON || !isObject(json)) return error(400, 'bad_request');
  // The token on its own, BEFORE the shape check (RFC-009 Decision 4, Story 8.1): a missing or
  // malformed token is `rate_limited` before any model call (RFC-009 Decision 1). No
  // `retryAfterSeconds`: waiting fixes nothing.
  const token = VisitorTokenSchema.safeParse(json.visitor);
  if (!token.success) return refused('rate_limited');
  // Structure only, not `DesignerRequestSchema`: the app parses every request with the full
  // contract before sending it, and the Worker checks what cost, abuse and the prompt builder
  // need (owner decision, 2026-12-24; `requestShape.ts` says what is and is not checked). It
  // re-checks the token, which keeps it complete on its own.
  const parsed = checkRequestShape(json);
  if (parsed === null) return error(400, 'bad_request');
  kind = kindOf(parsed);

  const { limits, visitors, designer } = deps;
  if (limits === null || visitors === null || designer === null) return refused('unavailable');
  let visit: VisitVerdict;
  try {
    visit = await visitors.record(token.data);
  } catch {
    return refused('unavailable');
  }
  if (!visit.allowed) return refused('rate_limited', visit.retryAfterSeconds);

  try {
    const result = await dispatch(parsed, designer, request.signal);
    // Every ANSWER is still parsed with its full result schema: that is where correctness lives.
    const data = RESPONSE_SCHEMAS[parsed.type].parse(result);
    return { kind: 'outcome', request: kind, outcome: data.outcome, body: data, dispatched: true };
  } catch {
    // It can come after a model call, which `handleDesign` then still counts and logs.
    return { kind: 'failed', request: kind };
  }
}

function kindOf(request: DesignerRequest): RequestKind {
  return {
    type: request.type,
    traitRepair: request.type === 'describe' && request.traitRepair !== undefined,
  };
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * `GET /v1/ops/summary?month=YYYY-MM` (RFC-009 Decision 9): the month's totals, for the operator's
 * token only. Not for the browser. The throttle comes before the token, so guesses are held to its
 * rate. It writes no log line and calls no model.
 */
async function handleOpsSummary(
  request: Request,
  deps: EndpointDeps,
  cors: Record<string, string>,
): Promise<Response> {
  if (request.method !== 'GET') {
    return errorResponse(405, 'method_not_allowed', { ...cors, Allow: 'GET, OPTIONS' });
  }
  const throttle = await throttled(deps.ipThrottle, 'ops', request);
  if (throttle === 'unavailable') return errorResponse(500, 'internal_error', cors);
  if (throttle === 'throttled') return errorResponse(429, 'too_many_requests', cors);
  if (!(await isOperator(request.headers.get('Authorization'), deps.opsToken))) {
    return errorResponse(401, 'unauthorized', cors);
  }
  const month = new URL(request.url).searchParams.get('month');
  if (month === null || !MONTH.test(month)) return errorResponse(400, 'bad_request', cors);
  // No ledger binding is a 500, as a ledger that throws is (`handleRequest`'s catch).
  if (deps.counts === null) return errorResponse(500, 'internal_error', cors);
  return jsonResponse(await deps.counts.summary(month), cors);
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
  // The same configuration as design needs, salt and provider key included: status must not say
  // `available` for a Worker whose every design request would answer `unavailable`.
  const { limits, budget, visitors, designer, statusProbe } = deps;
  if (
    limits === null ||
    budget === null ||
    visitors === null ||
    designer === null ||
    statusProbe === null
  ) {
    return { status: 'unavailable' };
  }
  try {
    const verdict = await budget.peek(statusProbe);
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
  route: 'design' | 'status' | 'ops',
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

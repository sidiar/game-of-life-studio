import { MAX_REQUEST_BODY_BYTES } from '@gol/designer';
import { corsHeaders, isAllowedOrigin, preflightHeaders, type OriginPolicy } from './cors';
import { dispatch, RESPONSE_SCHEMAS, type EndpointDesigner } from './dispatch';
import { readBody } from './readBody';
import { checkRequestShape } from './requestShape';

/**
 * Everything the pipeline needs, built per request by `index.ts` from `env` (RFC-009 Decision 2's
 * seam, applied to the endpoint). Story 8.4 swaps the canned designer for the provider one here,
 * without editing `handleRequest`; Story 8.3 inserts its steps (visitor check, IP throttle, ledger
 * reservation) between the shape check and the designer call.
 */
export interface EndpointDeps {
  allowedOrigins: OriginPolicy;
  designer: EndpointDesigner;
}

export const DESIGN_PATH = '/v1/design';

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
 * `POST /v1/design` (RFC-009 Decision 4). A pure function of its arguments. The whole body is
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
    // Exact match. `GET /v1/status` is Story 8.3's and is NOT stubbed: a stub answering
    // `available` would tell a client the designer works before any cap exists.
    if (new URL(request.url).pathname !== DESIGN_PATH) return errorResponse(404, 'not_found', cors);
    if (request.method !== 'POST') {
      return errorResponse(405, 'method_not_allowed', { ...cors, Allow: 'POST, OPTIONS' });
    }
    if (!isJsonContentType(request.headers.get('Content-Type'))) {
      return errorResponse(415, 'unsupported_media_type', cors);
    }

    const body = await readBody(request, MAX_REQUEST_BODY_BYTES);
    if (body.kind === 'too_large') return errorResponse(413, 'payload_too_large', cors);
    if (body.kind === 'not_text') return errorResponse(400, 'bad_request', cors);

    const json = parseJson(body.text);
    if (json === NOT_JSON) return errorResponse(400, 'bad_request', cors);
    // Structure only, not `DesignerRequestSchema`: the app parses every request with the full
    // contract before sending it, and the Worker checks what cost, abuse and the prompt builder
    // need (owner decision, 2026-12-24; `requestShape.ts` says what is and is not checked). Story
    // 8.3 moves the visitor-token check in front of this and answers a bad token `rate_limited`
    // (Story 8.1); until then a bad `visitor` is a 400 like any other structural failure.
    const parsed = checkRequestShape(json);
    if (parsed === null) return errorResponse(400, 'bad_request', cors);

    const result = await dispatch(parsed, deps.designer, request.signal);
    // Every ANSWER is still parsed with its full result schema: that is where correctness lives.
    const outgoing = RESPONSE_SCHEMAS[parsed.type].safeParse(result);
    if (!outgoing.success) return errorResponse(500, 'internal_error', cors);

    return new Response(JSON.stringify(outgoing.data), {
      status: 200,
      headers: baseHeaders({ ...cors, 'Content-Type': JSON_CONTENT_TYPE }),
    });
  } catch {
    return errorResponse(500, 'internal_error', cors);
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

function errorResponse(status: number, error: ErrorClass, extra: Record<string, string>): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: baseHeaders({ ...extra, 'Content-Type': JSON_CONTENT_TYPE }),
  });
}

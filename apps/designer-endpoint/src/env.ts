import type { DesignerLedger } from './ledger/designerLedger';

/**
 * The Worker's bindings, by hand rather than generated. EVERY one is optional, and the values are
 * read as `unknown` where they are parsed: a deploy without them (or with a wrong one) must start
 * and fail closed, refusing every origin (`parseOriginPolicy`) or answering `unavailable` (the
 * limits, the two secrets design needs and the two bindings, `createEndpointDeps`), never fail to start or run
 * without a limit (Decision L.5).
 */
export interface Env {
  ALLOWED_ORIGINS?: string;
  /** Development only (owner decision, Sidiar, 2026-12-24): `"true"` allows any localhost port. */
  ALLOW_ANY_LOCALHOST_PORT?: string;
  /** The spend caps and visitor limits (RFC-009 Decision 1), parsed by `parseLimits`. */
  MONTHLY_CAP_USD?: string;
  DAILY_CAP_USD?: string;
  VISITOR_LIMIT_10_MIN?: string;
  VISITOR_LIMIT_DAY?: string;
  /** A secret (`wrangler secret put`), at least 32 characters: the HMAC key of the visitor keys. */
  VISITOR_SALT?: string;
  /** A secret: the provider key. Without it no type is served and status says `unavailable`. */
  ANTHROPIC_API_KEY?: string;
  /** A secret, at least 32 characters: the operator's bearer token for `GET /v1/ops/summary`. */
  OPS_TOKEN?: string;
  /** The `DesignerLedger` Durable Object: the month ledgers and the visitor windows. */
  LEDGER?: DurableObjectNamespace<DesignerLedger>;
  /** The rate-limiting binding: 30 requests per 60 s per key (the client IP). */
  IP_THROTTLE?: RateLimit;
}

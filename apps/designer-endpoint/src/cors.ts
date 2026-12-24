// CORS for the designer endpoint (RFC-009 Decision 1). CORS does not stop a script, the caps do; it
// stops another site's page from spending this site's budget through a visitor's browser.

/** A named constant because browsers clamp it lower (Chromium to 2 h): the value is a ceiling. */
export const PREFLIGHT_MAX_AGE_SECONDS = 86_400;

/** `GET` is for Story 8.3's `GET /v1/status`; this story answers only `POST /v1/design`. */
const ALLOWED_METHODS = 'POST, GET, OPTIONS';
const ALLOWED_HEADERS = 'Content-Type';

/**
 * `ALLOWED_ORIGINS` is a comma-separated list of exact origins. An entry is kept only if it IS an
 * origin (`new URL(entry).origin === entry`): no path, no trailing slash, no `*`, no `null`, no
 * pattern. Missing, empty or wholly invalid configuration yields the empty set, so every request
 * that carries an `Origin` is refused; nothing ever falls back to `*` (RFC-009 Decision 1).
 *
 * `unknown`, not `string | undefined`: a `vars` entry in `wrangler.jsonc` can be any JSON value, and
 * `Env` is a hand-written promise, not a check. A list or a number there must allow nothing, not
 * throw outside `handleRequest`'s `try` and become Cloudflare's own error page.
 */
export function parseAllowedOrigins(raw: unknown): ReadonlySet<string> {
  const origins = new Set<string>();
  if (typeof raw !== 'string') return origins;
  for (const part of raw.split(',')) {
    const entry = part.trim();
    // `*` is checked by hand: the URL parser accepts `https://*.example.com` as a host and gives it
    // back as its own origin, so the round trip alone would keep a pattern.
    if (entry !== '' && !entry.includes('*') && originOf(entry) === entry) origins.add(entry);
  }
  return origins;
}

function originOf(entry: string): string | null {
  try {
    return new URL(entry).origin;
  } catch {
    return null;
  }
}

/**
 * Development only: allow `http://localhost` on any port (owner decision, Sidiar, 2026-12-24,
 * Story 8.2; replaces FD8's "localhost as exact entries, no localhost switch in code"). Only the
 * exact string `"true"` turns it on. `wrangler.jsonc` sets it in the top-level (development) `vars`
 * and nowhere else; `vars` are not inherited by an environment and a deploy replaces the Worker's
 * variables, so production has it off, which `test/configPins.test.ts` pins.
 */
export function parseAnyLocalhostPort(raw: unknown): boolean {
  return raw === 'true';
}

/** Which origins are allowed: exact entries, plus (development only) any localhost port. */
export interface OriginPolicy {
  exact: ReadonlySet<string>;
  anyLocalhostPort: boolean;
}

export function parseOriginPolicy(env: {
  ALLOWED_ORIGINS?: unknown;
  ALLOW_ANY_LOCALHOST_PORT?: unknown;
}): OriginPolicy {
  return {
    exact: parseAllowedOrigins(env.ALLOWED_ORIGINS),
    anyLocalhostPort: parseAnyLocalhostPort(env.ALLOW_ANY_LOCALHOST_PORT),
  };
}

/**
 * A localhost origin is recognised by PARSING it, never by a prefix or a pattern: scheme `http:`,
 * hostname exactly `localhost`, any port, and the string is its own origin (no path, no trailing
 * slash, no credentials). So `http://localhost.evil.example`, `https://localhost:3000` and
 * `http://127.0.0.1:3000` are not localhost here.
 */
export function isLocalhostOrigin(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  return url.protocol === 'http:' && url.hostname === 'localhost' && url.origin === origin;
}

/**
 * Every other origin matches by set membership, i.e. string equality with the request's `Origin`:
 * never a suffix or a pattern, so `https://game-of-life-studio.com.evil.example` cannot pass.
 */
export function isAllowedOrigin(policy: OriginPolicy, origin: string): boolean {
  return policy.exact.has(origin) || (policy.anyLocalhostPort && isLocalhostOrigin(origin));
}

/**
 * The header every response to an allowed origin carries, errors included: a response without it is
 * hidden from the page, which would then see a network error instead of the status. No
 * `Access-Control-Allow-Credentials`, ever: the endpoint has no cookies to send.
 */
export function corsHeaders(origin: string): Record<string, string> {
  return { 'Access-Control-Allow-Origin': origin };
}

export function preflightHeaders(origin: string): Record<string, string> {
  return {
    ...corsHeaders(origin),
    'Access-Control-Allow-Methods': ALLOWED_METHODS,
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Max-Age': String(PREFLIGHT_MAX_AGE_SECONDS),
  };
}

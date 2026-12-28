import { parseOriginPolicy } from './cors';
import type { Env } from './env';
import type { DesignerLedger } from './ledger/designerLedger';
import type { LedgerNamespace } from './ledger/ledgerNamespace';
import { createRequestCounts } from './ledger/requestCounts';
import { createLedgerGate } from './ledger/spendGate';
import { parseLimits } from './limits';
import type { EndpointDeps, IpThrottle } from './handleRequest';
import { parseOpsToken } from './opsToken';
import { ACTIVE_PROMPTS } from './prompts/active';
import { NAME_BLOCKLIST } from './provider/blocklist';
import { statusProbe } from './provider/modelCall';
import { createProviderDesigner, type ProviderFetch } from './provider/providerDesigner';
import { writeRequestLog } from './requestLog';
import { createRequestMeter } from './requestMeter';
import { createVisitorWindows } from './visitors/visitorWindows';

/** Shorter than this is a configuration failure, like a missing salt (`openssl rand -hex 32`). */
export const MIN_SALT_LENGTH = 32;

/**
 * One line of visible ASCII, of a length no real key is below. A key pasted with a line break or a
 * space is "not configured": it could not be sent in a header, and every attempt would leave a
 * whole reservation counted as spent.
 */
const API_KEY = /^[\x21-\x7e]{32,}$/;

/**
 * The pipeline's dependencies from `env`, built per request (RFC-009 Decision 2's seam). Anything
 * missing or unreadable becomes `null`, which `handleRequest` answers `unavailable` (Decision
 * L.5): a limit, the salt, the provider key, the Durable Object binding or the throttle binding.
 * Each read takes `unknown`: `Env` is a hand-written promise, and a `vars` entry or a dashboard edit can deliver
 * any value under any of these names. `providerFetch` replaces the SDK's way out to the network, for
 * the tests and the CPU measurement's entry (`measure/entry.ts`); `src/index.ts` passes none.
 */
export function createEndpointDeps(
  env: Env,
  now: () => number,
  providerFetch?: ProviderFetch,
): EndpointDeps {
  const limits = parseLimits(env);
  const ledger = asLedgerNamespace(env.LEDGER);
  const salt = parseSalt(env.VISITOR_SALT);
  const gate = limits !== null && ledger !== null ? createLedgerGate(ledger, limits, now) : null;
  const apiKey = parseApiKey(env.ANTHROPIC_API_KEY);
  const meter = createRequestMeter();
  const designer =
    gate !== null && apiKey !== null
      ? createProviderDesigner({
          apiKey,
          prompts: ACTIVE_PROMPTS,
          gate,
          blocklist: NAME_BLOCKLIST,
          now,
          fetch: providerFetch,
          onVersion: meter.onVersion,
          onModelCall: meter.onModelCall,
        })
      : null;
  return {
    allowedOrigins: parseOriginPolicy(env),
    limits,
    ipThrottle: asIpThrottle(env.IP_THROTTLE),
    visitors:
      limits !== null && ledger !== null && salt !== null
        ? createVisitorWindows(ledger, salt, limits, now)
        : null,
    budget: gate,
    designer,
    statusProbe: designer === null ? null : statusProbe(ACTIVE_PROMPTS),
    counts: ledger === null ? null : createRequestCounts(ledger),
    opsToken: parseOpsToken(env.OPS_TOKEN),
    meter,
    now,
    log: writeRequestLog,
  };
}

function parseSalt(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length >= MIN_SALT_LENGTH ? raw : null;
}

function parseApiKey(raw: unknown): string | null {
  return typeof raw === 'string' && API_KEY.test(raw) ? raw : null;
}

function hasMethod(value: unknown, name: string): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>)[name] === 'function'
  );
}

/**
 * A binding is recognised by the method the pipeline calls, so a variable that happens to carry
 * the binding's name (a string, an object) is "not configured", not a `TypeError` at call time.
 * A Durable Object namespace's stub methods are checked when called: one that throws is
 * `unavailable` too.
 */
function asLedgerNamespace(value: unknown): LedgerNamespace | null {
  return hasMethod(value, 'getByName')
    ? fromBinding(value as DurableObjectNamespace<DesignerLedger>)
    : null;
}

/**
 * Through the platform's own stub type, so the compiler proves the class's RPC methods are what
 * `LedgerNamespace` promises: a changed method signature fails the typecheck here.
 */
function fromBinding(namespace: DurableObjectNamespace<DesignerLedger>): LedgerNamespace {
  return namespace;
}

function asIpThrottle(value: unknown): IpThrottle | null {
  return hasMethod(value, 'limit') ? (value as IpThrottle) : null;
}

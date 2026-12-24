import { createCannedDesigner } from './cannedDesigner';
import { parseOriginPolicy } from './cors';
import type { Env } from './env';
import { CANNED_CALL_SPEC, gateDesigner } from './ledger/gateDesigner';
import type { DesignerLedger } from './ledger/designerLedger';
import type { LedgerNamespace } from './ledger/ledgerNamespace';
import { createLedgerGate } from './ledger/spendGate';
import { parseLimits } from './limits';
import type { EndpointDeps, IpThrottle } from './handleRequest';
import { createVisitorWindows } from './visitors/visitorWindows';

/** Shorter than this is a configuration failure, like a missing salt (`openssl rand -hex 32`). */
export const MIN_SALT_LENGTH = 32;

/**
 * The pipeline's dependencies from `env`, built per request (RFC-009 Decision 2's seam). Anything
 * missing or unreadable becomes `null`, which `handleRequest` answers `unavailable` (Decision
 * L.5): a limit, the salt, the Durable Object binding or the throttle binding. Each read takes
 * `unknown`: `Env` is a hand-written promise, and a `vars` entry or a dashboard edit can deliver
 * any value under any of these names.
 */
export function createEndpointDeps(env: Env, now: () => number): EndpointDeps {
  const limits = parseLimits(env);
  const ledger = asLedgerNamespace(env.LEDGER);
  const salt = parseSalt(env.VISITOR_SALT);
  const gate = limits !== null && ledger !== null ? createLedgerGate(ledger, limits, now) : null;
  return {
    allowedOrigins: parseOriginPolicy(env),
    limits,
    ipThrottle: asIpThrottle(env.IP_THROTTLE),
    visitors:
      limits !== null && ledger !== null && salt !== null
        ? createVisitorWindows(ledger, salt, limits, now)
        : null,
    budget: gate,
    designer: gate === null ? null : gateDesigner(createCannedDesigner(), gate, CANNED_CALL_SPEC),
  };
}

function parseSalt(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length >= MIN_SALT_LENGTH ? raw : null;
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

import type { LedgerNamespace, LedgerStub } from '../src/ledger/ledgerNamespace';
import { peek, reserve, settle } from '../src/ledger/ledgerCore';
import { createCannedDesigner } from '../src/cannedDesigner';
import { parseOriginPolicy } from '../src/cors';
import type { EndpointDeps, IpThrottle } from '../src/handleRequest';
import { CANNED_CALL_SPEC, gateDesigner } from '../src/ledger/gateDesigner';
import { createLedgerGate } from '../src/ledger/spendGate';
import type { Limits } from '../src/limits';
import { createVisitorWindows } from '../src/visitors/visitorWindows';
import { recordVisit } from '../src/visitors/visitorCore';
import { createMemoryStorage, type MemoryStorage } from './memoryStorage';

// The node suite's in-memory stand-ins for what the Worker calls across a boundary (Story 8.3): the
// `LEDGER` namespace (each instance the real cores over its own `MemoryStorage`) and the
// `IP_THROTTLE` binding. Every call is recorded with every argument, so a test can assert what did
// and did not cross: no visitor token and no client IP reach the namespace. Web-standard globals
// only: the src/ tests that import this run in the Worker's TypeScript program.

export interface RecordedCall {
  instance: string;
  method: keyof LedgerStub;
  args: unknown[];
}

export interface FakeLedger extends LedgerNamespace {
  calls: RecordedCall[];
  storage(instance: string): MemoryStorage;
}

export function createFakeLedger(): FakeLedger {
  const storages = new Map<string, MemoryStorage>();
  const calls: RecordedCall[] = [];
  const storage = (instance: string) => {
    let found = storages.get(instance);
    if (found === undefined) {
      found = createMemoryStorage();
      storages.set(instance, found);
    }
    return found;
  };
  return {
    calls,
    storage,
    getByName: (instance) => {
      const kv = storage(instance);
      const record = (method: keyof LedgerStub, args: unknown[]) => {
        // A structured clone, as RPC sends it: the fake sees what would cross, no more.
        calls.push({ instance, method, args: structuredClone(args) });
      };
      return {
        reserve: async (request) => (record('reserve', [request]), reserve(kv, request)),
        settle: async (handle, end) => (record('settle', [handle, end]), settle(kv, handle, end)),
        peek: async (request) => (record('peek', [request]), peek(kv, request)),
        recordVisit: async (key, now, limits) => (
          record('recordVisit', [key, now, limits]),
          recordVisit(kv, key, now, limits)
        ),
      };
    },
  };
}

/** A namespace whose every call rejects, as the platform's would past a quota or in an outage. */
export function createFailingLedger(): LedgerNamespace {
  const fail = () => Promise.reject(new Error('Durable Object unavailable'));
  return {
    getByName: () => ({ reserve: fail, settle: fail, peek: fail, recordVisit: fail }),
  };
}

export interface FakeThrottle extends IpThrottle {
  keys: string[];
}

/** Allows the first `limit` calls per key, like the binding within one period. */
export function createFakeThrottle(limit = Number.POSITIVE_INFINITY): FakeThrottle {
  const keys: string[] = [];
  return {
    keys,
    limit: async ({ key }) => {
      keys.push(key);
      return { success: keys.filter((k) => k === key).length <= limit };
    },
  };
}

export function createFailingThrottle(): IpThrottle {
  return { limit: () => Promise.reject(new Error('rate limiter unavailable')) };
}

export const TEST_SALT = 'test-salt-0123456789abcdef0123456789abcdef';
export const TEST_LIMITS: Limits = {
  monthlyCapMicroUsd: 5_000_000,
  dailyCapMicroUsd: 500_000,
  visitorLimit10Min: 10,
  visitorLimitDay: 60,
};
export const TEST_NOW = Date.parse('2026-12-24T12:00:00.000Z');

/**
 * The pipeline's dependencies as `createEndpointDeps` builds them, with the real gate, visitor
 * windows and gated canned designer over a fake namespace and throttle, and a fixed clock.
 */
export function createTestDeps({
  limits = TEST_LIMITS,
  now = () => TEST_NOW,
  throttleLimit,
  allowedOrigins = 'https://game-of-life-studio.com',
}: {
  limits?: Limits;
  now?: () => number;
  throttleLimit?: number;
  allowedOrigins?: string;
} = {}) {
  const ledger = createFakeLedger();
  const throttle = createFakeThrottle(throttleLimit);
  const gate = createLedgerGate(ledger, limits, now);
  const deps: EndpointDeps = {
    allowedOrigins: parseOriginPolicy({ ALLOWED_ORIGINS: allowedOrigins }),
    limits,
    ipThrottle: throttle,
    visitors: createVisitorWindows(ledger, TEST_SALT, limits, now),
    budget: gate,
    designer: gateDesigner(createCannedDesigner(), gate, CANNED_CALL_SPEC),
  };
  return { deps, ledger, throttle };
}

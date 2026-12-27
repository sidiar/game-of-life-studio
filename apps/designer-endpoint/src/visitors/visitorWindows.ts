import { VISITORS_INSTANCE, type LedgerNamespace } from '../ledger/ledgerNamespace';
import type { Limits } from '../limits';
import type { VisitVerdict } from './visitorCore';
import { visitorKey } from './visitorKey';

/** The per-visitor limits, as the pipeline sees them (RFC-009 Decision 1). */
export interface VisitorWindows {
  record(token: string): Promise<VisitVerdict>;
}

/**
 * The token is turned into its salted HMAC HERE, in the Worker: only the key crosses to the
 * `visitors` instance, so the raw token is never an argument of the object and never stored
 * (Decision L.4).
 */
export function createVisitorWindows(
  namespace: LedgerNamespace,
  salt: string,
  limits: Limits,
  now: () => number,
): VisitorWindows {
  return {
    record: async (token) =>
      namespace.getByName(VISITORS_INSTANCE).recordVisit(await visitorKey(token, salt), now(), {
        visitorLimit10Min: limits.visitorLimit10Min,
        visitorLimitDay: limits.visitorLimitDay,
      }),
  };
}

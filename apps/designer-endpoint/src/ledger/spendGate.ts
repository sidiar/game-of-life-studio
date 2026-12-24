import type { Limits } from '../limits';
import { utcMonth } from '../utcTime';
import { worstCaseMicroUsd, type ModelCallSpec } from './cost';
import type { ReservationHandle, ReserveResult, SettleEnd, Verdict } from './ledgerCore';
import { ledgerInstance, type LedgerNamespace } from './ledgerNamespace';

/**
 * The seam every model call goes through (RFC-009 Decision 1, Decision L.5): reserve the call's
 * worst case before it starts, settle it when it ends. Story 8.4's provider designer calls it once
 * per model call (a request makes up to two).
 */
export interface SpendGate {
  reserve(spec: ModelCallSpec): Promise<ReserveResult>;
  settle(handle: ReservationHandle, end: SettleEnd): Promise<void>;
}

/** What `GET /v1/status` asks: would a call of this spec be reserved now? Writes nothing. */
export interface BudgetStatus {
  peek(spec: ModelCallSpec): Promise<Verdict>;
}

/**
 * The gate over the `DesignerLedger` instances. One `now()` per call names the month's instance
 * and is the time the object decides with, so the instance, the day and the retry time cannot
 * disagree at a boundary. A settle goes to the instance the reservation was made in
 * (`handle.month`), whatever the month is when it settles.
 */
export function createLedgerGate(
  namespace: LedgerNamespace,
  limits: Limits,
  now: () => number,
): SpendGate & BudgetStatus {
  const request = (spec: ModelCallSpec, at: number) => ({
    now: at,
    amountMicroUsd: worstCaseMicroUsd(spec),
    dailyCapMicroUsd: limits.dailyCapMicroUsd,
    monthlyCapMicroUsd: limits.monthlyCapMicroUsd,
  });
  const monthOf = (at: number) => namespace.getByName(ledgerInstance(utcMonth(at)));
  return {
    reserve: (spec) => {
      const at = now();
      return monthOf(at).reserve(request(spec, at));
    },
    settle: async (handle, end) => {
      await namespace.getByName(ledgerInstance(handle.month)).settle(handle, end);
    },
    peek: (spec) => {
      const at = now();
      return monthOf(at).peek(request(spec, at));
    },
  };
}

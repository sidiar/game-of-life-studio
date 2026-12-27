import type { DesignerResult } from '@gol/designer';
import type { EndpointDesigner } from '../dispatch';
import type { ModelCallSpec } from './cost';
import type { ReserveResult } from './ledgerCore';
import type { SpendGate } from './spendGate';

/**
 * The call spec the canned answer is gated with. ⚠️ PLACEHOLDER figures, of the order of RFC-009
 * Decision 4's estimate: not a price list and not a measured input size. Worst case 40,960 +
 * 20,480 = 61,440 micro-USD, so eight such calls fit under the default $0.50 daily cap at once and
 * a ninth is refused. Story 8.4 deletes it with `gateDesigner`; real prices belong to a prompt
 * version.
 */
export const CANNED_CALL_SPEC: ModelCallSpec = {
  inputBytes: 16_384,
  maxOutputTokens: 2048,
  prices: {
    inputPerMTok: 2_000_000,
    outputPerMTok: 10_000_000,
    cacheReadPerMTok: 200_000,
    cacheWritePerMTok: 2_500_000,
  },
};

/**
 * What `GET /v1/status` probes the ledger with: the worst case of the SMALLEST call the Worker
 * could make. Not "is the cap reached": with $0.49 of $0.50 used every real call is refused, and
 * `available` would keep the app's triggers enabled for a click that can only fail. In this story
 * the only call is the canned one, reserved whole, so the probe is that spec: anything smaller
 * would say `available` while every design request is `budget_exhausted` (owner decision
 * 2026-12-27, Story 8.3's review). Story 8.4 replaces it with the smallest over its active prompt
 * versions.
 */
export const STATUS_PROBE: ModelCallSpec = CANNED_CALL_SPEC;

/**
 * Story 8.3's stand-in for "every model call goes through the ledger" (Decision L.5): the canned
 * answer is reserved and settled like a model call, so the seam, `budget_exhausted` and the
 * Durable Object calls in the request path are real before any provider is. The canned call costs
 * nothing and settles to zero. Story 8.4 deletes this wrapper; its provider designer calls the same
 * `SpendGate` once per model call.
 */
export function gateDesigner(
  designer: EndpointDesigner,
  gate: SpendGate,
  spec: ModelCallSpec,
): EndpointDesigner {
  async function gated<T>(call: () => Promise<DesignerResult<T>>): Promise<DesignerResult<T>> {
    let reservation: ReserveResult;
    try {
      reservation = await gate.reserve(spec);
    } catch {
      // The ledger could not be asked: no call without a reservation (fail closed).
      return { outcome: 'unavailable' };
    }
    if (!reservation.granted) {
      return { outcome: 'budget_exhausted', retryAfterSeconds: reservation.retryAfterSeconds };
    }
    const { handle } = reservation;
    let result: DesignerResult<T>;
    try {
      result = await call();
    } catch (error) {
      await settleQuietly(() => gate.settle(handle, { kind: 'no_usage' }));
      throw error;
    }
    await settleQuietly(() => gate.settle(handle, { kind: 'usage', actualMicroUsd: 0 }));
    return result;
  }
  return {
    describe: (input, signal) => gated(() => designer.describe(input, signal)),
    refine: (input, signal) => gated(() => designer.refine(input, signal)),
    suggestNames: (input, signal) => gated(() => designer.suggestNames(input, signal)),
    explain: (input, signal) => gated(() => designer.explain(input, signal)),
  };
}

/**
 * A failed settle never fails the answer: the reservation then stays open and counts against both
 * caps as spending, which is the safe side.
 */
async function settleQuietly(settleCall: () => Promise<void>): Promise<void> {
  try {
    await settleCall();
  } catch {
    // Left open on purpose (see above).
  }
}

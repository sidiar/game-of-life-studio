import { worstCaseMicroUsd } from '../src/ledger/cost';
import type { SettleEnd } from '../src/ledger/ledgerCore';
import type { SpendGate } from '../src/ledger/spendGate';

/** One granted reservation. */
export interface GateCall {
  worstCaseMicroUsd: number;
  /** `null` while it is open. */
  end: SettleEnd['kind'] | null;
}

export interface EvalGate extends SpendGate {
  calls(): readonly GateCall[];
}

/**
 * The spend gate of an eval run: no ledger and no storage, so a run neither eats the visitors' cap
 * nor counts against it (RFC-009 Decision 8). It refuses past `maxModelCalls`, which is what stops
 * a bug in the suite from spending money in a loop.
 *
 * ⚠️ Here and not under `src/`: a gate without a ledger must not be importable from Worker code
 * (Decision L.5).
 */
export function createEvalGate({ maxModelCalls }: { maxModelCalls: number }): EvalGate {
  const calls: GateCall[] = [];
  return {
    calls: () => calls,
    reserve: async (spec) => {
      if (calls.length >= maxModelCalls) return { granted: false, retryAfterSeconds: 0 };
      calls.push({ worstCaseMicroUsd: worstCaseMicroUsd(spec), end: null });
      return {
        granted: true,
        handle: { month: 'eval', day: 'eval', id: String(calls.length - 1) },
      };
    },
    settle: async ({ id }, end) => {
      const call = calls[Number(id)];
      if (call !== undefined) call.end = end.kind;
    },
  };
}

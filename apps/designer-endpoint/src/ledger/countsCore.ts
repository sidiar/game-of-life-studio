import type { DesignerOutcome } from '@gol/designer';
import type { PromptVersionId } from '../requestMeter';
import type { TokenUsage } from './cost';
import { asDayRecord, DAY_PREFIX, isAmount, type LedgerStorage } from './ledgerCore';

// The month's request counts and the operator's summary (RFC-009 Decisions 1 and 9), over the same
// instance as the month's spend and under the same rule as `ledgerCore.ts`: ⚠️ synchronous, no
// `await` between a read and its write, or concurrent requests lose counts.

/** One finished request, as it crosses to the object: ids and numbers, nothing of the request. */
export interface CountedRequest {
  /** `null`: no prompt version was selected; counted under `none`. */
  promptVersion: PromptVersionId | null;
  outcome: DesignerOutcome;
  modelCalls: number;
  tokens: TokenUsage;
}

/** The one value under `counts`, beside the month's day records. */
export interface MonthCounts {
  /** Prompt version id, or `none`, to outcome to how many. */
  requests: Record<string, Record<string, number>>;
  modelCalls: number;
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
}

export interface MonthSummary extends MonthCounts {
  month: string;
  spentMicroUsd: number;
  reservedMicroUsd: number;
  days: Record<string, { spentMicroUsd: number; reservedMicroUsd: number }>;
}

const COUNTS_KEY = 'counts';

export function recordRequest(storage: LedgerStorage, entry: CountedRequest): void {
  const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = entry.tokens;
  const added = [
    entry.modelCalls,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
  ].every(isAmount);
  // One bad number would make the month's stored value unreadable for good.
  if (!added) throw new Error('ledger: a request count is not a non-negative integer');
  const { requests, modelCalls, tokens } = readCounts(storage);
  const version = entry.promptVersion ?? 'none';
  const outcomes = own(requests, version) ?? {};
  storage.put(COUNTS_KEY, {
    requests: {
      ...requests,
      [version]: { ...outcomes, [entry.outcome]: (own(outcomes, entry.outcome) ?? 0) + 1 },
    },
    modelCalls: modelCalls + entry.modelCalls,
    tokens: {
      input: tokens.input + inputTokens,
      output: tokens.output + outputTokens,
      cacheRead: tokens.cacheRead + cacheReadTokens,
      cacheWrite: tokens.cacheWrite + cacheWriteTokens,
    },
  } satisfies MonthCounts);
}

/** Totals only: no reservation id leaves the object. A month never written is all zeros. */
export function summary(storage: LedgerStorage, month: string): MonthSummary {
  const days: MonthSummary['days'] = {};
  let spentMicroUsd = 0;
  let reservedMicroUsd = 0;
  for (const [key, value] of storage.list({ prefix: `${DAY_PREFIX}${month}-` })) {
    const record = asDayRecord(value);
    const reserved = Object.values(record.open).reduce((total, amount) => total + amount, 0);
    days[key.slice(DAY_PREFIX.length)] = {
      spentMicroUsd: record.spentMicroUsd,
      reservedMicroUsd: reserved,
    };
    spentMicroUsd += record.spentMicroUsd;
    reservedMicroUsd += reserved;
  }
  return { month, spentMicroUsd, reservedMicroUsd, days, ...readCounts(storage) };
}

/** An own key only: a plain lookup of an absent one can find `Object.prototype`'s member. */
function own<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function readCounts(storage: LedgerStorage): MonthCounts {
  const value = storage.get(COUNTS_KEY);
  if (value === undefined) {
    return {
      requests: {},
      modelCalls: 0,
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    };
  }
  // Malformed throws, as a malformed day record does: overwriting it would lose the month's counts.
  if (!isMonthCounts(value)) throw new Error('ledger: the stored counts are malformed');
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMonthCounts(value: unknown): value is MonthCounts {
  if (!isRecord(value) || !isAmount(value.modelCalls)) return false;
  const { requests, tokens } = value;
  return (
    isRecord(requests) &&
    Object.values(requests).every(
      (outcomes) => isRecord(outcomes) && Object.values(outcomes).every(isAmount),
    ) &&
    isRecord(tokens) &&
    [tokens.input, tokens.output, tokens.cacheRead, tokens.cacheWrite].every(isAmount)
  );
}

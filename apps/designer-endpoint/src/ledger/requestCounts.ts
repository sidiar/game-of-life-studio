import { utcMonth } from '../utcTime';
import type { CountedRequest, MonthSummary } from './countsCore';
import { ledgerInstance, type LedgerNamespace } from './ledgerNamespace';

/** The month's counts, as the pipeline sees them (RFC-009 Decision 9). */
export interface RequestCounts {
  /** Counted in the month the request STARTED in, whatever the month is when it ends. */
  record(startedAt: number, entry: CountedRequest): Promise<void>;
  /** `month` is `YYYY-MM`. */
  summary(month: string): Promise<MonthSummary>;
}

export function createRequestCounts(namespace: LedgerNamespace): RequestCounts {
  return {
    record: (startedAt, entry) =>
      namespace.getByName(ledgerInstance(utcMonth(startedAt))).recordRequest(entry),
    summary: (month) => namespace.getByName(ledgerInstance(month)).summary(month),
  };
}

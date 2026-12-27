import type { VisitVerdict, VisitorLimits } from '../visitors/visitorCore';
import type { CountedRequest, MonthSummary } from './countsCore';
import type {
  ReservationHandle,
  ReserveRequest,
  ReserveResult,
  SettleEnd,
  Verdict,
} from './ledgerCore';

/**
 * What the Worker calls on the `LEDGER` namespace: the `DesignerLedger` class's RPC methods, as
 * the Worker sees them through a stub. Narrower than `DurableObjectNamespace<DesignerLedger>` so
 * the node suite can stand an in-memory one in its place (`test/fakePorts.ts`), and so every
 * argument that crosses to the object is visible in one type: no visitor token, no client IP.
 */
export interface LedgerNamespace {
  getByName(name: string): LedgerStub;
}

export interface LedgerStub {
  reserve(request: ReserveRequest): Promise<ReserveResult>;
  settle(handle: ReservationHandle, end: SettleEnd): Promise<boolean>;
  peek(request: ReserveRequest): Promise<Verdict>;
  recordVisit(visitorKey: string, now: number, limits: VisitorLimits): Promise<VisitVerdict>;
  recordRequest(entry: CountedRequest): Promise<void>;
  summary(month: string): Promise<MonthSummary>;
}

/** The instance that holds the visitor windows; the month instances are `ledger:<YYYY-MM>`. */
export const VISITORS_INSTANCE = 'visitors';

export function ledgerInstance(month: string): string {
  return `ledger:${month}`;
}

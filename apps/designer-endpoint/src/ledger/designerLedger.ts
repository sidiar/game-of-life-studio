import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { recordVisit, runSweep, scheduleSweep, type VisitorLimits } from '../visitors/visitorCore';
import { recordRequest, summary, type CountedRequest } from './countsCore';
import {
  peek,
  reserve,
  settle,
  type ReservationHandle,
  type ReserveRequest,
  type SettleEnd,
} from './ledgerCore';

/**
 * The one Durable Object class (RFC-009 Decision 1), in two roles by instance name: `ledger:<YYYY-MM>`
 * holds a month's spend and request counts, and `visitors` holds the visitor windows. A class because
 * the platform requires one; it holds no logic and no branch. Each method forwards to a pure core with the
 * SQLite-backed object's synchronous key-value storage, and the cores' synchronous read-decide-write
 * is what makes the caps hold under concurrent calls. Any branch that appears here belongs in a core
 * (this file is outside the node suite's coverage, and the runtime suite exercises it).
 */
export class DesignerLedger extends DurableObject<Env> {
  reserve(request: ReserveRequest) {
    return reserve(this.ctx.storage.kv, request);
  }

  settle(handle: ReservationHandle, end: SettleEnd) {
    return settle(this.ctx.storage.kv, handle, end);
  }

  peek(request: ReserveRequest) {
    return peek(this.ctx.storage.kv, request);
  }

  async recordVisit(visitorKey: string, now: number, limits: VisitorLimits) {
    const verdict = recordVisit(this.ctx.storage.kv, visitorKey, now, limits);
    await scheduleSweep(this.ctx.storage, now);
    return verdict;
  }

  recordRequest(entry: CountedRequest) {
    return recordRequest(this.ctx.storage.kv, entry);
  }

  summary(month: string) {
    return summary(this.ctx.storage.kv, month);
  }

  /** The one place that reads the clock itself: the platform calls an alarm with no time. */
  async alarm() {
    await runSweep(this.ctx.storage.kv, this.ctx.storage, Date.now());
  }
}

import {
  msUntilNextUtcDay,
  msUntilNextUtcMonth,
  retryAfterSeconds,
  utcDay,
  utcMonth,
} from '../utcTime';

// The spend ledger's rules (RFC-009 Decision 1), as pure functions over the Durable Object's
// synchronous key-value storage. The class in `designerLedger.ts` only forwards to these.
//
// ⚠️ Every function here is SYNCHRONOUS, with no `await` between its read and its write. A Durable
// Object runs one call at a time up to its first `await`, so a function that reads, decides and
// writes without one is atomic by construction: that is the whole of the cap's guarantee. An
// `await` between the cap check and the write breaks the cap while every single-request test stays
// green; `ledgerCore.test.ts` and the runtime suite's concurrent reservations are there to catch it.

/** The subset of the SQLite-backed object's `ctx.storage.kv` the cores use. */
export interface LedgerStorage {
  get(key: string): unknown;
  put(key: string, value: unknown): void;
  delete(key: string): boolean;
  list(options: { prefix: string }): Iterable<[string, unknown]>;
}

/**
 * One UTC day of a month's instance, under `day:<YYYY-MM-DD>`: what was spent, and the amount of
 * each reservation not yet settled. Nothing else is stored; the day's and the month's totals are
 * derived on each call from the at most 31 values.
 */
export interface DayRecord {
  spentMicroUsd: number;
  open: Record<string, number>;
}

/** What the caller keeps to settle a reservation: the instance (`month`), the day and the id. */
export interface ReservationHandle {
  month: string;
  day: string;
  id: string;
}

/** The caps travel with each call from the Worker's configuration; the object holds none. */
export interface Caps {
  dailyCapMicroUsd: number;
  monthlyCapMicroUsd: number;
}

export interface ReserveRequest extends Caps {
  now: number;
  amountMicroUsd: number;
}

export type Verdict = { allowed: true } | { allowed: false; retryAfterSeconds: number };
export type ReserveResult =
  { granted: true; handle: ReservationHandle } | { granted: false; retryAfterSeconds: number };

/**
 * How a reservation ends. Which one applies is the provider designer's call (Story 8.4):
 * `usage` when the provider reported it, `rejected` when it refused the call with an error
 * response or the call was never sent, `no_usage` when the call ended any other way (a timeout, a
 * dropped connection).
 */
export type SettleEnd =
  { kind: 'usage'; actualMicroUsd: number } | { kind: 'rejected' } | { kind: 'no_usage' };

export const DAY_PREFIX = 'day:';

/** `reserve`'s verdict without the write. `GET /v1/status` asks it with its probe amount. */
export function peek(storage: LedgerStorage, request: ReserveRequest): Verdict {
  checkRequest(request);
  const { now, amountMicroUsd } = request;
  const { dayTotal, monthTotal } = totals(storage, now);
  // The month first: when it refuses, the wait is to the next month even if the day refuses too.
  if (monthTotal + amountMicroUsd > request.monthlyCapMicroUsd) {
    return { allowed: false, retryAfterSeconds: retryAfterSeconds(msUntilNextUtcMonth(now)) };
  }
  if (dayTotal + amountMicroUsd > request.dailyCapMicroUsd) {
    return { allowed: false, retryAfterSeconds: retryAfterSeconds(msUntilNextUtcDay(now)) };
  }
  return { allowed: true };
}

/**
 * Reserve a call's worst-case cost before it starts, or refuse it when `spent + reserved + amount`
 * would pass the daily or the monthly cap ("would pass": reaching a cap exactly is allowed).
 */
export function reserve(storage: LedgerStorage, request: ReserveRequest): ReserveResult {
  const verdict = peek(storage, request);
  if (!verdict.allowed) return { granted: false, retryAfterSeconds: verdict.retryAfterSeconds };
  const day = utcDay(request.now);
  const record = readDay(storage, day) ?? { spentMicroUsd: 0, open: {} };
  const id = crypto.randomUUID();
  writeDay(storage, day, {
    spentMicroUsd: record.spentMicroUsd,
    open: { ...record.open, [id]: request.amountMicroUsd },
  });
  return { granted: true, handle: { month: utcMonth(request.now), day, id } };
}

/**
 * Settle a reservation in the day it was made in, whatever the clock says now (the caller
 * addresses the month's instance by `handle.month`). A reservation never settled stays open for
 * ever and counts against both caps exactly as spending does: the Worker stopping between reserve
 * and settle errs on the side of the cap. `usage` is not clamped to the reservation: the ledger
 * may read higher than the bound, never lower. An unknown or already settled id is a no-op
 * (`false`). Nothing is ever deleted from a month's instance: it is kept, for the operator.
 */
export function settle(storage: LedgerStorage, handle: ReservationHandle, end: SettleEnd): boolean {
  const record = readDay(storage, handle.day);
  if (record === undefined || !Object.hasOwn(record.open, handle.id)) return false;
  const { [handle.id]: reserved = 0, ...open } = record.open;
  let spentMicroUsd = record.spentMicroUsd;
  if (end.kind === 'usage') {
    checkAmount(end.actualMicroUsd);
    spentMicroUsd += end.actualMicroUsd;
  } else if (end.kind === 'no_usage') {
    spentMicroUsd += reserved;
  }
  writeDay(storage, handle.day, { spentMicroUsd, open });
  return true;
}

function totals(storage: LedgerStorage, now: number): { dayTotal: number; monthTotal: number } {
  const today = `${DAY_PREFIX}${utcDay(now)}`;
  let dayTotal = 0;
  let monthTotal = 0;
  // Only `now`'s own month's days, by key: the totals cannot include another month's whatever
  // instance this storage belongs to.
  for (const [key, value] of storage.list({ prefix: `${DAY_PREFIX}${utcMonth(now)}-` })) {
    const record = asDayRecord(value);
    const total = record.spentMicroUsd + sum(Object.values(record.open));
    monthTotal += total;
    if (key === today) dayTotal = total;
  }
  return { dayTotal, monthTotal };
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function readDay(storage: LedgerStorage, day: string): DayRecord | undefined {
  const value = storage.get(`${DAY_PREFIX}${day}`);
  return value === undefined ? undefined : asDayRecord(value);
}

function writeDay(storage: LedgerStorage, day: string, record: DayRecord): void {
  storage.put(`${DAY_PREFIX}${day}`, record);
}

/**
 * A stored value that is not a day record THROWS: the caller answers `unavailable`, which spends
 * nothing. Reading it as zero would let calls through past whatever it held.
 */
export function asDayRecord(value: unknown): DayRecord {
  if (typeof value === 'object' && value !== null && 'spentMicroUsd' in value && 'open' in value) {
    const { spentMicroUsd, open } = value;
    if (
      isAmount(spentMicroUsd) &&
      typeof open === 'object' &&
      open !== null &&
      !Array.isArray(open) &&
      Object.values(open).every(isAmount)
    ) {
      return { spentMicroUsd, open: open as Record<string, number> };
    }
  }
  throw new Error('ledger: a stored day record is malformed');
}

export function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function checkAmount(value: number): void {
  if (!isAmount(value)) throw new Error('ledger: an amount is not a non-negative integer');
}

/** A cap of zero or a fractional amount is a caller's bug: refuse loudly rather than guess. */
function checkRequest({
  now,
  amountMicroUsd,
  dailyCapMicroUsd,
  monthlyCapMicroUsd,
}: ReserveRequest) {
  checkAmount(amountMicroUsd);
  if (!Number.isFinite(now) || !(dailyCapMicroUsd > 0) || !(monthlyCapMicroUsd > 0)) {
    throw new Error('ledger: a reservation request is malformed');
  }
  checkAmount(dailyCapMicroUsd);
  checkAmount(monthlyCapMicroUsd);
}

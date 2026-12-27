// UTC calendar arithmetic for the caps and the visitor windows. `now` is always a parameter (epoch
// milliseconds): the Worker takes one `Date.now()` per call and derives the ledger instance, the
// day and the retry time from that one value, so the three can never disagree at a boundary.

/** `YYYY-MM-DD` of `now`'s UTC day. */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** `YYYY-MM` of `now`'s UTC month: the name of that month's ledger instance. */
export function utcMonth(now: number): string {
  return new Date(now).toISOString().slice(0, 7);
}

/** Epoch milliseconds of the next UTC midnight after `now` (a `now` AT midnight: the one after). */
export function nextUtcDayStart(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
}

export function msUntilNextUtcDay(now: number): number {
  return nextUtcDayStart(now) - now;
}

/** `Date.UTC` carries month 12 into January of the next year. */
export function msUntilNextUtcMonth(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) - now;
}

/**
 * Whole seconds, rounded up and at least 1: a client told `0` would retry at once and be refused
 * again, and one told a second too few would be refused once more before the window passed.
 */
export function retryAfterSeconds(ms: number): number {
  return Math.max(1, Math.ceil(ms / 1000));
}

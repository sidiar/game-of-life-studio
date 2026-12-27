import type { LedgerStorage } from '../ledger/ledgerCore';
import type { Limits } from '../limits';
import { msUntilNextUtcDay, nextUtcDayStart, retryAfterSeconds } from '../utcTime';

// The per-visitor limits (RFC-009 Decision 1): a sliding 10-minute window and the UTC day, kept in
// the `visitors` instance as `v:<key>` → the ascending timestamps of that visitor's ALLOWED
// requests. `<key>` is the salted HMAC of the token (`visitorKey.ts`); the token never reaches
// this module (Decision L.4). Synchronous for the reason `ledgerCore.ts` gives: no `await` between
// the count and the write.

export const TEN_MINUTES_MS = 10 * 60 * 1000;
const VISITOR_PREFIX = 'v:';

export type VisitorLimits = Pick<Limits, 'visitorLimit10Min' | 'visitorLimitDay'>;
export type VisitVerdict = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Count the visit against both windows and record it if both allow it. A REFUSED request is not
 * recorded (and nothing is written): a client that keeps retrying must recover once the window
 * passes, not keep itself locked out.
 */
export function recordVisit(
  storage: LedgerStorage,
  visitorKey: string,
  now: number,
  limits: VisitorLimits,
): VisitVerdict {
  checkLimits(limits);
  // A `now` that is not a finite number would pass both window filters as "nothing in the window",
  // be allowed, and be stored where every later read of the key throws. `Date.now()` never is one.
  if (!Number.isFinite(now)) throw new Error('visitors: now is malformed');
  const key = `${VISITOR_PREFIX}${visitorKey}`;
  const kept = live(readTimestamps(storage.get(key)), now);
  const tenMinute = kept.filter((t) => inTenMinuteWindow(t, now));
  const today = kept.filter((t) => inDayWindow(t, now));
  const waits: number[] = [];
  // The count drops below the limit when this one leaves the window: the oldest when the count is
  // AT the limit, a later one when it is above it (the limit was lowered by a deploy since).
  const freeing = tenMinute[tenMinute.length - limits.visitorLimit10Min];
  if (freeing !== undefined) waits.push(freeing + TEN_MINUTES_MS - now);
  if (today.length >= limits.visitorLimitDay) waits.push(msUntilNextUtcDay(now));
  if (waits.length > 0) {
    return { allowed: false, retryAfterSeconds: retryAfterSeconds(Math.max(...waits)) };
  }
  storage.put(
    key,
    [...kept, now].sort((a, b) => a - b),
  );
  return { allowed: true };
}

/**
 * The alarm's work: delete every visitor key with nothing left in either window, and drop the
 * timestamps that have left both from the rest. Returns whether any key remains, i.e. whether a
 * next alarm is needed (Decision L.4: a key is deleted at the first sweep after its longest
 * window, the UTC day, has ended, which is at most 10 minutes after it). A MALFORMED entry is
 * deleted, not thrown on: a throw here would stop the sweep at that key on every retry, and every
 * key after it would then never be deleted. `recordVisit` still throws on one until the sweep has
 * removed it.
 */
export function sweepVisitors(storage: LedgerStorage, now: number): { remaining: boolean } {
  let remaining = false;
  for (const [key, value] of storage.list({ prefix: VISITOR_PREFIX })) {
    const stored = isTimestamps(value) ? value : [];
    const kept = live(stored, now);
    if (kept.length === 0) {
      storage.delete(key);
    } else {
      remaining = true;
      if (kept.length !== stored.length) storage.put(key, kept);
    }
  }
  return { remaining };
}

/**
 * When the next sweep should run after `now`: the next UTC midnight plus 10 minutes, the first
 * moment every timestamp of `now`'s day is outside both windows.
 */
export function nextSweepAt(now: number): number {
  return nextUtcDayStart(now) + TEN_MINUTES_MS;
}

function live(timestamps: number[], now: number): number[] {
  return timestamps.filter((t) => inTenMinuteWindow(t, now) || inDayWindow(t, now));
}

function inTenMinuteWindow(t: number, now: number): boolean {
  return t > now - TEN_MINUTES_MS;
}

/** The day window resets at UTC midnight, like the daily cap. */
function inDayWindow(t: number, now: number): boolean {
  return t >= nextUtcDayStart(now) - 86_400_000;
}

/**
 * A limit that is not a positive integer THROWS (the caller answers `unavailable`), as the ledger
 * does on a malformed cap. The limits arrive as an argument of each call: with a zero, a fraction
 * or a `NaN`, the two comparisons in `recordVisit` would refuse nothing. `parseLimits` never
 * produces one; this is the object's own check.
 */
function checkLimits({ visitorLimit10Min, visitorLimitDay }: VisitorLimits) {
  if (![visitorLimit10Min, visitorLimitDay].every((n) => Number.isSafeInteger(n) && n > 0)) {
    throw new Error('visitors: a limit is malformed');
  }
}

/** A stored value that is not a list of times THROWS (the caller answers `unavailable`). */
function readTimestamps(value: unknown): number[] {
  if (value === undefined) return [];
  if (isTimestamps(value)) return value;
  throw new Error('visitors: a stored visitor entry is malformed');
}

function isTimestamps(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((t) => typeof t === 'number' && Number.isFinite(t));
}

/** The object's one alarm, as the cores see it (`ctx.storage`'s `getAlarm` / `setAlarm`). */
export interface AlarmClock {
  getAlarm(): Promise<number | null>;
  setAlarm(scheduledTime: number): Promise<void>;
}

/**
 * After a visit: set the sweep for `now`'s day when no alarm is set. An alarm already set is
 * earlier or equal (it was set for a day no later than `now`'s), so it is kept: the sweep it runs
 * sets the next one if keys remain. The visit itself was already written, synchronously, before
 * this first `await`.
 */
export async function scheduleSweep(alarms: AlarmClock, now: number): Promise<void> {
  if ((await alarms.getAlarm()) === null) await alarms.setAlarm(nextSweepAt(now));
}

/**
 * The alarm handler's work: sweep, and set the next alarm only while a key remains. A throw is
 * left to escape: the platform retries a failed alarm.
 */
export async function runSweep(
  storage: LedgerStorage,
  alarms: AlarmClock,
  now: number,
): Promise<void> {
  if (sweepVisitors(storage, now).remaining) await alarms.setAlarm(nextSweepAt(now));
}

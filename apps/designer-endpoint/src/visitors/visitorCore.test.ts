import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../../test/memoryStorage';
import {
  nextSweepAt,
  recordVisit,
  runSweep,
  scheduleSweep,
  sweepVisitors,
  TEN_MINUTES_MS,
  type VisitorLimits,
} from './visitorCore';

const at = (iso: string) => Date.parse(iso);
const LIMITS: VisitorLimits = { visitorLimit10Min: 10, visitorLimitDay: 60 };
const KEY = 'a'.repeat(64);
const NOW = at('2026-12-24T12:00:00.000Z');

function visits(storage = createMemoryStorage(), times: number[], key = KEY, limits = LIMITS) {
  return { storage, verdicts: times.map((t) => recordVisit(storage, key, t, limits)) };
}

describe('recordVisit, the 10-minute window', () => {
  it('passes the 10th request and refuses the 11th until the oldest leaves the window', () => {
    const times = Array.from({ length: 11 }, (_, i) => NOW + i * 1000);
    const { verdicts, storage } = visits(undefined, times);
    expect(verdicts.slice(0, 10).every((v) => v.allowed)).toBe(true);
    // The oldest (NOW) leaves at NOW + 10 min; the 11th came at NOW + 10 s.
    expect(verdicts[10]).toEqual({ allowed: false, retryAfterSeconds: 590 });
    // Not recorded: the stored list is the ten allowed ones.
    expect(storage.get(`v:${KEY}`)).toEqual(times.slice(0, 10));
  });

  it('slides: once the oldest has left, one more passes', () => {
    const storage = createMemoryStorage();
    visits(
      storage,
      Array.from({ length: 10 }, (_, i) => NOW + i * 1000),
    );
    expect(recordVisit(storage, KEY, NOW + TEN_MINUTES_MS - 1, LIMITS).allowed).toBe(false);
    expect(recordVisit(storage, KEY, NOW + TEN_MINUTES_MS, LIMITS)).toEqual({ allowed: true });
    expect(recordVisit(storage, KEY, NOW + TEN_MINUTES_MS + 1, LIMITS).allowed).toBe(false);
  });

  it('lets a refused client recover when the window passes, however often it retried', () => {
    const storage = createMemoryStorage();
    visits(
      storage,
      Array.from({ length: 10 }, () => NOW),
    );
    for (let i = 1; i < 600; i++) recordVisit(storage, KEY, NOW + i * 1000, LIMITS);
    expect(recordVisit(storage, KEY, NOW + TEN_MINUTES_MS, LIMITS).allowed).toBe(true);
  });

  it('counts each visitor key on its own', () => {
    const storage = createMemoryStorage();
    visits(
      storage,
      Array.from({ length: 10 }, () => NOW),
    );
    expect(recordVisit(storage, 'b'.repeat(64), NOW, LIMITS).allowed).toBe(true);
  });
});

describe('recordVisit, the UTC day', () => {
  // Six per hour stays under the 10-minute limit; the 61st falls at 10:00 UTC.
  const hourly = (start: number, n: number) =>
    Array.from({ length: n }, (_, i) => start + i * 10 * 60_000 + 1);

  it('passes the 60th request of a UTC day and refuses the 61st until midnight', () => {
    const { verdicts, storage } = visits(undefined, hourly(at('2026-12-24T00:00:00Z'), 61));
    expect(verdicts.slice(0, 60).every((v) => v.allowed)).toBe(true);
    expect(verdicts[60]).toEqual({ allowed: false, retryAfterSeconds: 14 * 3600 });
    expect((storage.get(`v:${KEY}`) as number[]).length).toBe(60);
  });

  it('resets at UTC midnight', () => {
    const storage = createMemoryStorage();
    visits(storage, hourly(at('2026-12-24T00:00:00Z'), 60));
    expect(recordVisit(storage, KEY, at('2026-12-24T23:59:59.999Z'), LIMITS).allowed).toBe(false);
    expect(recordVisit(storage, KEY, at('2026-12-25T00:00:00.000Z'), LIMITS)).toEqual({
      allowed: true,
    });
  });

  it('gives the longer wait when both windows refuse', () => {
    const limits = { visitorLimit10Min: 3, visitorLimitDay: 3 };
    const late = at('2026-12-24T23:55:00Z');
    const { verdicts } = visits(undefined, [late, late, late, late + 1000], KEY, limits);
    // 10-minute: 10 min − 1 s = 599 s; the day: 5 min − 1 s = 299 s.
    expect(verdicts[3]).toEqual({ allowed: false, retryAfterSeconds: 599 });
    const early = at('2026-12-24T12:00:00Z');
    const { verdicts: midday } = visits(
      undefined,
      [early, early, early, early + 1000],
      KEY,
      limits,
    );
    expect(midday[3]).toEqual({ allowed: false, retryAfterSeconds: 12 * 3600 - 1 });
  });

  it("keeps yesterday's last ten minutes in the 10-minute window across midnight", () => {
    const storage = createMemoryStorage();
    visits(
      storage,
      Array.from({ length: 10 }, () => at('2026-12-24T23:58:00Z')),
    );
    expect(recordVisit(storage, KEY, at('2026-12-25T00:00:00Z'), LIMITS)).toEqual({
      allowed: false,
      retryAfterSeconds: 8 * 60,
    });
  });

  it('drops timestamps outside both windows when it writes', () => {
    const storage = createMemoryStorage();
    visits(storage, [at('2026-12-23T10:00:00Z'), at('2026-12-24T09:00:00Z')]);
    recordVisit(storage, KEY, NOW, LIMITS);
    expect(storage.get(`v:${KEY}`)).toEqual([at('2026-12-24T09:00:00Z'), NOW]);
  });

  it('throws on a malformed stored entry rather than reading it as empty', () => {
    for (const value of [7, ['1'], [Number.NaN], { length: 0 }]) {
      const storage = createMemoryStorage();
      storage.put(`v:${KEY}`, value);
      expect(() => recordVisit(storage, KEY, NOW, LIMITS)).toThrow('malformed');
    }
  });

  it('throws on a time that is not a finite number, writing nothing', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const storage = createMemoryStorage();
      expect(() => recordVisit(storage, KEY, bad, LIMITS)).toThrow('now is malformed');
      expect(storage.entries()).toEqual([]);
    }
  });

  it('throws on a limit that is not a positive integer, writing nothing', () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      for (const limits of [
        { ...LIMITS, visitorLimit10Min: bad },
        { ...LIMITS, visitorLimitDay: bad },
      ]) {
        const storage = createMemoryStorage();
        expect(() => recordVisit(storage, KEY, NOW, limits)).toThrow('a limit is malformed');
        expect(storage.entries()).toEqual([]);
      }
    }
  });

  it('tells a visitor above a lowered limit to wait for the request that frees a place', () => {
    // 5 requests a minute apart under a limit of 10, then the limit is lowered to 3 by a deploy:
    // the count is below 3 only once the THIRD oldest has left the window, not the oldest.
    const start = at('2026-12-24T12:00:00Z');
    const storage = createMemoryStorage();
    visits(
      storage,
      Array.from({ length: 5 }, (_, i) => start + i * 60_000),
    );
    const lowered = { visitorLimit10Min: 3, visitorLimitDay: 60 };
    const now = start + 5 * 60_000;
    expect(recordVisit(storage, KEY, now, lowered)).toEqual({
      allowed: false,
      retryAfterSeconds: 7 * 60,
    });
    // One millisecond before that it is still refused, and at it the request passes.
    expect(recordVisit(storage, KEY, start + 12 * 60_000 - 1, lowered).allowed).toBe(false);
    expect(recordVisit(storage, KEY, start + 12 * 60_000, lowered).allowed).toBe(true);
  });
});

describe('sweepVisitors', () => {
  it('deletes a malformed entry and still sweeps the keys after it', () => {
    for (const value of [7, ['1'], [Number.NaN], { length: 0 }]) {
      const storage = createMemoryStorage();
      const sweep = at('2026-12-25T00:10:00Z');
      storage.put('v:broken', value);
      visits(storage, [at('2026-12-24T23:59:00Z')], 'gone');
      visits(storage, [at('2026-12-25T00:09:00Z')], 'kept');
      expect(sweepVisitors(storage, sweep)).toEqual({ remaining: true });
      expect(storage.entries()).toEqual([['v:kept', [at('2026-12-25T00:09:00Z')]]]);
    }
  });

  it('removes exactly the keys with nothing left in either window', () => {
    const storage = createMemoryStorage();
    const sweep = at('2026-12-25T00:10:00Z');
    visits(storage, [at('2026-12-24T23:59:00Z')], 'gone');
    visits(storage, [at('2026-12-24T23:00:00Z'), at('2026-12-25T00:05:00Z')], 'pruned');
    visits(storage, [at('2026-12-25T00:09:00Z')], 'kept');
    storage.put('other', 1);
    expect(sweepVisitors(storage, sweep)).toEqual({ remaining: true });
    expect(storage.entries()).toEqual([
      ['other', 1],
      ['v:kept', [at('2026-12-25T00:09:00Z')]],
      ['v:pruned', [at('2026-12-25T00:05:00Z')]],
    ]);
  });

  it('reports no key remaining when it removed them all', () => {
    const storage = createMemoryStorage();
    visits(storage, [at('2026-12-24T23:59:59.999Z')], 'x');
    expect(sweepVisitors(storage, nextSweepAt(at('2026-12-24T23:59:59.999Z')))).toEqual({
      remaining: false,
    });
    expect(storage.entries()).toEqual([]);
    expect(sweepVisitors(storage, NOW)).toEqual({ remaining: false });
  });
});

describe('nextSweepAt', () => {
  it('is the next UTC midnight plus ten minutes: every timestamp of the day has left both windows', () => {
    const last = at('2026-12-24T23:59:59.999Z');
    expect(nextSweepAt(at('2026-12-24T00:00:00Z'))).toBe(at('2026-12-25T00:10:00Z'));
    expect(nextSweepAt(last)).toBe(at('2026-12-25T00:10:00Z'));
    const storage = createMemoryStorage();
    visits(storage, [last]);
    expect(sweepVisitors(storage, last + TEN_MINUTES_MS - 1)).toEqual({ remaining: true });
    expect(sweepVisitors(storage, nextSweepAt(last))).toEqual({ remaining: false });
  });
});

describe('the sweep alarm', () => {
  function clock(initial: number | null) {
    const set: number[] = [];
    let current = initial;
    return {
      set,
      alarms: {
        getAlarm: async () => current,
        setAlarm: async (at: number) => {
          set.push(at);
          current = at;
        },
      },
    };
  }

  it('is set after a visit only when none is set', async () => {
    const none = clock(null);
    await scheduleSweep(none.alarms, NOW);
    await scheduleSweep(none.alarms, NOW + 1000);
    expect(none.set).toEqual([at('2026-12-25T00:10:00Z')]);
    const already = clock(at('2026-12-24T00:10:00Z'));
    await scheduleSweep(already.alarms, NOW);
    expect(already.set).toEqual([]);
  });

  it('sets the next alarm after a sweep only while a key remains', async () => {
    const storage = createMemoryStorage();
    visits(storage, [at('2026-12-24T23:00:00Z')], 'gone');
    visits(storage, [at('2026-12-25T00:05:00Z')], 'kept');
    const run = clock(null);
    await runSweep(storage, run.alarms, at('2026-12-25T00:10:00Z'));
    expect(run.set).toEqual([at('2026-12-26T00:10:00Z')]);
    await runSweep(storage, run.alarms, at('2026-12-26T00:10:00Z'));
    expect(run.set).toHaveLength(1);
    expect(storage.entries()).toEqual([]);
  });
});

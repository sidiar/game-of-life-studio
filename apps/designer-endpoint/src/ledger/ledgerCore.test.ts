import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../../test/memoryStorage';
import { peek, reserve, settle, type Caps, type DayRecord, type LedgerStorage } from './ledgerCore';

const at = (iso: string) => Date.parse(iso);
const NOW = at('2026-12-24T12:00:00.000Z');
const CAPS: Caps = { dailyCapMicroUsd: 500_000, monthlyCapMicroUsd: 5_000_000 };
const SECONDS_TO_MIDNIGHT = 12 * 3600;
const SECONDS_TO_JANUARY = 7 * 86_400 + SECONDS_TO_MIDNIGHT;

function day(storage: LedgerStorage, name: string): DayRecord | undefined {
  return storage.get(`day:${name}`) as DayRecord | undefined;
}

function granted(storage: LedgerStorage, amountMicroUsd: number, now = NOW, caps = CAPS) {
  const result = reserve(storage, { now, amountMicroUsd, ...caps });
  if (!result.granted) throw new Error('expected a granted reservation');
  return result.handle;
}

describe('reserve', () => {
  it('records the amount as open in the UTC day it was made in, and returns its handle', () => {
    const storage = createMemoryStorage();
    const handle = granted(storage, 61_440);
    expect(handle).toEqual({ month: '2026-12', day: '2026-12-24', id: expect.any(String) });
    expect(day(storage, '2026-12-24')).toEqual({ spentMicroUsd: 0, open: { [handle.id]: 61_440 } });
  });

  it('grants up to the daily cap exactly and refuses a micro-USD past it until midnight', () => {
    const storage = createMemoryStorage();
    granted(storage, 300_000);
    granted(storage, 200_000);
    expect(reserve(storage, { now: NOW, amountMicroUsd: 1, ...CAPS })).toEqual({
      granted: false,
      retryAfterSeconds: SECONDS_TO_MIDNIGHT,
    });
    expect(granted(storage, 1, at('2026-12-25T00:00:00.000Z')).day).toBe('2026-12-25');
  });

  it('refuses by the monthly cap across days, until the next month', () => {
    const storage = createMemoryStorage();
    for (let d = 1; d <= 10; d++) {
      granted(storage, 500_000, at(`2026-12-${String(d).padStart(2, '0')}T08:00:00Z`));
    }
    expect(reserve(storage, { now: NOW, amountMicroUsd: 1, ...CAPS })).toEqual({
      granted: false,
      retryAfterSeconds: SECONDS_TO_JANUARY,
    });
    expect(granted(storage, 1, at('2027-01-01T00:00:00.000Z')).month).toBe('2027-01');
  });

  it("gives the month's wait when both caps refuse", () => {
    const storage = createMemoryStorage();
    granted(storage, 500_000, NOW, { dailyCapMicroUsd: 500_000, monthlyCapMicroUsd: 500_000 });
    const refused = reserve(storage, {
      now: NOW,
      amountMicroUsd: 1,
      dailyCapMicroUsd: 500_000,
      monthlyCapMicroUsd: 500_000,
    });
    expect(refused).toEqual({ granted: false, retryAfterSeconds: SECONDS_TO_JANUARY });
  });

  it("counts only the current month's days, whatever else the storage holds", () => {
    const storage = createMemoryStorage();
    granted(storage, 500_000, at('2026-11-30T23:00:00Z'), { ...CAPS, monthlyCapMicroUsd: 500_000 });
    expect(
      reserve(storage, { now: NOW, amountMicroUsd: 500_000, ...CAPS, monthlyCapMicroUsd: 500_000 })
        .granted,
    ).toBe(true);
  });

  it('refuses an amount above a cap on its own, and grants a zero amount under a full cap', () => {
    const storage = createMemoryStorage();
    expect(reserve(storage, { now: NOW, amountMicroUsd: 500_001, ...CAPS }).granted).toBe(false);
    granted(storage, 500_000);
    expect(reserve(storage, { now: NOW, amountMicroUsd: 0, ...CAPS }).granted).toBe(true);
  });

  it.each([
    ['a fractional amount', { amountMicroUsd: 0.5 }],
    ['a negative amount', { amountMicroUsd: -1 }],
    ['a zero cap', { dailyCapMicroUsd: 0 }],
    ['a fractional cap', { monthlyCapMicroUsd: 1.5 }],
    ['a time that is not a number', { now: Number.NaN }],
  ])('throws on %s, writing nothing', (_label, override) => {
    const storage = createMemoryStorage();
    expect(() => reserve(storage, { now: NOW, amountMicroUsd: 1, ...CAPS, ...override })).toThrow();
    expect(storage.entries()).toEqual([]);
  });

  it('throws on a malformed stored record rather than reading it as zero', () => {
    for (const value of [
      null,
      7,
      { spentMicroUsd: '1', open: {} },
      { spentMicroUsd: 1, open: { a: -1 } },
      { spentMicroUsd: 1, open: null },
      { spentMicroUsd: 1, open: [1, 2] },
      { spentMicroUsd: 1 },
    ]) {
      const storage = createMemoryStorage();
      storage.put('day:2026-12-03', value);
      expect(() => peek(storage, { now: NOW, amountMicroUsd: 1, ...CAPS })).toThrow('malformed');
    }
  });

  it('cannot be overshot by concurrent callers near the cap', async () => {
    const storage = createMemoryStorage();
    granted(storage, 400_000);
    // Room for 100,000; 20 callers of 30,000 each: any interleaving of check and write would grant
    // more than three.
    const results = await Promise.all(
      Array.from({ length: 20 }, async () =>
        reserve(storage, { now: NOW, amountMicroUsd: 30_000, ...CAPS }),
      ),
    );
    expect(results.filter((result) => result.granted)).toHaveLength(3);
  });
});

describe('peek', () => {
  it("gives reserve's verdict and writes nothing", () => {
    const storage = createMemoryStorage();
    granted(storage, 480_000);
    const before = storage.entries();
    expect(peek(storage, { now: NOW, amountMicroUsd: 20_000, ...CAPS })).toEqual({ allowed: true });
    expect(peek(storage, { now: NOW, amountMicroUsd: 20_001, ...CAPS })).toEqual({
      allowed: false,
      retryAfterSeconds: SECONDS_TO_MIDNIGHT,
    });
    expect(peek(createMemoryStorage(), { now: NOW, amountMicroUsd: 0, ...CAPS })).toEqual({
      allowed: true,
    });
    expect(storage.entries()).toEqual(before);
  });
});

describe('settle', () => {
  it.each([
    ['usage, below the reservation', { kind: 'usage', actualMicroUsd: 1234 } as const, 1234],
    [
      'usage, above the reservation (not clamped)',
      { kind: 'usage', actualMicroUsd: 70_000 } as const,
      70_000,
    ],
    ['usage of zero', { kind: 'usage', actualMicroUsd: 0 } as const, 0],
    ['rejected by the provider', { kind: 'rejected' } as const, 0],
    ['ended without usage', { kind: 'no_usage' } as const, 61_440],
  ])('closes the reservation when %s', (_label, end, spent) => {
    const storage = createMemoryStorage();
    const handle = granted(storage, 61_440);
    expect(settle(storage, handle, end)).toBe(true);
    expect(day(storage, '2026-12-24')).toEqual({ spentMicroUsd: spent, open: {} });
  });

  it('counts a reservation never settled against both caps, as spending', () => {
    const storage = createMemoryStorage();
    granted(storage, 500_000);
    expect(peek(storage, { now: NOW, amountMicroUsd: 1, ...CAPS }).allowed).toBe(false);
  });

  it('settles in the day and month the reservation was made in, after midnight', () => {
    const storage = createMemoryStorage();
    const handle = granted(storage, 61_440, at('2026-12-31T23:59:59.999Z'));
    expect(handle).toMatchObject({ month: '2026-12', day: '2026-12-31' });
    granted(storage, 10, at('2027-01-01T00:00:00.001Z'));
    settle(storage, handle, { kind: 'usage', actualMicroUsd: 500 });
    expect(day(storage, '2026-12-31')).toEqual({ spentMicroUsd: 500, open: {} });
    expect(day(storage, '2027-01-01')).toMatchObject({ spentMicroUsd: 0 });
  });

  it('changes nothing on a double settle or an unknown id or day', () => {
    const storage = createMemoryStorage();
    const handle = granted(storage, 61_440);
    const other = granted(storage, 100);
    settle(storage, handle, { kind: 'usage', actualMicroUsd: 1000 });
    const after = storage.entries();
    expect(settle(storage, handle, { kind: 'no_usage' })).toBe(false);
    expect(settle(storage, { ...handle, id: 'nope' }, { kind: 'no_usage' })).toBe(false);
    expect(settle(storage, { ...handle, id: 'toString' }, { kind: 'no_usage' })).toBe(false);
    expect(settle(storage, { ...handle, day: '2026-12-01' }, { kind: 'no_usage' })).toBe(false);
    expect(storage.entries()).toEqual(after);
    expect(day(storage, '2026-12-24')?.open).toEqual({ [other.id]: 100 });
  });

  it('throws on a usage amount that is not a non-negative integer, leaving it open', () => {
    const storage = createMemoryStorage();
    const handle = granted(storage, 61_440);
    expect(() => settle(storage, handle, { kind: 'usage', actualMicroUsd: -1 })).toThrow();
    expect(day(storage, '2026-12-24')?.open).toEqual({ [handle.id]: 61_440 });
  });
});

describe('the cap, over any sequence of operations', () => {
  type Op =
    | { kind: 'reserve'; amount: number; dayOffset: number }
    | { kind: 'settle'; pick: number; end: 'usage' | 'rejected' | 'no_usage'; actual: number };
  const op: fc.Arbitrary<Op> = fc.oneof(
    fc.record({
      kind: fc.constant('reserve' as const),
      amount: fc.integer({ min: 0, max: 200_000 }),
      dayOffset: fc.integer({ min: 0, max: 40 }),
    }),
    fc.record({
      kind: fc.constant('settle' as const),
      pick: fc.nat(),
      end: fc.constantFrom('usage' as const, 'rejected' as const, 'no_usage' as const),
      actual: fc.integer({ min: 0, max: 300_000 }),
    }),
  );

  it('never passes a cap because of a granted reservation, and never under-reads spending', () => {
    const start = at('2026-12-01T06:00:00Z');
    const caps = { dailyCapMicroUsd: 400_000, monthlyCapMicroUsd: 1_000_000 };
    fc.assert(
      fc.property(fc.array(op, { maxLength: 60 }), (ops) => {
        const storage = createMemoryStorage();
        const handles: { handle: ReturnType<typeof granted>; amount: number }[] = [];
        const settledCost = new Map<string, number>();
        const totalsOf = (now: number) => {
          let dayTotal = 0;
          let monthTotal = 0;
          const today = `day:${new Date(now).toISOString().slice(0, 10)}`;
          for (const [key, value] of storage.list({
            prefix: `day:${new Date(now).toISOString().slice(0, 7)}-`,
          })) {
            const record = value as DayRecord;
            const total =
              record.spentMicroUsd + Object.values(record.open).reduce((a, b) => a + b, 0);
            monthTotal += total;
            if (key === today) dayTotal = total;
          }
          return { dayTotal, monthTotal };
        };
        for (const step of ops) {
          if (step.kind === 'reserve') {
            const now = start + step.dayOffset * 86_400_000;
            const before = totalsOf(now);
            const result = reserve(storage, { now, amountMicroUsd: step.amount, ...caps });
            if (result.granted) {
              handles.push({ handle: result.handle, amount: step.amount });
              // The grant added exactly its amount, and the totals it landed are within both caps.
              const after = totalsOf(now);
              expect(after.dayTotal).toBe(before.dayTotal + step.amount);
              expect(after.monthTotal).toBe(before.monthTotal + step.amount);
              expect(after.dayTotal).toBeLessThanOrEqual(caps.dailyCapMicroUsd);
              expect(after.monthTotal).toBeLessThanOrEqual(caps.monthlyCapMicroUsd);
            }
          } else if (handles.length > 0) {
            const picked = handles[step.pick % handles.length];
            if (picked === undefined) continue;
            const { handle, amount } = picked;
            const end =
              step.end === 'usage'
                ? ({ kind: 'usage', actualMicroUsd: step.actual } as const)
                : ({ kind: step.end } as const);
            const closed = settle(storage, handle, end);
            if (closed) {
              settledCost.set(
                handle.id,
                end.kind === 'usage' ? step.actual : end.kind === 'no_usage' ? amount : 0,
              );
            }
          }
        }
        let spent = 0;
        for (const [, value] of storage.list({ prefix: 'day:' }))
          spent += (value as DayRecord).spentMicroUsd;
        const settled = [...settledCost.values()].reduce((a, b) => a + b, 0);
        // Exactly what was settled: never below it, and nothing open counted as spent.
        expect(spent).toBe(settled);
      }),
    );
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  msUntilNextUtcDay,
  msUntilNextUtcMonth,
  nextUtcDayStart,
  retryAfterSeconds,
  utcDay,
  utcMonth,
} from './utcTime';

const at = (iso: string) => Date.parse(iso);

describe('utcDay and utcMonth', () => {
  it('name the UTC day and month, whatever the local zone', () => {
    expect(utcDay(at('2026-12-24T23:59:59.999Z'))).toBe('2026-12-24');
    expect(utcDay(at('2026-12-25T00:00:00.000Z'))).toBe('2026-12-25');
    expect(utcMonth(at('2026-12-31T23:59:59.999Z'))).toBe('2026-12');
    expect(utcMonth(at('2027-01-01T00:00:00.000Z'))).toBe('2027-01');
  });
});

describe('the time to the next boundary', () => {
  it('is one millisecond on the last millisecond of a day and of a month', () => {
    expect(msUntilNextUtcDay(at('2026-12-24T23:59:59.999Z'))).toBe(1);
    expect(msUntilNextUtcMonth(at('2026-11-30T23:59:59.999Z'))).toBe(1);
    expect(msUntilNextUtcMonth(at('2026-12-31T23:59:59.999Z'))).toBe(1);
  });

  it('is a whole day or month from the first millisecond of one', () => {
    expect(msUntilNextUtcDay(at('2026-12-25T00:00:00.000Z'))).toBe(86_400_000);
    expect(nextUtcDayStart(at('2026-12-25T00:00:00.000Z'))).toBe(at('2026-12-26T00:00:00.000Z'));
    expect(msUntilNextUtcMonth(at('2027-02-01T00:00:00.000Z'))).toBe(28 * 86_400_000);
  });

  it('rolls over the year and through a leap February', () => {
    expect(nextUtcDayStart(at('2026-12-31T12:00:00Z'))).toBe(at('2027-01-01T00:00:00Z'));
    expect(at('2028-02-28T12:00:00Z') + msUntilNextUtcDay(at('2028-02-28T12:00:00Z'))).toBe(
      at('2028-02-29T00:00:00Z'),
    );
    expect(at('2028-02-15T00:00:00Z') + msUntilNextUtcMonth(at('2028-02-15T00:00:00Z'))).toBe(
      at('2028-03-01T00:00:00Z'),
    );
  });

  it('always lands on a later UTC midnight, the first of a later month for months', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: at('2100-01-01T00:00:00Z') }), (now) => {
        const day = now + msUntilNextUtcDay(now);
        const month = now + msUntilNextUtcMonth(now);
        expect(day).toBeGreaterThan(now);
        expect(day - now).toBeLessThanOrEqual(86_400_000);
        expect(new Date(day).toISOString().slice(10)).toBe('T00:00:00.000Z');
        expect(utcDay(day)).not.toBe(utcDay(now));
        expect(utcDay(day - 1)).toBe(utcDay(now));
        expect(utcMonth(month)).not.toBe(utcMonth(now));
        expect(utcMonth(month - 1)).toBe(utcMonth(now));
        expect(new Date(month).toISOString().slice(8)).toBe('01T00:00:00.000Z');
      }),
    );
  });
});

describe('retryAfterSeconds', () => {
  it.each([
    [1, 1],
    [0, 1],
    [999, 1],
    [1000, 1],
    [1001, 2],
    [86_400_000, 86_400],
  ])('turns %d ms into %d s, rounded up and at least 1', (ms, seconds) => {
    expect(retryAfterSeconds(ms)).toBe(seconds);
  });
});

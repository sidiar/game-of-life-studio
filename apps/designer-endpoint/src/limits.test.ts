import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseLimits, type LimitsEnv } from './limits';

const DEFAULTS: LimitsEnv = {
  MONTHLY_CAP_USD: '5',
  DAILY_CAP_USD: '0.50',
  VISITOR_LIMIT_10_MIN: '10',
  VISITOR_LIMIT_DAY: '60',
};

describe('parseLimits', () => {
  it("reads RFC-009's defaults as integer micro-USD and counts", () => {
    expect(parseLimits(DEFAULTS)).toEqual({
      monthlyCapMicroUsd: 5_000_000,
      dailyCapMicroUsd: 500_000,
      visitorLimit10Min: 10,
      visitorLimitDay: 60,
    });
  });

  it.each([
    ['5', 5_000_000],
    ['0.50', 500_000],
    ['0.29', 290_000],
    ['0.000001', 1],
    ['999999.999999', 999_999_999_999],
    ['1000', 1_000_000_000],
    ['007', 7_000_000],
    [5, 5_000_000],
    [0.5, 500_000],
    [0.29, 290_000],
  ])('accepts the cap %j as %d micro-USD', (raw, micro) => {
    expect(parseLimits({ ...DEFAULTS, DAILY_CAP_USD: raw })?.dailyCapMicroUsd).toBe(micro);
    expect(parseLimits({ ...DEFAULTS, MONTHLY_CAP_USD: raw })?.monthlyCapMicroUsd).toBe(micro);
  });

  it.each([
    ['missing', undefined],
    ['zero', '0'],
    ['zero with decimals', '0.000000'],
    ['negative', '-1'],
    ['an exponent', '1e3'],
    ['a number printed with an exponent', 1e-7],
    ['blank', ''],
    ['whitespace', ' 5'],
    ['a unit', '5 USD'],
    ['a dollar sign', '$5'],
    ['off', 'off'],
    ['seven decimals', '0.0000001'],
    ['seven whole digits', '1000000'],
    ['a trailing point', '5.'],
    ['a leading point', '.5'],
    ['a comma', '0,50'],
    ['a list', ['5']],
    ['a boolean', true],
    ['null', null],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
  ])('refuses a cap that is %s', (_label, raw) => {
    expect(parseLimits({ ...DEFAULTS, DAILY_CAP_USD: raw })).toBeNull();
    expect(parseLimits({ ...DEFAULTS, MONTHLY_CAP_USD: raw })).toBeNull();
  });

  it.each([
    ['1', 1],
    ['10', 10],
    ['999999', 999_999],
    [60, 60],
  ])('accepts the visitor limit %j', (raw, count) => {
    expect(parseLimits({ ...DEFAULTS, VISITOR_LIMIT_10_MIN: raw })?.visitorLimit10Min).toBe(count);
    expect(parseLimits({ ...DEFAULTS, VISITOR_LIMIT_DAY: raw })?.visitorLimitDay).toBe(count);
  });

  it.each([
    ['missing', undefined],
    ['zero', '0'],
    ['a leading zero', '010'],
    ['negative', '-10'],
    ['a fraction', '1.5'],
    ['seven digits', '1000000'],
    ['an exponent', '1e3'],
    ['blank', ''],
    ['off', 'off'],
    ['a unit', '10/10min'],
    ['a fractional number', 1.5],
  ])('refuses a visitor limit that is %s', (_label, raw) => {
    expect(parseLimits({ ...DEFAULTS, VISITOR_LIMIT_10_MIN: raw })).toBeNull();
    expect(parseLimits({ ...DEFAULTS, VISITOR_LIMIT_DAY: raw })).toBeNull();
  });

  it('refuses all four when any one is unreadable, with no default in code', () => {
    expect(parseLimits({})).toBeNull();
    for (const key of Object.keys(DEFAULTS) as (keyof LimitsEnv)[]) {
      const { [key]: _gone, ...rest } = DEFAULTS;
      expect(parseLimits(rest)).toBeNull();
    }
  });

  it('cross-checks nothing: a daily cap above the monthly one is read as written', () => {
    expect(parseLimits({ ...DEFAULTS, DAILY_CAP_USD: '50' })?.dailyCapMicroUsd).toBe(50_000_000);
  });

  it('converts any accepted cap from its digits, exactly', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 999_999 }),
        fc.integer({ min: 0, max: 999_999 }),
        fc.integer({ min: 1, max: 6 }),
        (whole, fraction, places) => {
          const digits = String(fraction).padStart(6, '0').slice(0, places);
          const micro = whole * 1_000_000 + Number(digits.padEnd(6, '0'));
          const parsed = parseLimits({ ...DEFAULTS, DAILY_CAP_USD: `${whole}.${digits}` });
          expect(parsed?.dailyCapMicroUsd ?? null).toBe(micro > 0 ? micro : null);
        },
      ),
    );
  });
});

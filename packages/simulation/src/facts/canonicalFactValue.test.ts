import { describe, expect, it } from 'vitest';
import { canonicalFactValue, factValuesEqual } from './canonicalFactValue';

describe('canonicalFactValue', () => {
  it('writes each fact in its one form', () => {
    expect(canonicalFactValue('trend', 'stable')).toBe('"stable"');
    expect(canonicalFactValue('extinction', ['none', 12, 0])).toBe('["none",12,0]');
    expect(canonicalFactValue('oscillation', [2, 'none', 3])).toBe('[2,"none",3]');
    expect(canonicalFactValue('maxAge', 4)).toBe('4');
    expect(canonicalFactValue('maxAge', { atLeast: 7 })).toBe('{"atLeast":7}');
  });

  it('writes -0 as 0', () => {
    expect(canonicalFactValue('maxAge', -0)).toBe('0');
    expect(canonicalFactValue('extinction', [-0])).toBe('[0]');
  });

  it('keeps only the one key of a saturated age, wherever it stands', () => {
    const first = { atLeast: 7, note: 'x' };
    const last = { note: 'x', atLeast: 7 };
    expect(canonicalFactValue('maxAge', first)).toBe('{"atLeast":7}');
    expect(canonicalFactValue('maxAge', last)).toBe('{"atLeast":7}');
  });

  it.each([NaN, Infinity, 1.5, -1])('refuses %s, which is no fact value', (value) => {
    expect(() => canonicalFactValue('maxAge', value)).toThrow('non-negative integer');
    expect(() => canonicalFactValue('oscillation', [value])).toThrow('non-negative integer');
  });
});

describe('factValuesEqual', () => {
  it('tells an age of 7 from at least 7', () => {
    expect(factValuesEqual('maxAge', 7, { atLeast: 7 })).toBe(false);
    expect(factValuesEqual('maxAge', { atLeast: 7 }, { atLeast: 7 })).toBe(true);
  });

  it('compares per-seed values in seed order', () => {
    expect(factValuesEqual('oscillation', [2, 'none'], [2, 'none'])).toBe(true);
    expect(factValuesEqual('oscillation', [2, 'none'], ['none', 2])).toBe(false);
  });

  it('compares trends', () => {
    expect(factValuesEqual('trend', 'grows', 'grows')).toBe(true);
    expect(factValuesEqual('trend', 'grows', 'stable')).toBe(false);
  });
});

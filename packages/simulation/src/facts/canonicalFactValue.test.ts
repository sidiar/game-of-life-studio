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

  // JSON's own doing, pinned because the canonical form must not depend on the sign of a zero.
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

  it.each([undefined, null, NaN, 7, 'Stable', 'toString'])('refuses %s as a trend', (value) => {
    expect(() => canonicalFactValue('trend', value as never)).toThrow('expected a trend');
  });

  it('refuses a saturated age that is no object', () => {
    expect(() => canonicalFactValue('maxAge', null as never)).toThrow('non-negative integer');
    expect(() => canonicalFactValue('maxAge', {} as never)).toThrow('non-negative integer');
  });

  it('refuses a per-seed value that is no array, or has a hole', () => {
    expect(() => canonicalFactValue('extinction', 'none' as never)).toThrow('one value per seed');
    expect(() => canonicalFactValue('oscillation', null as never)).toThrow('one value per seed');
    expect(() => canonicalFactValue('extinction', new Array(2))).toThrow('non-negative integer');
    // eslint-disable-next-line no-sparse-arrays -- the hole is the case
    expect(() => canonicalFactValue('oscillation', [2, , 3] as never)).toThrow(
      'non-negative integer',
    );
  });

  it("writes one rule's count as an integer", () => {
    expect(canonicalFactValue('ruleFired', 12)).toBe('12');
    expect(canonicalFactValue('ruleFired', 0)).toBe('0');
    for (const broken of [-1, 1.5, NaN, undefined, { 'rule-1': 3 }]) {
      expect(() => canonicalFactValue('ruleFired', broken as never)).toThrow(
        'non-negative integer',
      );
    }
  });

  it.each(['neverFired', 'needsRival', 'needsTarget'] as const)('writes %s as a set', (fact) => {
    // Code units: upper case first, and 'é' after 'z' whatever the machine's locale.
    expect(canonicalFactValue(fact, ['z', 'b', 'é', 'B', 'b'])).toBe('["B","b","z","é"]');
    expect(canonicalFactValue(fact, [])).toBe('[]');
  });

  it('refuses a rule list that is no array of ids', () => {
    for (const broken of [undefined, null, 'rule-1', new Set(['rule-1'])]) {
      expect(() => canonicalFactValue('neverFired', broken as never)).toThrow('list of rule ids');
    }
    expect(() => canonicalFactValue('needsRival', ['a', 7] as never)).toThrow('expected a rule id');
    expect(() => canonicalFactValue('needsTarget', new Array(1))).toThrow('expected a rule id');
  });

  it.each(['population', 'toString', 'constructor'])('refuses the unknown fact %s', (fact) => {
    expect(() => canonicalFactValue(fact as never, 'stable' as never)).toThrow('unknown fact');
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

  it('compares rule lists as sets', () => {
    expect(factValuesEqual('neverFired', ['a', 'b'], ['b', 'a', 'b'])).toBe(true);
    expect(factValuesEqual('neverFired', ['a', 'b'], ['a'])).toBe(false);
  });

  it('compares trends', () => {
    expect(factValuesEqual('trend', 'grows', 'grows')).toBe(true);
    expect(factValuesEqual('trend', 'grows', 'stable')).toBe(false);
  });

  it('never calls two broken values equal', () => {
    expect(() => factValuesEqual('trend', undefined as never, undefined as never)).toThrow();
    expect(() => factValuesEqual('maxAge', NaN, NaN)).toThrow();
    expect(() => factValuesEqual('extinction', new Array(2), new Array(2))).toThrow();
  });
});

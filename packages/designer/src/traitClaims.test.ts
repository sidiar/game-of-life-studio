import type { GridFacts } from '@gol/simulation';
import { describe, expect, it } from 'vitest';
import { MeasuredTraitsSchema, type TraitClaim } from './factSchemas';
import { compareClaims } from './traitClaims';

const PROTOCOL = { generations: 200 };
const FACTS: GridFacts = {
  extinction: ['none', 'none', 'none'],
  trend: 'stable',
  oscillation: [2, 2, 2],
  maxAge: { atLeast: 7 },
};
const compare = (claims: TraitClaim[], facts: Partial<GridFacts> = {}) =>
  compareClaims(claims, { ...FACTS, ...facts }, PROTOCOL);
const matches = (claim: TraitClaim, facts: Partial<GridFacts> = {}) =>
  compare([claim], facts).mismatches.length === 0;

describe('compareClaims', () => {
  it('finds nothing without a claim', () => {
    expect(compare([])).toEqual({ mismatches: [], measured: {} });
  });

  it('compares the trend', () => {
    expect(matches({ fact: 'trend', value: 'stable' })).toBe(true);
    expect(compare([{ fact: 'trend', value: 'grows' }])).toEqual({
      mismatches: [{ fact: 'trend', claimed: 'grows', measured: 'stable' }],
      measured: { trend: 'stable' },
    });
  });

  it('wants the claimed oscillation in every seed', () => {
    expect(matches({ fact: 'oscillation', value: 2 })).toBe(true);
    expect(matches({ fact: 'oscillation', value: 'none' })).toBe(false);
    expect(matches({ fact: 'oscillation', value: 'none' }, { oscillation: ['none'] })).toBe(true);
    const mixed = { oscillation: [2, 'none', 2] } satisfies Partial<GridFacts>;
    expect(compare([{ fact: 'oscillation', value: 2 }], mixed)).toEqual({
      mismatches: [{ fact: 'oscillation', claimed: 2, measured: [2, 'none', 2] }],
      measured: { oscillation: [2, 'none', 2] },
    });
  });

  it('tells an age from a saturated one', () => {
    const plain = { fact: 'maxAge', value: 7 } as const;
    const saturated = { fact: 'maxAge', value: { atLeast: 7 } } as const;
    expect(matches(saturated)).toBe(true);
    expect(matches(plain)).toBe(false);
    expect(matches(plain, { maxAge: 7 })).toBe(true);
    expect(matches(saturated, { maxAge: 7 })).toBe(false);
  });

  it.each<[TraitClaim & { fact: 'maxAge' }, boolean]>([
    [{ fact: 'maxAge', value: 200 }, true],
    [{ fact: 'maxAge', value: 500 }, true],
    [{ fact: 'maxAge', value: { atLeast: 200 } }, true],
    [{ fact: 'maxAge', value: { atLeast: 501 } }, true],
    [{ fact: 'maxAge', value: 199 }, false],
    [{ fact: 'maxAge', value: { atLeast: 199 } }, false],
  ])('reads an age that only the end of the run set as a lower bound: %o', (claim, expected) => {
    expect(matches(claim, { maxAge: 200 })).toBe(expected);
    expect(compare([claim], { maxAge: 200 }).measured).toEqual({ maxAge: 200 });
  });

  it('reads no other age that way', () => {
    expect(matches({ fact: 'maxAge', value: 500 }, { maxAge: 199 })).toBe(false);
    expect(matches({ fact: 'maxAge', value: 500 }, { maxAge: { atLeast: 200 } })).toBe(false);
  });

  it('reports every claimed fact as measured, and only the mismatches as such', () => {
    const { mismatches, measured } = compare([
      { fact: 'maxAge', value: 3 },
      { fact: 'trend', value: 'stable' },
      { fact: 'oscillation', value: 3 },
    ]);
    expect(mismatches.map(({ fact }) => fact)).toEqual(['maxAge', 'oscillation']);
    expect(measured).toEqual({ trend: 'stable', oscillation: [2, 2, 2], maxAge: { atLeast: 7 } });
    expect(MeasuredTraitsSchema.parse(measured)).toEqual(measured);
    expect(measured.oscillation).not.toBe(FACTS.oscillation);
  });
});

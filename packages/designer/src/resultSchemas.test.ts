import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  DescribeOutputSchema,
  ExplainOutputSchema,
  NamesOutputSchema,
  TaggedSentenceSchema,
} from './resultSchemas';

const rule = {
  conditions: [{ property: 'neighborCount', operator: 'range', pattern: [2, 3] }],
  action: 'survive',
  summary: 'Survives with two or three neighbours',
} as const;

const organism = {
  kind: 'organism',
  name: 'Coral Bloom',
  dominance: 40,
  agingEnabled: true,
  rules: [rule],
  claims: [{ fact: 'trend', value: 'grows' }],
} as const;

describe('result schemas are representable as JSON Schema (Story 8.2 sends them to the provider)', () => {
  it.each([
    ['DescribeOutputSchema', DescribeOutputSchema],
    ['NamesOutputSchema', NamesOutputSchema],
    ['TaggedSentenceSchema', TaggedSentenceSchema],
    ['ExplainOutputSchema', ExplainOutputSchema],
  ])('%s', (_name, schema) => {
    expect(() => z.toJSONSchema(schema)).not.toThrow();
  });
});

describe('DescribeOutputSchema', () => {
  it('accepts an organism with optional colour and keepId, and an empty claim list', () => {
    expect(DescribeOutputSchema.safeParse(organism).success).toBe(true);
    expect(
      DescribeOutputSchema.safeParse({
        ...organism,
        colorToken: 'coral-red',
        rules: [{ ...rule, keepId: 'rule-1' }],
        claims: [],
      }).success,
    ).toBe(true);
  });

  it.each(['off_topic', 'unsafe', 'injection'])('accepts a %s decline', (reason) => {
    expect(DescribeOutputSchema.safeParse({ kind: 'decline', reason }).success).toBe(true);
  });

  it('rejects a decline reason outside the three', () => {
    expect(DescribeOutputSchema.safeParse({ kind: 'decline', reason: 'timeout' }).success).toBe(
      false,
    );
  });

  it('requires a non-empty summary on a generated rule (CAP-4), at most 120 characters', () => {
    const withSummary = (summary: string) =>
      DescribeOutputSchema.safeParse({ ...organism, rules: [{ ...rule, summary }] }).success;
    expect(withSummary('')).toBe(false);
    expect(withSummary('x')).toBe(true);
    expect(withSummary('x'.repeat(120))).toBe(true);
    expect(withSummary('x'.repeat(121))).toBe(false);
  });

  it('constrains name, dominance and colour as OrganismSchema does', () => {
    expect(DescribeOutputSchema.safeParse({ ...organism, name: 'x'.repeat(51) }).success).toBe(
      false,
    );
    expect(DescribeOutputSchema.safeParse({ ...organism, dominance: 0 }).success).toBe(false);
    expect(DescribeOutputSchema.safeParse({ ...organism, colorToken: '#ff0000' }).success).toBe(
      false,
    );
  });

  it('never accepts the system fields the app mints', () => {
    const parsed = DescribeOutputSchema.parse({
      ...organism,
      id: 'model-chosen',
      rules: [{ ...rule, id: 'r', contentHash: 'h' }],
    });
    expect(parsed).not.toHaveProperty('id');
    if (parsed.kind !== 'organism') throw new Error('expected the organism variant');
    expect(parsed.rules[0]).toEqual(rule);
  });

  it('accepts each claimable fact with its own value shape, and nothing else', () => {
    const withClaim = (claim: unknown) =>
      DescribeOutputSchema.safeParse({ ...organism, claims: [claim] }).success;
    expect(withClaim({ fact: 'oscillation', value: 2 })).toBe(true);
    expect(withClaim({ fact: 'oscillation', value: 'none' })).toBe(true);
    expect(withClaim({ fact: 'oscillation', value: 1 })).toBe(false);
    expect(withClaim({ fact: 'oscillation', value: 11 })).toBe(false);
    expect(withClaim({ fact: 'maxAge', value: { atLeast: 7 } })).toBe(true);
    expect(withClaim({ fact: 'maxAge', value: 0 })).toBe(true);
    expect(withClaim({ fact: 'trend', value: 'explodes' })).toBe(false);
    expect(withClaim({ fact: 'extinction', value: 40 })).toBe(false);
  });
});

describe('TaggedSentenceSchema', () => {
  it.each([
    ['a fact tag', { kind: 'fact', fact: 'trend', run: 'solo', value: 'stable' }],
    [
      'a per-rule fact tag',
      { kind: 'fact', fact: 'ruleFired', run: 'withRival', value: 12, ruleId: 'r1' },
    ],
    [
      'a per-seed fact tag',
      { kind: 'fact', fact: 'oscillation', run: 'solo', value: [2, 2, 'none'] },
    ],
    ['a saturated age', { kind: 'fact', fact: 'maxAge', run: 'solo', value: { atLeast: 7 } }],
    ['a rule-list fact', { kind: 'fact', fact: 'neverFired', run: 'solo', value: ['r1', 'r2'] }],
    ['a rule tag', { kind: 'rule', ruleId: 'r1' }],
    ['a warning tag', { kind: 'warning', warning: 'noBornRule', ruleIds: [] }],
  ])('accepts %s', (_label, tag) => {
    expect(TaggedSentenceSchema.safeParse({ text: 'A sentence.', tag }).success).toBe(true);
  });

  it.each([
    ['no tag', { text: 'A sentence.' }],
    ['an empty sentence', { text: '', tag: { kind: 'rule', ruleId: 'r1' } }],
    ['an unknown fact', { text: 'x', tag: { kind: 'fact', fact: 'speed', run: 'solo', value: 1 } }],
    [
      'an unknown run',
      { text: 'x', tag: { kind: 'fact', fact: 'trend', run: 'duo', value: 'grows' } },
    ],
    [
      'an unknown warning',
      { text: 'x', tag: { kind: 'warning', warning: 'tooFast', ruleIds: [] } },
    ],
  ])('rejects %s', (_label, sentence) => {
    expect(TaggedSentenceSchema.safeParse(sentence).success).toBe(false);
  });
});

describe('ExplainOutputSchema', () => {
  it('needs at least one sentence', () => {
    expect(ExplainOutputSchema.safeParse({ sentences: [] }).success).toBe(false);
    expect(
      ExplainOutputSchema.safeParse({
        sentences: [{ text: 'It grows.', tag: { kind: 'rule', ruleId: 'r1' } }],
      }).success,
    ).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CROSS_RUN_FACTS } from './factSchemas';
import {
  MAX_COLOR_TOKEN_LENGTH,
  MAX_EXPLAIN_SENTENCE_LENGTH,
  MAX_EXPLAIN_SENTENCES,
  MAX_RULE_ID_LENGTH,
} from './limits';
import { designerResponseSchema, WIRE_FAILURE_OUTCOMES } from './outcomes';
import {
  DescribeDeclineOutputSchema,
  DescribeOutputSchema,
  DescribeResultSchema,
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
    ['DescribeResultSchema', DescribeResultSchema],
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

  it('constrains name and dominance as OrganismSchema does', () => {
    expect(DescribeOutputSchema.safeParse({ ...organism, name: 'x'.repeat(51) }).success).toBe(
      false,
    );
    expect(DescribeOutputSchema.safeParse({ ...organism, dominance: 0 }).success).toBe(false);
  });

  it('parses a hex colorToken: an unknown token the client falls back from, not a failure', () => {
    expect(DescribeOutputSchema.safeParse({ ...organism, colorToken: '#ff0000' }).success).toBe(
      true,
    );
  });

  it('bounds colorToken at 1-64 characters', () => {
    const withToken = (colorToken: string) =>
      DescribeOutputSchema.safeParse({ ...organism, colorToken }).success;
    expect(withToken('x'.repeat(MAX_COLOR_TOKEN_LENGTH))).toBe(true);
    expect(withToken('x'.repeat(MAX_COLOR_TOKEN_LENGTH + 1))).toBe(false);
    expect(withToken('')).toBe(false);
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

describe('the wire result of describe and refine', () => {
  const response = designerResponseSchema(DescribeResultSchema);

  it('is the organism variant only: a decline never rides on `ok`', () => {
    expect(response.safeParse({ outcome: 'ok', result: organism }).success).toBe(true);
    expect(
      response.safeParse({ outcome: 'ok', result: { kind: 'decline', reason: 'off_topic' } })
        .success,
    ).toBe(false);
    expect(DescribeResultSchema.safeParse({ kind: 'decline', reason: 'unsafe' }).success).toBe(
      false,
    );
  });

  // The endpoint maps a model decline to the outcome of the same id (Story 8.15), so every decline
  // reason must BE a wire failure outcome: a fourth reason added without its outcome fails here.
  it('has a wire failure outcome for every reason a model may decline with', () => {
    const reasons = DescribeDeclineOutputSchema.shape.reason.options;
    expect(reasons).toEqual(['off_topic', 'unsafe', 'injection']);
    for (const reason of reasons) {
      expect(WIRE_FAILURE_OUTCOMES).toContain(reason);
      expect(response.safeParse({ outcome: reason }).success).toBe(true);
    }
  });

  it.each(['off_topic', 'unsafe', 'injection'])(
    'carries a %s decline as its own outcome',
    (outcome) => {
      expect(response.safeParse({ outcome }).success).toBe(true);
    },
  );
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
    ...CROSS_RUN_FACTS.map((fact): [string, unknown] => [
      `a cross-run fact without a run (${fact})`,
      { kind: 'fact', fact, value: ['r1'] },
    ]),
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

  // The rule-id bound of the second review reaches a tag through the shared `RuleIdSchema`.
  it.each([
    ['a rule tag', (ruleId: string) => ({ kind: 'rule', ruleId })],
    [
      'a fact tag',
      (ruleId: string) => ({ kind: 'fact', fact: 'ruleFired', run: 'solo', value: 1, ruleId }),
    ],
    [
      'a warning tag',
      (ruleId: string) => ({ kind: 'warning', warning: 'noBornRule', ruleIds: [ruleId] }),
    ],
  ])('bounds the rule id of %s at 128 characters', (_label, tagOf) => {
    const parses = (length: number) =>
      TaggedSentenceSchema.safeParse({ text: 'A sentence.', tag: tagOf('x'.repeat(length)) })
        .success;
    expect(parses(MAX_RULE_ID_LENGTH)).toBe(true);
    expect(parses(MAX_RULE_ID_LENGTH + 1)).toBe(false);
  });
});

describe('the bounds of an explanation', () => {
  const sentence = (text: string) => ({ text, tag: { kind: 'rule', ruleId: 'r1' } });
  const parses = (sentences: unknown[]) => ExplainOutputSchema.safeParse({ sentences }).success;

  it('bounds a sentence and refuses a control character in it', () => {
    expect(parses([sentence('x'.repeat(MAX_EXPLAIN_SENTENCE_LENGTH))])).toBe(true);
    expect(parses([sentence('x'.repeat(MAX_EXPLAIN_SENTENCE_LENGTH + 1))])).toBe(false);
    expect(parses([sentence('two\nlines')])).toBe(false);
  });

  it('bounds the number of sentences', () => {
    const many = (count: number) => Array.from({ length: count }, () => sentence('It grows.'));
    expect(parses(many(MAX_EXPLAIN_SENTENCES))).toBe(true);
    expect(parses(many(MAX_EXPLAIN_SENTENCES + 1))).toBe(false);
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

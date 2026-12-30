import {
  MAX_GENERATED_AGE,
  MAX_GENERATED_NEIGHBOR_COUNT,
  validateDescribeOutput,
  type DescribeResult,
} from '@gol/designer';
import {
  CONWAYS_CLASSIC,
  ORGANISM_SCHEMA_VERSION,
  RULE_ACTIONS,
  type Condition,
} from '@gol/domain';
import { activeStrategyAnalysis } from '@gol/simulation/analysis';
import { checkRules } from '@gol/simulation/facts';
import { describeResultFrom } from '@gol/test-utils';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_AGE_LITERAL, MAX_NEIGHBOR_COUNT } from '@/lib/organisms/conditionDraft';
import { organismDraftFrom, validateOrganismDraft } from '@/lib/organisms/organismDraft';
import { ruleContentHash } from '@/lib/organisms/ruleContentHash';
import { defaultColorToken } from '@/lib/palette/defaultColorToken';
import { buildDescribedOrganism, type DescribedOrganismInput } from './describedOrganism';

const RESULT = describeResultFrom(CONWAYS_CLASSIC);
const [RULE] = RESULT.rules;
const PROMPT = 'It spreads,\nthen it rests.  ';

function build(changes: Partial<DescribedOrganismInput> = {}) {
  let minted = 0;
  return buildDescribedOrganism({
    result: RESULT,
    description: PROMPT,
    fallbackColorToken: 'teal',
    newId: () => `new-${++minted}`,
    ...changes,
  });
}
const idsOf = async (changes: Partial<DescribedOrganismInput>) =>
  (await build(changes)).survivalRules.map(({ id }) => id);

describe('buildDescribedOrganism', () => {
  it('takes the organism from the result, and the prompt as typed for its description', async () => {
    expect(await build()).toMatchObject({
      schemaVersion: ORGANISM_SCHEMA_VERSION,
      name: RESULT.name,
      dominance: RESULT.dominance,
      agingEnabled: RESULT.agingEnabled,
      description: PROMPT,
    });
  });

  it('keeps the rules in order, each with its real hash, and mints every id once', async () => {
    const { id, survivalRules } = await build();
    expect(survivalRules.map(({ conditions, payload }) => ({ conditions, ...payload }))).toEqual(
      RESULT.rules,
    );
    for (const rule of survivalRules) expect(rule.contentHash).toBe(await ruleContentHash(rule));
    const ids = [id, ...survivalRules.map((rule) => rule.id)];
    expect(new Set(ids).size).toBe(RESULT.rules.length + 1);
    expect(ids.every((minted) => minted.startsWith('new-'))).toBe(true);
  });

  describe('the colour', () => {
    let warn: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    const nextUnused = defaultColorToken(['sky-blue']);
    it.each([
      ['a hex value', '#ff0000'],
      ['an unknown token', 'no-such-colour'],
      ['a missing token', undefined],
    ])('is the fallback for %s, in a new and in a refined draft', async (_, colorToken) => {
      const result = { ...RESULT, colorToken };
      const created = await build({ result, fallbackColorToken: nextUnused });
      expect(created.colorToken).toBe(nextUnused);
      const refined = await build({ result, fallbackColorToken: 'rose' });
      expect(refined.colorToken).toBe('rose');
    });

    it('is the returned one when the registry has it', async () => {
      const result = { ...RESULT, colorToken: 'violet' };
      expect((await build({ result })).colorToken).toBe('violet');
    });
  });

  describe('keepId', () => {
    const keeping = (...keepIds: (string | undefined)[]): DescribeResult => ({
      ...RESULT,
      rules: keepIds.map((keepId) => ({ ...RULE, keepId })),
    });
    const keepableRuleIds = new Set(['a', 'b']);

    it('keeps an id of the refined draft, with a recomputed hash', async () => {
      const organism = await build({ result: keeping('b', undefined), keepableRuleIds });
      const [kept, added] = organism.survivalRules;
      expect(kept.id).toBe('b');
      expect(kept.contentHash).toBe(await ruleContentHash(kept));
      expect(added.id).toMatch(/^new-/);
    });

    it('is not honoured for an id the draft did not have, nor in a describe', async () => {
      expect(await idsOf({ result: keeping('c'), keepableRuleIds })).toEqual(['new-1']);
      expect(await idsOf({ result: keeping('a') })).toEqual(['new-1']);
    });

    it('goes to the first rule that asks for it', async () => {
      expect(await idsOf({ result: keeping('a', 'a', 'b'), keepableRuleIds })).toEqual([
        'a',
        'new-1',
        'b',
      ]);
    });
  });
});

describe('what the validator lets through', () => {
  it('is bounded as the Editor bounds it', () => {
    expect(MAX_GENERATED_AGE).toBe(MAX_AGE_LITERAL);
    expect(MAX_GENERATED_NEIGHBOR_COUNT).toBe(MAX_NEIGHBOR_COUNT);
  });

  // Around both bounds, equal range ends included: what the Editor refuses must come up often.
  const numberFor = {
    age: fc.oneof(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 996, max: 1002 })),
    neighborCount: fc.integer({ min: 0, max: 10 }),
    occupantNeighborCount: fc.integer({ min: 0, max: 10 }),
  };
  const conditionArb: fc.Arbitrary<Condition> = fc.oneof(
    fc
      .constantFrom('empty' as const, 'alive' as const, 'occupied' as const)
      .map((pattern) => ({ property: 'cellState' as const, operator: 'eq' as const, pattern })),
    fc.constantFrom('age', 'neighborCount', 'occupantNeighborCount').chain((name) => {
      const property = name as keyof typeof numberFor;
      const number = numberFor[property];
      return fc.oneof(
        fc.record({
          property: fc.constant(property),
          operator: fc.constantFrom(
            'eq' as const,
            'gt' as const,
            'lt' as const,
            'gte' as const,
            'lte' as const,
          ),
          pattern: number,
        }),
        fc.tuple(number, number).map(([a, b]) => ({
          property,
          operator: 'range' as const,
          pattern: [Math.min(a, b), Math.max(a, b)] as [number, number],
        })),
      );
    }),
  );
  const resultArb: fc.Arbitrary<DescribeResult> = fc.record({
    kind: fc.constant('organism' as const),
    name: fc.constantFrom('Blob', 'Blob', 'Blob', ' ', ''),
    dominance: fc.integer({ min: 1, max: 100 }),
    agingEnabled: fc.boolean(),
    rules: fc.array(
      fc.record({
        conditions: fc.array(conditionArb, { minLength: 1, maxLength: 2 }),
        action: fc.constantFrom(...RULE_ACTIONS),
        summary: fc.constantFrom('Something.', 'x'.repeat(120)),
      }),
      { maxLength: 2 },
    ),
    claims: fc.constant([]),
  });

  it('can be saved from the Editor as it opens', async () => {
    const seen = { passed: 0, refused: 0 };
    await fc.assert(
      fc.asyncProperty(resultArb, async (output) => {
        const verdict = validateDescribeOutput(output, {
          checkRules: (rules, selfId, only) =>
            checkRules(rules, selfId, activeStrategyAnalysis, only),
        });
        seen[verdict.ok ? 'passed' : 'refused']++;
        if (!verdict.ok) return;
        const organism = await build({ result: verdict.result });
        const draft = organismDraftFrom(organism, () => crypto.randomUUID());
        expect(validateOrganismDraft(draft)).toEqual([]);
      }),
      { seed: 814, numRuns: 400 },
    );
    expect(seen.passed).toBeGreaterThan(50);
    expect(seen.refused).toBeGreaterThan(50);
  });
});

import type {
  ExtinctionValue,
  MaxAgeValue,
  MeasuredFacts,
  OscillationValue,
  RuleWarning,
  RuleWarningId,
  RunFacts,
  TrendValue,
} from '@gol/simulation';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import {
  CROSS_RUN_FACTS,
  ExtinctionValueSchema,
  FactIdSchema,
  MaxAgeValueSchema,
  MeasuredFactsSchema,
  OscillationValueSchema,
  RuleWarningIdSchema,
  RuleWarningSchema,
  RunFactsSchema,
  TrendValueSchema,
} from './factSchemas';

// The fact types live with their producer, @gol/simulation (RFC-009 Decisions 2 and 7); the
// schemas live here. These pins are EQUALITIES, checked by `tsc --noEmit` on this file: a field
// added, removed, widened or narrowed on either side is a compile error, not a silent mismatch
// between what the runner produces and what the endpoint accepts.
describe('each fact schema infers exactly its @gol/simulation type', () => {
  it('pins every schema to its type', () => {
    expectTypeOf<z.infer<typeof TrendValueSchema>>().toEqualTypeOf<TrendValue>();
    expectTypeOf<z.infer<typeof OscillationValueSchema>>().toEqualTypeOf<OscillationValue>();
    expectTypeOf<z.infer<typeof MaxAgeValueSchema>>().toEqualTypeOf<MaxAgeValue>();
    expectTypeOf<z.infer<typeof ExtinctionValueSchema>>().toEqualTypeOf<ExtinctionValue>();
    expectTypeOf<z.infer<typeof RunFactsSchema>>().toEqualTypeOf<RunFacts>();
    expectTypeOf<z.infer<typeof MeasuredFactsSchema>>().toEqualTypeOf<MeasuredFacts>();
    expectTypeOf<z.infer<typeof RuleWarningIdSchema>>().toEqualTypeOf<RuleWarningId>();
    expectTypeOf<z.infer<typeof RuleWarningSchema>>().toEqualTypeOf<RuleWarning>();
  });
});

describe('CROSS_RUN_FACTS', () => {
  it('names the three facts derived across both runs, each a fact a tag may cite', () => {
    expect(CROSS_RUN_FACTS).toEqual(['neverFired', 'needsRival', 'needsTarget']);
    for (const fact of CROSS_RUN_FACTS) expect(FactIdSchema.safeParse(fact).success).toBe(true);
  });
});

// The fact runner keeps such a key and `z.record` drops it. The contract still accepts the id: the
// rule only loses its count, and `validateExplainOutput` reads it as "no count was given".
it('drops the count of a rule called __proto__, and keeps the ids that shadow nothing', () => {
  const run = {
    extinction: ['none'],
    trend: 'stable',
    oscillation: ['none'],
    maxAge: 3,
    ruleFired: { ['__proto__']: 4, constructor: 5 },
  };
  expect(Object.keys(run.ruleFired)).toEqual(['__proto__', 'constructor']);
  const facts = { solo: run, neverFired: ['__proto__'], needsRival: [], needsTarget: [] };
  const parsed = MeasuredFactsSchema.parse(facts);
  expect(Object.keys(parsed.solo.ruleFired)).toEqual(['constructor']);
  expect(parsed.neverFired).toEqual(['__proto__']);
});

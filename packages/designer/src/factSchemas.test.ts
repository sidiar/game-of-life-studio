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

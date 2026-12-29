// fast-check generators for legal rules, shared by the tests of the two compiles. Test-only: source
// may not import this directory (lint-enforced).
import fc from 'fast-check';

/** `organismType` patterns name `org-a`, `org-b` or an organism in no roster. */
export const conditionArb = fc.oneof(
  fc.record({
    property: fc.constant('organismType' as const),
    operator: fc.constant('eq' as const),
    pattern: fc.constantFrom('org-a', 'org-b', 'absent-from-this-battle'),
  }),
  fc.record({
    property: fc.constantFrom(
      'age' as const,
      'neighborCount' as const,
      'occupantNeighborCount' as const,
    ),
    operator: fc.constantFrom(
      'eq' as const,
      'gt' as const,
      'lt' as const,
      'gte' as const,
      'lte' as const,
    ),
    pattern: fc.integer({ min: 0, max: 20 }),
  }),
  fc.record({
    property: fc.constant('cellState' as const),
    operator: fc.constant('eq' as const),
    pattern: fc.constantFrom('empty' as const, 'alive' as const, 'occupied' as const),
  }),
);

export const ruleArb = fc.record({
  id: fc.string({ minLength: 1, maxLength: 8 }),
  contentHash: fc.string({ minLength: 1, maxLength: 8 }),
  conditions: fc.array(conditionArb, { minLength: 1, maxLength: 4 }),
  payload: fc.record({
    summary: fc.constant('generated'),
    action: fc.constantFrom('born' as const, 'survive' as const, 'die' as const),
  }),
});

/**
 * Two organisms, `org-a` and `org-b`, with ids and hashes unique per rule: a repeated hash would make
 * `compileSession` share evaluators between different rules (Decision E.4).
 */
export const twoOrganismsArb = fc.tuple(
  ...(['org-a', 'org-b'] as const).map((id) =>
    fc.record({
      id: fc.constant(id),
      dominance: fc.integer({ min: 1, max: 3 }),
      survivalRules: fc
        .array(ruleArb, { maxLength: 6 })
        .map((rules) =>
          rules.map((rule, i) => ({ ...rule, id: `${id}-${i}`, contentHash: `${id}-${i}` })),
        ),
    }),
  ),
);

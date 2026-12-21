// The fact and warning vocabulary of `behaviour-facts.md` (RFC-009 Decisions 6-7), declared here
// because this package produces it: the fact runner (Stories 8.9-8.10) and the rule checks (Story
// 8.11) return exactly these values. Plain types only: no Zod in this package (the schema surface
// stays at the boundaries). `@gol/designer`'s `factSchemas.ts` holds the Zod schemas that parse
// these shapes at the endpoint, and pins each schema's inferred type EQUAL to the type here, so
// neither side can drift. That is why the arrays are not `readonly`: an inferred Zod array is
// mutable, and the pin is an equality, not an assignability.

export type TrendValue = 'dies_out' | 'stable' | 'grows' | 'shrinks' | 'wanders';

/** The smallest repeating period from 2 to 10, or `none` (a static grid is `none`, not 2). */
export type OscillationValue = number | 'none';

/**
 * A plain age, or `{ atLeast: N }` when cells reached the saturation value: they outlived the
 * counter, they did not die at N (RFC-004 §3.3).
 */
export type MaxAgeValue = number | { atLeast: number };

/** The first generation with population 0, or `none`. */
export type ExtinctionValue = number | 'none';

/** The facts of one run (solo, or against the rival fixture), per seed where the fact varies. */
export interface RunFacts {
  extinction: ExtinctionValue[];
  trend: TrendValue;
  oscillation: OscillationValue[];
  maxAge: MaxAgeValue;
  /** Rule id → how many times its action applied, summed across seeds. */
  ruleFired: Record<string, number>;
}

/**
 * Everything one fact run measured. `neverFired`, `needsRival` and `needsTarget` sit beside the
 * runs rather than inside one, because each is derived across both: a rule that fires only against
 * the rival is `needsRival`, not `neverFired`.
 */
export interface MeasuredFacts {
  solo: RunFacts;
  withRival?: RunFacts;
  neverFired: string[];
  needsRival: string[];
  needsTarget: string[];
}

export type RuleWarningId =
  'shadowedByDie' | 'unsatisfiable' | 'bornOnLiving' | 'notOwnCell' | 'noBornRule';

/** One rule-check warning with the rules involved (RFC-009 Decision 7). */
export interface RuleWarning {
  warning: RuleWarningId;
  ruleIds: string[];
}

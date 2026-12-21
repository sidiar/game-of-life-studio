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
import { z } from 'zod';
import { MAX_FACT_SEEDS, MAX_RULE_ID_LENGTH, MAX_RULES_PER_ORGANISM } from './limits';

// The schemas of the fact and warning vocabulary of `behaviour-facts.md`. CAP-3's claims, a trait
// repair's measurements, an `explain` request's facts and warnings and CAP-9's fact tags all speak
// it, so it lands with the contract; the runner that measures it, the run protocol and the
// canonical-form comparison are Stories 8.9-8.11. Every schema here must stay representable as
// JSON Schema (no transforms, dates, maps or sets), because result schemas built from it are sent
// to the provider (RFC-009 Decision 4).
//
// The measured-fact and warning TYPES are declared in @gol/simulation, which produces those values
// (RFC-009 Decisions 2 and 7), and re-exported from here. `factSchemas.test.ts` pins each schema's
// inferred type equal to its simulation type, so the schema and the producer cannot drift.

/** A rule id, bounded wherever it appears (second review, 2026-12-21). */
export const RuleIdSchema = z.string().min(1).max(MAX_RULE_ID_LENGTH);

/** A rule-keyed list, bounded by the rule limit: an organism cannot name more rules than it has. */
export const RuleIdListSchema = z.array(RuleIdSchema).max(MAX_RULES_PER_ORGANISM);

export const TrendValueSchema = z.enum(['dies_out', 'stable', 'grows', 'shrinks', 'wanders']);
export type { TrendValue };

/** The smallest repeating period from 2 to 10, or `none` (a static grid is `none`, not 2). */
export const OscillationValueSchema = z.union([z.number().int().min(2).max(10), z.literal('none')]);
export type { OscillationValue };

/**
 * A plain age, or `{ atLeast: N }` when cells reached the saturation value: they outlived the
 * counter, they did not die at N (RFC-004 §3.3).
 */
export const MaxAgeValueSchema = z.union([
  z.number().int().nonnegative(),
  z.object({ atLeast: z.number().int().nonnegative() }),
]);
export type { MaxAgeValue };

/** The first generation with population 0, or `none`. */
export const ExtinctionValueSchema = z.union([z.number().int().nonnegative(), z.literal('none')]);
export type { ExtinctionValue };

const perSeed = <T extends z.ZodType>(value: T) => z.array(value).min(1).max(MAX_FACT_SEEDS);

/** The three facts a model may claim for CAP-3, and the only ones a trait check compares. */
export const ClaimableFactSchema = z.enum(['trend', 'oscillation', 'maxAge']);
export type ClaimableFact = z.infer<typeof ClaimableFactSchema>;

/**
 * One claim. `oscillation` is claimed as a single period that must then match every seed, which
 * is why its claim is a scalar while its measurement is per seed (`behaviour-facts.md`).
 */
export const TraitClaimSchema = z.discriminatedUnion('fact', [
  z.object({ fact: z.literal('trend'), value: TrendValueSchema }),
  z.object({ fact: z.literal('oscillation'), value: OscillationValueSchema }),
  z.object({ fact: z.literal('maxAge'), value: MaxAgeValueSchema }),
]);
export type TraitClaim = z.infer<typeof TraitClaimSchema>;

/** The measured values of the claimed traits, as a trait repair sends them back to the model. */
export const MeasuredTraitsSchema = z.object({
  trend: TrendValueSchema.optional(),
  oscillation: perSeed(OscillationValueSchema).optional(),
  maxAge: MaxAgeValueSchema.optional(),
});
export type MeasuredTraits = z.infer<typeof MeasuredTraitsSchema>;

export const FactRunSchema = z.enum(['solo', 'withRival']);
export type FactRun = z.infer<typeof FactRunSchema>;

/** Rule id → how many times its action applied, summed across seeds. */
const RuleFiredSchema = z
  .record(RuleIdSchema, z.number().int().nonnegative())
  .refine((counts) => Object.keys(counts).length <= MAX_RULES_PER_ORGANISM, {
    message: `ruleFired names more than ${MAX_RULES_PER_ORGANISM} rules`,
  });

/** The facts of one run (solo, or against the rival fixture). */
export const RunFactsSchema = z.object({
  extinction: perSeed(ExtinctionValueSchema),
  trend: TrendValueSchema,
  oscillation: perSeed(OscillationValueSchema),
  maxAge: MaxAgeValueSchema,
  ruleFired: RuleFiredSchema,
});
export type { RunFacts };

/**
 * Everything the fact run measured, as an `explain` request carries it. `neverFired`, `needsRival`
 * and `needsTarget` sit beside the runs rather than inside one, because each is derived across
 * both: a rule that fires only against the rival is `needsRival`, not `neverFired`.
 */
export const MeasuredFactsSchema = z.object({
  solo: RunFactsSchema,
  withRival: RunFactsSchema.optional(),
  neverFired: RuleIdListSchema,
  needsRival: RuleIdListSchema,
  needsTarget: RuleIdListSchema,
});
export type { MeasuredFacts };

/** Every fact id a CAP-9 fact tag may cite. */
export const FactIdSchema = z.enum([
  'extinction',
  'trend',
  'oscillation',
  'maxAge',
  'ruleFired',
  'neverFired',
  'needsRival',
  'needsTarget',
]);
export type FactId = z.infer<typeof FactIdSchema>;

/**
 * The facts derived across both runs rather than measured in one. A CAP-9 fact tag carries `run`
 * for every other fact and must NOT carry one for these: the schema leaves `run` optional, and
 * Story 8.12's `validateExplainOutput` enforces "required on a per-run fact, absent on a cross-run
 * fact" from this list, so a model that attaches a run to one gets the schema repair rather than a
 * check that has to guess which run it meant (owner decision, 2026-12-21).
 */
export const CROSS_RUN_FACTS = [
  'neverFired',
  'needsRival',
  'needsTarget',
] as const satisfies readonly FactId[];
export type CrossRunFact = (typeof CROSS_RUN_FACTS)[number];

/**
 * The value a fact tag asserts: any shape a measured fact can take. Which shape belongs to which
 * fact, and whether it equals the measurement, is the explain validator's canonical-form check
 * (Story 8.12), not this schema's.
 */
export const FactValueSchema = z.union([
  TrendValueSchema,
  z.literal('none'),
  z.number().int().nonnegative(),
  z.object({ atLeast: z.number().int().nonnegative() }),
  perSeed(z.union([z.number().int().nonnegative(), z.literal('none')])),
  RuleIdListSchema,
]);
export type FactValue = z.infer<typeof FactValueSchema>;

export const RuleWarningIdSchema = z.enum([
  'shadowedByDie',
  'unsatisfiable',
  'bornOnLiving',
  'notOwnCell',
  'noBornRule',
]);
export type { RuleWarningId };

/** One rule-check warning with the rules involved (RFC-009 Decision 7). */
export const RuleWarningSchema = z.object({
  warning: RuleWarningIdSchema,
  ruleIds: RuleIdListSchema,
});
export type { RuleWarning };

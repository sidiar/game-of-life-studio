import { ConditionSchema, OrganismSchema, SurvivalRuleSchema } from '@gol/domain';
import { z } from 'zod';
import {
  FactIdSchema,
  FactRunSchema,
  FactValueSchema,
  RuleIdListSchema,
  RuleIdSchema,
  RuleWarningIdSchema,
  TraitClaimSchema,
} from './factSchemas';
import {
  MAX_CONDITIONS_PER_RULE,
  MAX_ORGANISM_NAME_LENGTH,
  MAX_RULE_SUMMARY_LENGTH,
  MAX_RULES_PER_ORGANISM,
  NAME_SUGGESTION_COUNT,
} from './limits';

// The `result` of an `ok` response, per request type (RFC-009 Decision 4). These are also the
// schemas the provider designer sends to the model as its output format (Story 8.2), so each must
// stay representable as JSON Schema: `.refine()` is fine (it is dropped, and our validators
// enforce the limits rather than the provider), but never `.transform()`, `z.date()`,
// `z.custom()`, `z.map()` or `z.set()`, all of which make `z.toJSONSchema()` throw.

/**
 * A generated rule: flat, with only the fields the model supplies. The app mints `id`,
 * `contentHash` and `schemaVersion` (Story 8.14); `keepId` asks a refine to keep an input rule's
 * id, which the app honours only if that id was in the request. The summary is non-empty here,
 * unlike a request rule's: every generated rule explains itself (CAP-4).
 */
const GeneratedRuleSchema = z.object({
  keepId: RuleIdSchema.optional(),
  conditions: z.array(ConditionSchema).min(1).max(MAX_CONDITIONS_PER_RULE),
  action: SurvivalRuleSchema.shape.payload.shape.action,
  summary: z.string().min(1).max(MAX_RULE_SUMMARY_LENGTH),
});

/**
 * The model's organism. `name`, `dominance` and `agingEnabled` are constrained as `OrganismSchema`
 * constrains them. `colorToken` is present only when the user asked for a colour, and is not
 * checked against the palette registry here: that registry stays in apps/web, and an unknown token
 * falls back to a default rather than failing validation.
 */
export const DescribeOrganismOutputSchema = z.object({
  kind: z.literal('organism'),
  name: OrganismSchema.shape.name,
  dominance: OrganismSchema.shape.dominance,
  agingEnabled: OrganismSchema.shape.agingEnabled,
  colorToken: OrganismSchema.shape.colorToken.optional(),
  rules: z.array(GeneratedRuleSchema).max(MAX_RULES_PER_ORGANISM),
  claims: z.array(TraitClaimSchema),
});
export type DescribeOrganismOutput = z.infer<typeof DescribeOrganismOutputSchema>;

/** `off_topic`, `unsafe` and `injection` reach the client as the model's own decline. */
export const DescribeDeclineOutputSchema = z.object({
  kind: z.literal('decline'),
  reason: z.enum(['off_topic', 'unsafe', 'injection']),
});
export type DescribeDeclineOutput = z.infer<typeof DescribeDeclineOutputSchema>;

/** The result of both `describe` and `refine`. */
export const DescribeOutputSchema = z.discriminatedUnion('kind', [
  DescribeOrganismOutputSchema,
  DescribeDeclineOutputSchema,
]);
export type DescribeOutput = z.infer<typeof DescribeOutputSchema>;

/** CAP-8's suggestions. Distinctness and the library, exclude and blocklist checks are in `validateNamesOutput`. */
export const NamesOutputSchema = z.object({
  names: z.array(z.string().min(1).max(MAX_ORGANISM_NAME_LENGTH)).length(NAME_SUGGESTION_COUNT),
});
export type NamesOutput = z.infer<typeof NamesOutputSchema>;

/**
 * One sentence of a CAP-9 explanation and what it is about: a measured fact (with the value it
 * asserts), a rule, or a rule-check warning. The app renders the chips from the tags, and an
 * untagged sentence or a fact the model was not given is `invalid_output` (Story 8.12).
 */
export const TaggedSentenceSchema = z.object({
  text: z.string().min(1),
  tag: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('fact'),
      fact: FactIdSchema,
      run: FactRunSchema,
      value: FactValueSchema,
      ruleId: RuleIdSchema.optional(),
    }),
    z.object({ kind: z.literal('rule'), ruleId: RuleIdSchema }),
    z.object({
      kind: z.literal('warning'),
      warning: RuleWarningIdSchema,
      ruleIds: RuleIdListSchema,
    }),
  ]),
});
export type TaggedSentence = z.infer<typeof TaggedSentenceSchema>;

export const ExplainOutputSchema = z.object({
  sentences: z.array(TaggedSentenceSchema).min(1),
});
export type ExplainOutput = z.infer<typeof ExplainOutputSchema>;

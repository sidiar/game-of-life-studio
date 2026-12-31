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
  MAX_COLOR_TOKEN_LENGTH,
  MAX_CONDITIONS_PER_RULE,
  MAX_EXPLAIN_SENTENCE_LENGTH,
  MAX_EXPLAIN_SENTENCES,
  MAX_ORGANISM_NAME_LENGTH,
  MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  MAX_RULE_SUMMARY_LENGTH,
  MAX_RULES_PER_ORGANISM,
  MAX_TRAIT_CLAIMS,
  NAME_SUGGESTION_COUNT,
} from './limits';

// The `result` of an `ok` response, per request type (RFC-009 Decision 4). These are also the
// schemas the provider designer sends to the model as its output format (Story 8.2), so each must
// stay representable as JSON Schema: `.refine()` is fine (it is dropped, and our validators
// enforce the limits rather than the provider), but never `.transform()`, `z.date()`,
// `z.custom()`, `z.map()` or `z.set()`, all of which make `z.toJSONSchema()` throw.

/** A palette token id as a request or a result carries it. */
export const ColorTokenSchema = z.string().min(1).max(MAX_COLOR_TOKEN_LENGTH);

const CONTROL = /\p{Cc}/u;

/**
 * Text with no control character (`\p{Cc}`: C0, DEL and C1, so a newline and a tab too), for
 * generated text: a name and a rule summary the model wrote. `JSON.stringify` writes most C0
 * characters as a 6-byte `\u00XX` escape (a newline or a tab takes 2), so without this a field's
 * text could weigh twice its 3-byte worst case (second review, 2026-12-21). Request text uses the
 * looser `noControlCharactersExceptBreaksAndTabs` below (third review). A `.refine()`, so it is
 * dropped from the JSON Schema the provider sees (FD9 of Story 8.1).
 */
export const noControlCharacters = <T extends z.ZodString>(text: T): T =>
  text.refine((value) => !CONTROL.test(value), { message: 'must not contain a control character' });

const CONTROL_OTHER_THAN_BREAK_OR_TAB = /[^\P{Cc}\n\r\t]/u;

/**
 * Request text: no control character other than a line feed, a carriage return or a tab. Users
 * type those (a description is a `<textarea>`, a prompt may be pasted across lines), and
 * `JSON.stringify` writes each as a 2-byte escape; every other `\p{Cc}` character is still
 * rejected, because most of the rest of C0 take the 6-byte `\u00XX` escape (DEL and C1 do not, and
 * are rejected with them; owner decision on the third review, 2026-12-21). Generated text (a name, a rule summary) stays strict with `noControlCharacters`.
 */
export const noControlCharactersExceptBreaksAndTabs = <T extends z.ZodString>(text: T): T =>
  text.refine((value) => !CONTROL_OTHER_THAN_BREAK_OR_TAB.test(value), {
    message: 'must not contain a control character other than a line break or a tab',
  });

/**
 * `@gol/domain`'s condition, with its `organismType` pattern (a library id) bounded like a rule
 * id. Domain bounds neither; a request and a result do. A `.refine()` on the condition, so the
 * JSON Schema carries no `maxLength` for it and the issue's path is the condition, not `pattern`.
 */
export const BoundedConditionSchema = ConditionSchema.refine(
  (condition) =>
    condition.property !== 'organismType' ||
    condition.pattern.length <= MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  { message: `an organismType pattern is at most ${MAX_ORGANISM_TYPE_PATTERN_LENGTH} characters` },
);

/**
 * At most `MAX_TRAIT_CLAIMS` claims, the number of claimable traits. Only the count is bounded
 * here: two claims about the same trait still parse, and are Story 8.14's validator's to refuse
 * (a trait repair's own it never sees: the first draft's take their place).
 */
export const TraitClaimsSchema = z.array(TraitClaimSchema).max(MAX_TRAIT_CLAIMS);

/**
 * A generated rule: flat, with only the fields the model supplies. The app mints `id`,
 * `contentHash` and `schemaVersion` (Story 8.14); `keepId` asks a refine to keep an input rule's
 * id, which the app honours only if that id was in the request. The summary is non-empty here,
 * unlike a request rule's: every generated rule explains itself (CAP-4).
 */
const GeneratedRuleSchema = z.object({
  keepId: RuleIdSchema.optional(),
  conditions: z.array(BoundedConditionSchema).min(1).max(MAX_CONDITIONS_PER_RULE),
  action: SurvivalRuleSchema.shape.payload.shape.action,
  summary: noControlCharacters(z.string().min(1).max(MAX_RULE_SUMMARY_LENGTH)),
});

/**
 * The model's organism. `name`, `dominance` and `agingEnabled` are constrained as `OrganismSchema`
 * constrains them. `colorToken` is present only when the user asked for a colour, and is only a
 * bounded string here: not checked against the palette registry (which stays in apps/web), and not
 * held to `OrganismSchema`'s no-raw-hex guard either. A missing or unknown token is never a
 * validation failure (RFC-009 Decision 4), and a hex value is just an unknown token: Story 8.14's
 * client checks every returned token against the registry and falls back (a new draft takes the
 * next unused default, a refined one keeps its colour), so AR-46 still holds for every SAVED
 * organism, and a hex colour costs neither the schema repair nor the whole draft.
 */
export const DescribeOrganismOutputSchema = z.object({
  kind: z.literal('organism'),
  name: noControlCharacters(OrganismSchema.shape.name),
  dominance: OrganismSchema.shape.dominance,
  agingEnabled: OrganismSchema.shape.agingEnabled,
  colorToken: ColorTokenSchema.optional(),
  rules: z.array(GeneratedRuleSchema).max(MAX_RULES_PER_ORGANISM),
  claims: TraitClaimsSchema,
});
export type DescribeOrganismOutput = z.infer<typeof DescribeOrganismOutputSchema>;

/** The model's own decline: off topic, unsafe, or an injection attempt. */
export const DescribeDeclineOutputSchema = z.object({
  kind: z.literal('decline'),
  reason: z.enum(['off_topic', 'unsafe', 'injection']),
});
export type DescribeDeclineOutput = z.infer<typeof DescribeDeclineOutputSchema>;

/**
 * What the MODEL answers to `describe` and `refine`: an organism or a decline. This is the output
 * format the provider designer sends (Story 8.2) and validates at the endpoint; it never crosses
 * the wire as a `result`. The endpoint maps a decline to its own outcome (`{ outcome: 'off_topic' |
 * 'unsafe' | 'injection' }`, Story 8.15), the route a provider refusal already takes to `unsafe`
 * (RFC-009 Decision 4), so a decline has exactly one wire encoding and a client switching on
 * `outcome` can never open the Editor on one.
 */
export const DescribeOutputSchema = z.discriminatedUnion('kind', [
  DescribeOrganismOutputSchema,
  DescribeDeclineOutputSchema,
]);
export type DescribeOutput = z.infer<typeof DescribeOutputSchema>;

/**
 * The wire `result` of an `ok` response to `describe` and `refine`: the organism variant only.
 * `designerResponseSchema(DescribeResultSchema)` therefore rejects `{ outcome: 'ok', result: {
 * kind: 'decline' } }`.
 */
export const DescribeResultSchema = DescribeOrganismOutputSchema;
export type DescribeResult = DescribeOrganismOutput;

/** CAP-8's suggestions. Distinctness and the library, exclude and blocklist checks are in `validateNamesOutput`. */
export const NamesOutputSchema = z.object({
  names: z.array(z.string().min(1).max(MAX_ORGANISM_NAME_LENGTH)).length(NAME_SUGGESTION_COUNT),
});
export type NamesOutput = z.infer<typeof NamesOutputSchema>;

/**
 * One sentence of a CAP-9 explanation and what it is about: a measured fact (with the value it
 * asserts), a rule, or a rule-check warning. The app renders the chips from the tags, and an
 * untagged sentence or a fact the model was not given is `invalid_output`
 * (`validateExplainOutput`).
 */
export const TaggedSentenceSchema = z.object({
  text: noControlCharacters(z.string().min(1).max(MAX_EXPLAIN_SENTENCE_LENGTH)),
  tag: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('fact'),
      fact: FactIdSchema,
      // Required on a per-run fact, absent on a `CROSS_RUN_FACTS` one. Optional here so the model
      // is never made to invent a run; `validateExplainOutput` enforces the rule.
      run: FactRunSchema.optional(),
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
  sentences: z.array(TaggedSentenceSchema).min(1).max(MAX_EXPLAIN_SENTENCES),
});
export type ExplainOutput = z.infer<typeof ExplainOutputSchema>;

import {
  MAX_DOMINANCE,
  MAX_ORGANISM_DESCRIPTION_LENGTH,
  MAX_ORGANISM_NAME_LENGTH,
  MIN_DOMINANCE,
  SurvivalRuleSchema,
} from '@gol/domain';
import { z } from 'zod';
import {
  MeasuredFactsSchema,
  MeasuredTraitsSchema,
  RuleIdSchema,
  RuleWarningSchema,
} from './factSchemas';
import {
  MAX_CONDITIONS_PER_RULE,
  MAX_DEADLINE_MS,
  MAX_EXCLUDED_NAMES,
  MAX_HISTORY_TURN_LENGTH,
  MAX_HISTORY_TURNS,
  MAX_INSTRUCTION_LENGTH,
  MAX_LIBRARY_NAMES,
  MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  MAX_PALETTE_TOKENS,
  MAX_PROMPT_LENGTH,
  MAX_RULES_PER_ORGANISM,
} from './limits';
import {
  BoundedConditionSchema,
  ColorTokenSchema,
  DescribeOrganismOutputSchema,
  noControlCharactersExceptBreaksAndTabs as requestText,
  TraitClaimsSchema,
} from './resultSchemas';
import { VisitorTokenSchema } from './visitorToken';

// The four request types of `POST /v1/design` (RFC-009 Decision 4). Every string has a length
// bound and every list a count bound, and request text (prompt, instruction, history, names,
// description, summaries) rejects control characters other than a line break or a tab (second
// review, 2026-12-21; line breaks and tabs allowed on the third review). The bounds keep
// each field sane, but they multiply, so they do not bound the body: the body as a whole is capped
// separately (`MAX_REQUEST_BODY_BYTES`, which is what bounds the body's share of the cost the ledger reserves), because
// a parsed object has no body to measure.

const RuleActionSchema = SurvivalRuleSchema.shape.payload.shape.action;

/** The domain's lower bound of 1 condition, plus the request's upper bound. */
const RequestConditionsSchema = z.array(BoundedConditionSchema).min(1).max(MAX_CONDITIONS_PER_RULE);

/**
 * A rule as the Editor's unsaved draft holds it, flattened (`action` and `summary` beside the
 * conditions, no `contentHash`: the app recomputes it). Its `summary` may be empty, as
 * `@gol/domain` allows: hand-built rules often have none. Only a generated rule needs one (CAP-4).
 */
const RequestRuleSchema = z.object({
  conditions: RequestConditionsSchema,
  action: RuleActionSchema,
  summary: requestText(SurvivalRuleSchema.shape.payload.shape.summary),
});

/** The same rule with its id, which `explain` tags cite and a refine's `keepId` refers back to. */
const IdentifiedRequestRuleSchema = RequestRuleSchema.extend({ id: RuleIdSchema });

const rulesOf = <T extends z.ZodType>(rule: T) => z.array(rule).max(MAX_RULES_PER_ORGANISM);

// The organism in a request is the Editor's draft, not an `OrganismSchema` record: it may have no
// id yet (create mode), and its name may be empty, because asking for a name is the point of CAP-8.
const NameTextSchema = requestText(z.string().max(MAX_ORGANISM_NAME_LENGTH));
const DraftDescriptionSchema = requestText(
  z.string().max(MAX_ORGANISM_DESCRIPTION_LENGTH),
).optional();

const NamesOrganismSchema = z.object({
  name: NameTextSchema,
  description: DraftDescriptionSchema,
  rules: rulesOf(RequestRuleSchema),
});

const ExplainOrganismSchema = z.object({
  name: NameTextSchema,
  description: DraftDescriptionSchema,
  rules: rulesOf(IdentifiedRequestRuleSchema),
});

/** A refine's draft carries everything the model may change, with rule ids for `keepId`. */
const RefineDraftSchema = z.object({
  name: NameTextSchema,
  description: DraftDescriptionSchema,
  dominance: z.number().int().min(MIN_DOMINANCE).max(MAX_DOMINANCE),
  agingEnabled: z.boolean(),
  colorToken: ColorTokenSchema,
  rules: rulesOf(IdentifiedRequestRuleSchema),
});

/** The palette's token ids, so the registry stays in apps/web and the endpoint holds no copy. */
const PaletteSchema = z.array(ColorTokenSchema).max(MAX_PALETTE_TOKENS);

/** What is left of the client's 15 s deadline (RFC-009 Decision 5). */
const DeadlineMsSchema = z.number().int().positive().max(MAX_DEADLINE_MS);

const common = { visitor: VisitorTokenSchema, deadlineMs: DeadlineMsSchema };

export const DescribeRequestSchema = z.object({
  type: z.literal('describe'),
  ...common,
  prompt: requestText(z.string().min(1).max(MAX_PROMPT_LENGTH)),
  palette: PaletteSchema,
  // Set only on the one trait repair (RFC-009 Decision 5): the first draft, what it claimed, and
  // what was measured. The endpoint answers it with exactly one model call, and the result carries
  // these `claims`, never the model's own (`validateDescribeOutput`'s `firstDraftClaims`).
  traitRepair: z
    .object({
      draft: DescribeOrganismOutputSchema,
      claims: TraitClaimsSchema,
      measured: MeasuredTraitsSchema,
    })
    .optional(),
});
export type DescribeRequest = z.infer<typeof DescribeRequestSchema>;

export const RefineRequestSchema = z.object({
  type: z.literal('refine'),
  ...common,
  draft: RefineDraftSchema,
  // The organism's own library id, once it has one, so that an `organismType` rule about its own
  // cells is not read as one about another's (Story 8.18). Beside the draft, not in it: the draft is
  // what the model may change. Bounded as the pattern it is compared with.
  organismId: z.string().min(1).max(MAX_ORGANISM_TYPE_PATTERN_LENGTH).optional(),
  history: z.array(requestText(z.string().max(MAX_HISTORY_TURN_LENGTH))).max(MAX_HISTORY_TURNS),
  instruction: requestText(z.string().min(1).max(MAX_INSTRUCTION_LENGTH)),
  palette: PaletteSchema,
});
export type RefineRequest = z.infer<typeof RefineRequestSchema>;

export const NamesRequestSchema = z.object({
  type: z.literal('names'),
  ...common,
  organism: NamesOrganismSchema,
  // For duplicates only. The client sends as many as fit (RFC-009 Decision 4), so an entry may be
  // an empty name; like all request text, it may hold a line break or a tab but no other control
  // character.
  libraryNames: z.array(NameTextSchema).max(MAX_LIBRARY_NAMES),
  exclude: z.array(NameTextSchema).max(MAX_EXCLUDED_NAMES),
});
export type NamesRequest = z.infer<typeof NamesRequestSchema>;

export const ExplainRequestSchema = z.object({
  type: z.literal('explain'),
  ...common,
  organism: ExplainOrganismSchema,
  facts: MeasuredFactsSchema,
  // Bounded by the rule limit, like every rule-keyed list (second review, 2026-12-21).
  warnings: z.array(RuleWarningSchema).max(MAX_RULES_PER_ORGANISM),
});
export type ExplainRequest = z.infer<typeof ExplainRequestSchema>;

/** The `POST /v1/design` body. `type` is also the request type CAP-7 records. */
export const DesignerRequestSchema = z.discriminatedUnion('type', [
  DescribeRequestSchema,
  RefineRequestSchema,
  NamesRequestSchema,
  ExplainRequestSchema,
]);
export type DesignerRequest = z.infer<typeof DesignerRequestSchema>;
export type DesignerRequestType = DesignerRequest['type'];

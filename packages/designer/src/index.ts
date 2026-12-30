/**
 * ⚠️ `package.json` declares `"sideEffects": false` for this package, which is only true while no
 * module under `src/` registers anything at import time. Module-level work today is limited to
 * defining schemas and constants. Add an import-time registration or side effect anything relies
 * on, and the bundler will drop it from any route that does not import it by name — silently, with
 * every unit test still green. JSON takes no comment, so the invariant lives here, at the barrel
 * every consumer goes through.
 *
 * @gol/designer is the contract the browser, the endpoint and the eval suite share (RFC-009
 * Decision 2): the port, the request and result schemas, the outcome vocabulary and the output
 * validators. No `fetch`, no provider SDK, no prompt text.
 */

export type {
  DescribeInput,
  DesignerAbortSignal,
  ExplainInput,
  NamesInput,
  OrganismDesigner,
  RefineInput,
} from './organismDesigner';

export {
  DESIGNER_STATUSES,
  DesignerFailureOutcomeSchema,
  DesignerOutcomeSchema,
  designerResponseSchema,
  DesignerStatusResponseSchema,
  DesignerStatusSchema,
  DesignerStatusValueSchema,
  WIRE_FAILURE_OUTCOMES,
} from './outcomes';
export type {
  DesignerFailureOutcome,
  DesignerOutcome,
  DesignerResult,
  DesignerStatus,
  DesignerStatusResponse,
  DesignerStatusValue,
} from './outcomes';

export {
  MAX_COLOR_TOKEN_LENGTH,
  MAX_CONDITIONS_PER_RULE,
  MAX_DEADLINE_MS,
  MAX_EXCLUDED_NAMES,
  MAX_EXPLAIN_SENTENCE_LENGTH,
  MAX_EXPLAIN_SENTENCES,
  MAX_FACT_SEEDS,
  MAX_GENERATED_AGE,
  MAX_GENERATED_NEIGHBOR_COUNT,
  MAX_HISTORY_TURN_LENGTH,
  MAX_HISTORY_TURNS,
  MAX_INSTRUCTION_LENGTH,
  MAX_LIBRARY_NAMES,
  MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  MAX_PALETTE_TOKENS,
  MAX_PROMPT_LENGTH,
  MAX_REQUEST_BODY_BYTES,
  MAX_RULE_ID_LENGTH,
  MAX_RULE_SUMMARY_LENGTH,
  MAX_RULES_PER_ORGANISM,
  MAX_TRAIT_CLAIMS,
  NAME_SUGGESTION_COUNT,
} from './limits';

export { FACT_RUN_PROTOCOL, FACT_RUN_RIVAL } from './factRunProtocol';

export { DESIGN_PATH, STATUS_PATH } from './routes';

export { utf8ByteLength } from './utf8ByteLength';

export { VisitorTokenSchema } from './visitorToken';
export type { VisitorToken } from './visitorToken';

export {
  ClaimableFactSchema,
  CROSS_RUN_FACTS,
  ExtinctionValueSchema,
  FactIdSchema,
  FactRunSchema,
  FactValueSchema,
  MaxAgeValueSchema,
  MeasuredFactsSchema,
  MeasuredTraitsSchema,
  OscillationValueSchema,
  RuleIdListSchema,
  RuleIdSchema,
  RuleWarningIdSchema,
  RuleWarningSchema,
  RunFactsSchema,
  TraitClaimSchema,
  TrendValueSchema,
} from './factSchemas';
export type {
  ClaimableFact,
  CrossRunFact,
  ExtinctionValue,
  FactId,
  FactRun,
  FactValue,
  MaxAgeValue,
  MeasuredFacts,
  MeasuredTraits,
  OscillationValue,
  RuleWarning,
  RuleWarningId,
  RunFacts,
  TraitClaim,
  TrendValue,
} from './factSchemas';

export {
  DescribeRequestSchema,
  DesignerRequestSchema,
  ExplainRequestSchema,
  NamesRequestSchema,
  RefineRequestSchema,
} from './requestSchemas';
export type {
  DescribeRequest,
  DesignerRequest,
  DesignerRequestType,
  ExplainRequest,
  NamesRequest,
  RefineRequest,
} from './requestSchemas';

export {
  ColorTokenSchema,
  DescribeDeclineOutputSchema,
  DescribeOrganismOutputSchema,
  DescribeOutputSchema,
  DescribeResultSchema,
  ExplainOutputSchema,
  NamesOutputSchema,
  TaggedSentenceSchema,
} from './resultSchemas';
export type {
  DescribeDeclineOutput,
  DescribeOrganismOutput,
  DescribeOutput,
  DescribeResult,
  ExplainOutput,
  NamesOutput,
  TaggedSentence,
} from './resultSchemas';

export { describeWithTraitCheck } from './describeWithTraitCheck';
export type {
  DescribeWithTraitCheckDeps,
  DescribeWithTraitCheckRequest,
  DescribeWithTraitCheckResult,
  MeasureTraits,
} from './describeWithTraitCheck';

export { compareClaims } from './traitClaims';
export type { ClaimComparison, TraitMismatch } from './traitClaims';

export { createDescribeValidator, validateDescribeOutput } from './validateDescribeOutput';
export type {
  DescribeRuleChecks,
  DescribeValidationContext,
  DescribeVerdict,
} from './validateDescribeOutput';

export { createExplainValidator, validateExplainOutput } from './validateExplainOutput';
export type { ExplainValidationContext, ExplainVerdict } from './validateExplainOutput';

export {
  createNamesValidator,
  nameKey,
  prepareBlocklist,
  validateNamesOutput,
} from './validateNamesOutput';
export type {
  NamesValidationContext,
  NamesVerdict,
  PreparedBlocklist,
} from './validateNamesOutput';

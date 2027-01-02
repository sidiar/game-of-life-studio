import {
  ORGANISM_SCHEMA_VERSION,
  OrganismSchema,
  type Condition,
  type Organism,
  type SurvivalRule,
} from '@gol/domain';
import {
  isRuleCompilationError,
  validateSurvivalRules,
  type RuleWarning,
  type RuleWarningId,
  type SurvivalRules,
} from '@gol/simulation';
import type { TraitClaim } from './factSchemas';
import type { RefineInput } from './organismDesigner';
import { MAX_GENERATED_AGE, MAX_GENERATED_NEIGHBOR_COUNT } from './limits';
import { DescribeResultSchema, type DescribeResult } from './resultSchemas';

/**
 * The rule checks, received and never imported: `@gol/simulation/facts` ships the fact runner too,
 * and routes import this package statically (RFC-009 Decision 10).
 */
export type DescribeRuleChecks = (
  rules: SurvivalRules,
  selfId: string | null,
  only: readonly RuleWarningId[],
) => RuleWarning[];

export interface DescribeValidationContext {
  readonly checkRules: DescribeRuleChecks;
  /**
   * The draft a refine started from; absent for a describe. ⚠️ Not proven to be parsed: the Worker
   * checks a request's kinds and never its values, so its rules are compared and never indexed.
   */
  readonly refineDraft?: Pick<RefineInput['draft'], 'rules'>;
  /**
   * The organism's own library id, for the rule checks; absent or `null` for a draft that has none
   * yet, a describe's always. Without it a refine's new rule about the organism's own cells
   * (`organismType` naming itself) reads as one about another's. It does not widen which ids a rule
   * may name: those are `refineDraft`'s alone.
   */
  readonly selfId?: string | null;
  /**
   * Set when the output answers a trait repair: the claims the first draft made. The result carries
   * these, and the output's own are not looked at, so that a repair is never lost over a field nobody
   * uses (RFC-009 Decision 5). They are checked like any claims: at the endpoint they come from a
   * request. Or `[]` for a refine, which is never measured.
   *
   * ⚠️ So a fault in THESE is reported as the output's (`ok: false`, the same errors). The endpoint's
   * shape check does not prove them valid claims, only this does.
   */
  readonly firstDraftClaims?: readonly TraitClaim[];
}

export type DescribeVerdict =
  | {
      ok: true;
      result: DescribeResult;
      /** The result as an organism that can run, with placeholders for what only the app can mint. */
      candidate: Organism;
    }
  | { ok: false; errors: string[] };

type GeneratedRule = DescribeResult['rules'][number];

/** All the messages go into one repair request; past this many the rest are only counted. */
const MAX_ERRORS = 20;

/** With a space in it: no UUID, and not the built-in organism's id. */
const CANDIDATE_ID = 'describe candidate';
/** Never the returned token: `OrganismSchema` refuses a hex value, and a colour costs no repair. */
const CANDIDATE_COLOR_TOKEN = 'describe-candidate';

/** The warnings that make a generated rule invalid (owner decision D4, 2026-12-21). */
const REFUSED_WARNINGS = [
  'unsatisfiable',
  'notOwnCell',
] as const satisfies readonly RuleWarningId[];
const REFUSED_BECAUSE: { readonly [Warning in (typeof REFUSED_WARNINGS)[number]]: string } = {
  unsatisfiable: 'no cell can ever meet its conditions',
  notOwnCell:
    'a survive or die rule acts only on cells the organism holds, and it can never match one',
};

/**
 * CAP-2 and CAP-4's checks on a generated organism, for `describe` and, with a `refineDraft`, for
 * `refine`: it parses, compiles, explains each rule, holds nothing the Editor would refuse to save,
 * names no other organism, and has no rule that can never apply (RFC-009 Decision 4).
 *
 * The organism variant only: a model's decline is the endpoint's to map before it gets here. An
 * unknown `colorToken` is no fault: the app replaces it.
 *
 * Never throws, and reports every fault in one pass, for the reason `validateNamesOutput` gives.
 */
export function validateDescribeOutput(
  output: unknown,
  context: DescribeValidationContext,
): DescribeVerdict {
  return createDescribeValidator(context)(output);
}

/** `validateDescribeOutput` for more than one answer to the same request: its lookups are built once. */
export function createDescribeValidator({
  checkRules,
  refineDraft,
  selfId = null,
  firstDraftClaims,
}: DescribeValidationContext): (output: unknown) => DescribeVerdict {
  const draftRules = refineDraft?.rules ?? [];
  const draftRuleKeys = new Set(draftRules.map(ruleKey));
  const draftOrganismIds = new Set(
    draftRules.flatMap(({ conditions }) => organismIdsIn(conditions)),
  );

  return (output) => {
    const parsed = DescribeResultSchema.safeParse(withClaims(output, firstDraftClaims));
    if (!parsed.success) return fail(parsed.error.issues.map(issueText));
    const result = parsed.data;
    const candidate = candidateOf(result);
    const cannotRun = candidateFaults(candidate);
    if (cannotRun.length > 0) return fail(cannotRun);

    const errors: string[] = [];
    const forEachRule = (faultsOf: (rule: GeneratedRule, index: number) => string[]) =>
      result.rules.forEach((rule, index) =>
        errors.push(...faultsOf(rule, index).map((fault) => `rule ${index + 1}: ${fault}`)),
      );

    if (result.name.trim() === '') errors.push('the name is blank');
    if (result.rules.length === 0) errors.push('there are no rules');
    forEachRule(({ summary }) => (summary.trim() === '' ? ['the summary is blank'] : []));
    const claimed = result.claims.map(({ fact }) => fact);
    for (const fact of new Set(claimed.filter((fact, index) => claimed.indexOf(fact) !== index))) {
      errors.push(`there is more than one claim about ${fact}`);
    }
    // By id and not by rule: a refine may move an id the draft already names into another rule.
    forEachRule(({ conditions }) =>
      organismIdsIn(conditions)
        .filter((id) => !draftOrganismIds.has(id))
        .map((id) => `an organismType condition names ${JSON.stringify(id)}: leave it out`),
    );
    // What is wrong with a rule the user already had is not the model's to repair.
    const kept = result.rules.map((rule) => draftRuleKeys.has(ruleKey(rule)));
    forEachRule(({ conditions }, index) => (kept[index] ? [] : conditions.flatMap(literalFaults)));
    // Both warnings are about one rule alone, so a kept rule, whose answer nobody reads, is not sent.
    const unkept = candidate.survivalRules.filter((_, index) => !kept[index]);
    const refused = refusedRules(checkRules(unkept, selfId, REFUSED_WARNINGS));
    forEachRule((_, index) => (kept[index] ? [] : (refused.get(candidateRuleId(index)) ?? [])));
    return errors.length === 0 ? { ok: true, result, candidate } : fail(errors);
  };
}

/** Before the parse, which would refuse the output for the claims it is about to lose. */
function withClaims(output: unknown, claims: readonly TraitClaim[] | undefined): unknown {
  if (claims === undefined || typeof output !== 'object' || output === null) return output;
  return { ...output, claims };
}

const candidateRuleId = (index: number) => `rule-${index + 1}`;

function candidateOf({ name, dominance, agingEnabled, rules }: DescribeResult): Organism {
  return {
    schemaVersion: ORGANISM_SCHEMA_VERSION,
    id: CANDIDATE_ID,
    name,
    colorToken: CANDIDATE_COLOR_TOKEN,
    dominance,
    agingEnabled,
    survivalRules: rules.map(({ conditions, action, summary }, index) => ({
      id: candidateRuleId(index),
      // One per rule: the session's evaluator cache is keyed on the hashes (Decision E.4).
      contentHash: candidateRuleId(index),
      conditions,
      payload: { summary, action },
    })),
  };
}

/**
 * Why the candidate cannot run, if it cannot. The result schema refuses the same things today; this
 * keeps "it runs" true on the day the domain or the engine asks for more than that schema does.
 * Exported for its test, not on the barrel.
 */
export function candidateFaults(candidate: Organism): string[] {
  const parsed = OrganismSchema.safeParse(candidate);
  if (!parsed.success) return parsed.error.issues.map(issueText);
  try {
    validateSurvivalRules(candidate.id, candidate.survivalRules);
    return [];
  } catch (error) {
    if (!isRuleCompilationError(error)) throw error;
    // The message opens with the placeholder ids, which mean nothing to the model.
    const detail = error.message.slice(error.message.indexOf(': ') + 2);
    const index = candidate.survivalRules.findIndex(({ id }) => id === error.ruleId);
    return [`rule ${index + 1}: ${detail}`];
  }
}

/** Rule id → why it is refused. Read by id: a checker may answer with more than it was asked. */
function refusedRules(warnings: readonly RuleWarning[]): Map<string, string[]> {
  const refused = new Map<string, string[]>();
  for (const { warning, ruleIds } of warnings) {
    const known = REFUSED_WARNINGS.find((id) => id === warning);
    if (known === undefined) continue;
    for (const id of ruleIds) refused.set(id, [...(refused.get(id) ?? []), REFUSED_BECAUSE[known]]);
  }
  return refused;
}

function organismIdsIn(conditions: readonly Condition[]): string[] {
  return conditions.flatMap((condition) =>
    condition.property === 'organismType' ? [condition.pattern] : [],
  );
}

/** What the Editor's own fields would refuse, so that a draft never opens with Save blocked. */
function literalFaults(condition: Condition): string[] {
  const { property, pattern } = condition;
  if (property === 'cellState' || property === 'organismType') return [];
  const max = property === 'age' ? MAX_GENERATED_AGE : MAX_GENERATED_NEIGHBOR_COUNT;
  const literals = Array.isArray(pattern) ? pattern : [pattern];
  const errors = literals
    .filter((literal) => literal > max)
    .map((literal) => `${property} is compared with ${literal}, and the highest allowed is ${max}`);
  if (Array.isArray(pattern) && pattern[0] === pattern[1]) {
    errors.push(`the ${property} range starts and ends at ${pattern[0]}: use "eq"`);
  }
  return errors;
}

/** A rule by what it does: its action and its conditions as a set. No id and no summary. */
function ruleKey({
  action,
  conditions,
}: {
  action: SurvivalRule['payload']['action'];
  conditions: readonly Condition[];
}): string {
  const keys = conditions.map(({ property, operator, pattern }) =>
    JSON.stringify([property, operator, pattern]),
  );
  return JSON.stringify([action, ...[...new Set(keys)].sort()]);
}

/** An issue with its place, in the words the other errors use: `rule 3, conditions.0: …`. */
function issueText({ path, message }: { path: readonly PropertyKey[]; message: string }): string {
  const [field, index, ...rest] = path;
  if (field === undefined) return `the result: ${message}`;
  const item = field === 'rules' || field === 'survivalRules' ? 'rule' : 'claim';
  if ((item === 'claim' && field !== 'claims') || typeof index !== 'number') {
    return `${path.join('.')}: ${message}`;
  }
  const place = rest.length === 0 ? '' : `, ${rest.join('.')}`;
  return `${item} ${index + 1}${place}: ${message}`;
}

function fail(errors: string[]): DescribeVerdict {
  if (errors.length <= MAX_ERRORS) return { ok: false, errors };
  const shown = errors.slice(0, MAX_ERRORS - 1);
  return { ok: false, errors: [...shown, `and ${errors.length - shown.length} more faults`] };
}

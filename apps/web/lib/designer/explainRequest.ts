import {
  MAX_DEADLINE_MS,
  MAX_REQUEST_BODY_BYTES,
  MAX_RULES_PER_ORGANISM,
  utf8ByteLength,
  type ExplainInput,
  type MeasuredFacts,
  type RuleWarning,
} from '@gol/designer';
import type { FactRunOrganism } from '@gol/simulation';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';
import { ruleContentHash } from '@/lib/organisms/ruleContentHash';
import { parseRuleDraft, type ParsedRuleDraft } from '@/lib/organisms/ruleDraft';
import { designerSizeBlock, type DesignerSizeBlock } from './designerSize';
import { sendableNameAndDescription, sendableSummary, VISITOR_PLACEHOLDER } from './requestText';

/** One organism, as the endpoint is told of it and as the fact runner and the rule checks read it. */
export interface ExplainSubject {
  organism: ExplainInput['organism'];
  runOrganism: FactRunOrganism;
}

type SentDraft = Pick<OrganismDraft, 'name' | 'description' | 'survivalRules'>;

/** With the draft's rule ids and in its order: the answer's tags cite them. */
function sentOrganism(
  draft: Pick<SentDraft, 'name' | 'description'>,
  rules: readonly ParsedRuleDraft[],
): ExplainInput['organism'] {
  return {
    ...sendableNameAndDescription(draft),
    rules: rules.map(({ id, conditions, payload: { action, summary } }) => ({
      id,
      conditions,
      action,
      summary: sendableSummary(summary),
    })),
  };
}

/**
 * The draft as it stands, or `null` when one of its rules does not parse: without that rule it would
 * be another organism that is explained.
 *
 * ⚠️ With the real `contentHash`es and not the preview's `rule.id` stand-in: the rival run has two
 * organisms, and the evaluator cache is keyed on the hashes (Decision E.4).
 */
export async function explainSubjectOf(
  draft: Pick<OrganismDraft, 'name' | 'description' | 'dominance' | 'survivalRules'>,
  runId: string,
): Promise<ExplainSubject | null> {
  const parsed: ParsedRuleDraft[] = [];
  for (const rule of draft.survivalRules) {
    const one = parseRuleDraft(rule);
    if (one === null) return null;
    parsed.push(one);
  }
  const survivalRules = await Promise.all(
    parsed.map(async (rule) => ({ ...rule, contentHash: await ruleContentHash(rule) })),
  );
  return {
    organism: sentOrganism(draft, parsed),
    runOrganism: { id: runId, survivalRules, dominance: draft.dominance },
  };
}

/** Over the body cap, measured as the HTTP client measures it. */
const isOverCap = (input: Partial<ExplainInput>) =>
  utf8ByteLength(JSON.stringify({ type: 'explain', visitor: VISITOR_PLACEHOLDER, ...input })) >
  MAX_REQUEST_BODY_BYTES;

/**
 * Why the organism cannot be sent, as far as that is known before it is measured. A rule that does
 * not parse is not counted: it blocks the action for its own reason.
 */
export function explainSizeBlock(draft: SentDraft): DesignerSizeBlock | null {
  const block = designerSizeBlock(draft);
  if (block !== null) return block;
  const rules = draft.survivalRules.flatMap((rule) => parseRuleDraft(rule) ?? []);
  return isOverCap({ deadlineMs: MAX_DEADLINE_MS, organism: sentOrganism(draft, rules) })
    ? 'too_large'
    : null;
}

/**
 * The request, or `null` when it must not be sent: more warnings than the contract takes (50 warned
 * rules and no Born rule give 51), or a body over the cap once the facts are in it.
 */
export function buildExplainInput({
  organism,
  facts,
  warnings,
  deadlineMs,
}: {
  organism: ExplainInput['organism'];
  facts: MeasuredFacts;
  warnings: readonly RuleWarning[];
  deadlineMs: number;
}): ExplainInput | null {
  if (warnings.length > MAX_RULES_PER_ORGANISM) return null;
  const input: ExplainInput = { deadlineMs, organism, facts, warnings: [...warnings] };
  return isOverCap(input) ? null : input;
}

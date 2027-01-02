import {
  MAX_DEADLINE_MS,
  validateDescribeOutput,
  type OrganismDesigner,
  type RefineInput,
} from '@gol/designer';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { buildDescribedOrganism } from './describedOrganism';
import type { DescribeRun } from './describeRun';
import { MIN_SEND_DEADLINE_MS } from './designerTimeouts';
import { loadFactTools, type FactTools } from './factTools';
import { buildRefineInput } from './refineRequest';
import type { DesignerAvailability } from './useDesignerAvailability';

export interface RefineRunDeps {
  designer: Pick<OrganismDesigner, 'refine'>;
  loadTools?: () => Promise<FactTools>;
  now?: () => number;
  newId?: () => string;
}

export interface RefineRunArgs {
  /** `refineDraftOf`'s. */
  draft: RefineInput['draft'];
  history: readonly string[];
  /** `sendablePrompt`'s. */
  instruction: string;
  organismId: string | null;
}

/**
 * One follow-up (CAP-5): the request, the checks on its answer, and the record the app mints from it.
 * No trait check and no fact run: a refine is never measured (RFC-009 Decision 5).
 *
 * Every expected failure is an outcome; only a port that rejects makes it reject.
 */
export async function runRefine(
  {
    designer,
    loadTools = loadFactTools,
    now = () => performance.now(),
    newId = () => crypto.randomUUID(),
  }: RefineRunDeps,
  { draft, history, instruction, organismId, startedAt }: RefineRunArgs & { startedAt: number },
  signal: AbortSignal,
): Promise<DescribeRun> {
  // For the rule checks. Offline is not a bug: a chunk that cannot be fetched is an outcome.
  const tools = await loadTools().catch(() => null);
  if (tools === null || signal.aborted) return { kind: 'failure', outcome: 'unavailable' };

  const deadlineMs = Math.floor(MAX_DEADLINE_MS - (now() - startedAt));
  if (deadlineMs < MIN_SEND_DEADLINE_MS.refine) return { kind: 'failure', outcome: 'timeout' };
  const input = buildRefineInput({ draft, history, instruction, organismId, deadlineMs });
  if (input === null) return { kind: 'too_large' };

  const response = await designer.refine(input, signal);
  if (response.outcome !== 'ok') {
    const { outcome, retryAfterSeconds } = response;
    return { kind: 'failure', outcome, retryAfterSeconds };
  }
  // The client trusts no response (`describeWithTraitCheck` does the same).
  const verdict = validateDescribeOutput(response.result, {
    checkRules: (rules, selfId, only) => tools.checkRules(rules, selfId, only),
    refineDraft: input.draft,
    selfId: organismId,
    firstDraftClaims: [],
  });
  if (!verdict.ok) return { kind: 'failure', outcome: 'invalid_output' };

  const organism = await buildDescribedOrganism({
    result: verdict.result,
    description: input.draft.description ?? '',
    fallbackColorToken: input.draft.colorToken,
    keepableRuleIds: new Set(input.draft.rules.map(({ id }) => id)),
    newId,
  });
  return {
    kind: 'draft',
    organism,
    report: {
      name: organism.name,
      ruleCount: organism.survivalRules.length,
      claims: [],
      mismatches: [],
    },
  };
}

/**
 * Starts a follow-up under the user's 15 s, and counts it. `onSettled` is called once, never in this
 * call, and not at all after the returned `stop`. Unlike a Describe there is no first draft to wait
 * for at the deadline.
 */
export function startRefineRun({
  designer,
  availability,
  onSettled,
  ...args
}: RefineRunArgs & {
  designer: Pick<OrganismDesigner, 'refine'>;
  availability: Pick<DesignerAvailability, 'reportBudgetExhausted'>;
  onSettled(run: DescribeRun): void;
}): () => void {
  const startedAt = performance.now();
  countAiEvent('ai/use/refine');
  const controller = new AbortController();
  let live = true;

  const settle = (run: DescribeRun) => {
    if (!live) return;
    live = false;
    clearTimeout(timer);
    onSettled(run);
    if (run.kind === 'failure' && run.outcome === 'budget_exhausted') {
      availability.reportBudgetExhausted(run.retryAfterSeconds);
    }
  };

  const timer = setTimeout(() => {
    settle({ kind: 'failure', outcome: 'timeout' });
    controller.abort();
  }, MAX_DEADLINE_MS);

  void runRefine({ designer }, { ...args, startedAt }, controller.signal).then(
    settle,
    (error: unknown) => {
      // A bug to see (RFC-009 Decision 2 has every method resolve): thrown on, unhandled, but only
      // after the run has settled, or its trigger would stay busy.
      settle({ kind: 'failure', outcome: 'unavailable' });
      throw error;
    },
  );

  return () => {
    live = false;
    clearTimeout(timer);
    controller.abort();
  };
}

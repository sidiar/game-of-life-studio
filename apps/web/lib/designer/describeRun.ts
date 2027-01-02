import {
  describeWithTraitCheck,
  MAX_DEADLINE_MS,
  type DesignerFailureOutcome,
  type OrganismDesigner,
} from '@gol/designer';
import type { Organism } from '@gol/domain';
import { countAiEvent } from '@/components/analytics/aiEvents';
import type { DraftReport } from './aiSession';
import { buildDescribedOrganism } from './describedOrganism';
import { buildDescribeInput, describeBodyFits } from './describeRequest';
import { MIN_SEND_DEADLINE_MS } from './designerTimeouts';
import { loadFactTools, type FactTools } from './factTools';
import { measureInSlices, yieldToBrowser } from './measureFacts';
import type { DesignerAvailability } from './useDesignerAvailability';

export type DescribeRun =
  | {
      kind: 'draft';
      organism: Organism;
      report: DraftReport;
      /** The trait repair's own failure, when it had one (`budget_exhausted` turns the ✨ off). */
      repairOutcome?: DesignerFailureOutcome;
      retryAfterSeconds?: number;
    }
  | { kind: 'failure'; outcome: DesignerFailureOutcome; retryAfterSeconds?: number }
  /** The first request is over the body cap: nothing was sent. */
  | { kind: 'too_large' };

export interface DescribeRunDeps {
  designer: Pick<OrganismDesigner, 'describe'>;
  loadTools?: () => Promise<FactTools>;
  now?: () => number;
  newId?: () => string;
  yieldBetween?: () => Promise<void>;
}

/**
 * One Describe (CAP-1, CAP-3): the request, the measurement of what the draft claims, its one repair,
 * and the record the app mints from the result.
 *
 * Every expected failure is an outcome; only a port that rejects makes it reject. It sets no timer
 * and counts nothing: that is `startDescribeRun`'s.
 */
export async function runDescribe(
  {
    designer,
    loadTools = loadFactTools,
    now = () => performance.now(),
    newId = () => crypto.randomUUID(),
    yieldBetween = yieldToBrowser,
  }: DescribeRunDeps,
  {
    prompt,
    fallbackColorToken,
    startedAt,
  }: { prompt: string; fallbackColorToken: string; startedAt: number },
  signal: AbortSignal,
): Promise<DescribeRun> {
  // Needed even for a draft with no claims: its rules are checked too. Offline is not a bug: a chunk
  // that cannot be fetched is an outcome.
  const tools = await loadTools().catch(() => null);
  if (tools === null || signal.aborted) return { kind: 'failure', outcome: 'unavailable' };

  const deadlineMs = Math.floor(MAX_DEADLINE_MS - (now() - startedAt));
  if (deadlineMs < MIN_SEND_DEADLINE_MS.describe) return { kind: 'failure', outcome: 'timeout' };
  const input = buildDescribeInput({ prompt, deadlineMs });
  if (input === null) return { kind: 'too_large' };

  const run = await describeWithTraitCheck(
    {
      designer: {
        // Only the trait repair can be over the cap here. Unsent, it leaves the first draft standing.
        describe: async (request, portSignal) =>
          describeBodyFits(request)
            ? designer.describe(request, portSignal)
            : { outcome: 'unavailable' },
      },
      // The solo run alone: a claim is never about a rival (RFC-009 Decision 5).
      measure: (organism) => measureInSlices(tools.createSoloRun(organism), signal, yieldBetween),
      checkRules: (rules, selfId, only) => tools.checkRules(rules, selfId, only),
      now,
    },
    input,
    signal,
  );
  if (run.outcome !== 'ok' && run.outcome !== 'ok_mismatch') {
    const { outcome, retryAfterSeconds } = run;
    return { kind: 'failure', outcome, retryAfterSeconds };
  }

  const { result } = run;
  const organism = await buildDescribedOrganism({
    result,
    description: prompt,
    fallbackColorToken,
    newId,
  });
  const report: DraftReport = {
    name: organism.name,
    ruleCount: organism.survivalRules.length,
    claims: result.claims,
    mismatches: run.outcome === 'ok_mismatch' ? run.mismatches : [],
  };
  return run.outcome === 'ok_mismatch'
    ? {
        kind: 'draft',
        organism,
        report,
        repairOutcome: run.repairOutcome,
        retryAfterSeconds: run.retryAfterSeconds,
      }
    : { kind: 'draft', organism, report };
}

/** How long a run that was stopped at the deadline has to hand over the draft it already had. */
export const DEADLINE_GRACE_MS = 250;

/**
 * Starts a run under the user's 15 s, for the dialog and for "Try again", and counts it. `onSettled`
 * is called once, never in this call, and not at all after the returned `stop`.
 */
export function startDescribeRun({
  designer,
  availability,
  prompt,
  fallbackColorToken,
  onSettled,
}: {
  designer: Pick<OrganismDesigner, 'describe'>;
  availability: Pick<DesignerAvailability, 'reportBudgetExhausted'>;
  prompt: string;
  fallbackColorToken: string;
  onSettled(run: DescribeRun): void;
}): () => void {
  // The whole 15 s are the user's wait, loading and measuring included (RFC-009 Decision 5).
  const startedAt = performance.now();
  countAiEvent('ai/use/describe');
  const controller = new AbortController();
  let live = true;
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout>;

  const settle = (run: DescribeRun) => {
    if (!live) return;
    live = false;
    clearTimeout(timer);
    onSettled(run);
    if (run.kind === 'too_large') return;
    const outcome = run.kind === 'draft' ? run.repairOutcome : run.outcome;
    if (outcome === 'budget_exhausted') availability.reportBudgetExhausted(run.retryAfterSeconds);
  };

  // ⚠️ Stopped first and settled after: a repair that runs out of time leaves a valid first draft,
  // and the run returns it once its signal fires (RFC-009 Decision 5, step 5). The second timer is
  // for a run that never answers, as an `import()` may not.
  timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
    timer = setTimeout(() => settle({ kind: 'failure', outcome: 'timeout' }), DEADLINE_GRACE_MS);
  }, MAX_DEADLINE_MS);

  void runDescribe({ designer }, { prompt, fallbackColorToken, startedAt }, controller.signal).then(
    (run) =>
      // Stopped by the deadline, a request answers `unavailable`.
      settle(timedOut && run.kind !== 'draft' ? { kind: 'failure', outcome: 'timeout' } : run),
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

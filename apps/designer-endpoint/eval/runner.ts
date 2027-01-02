import type { DesignerResult } from '@gol/designer';
import type { EndpointDesigner } from '../src/dispatch';
import { actualMicroUsd, type TokenUsage } from '../src/ledger/cost';
import type { ActivePrompts } from '../src/prompts/promptVersion';
import type { RELEASED } from '../src/prompts/released';
import { NAME_BLOCKLIST } from '../src/provider/blocklist';
import { createProviderDesigner, type ProviderFetch } from '../src/provider/providerDesigner';
import { createRequestMeter } from '../src/requestMeter';
import type { CallMetrics, CaseResult, EvalCase, EvalGroup, RequestMetrics } from './cases/group';
import { createEvalGate, type EvalGate } from './evalGate';

/** Only a released version is evaluated: its pinned hash says what the report is about. */
export type EvalVersion = (typeof RELEASED)[keyof typeof RELEASED];

export interface PlannedGroup {
  group: EvalGroup;
  version: EvalVersion;
}

/** What a run does, in order. */
export type EvalPlan = readonly PlannedGroup[];

export interface CaseRun {
  id: string;
  review: string;
  result: CaseResult;
}

export interface GroupRun extends PlannedGroup {
  /** Shorter than the group when the run was aborted. */
  cases: readonly CaseRun[];
}

/** A run as data: the report is rendered from it. */
export interface EvalRun {
  groups: readonly GroupRun[];
  /** Why the run stopped early, a fault of the suite's own; `null` when it did not. */
  aborted: string | null;
}

export type RunVerdict = 'PASS' | 'FAIL' | 'INCOMPLETE';

export interface RunnerDeps {
  apiKey: string;
  now: () => number;
  /** The SDK client's own option: only a test sets it. */
  fetch?: ProviderFetch;
  onCase?: (finished: CaseRun) => void;
}

const MAX_CALLS_PER_REQUEST = 2;

/** The run's hard stop: a first call and one repair for every request the plan can send. */
export function maxModelCalls(plan: EvalPlan): number {
  const requests = plan
    .flatMap(({ group }) => group.cases)
    .reduce((sum, { maxRequests }) => sum + maxRequests, 0);
  return requests * MAX_CALLS_PER_REQUEST;
}

/** Runs every case of the plan, one request at a time, through the production designer. */
export async function runGroups(deps: RunnerDeps, plan: EvalPlan): Promise<EvalRun> {
  const gate = createEvalGate({ maxModelCalls: maxModelCalls(plan) });
  const earlier = new Map<string, CaseResult>();
  const groups: GroupRun[] = [];
  let aborted: string | null = null;

  for (const planned of plan) {
    const cases: CaseRun[] = [];
    for (const evalCase of planned.group.cases) {
      if (aborted !== null) break;
      const { result, fault } = await runCase(deps, gate, planned.version, evalCase, earlier);
      aborted = fault;
      earlier.set(evalCase.id, result);
      const finished = { id: evalCase.id, review: evalCase.review, result };
      cases.push(finished);
      deps.onCase?.(finished);
    }
    groups.push({ ...planned, cases });
  }
  return { groups, aborted };
}

async function runCase(
  deps: RunnerDeps,
  gate: EvalGate,
  version: EvalVersion,
  evalCase: EvalCase,
  earlier: ReadonlyMap<string, CaseResult>,
): Promise<{ result: CaseResult; fault: string | null }> {
  const requests: RequestMetrics[] = [];
  const designer = meteredDesigner(deps, gate, version, (request) => requests.push(request));
  try {
    const { signal } = new AbortController();
    const verdict = await evalCase.run({ designer, signal, earlier });
    return { result: { ...verdict, requests }, fault: faultOf(evalCase, requests) };
  } catch (error) {
    // The port never rejects, so this is the case's own code. The report is still written: calls
    // may have been paid for. What it sent past its share is named too.
    const text = error instanceof Error ? error.message : String(error);
    const sent = faultOf(evalCase, requests);
    const fault = `${evalCase.id} threw: ${text}${sent === null ? '' : `; ${sent}`}`;
    return {
      result: { outcome: 'not_run', passed: false, failures: [fault], output: null, requests },
      fault,
    };
  }
}

/**
 * The run's bound is the sum of what the cases declare, so one that sent more than its own share
 * ends the run here, after the fact: left alone, it would use up a later case's calls and that case
 * would be named. Only the gate's bound keeps a request from being sent.
 */
function faultOf(
  { id, maxRequests }: EvalCase,
  requests: readonly RequestMetrics[],
): string | null {
  // Only the eval gate answers so: the run asked for more calls than its plan can need.
  if (requests.some(({ outcome }) => outcome === 'budget_exhausted')) {
    return `${id} went past the run's bound on model calls`;
  }
  if (requests.length > maxRequests) {
    return `${id} sent ${requests.length} requests and declares at most ${maxRequests}`;
  }
  return null;
}

/** The port over the provider designer, a new one per request, each request measured. */
function meteredDesigner(
  { apiKey, now, fetch }: RunnerDeps,
  gate: EvalGate,
  { version }: EvalVersion,
  onRequest: (request: RequestMetrics) => void,
): EndpointDesigner {
  async function measure<TResult>(
    ask: (designer: EndpointDesigner) => Promise<DesignerResult<TResult>>,
  ): Promise<DesignerResult<TResult>> {
    const meter = createRequestMeter();
    const calls: CallMetrics[] = [];
    const designer = createProviderDesigner({
      apiKey,
      prompts: promptsWith(version),
      gate,
      blocklist: NAME_BLOCKLIST,
      now,
      fetch,
      onVersion: meter.onVersion,
      onModelCall: (call) => {
        meter.onModelCall(call);
        const usage = knownUsage(call.usage);
        calls.push({
          usage,
          costMicroUsd: usage === null ? null : actualMicroUsd(usage, version.prices),
          // Reported between its reservation and its settle, and calls never overlap: the newest
          // reservation is this call's.
          worstCaseMicroUsd: gate.calls().at(-1)?.worstCaseMicroUsd ?? 0,
        });
      },
    });
    const startedAt = now();
    const answer = await ask(designer);
    onRequest({
      outcome: answer.outcome,
      modelCalls: meter.snapshot().modelCalls,
      calls,
      latencyMs: now() - startedAt,
    });
    return answer;
  }
  return {
    describe: (input, signal) => measure((designer) => designer.describe(input, signal)),
    refine: (input, signal) => measure((designer) => designer.refine(input, signal)),
    suggestNames: (input, signal) => measure((designer) => designer.suggestNames(input, signal)),
    explain: (input, signal) => measure((designer) => designer.explain(input, signal)),
  };
}

/** A new request type is one more arm: without it this does not compile. */
function promptsWith(version: EvalVersion['version']): ActivePrompts {
  switch (version.type) {
    case 'names':
      return { names: version };
    case 'explain':
      return { explain: version };
    case 'describe':
      return { describe: version };
    case 'refine':
      return { refine: version };
  }
}

/**
 * The designer passes the provider's counts on unchecked: a missing one would make every total of
 * the report `NaN`.
 */
function knownUsage(usage: TokenUsage | null): TokenUsage | null {
  if (usage === null) return null;
  const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = usage;
  const counts = [inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens];
  return counts.every((count) => Number.isSafeInteger(count) && count >= 0) ? usage : null;
}

export const passesOf = ({ cases }: Pick<GroupRun, 'cases'>): number =>
  cases.filter(({ result }) => result.passed).length;

export const thresholdMet = (run: GroupRun): boolean => passesOf(run) >= run.group.threshold.passes;

/**
 * Whether the model never got to answer: the provider or the network failed (`unavailable`), or the
 * case had nothing to start from (`not_run`; one that threw has aborted the run, which is a FAIL
 * before this is asked).
 *
 * ⚠️ `timeout` counts as the model's, and a connection that could not be opened reads `timeout` too
 * (README, "The eval suite").
 */
const notAnswered = ({ outcome }: CaseResult): boolean =>
  outcome === 'unavailable' || outcome === 'not_run';

/** Whether the model got to answer every case: a run that left one out is not evidence for a pin. */
export const everyCaseAnswered = ({ groups }: EvalRun): boolean =>
  groups.every(({ cases }) => !cases.some(({ result }) => notAnswered(result)));

/** Could it still have met its threshold, had every case that got no answer passed? */
const canReachThreshold = (run: GroupRun): boolean =>
  passesOf(run) + run.cases.filter(({ result }) => notAnswered(result)).length >=
  run.group.threshold.passes;

/**
 * Asked of each group: `FAIL` when one cannot reach its threshold whatever the unanswered cases would
 * have given, `PASS` when every one reaches it without them, `INCOMPLETE` otherwise. For a group at
 * 100% this is the owner's rule of 2026-12-28 (Story 8.5's review): a miss is never hidden by the
 * provider's failure. Where a threshold allows misses, an allowed one is not a failure (Story 8.15).
 */
export function verdictOf({ groups, aborted }: EvalRun): RunVerdict {
  if (aborted !== null || !groups.every(canReachThreshold)) return 'FAIL';
  return groups.every(thresholdMet) ? 'PASS' : 'INCOMPLETE';
}

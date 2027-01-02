import Anthropic, { type ClientOptions } from '@anthropic-ai/sdk';
import {
  createDescribeValidator,
  createExplainValidator,
  createNamesValidator,
  DescribeDeclineOutputSchema,
  type DescribeDeclineOutput,
  type DescribeResult,
  type DesignerAbortSignal,
  type DesignerFailureOutcome,
  type DesignerResult,
  type PreparedBlocklist,
} from '@gol/designer';
import type { EndpointDesigner } from '../dispatch';
import { actualMicroUsd, type TokenUsage } from '../ledger/cost';
import type { ReservationHandle, ReserveResult, SettleEnd } from '../ledger/ledgerCore';
import type { SpendGate } from '../ledger/spendGate';
import type { ActivePrompts, PromptVersion } from '../prompts/promptVersion';
import type { ModelCallReport, RequestMeter } from '../requestMeter';
import { describeRuleChecks } from './describeRuleChecks';
import { modelCallSpec, readAnswer, tokenUsage } from './modelCall';
import {
  fromProviderDescribeOutput,
  fromProviderExplainOutput,
  fromProviderNamesOutput,
} from './outputFormats';

/** The SDK client's own `fetch` option: the one seam below the SDK (tests, the CPU measurement). */
export type ProviderFetch = NonNullable<ClientOptions['fetch']>;

export interface ProviderDesignerOptions {
  apiKey: string;
  /** A type absent from it is not served. */
  prompts: ActivePrompts;
  /**
   * Required, never optional: an optional gate is one forgotten argument away from a Worker with
   * no cap (Decision L.5).
   */
  gate: SpendGate;
  /** Split once by `prepareBlocklist`, not per request. */
  blocklist: PreparedBlocklist;
  now: () => number;
  fetch?: ProviderFetch;
  onVersion?: RequestMeter['onVersion'];
  onModelCall?: (call: ModelCallReport) => void;
}

type Failure = { outcome: DesignerFailureOutcome; retryAfterSeconds?: number };
type Verdict<TResult> =
  | { ok: true; result: TResult }
  | { ok: false; errors: readonly string[] }
  /** The model declined: an answer like any other, final on every call and never repaired. */
  | { ok: false; decline: DescribeDeclineOutput['reason'] };

/** How one model call ended, for the loop: a result, a failure, or an answer worth a repair. */
type CallEnd<TResult> =
  | { kind: 'ok'; result: TResult }
  | { kind: 'failed'; failure: Failure }
  | { kind: 'invalid'; rejected: string; errors: readonly string[] };

/** One request through one prompt version. */
export interface PromptRun<TInput, TResult> {
  version: PromptVersion<TInput>;
  input: TInput & { deadlineMs: number };
  validate: (value: unknown) => Verdict<TResult>;
  signal: DesignerAbortSignal;
  /** `false`: one model call and no more (RFC-009 Decision 5's trait repair). */
  repair: boolean;
}

/**
 * The provider behind the port (RFC-009 Decision 2). Every model call is reserved in the ledger
 * before it starts and settled once when it ends (Decision L.5). Nothing rejects for an expected
 * outcome, and no result, error text or report carries the key.
 */
export function createProviderDesigner(options: ProviderDesignerOptions): EndpointDesigner {
  const { prompts, blocklist } = options;
  const run = createPromptRunner(options);
  // No active version: no reservation and no model call. Never a canned answer, which would be a
  // made-up organism.
  const notServed = async () => ({ outcome: 'unavailable' }) as const;
  return {
    describe: async (input, signal) => {
      const version = prompts.describe;
      if (version === undefined) return notServed();
      const { traitRepair } = input;
      const check = createDescribeValidator({
        checkRules: describeRuleChecks,
        // The request's own list, not `traitRepair.draft.claims`: it carries both, and nothing makes
        // them agree. The result then holds these, whatever the model wrote.
        ...(traitRepair === undefined ? {} : { firstDraftClaims: traitRepair.claims }),
      });
      return run({
        version,
        input,
        signal,
        repair: traitRepair === undefined,
        validate: organismVerdict(check),
      });
    },
    refine: async (input, signal) => {
      const version = prompts.refine;
      if (version === undefined) return notServed();
      // ⚠️ `draft` is only shape-checked: the validator compares its rules and never indexes them.
      const check = createDescribeValidator({
        checkRules: describeRuleChecks,
        refineDraft: input.draft,
        selfId: input.organismId ?? null,
        // A refined draft is never measured (RFC-009 Decision 5), so its claims are nobody's.
        firstDraftClaims: [],
      });
      return run({ version, input, signal, repair: true, validate: organismVerdict(check) });
    },
    suggestNames: async (input, signal) => {
      const version = prompts.names;
      if (version === undefined) return notServed();
      const { libraryNames, exclude } = input;
      const check = createNamesValidator({ libraryNames, exclude, blocklist });
      return run({
        version,
        input,
        signal,
        repair: true,
        validate: (value) => {
          const verdict = check(fromProviderNamesOutput(value));
          return verdict.ok ? { ok: true, result: { names: verdict.names } } : verdict;
        },
      });
    },
    explain: async (input, signal) => {
      const version = prompts.explain;
      if (version === undefined) return notServed();
      const { organism, facts, warnings } = input;
      const check = createExplainValidator({ organism, facts, warnings });
      return run({
        version,
        input,
        signal,
        repair: true,
        validate: (value) => check(fromProviderExplainOutput(value)),
      });
    },
  };
}

/** An organism or a decline, as `describe` and `refine` answer. */
const organismVerdict =
  (check: ReturnType<typeof createDescribeValidator>) =>
  (value: unknown): Verdict<DescribeResult> => {
    const output = fromProviderDescribeOutput(value);
    if (isDecline(output)) {
      const decline = DescribeDeclineOutputSchema.safeParse(output);
      return decline.success
        ? { ok: false, decline: decline.data.reason }
        : { ok: false, errors: ['the decline has no reason of the format'] };
    }
    const verdict = check(output);
    return verdict.ok ? { ok: true, result: verdict.result } : verdict;
  };

const isDecline = (output: unknown): boolean =>
  typeof output === 'object' && output !== null && 'kind' in output && output.kind === 'decline';

/**
 * The call budget and the deadline (RFC-009 Decision 5), once for every request type: a first call
 * and at most one repair, written as two steps and not as a loop, so that a request cannot make a
 * third model call.
 */
export function createPromptRunner({
  apiKey,
  gate,
  now,
  fetch,
  onVersion,
  onModelCall,
}: Omit<ProviderDesignerOptions, 'prompts' | 'blocklist'>) {
  // SDK retries off: the endpoint owns the call budget, and a retry would be a call the ledger
  // never saw. Its logger off: the Worker writes one kind of log line (`requestLog.ts`).
  const client = new Anthropic({ apiKey, maxRetries: 0, logLevel: 'off', fetch });

  return async function run<TInput, TResult>({
    version,
    input,
    validate,
    signal,
    repair,
  }: PromptRun<TInput, TResult>): Promise<DesignerResult<TResult>> {
    const deadlineAt = now() + input.deadlineMs;
    const promptVersion = version.id;
    onVersion?.(version);
    const fail = (failure: Failure) => ({ ...failure, promptVersion });

    const first = await call(version, version.buildMessage(input), validate, deadlineAt, signal);
    if (first.kind === 'ok') return { outcome: 'ok', result: first.result, promptVersion };
    if (first.kind === 'failed') return fail(first.failure);
    if (!repair) return fail({ outcome: 'invalid_output' });

    const message = version.buildRepairMessage(input, first.rejected, first.errors);
    const second = await call(version, message, validate, deadlineAt, signal);
    if (second.kind === 'ok') return { outcome: 'ok', result: second.result, promptVersion };
    return fail(second.kind === 'failed' ? second.failure : { outcome: 'invalid_output' });
  };

  /** One model call: reserve, call, settle once, then read the answer. */
  async function call<TInput, TResult>(
    version: PromptVersion<TInput>,
    message: string,
    validate: (value: unknown) => Verdict<TResult>,
    deadlineAt: number,
    signal: DesignerAbortSignal,
  ): Promise<CallEnd<TResult>> {
    const failed = (outcome: DesignerFailureOutcome, retryAfterSeconds?: number) => ({
      kind: 'failed' as const,
      failure: { outcome, ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }) },
    });

    // Nobody is waiting, or no answer could come in time: not worth a reservation.
    if (signal.aborted) return failed('unavailable');
    if (deadlineAt - now() < version.minCallMs) return failed('timeout');
    let reservation: ReserveResult;
    try {
      reservation = await gate.reserve(modelCallSpec(version, message));
    } catch {
      // The ledger could not be asked: no call without a reservation (fail closed).
      return failed('unavailable');
    }
    if (!reservation.granted) return failed('budget_exhausted', reservation.retryAfterSeconds);
    const { handle } = reservation;

    // The same two again: the ledger's answer took time. Nothing was sent, so nothing can be
    // billed: `rejected` releases the reservation.
    if (signal.aborted) {
      await settle(handle, { kind: 'rejected' });
      return failed('unavailable');
    }
    // Read once: the time the floor was checked on is the time the call is given.
    const left = deadlineAt - now();
    if (left < version.minCallMs) {
      await settle(handle, { kind: 'rejected' });
      return failed('timeout');
    }
    const timeout = Math.min(version.callTimeoutMs, left);

    const report = (usage: TokenUsage | null) =>
      onModelCall?.({ promptVersion: version.id, model: version.model, usage });
    let ended: { usage: TokenUsage; stopReason: Anthropic.StopReason | null; text: string };
    try {
      ended = await send(version, message, timeout, signal);
    } catch (error) {
      report(null);
      const { end, outcome } = classifyError(error);
      await settle(handle, end);
      return failed(outcome);
    }

    const { usage, stopReason, text } = ended;
    report(usage);
    await settle(handle, {
      kind: 'usage',
      actualMicroUsd: actualMicroUsd(usage, version.prices),
    });
    const answer = readAnswer(stopReason, text);
    if (answer.kind === 'refusal') return failed('unsafe');
    if (answer.kind === 'unusable') {
      return { kind: 'invalid', rejected: text, errors: [answer.error] };
    }
    const verdict = validate(answer.value);
    if (verdict.ok) return { kind: 'ok', result: verdict.result };
    if ('decline' in verdict) return failed(verdict.decline);
    return { kind: 'invalid', rejected: text, errors: verdict.errors };
  }

  /**
   * The request itself. No `thinking` (this model cannot turn it off), no sampling parameter (a
   * 400), no fallback model (a version pins one model and one price table), no streaming (one small
   * structure, validated whole).
   */
  async function send<TInput>(
    version: PromptVersion<TInput>,
    message: string,
    timeout: number,
    signal: DesignerAbortSignal,
  ) {
    const abort = forwardAbort(signal);
    try {
      const response = await client.messages.create(
        {
          model: version.model,
          max_tokens: version.maxTokens,
          system: version.system,
          messages: [{ role: 'user', content: message }],
          output_config: { effort: version.effort, format: version.format },
        },
        { timeout, signal: abort.signal },
      );
      return {
        usage: tokenUsage(response.usage),
        stopReason: response.stop_reason,
        text: response.content
          .flatMap((block) => (block.type === 'text' ? [block.text] : []))
          .join(''),
      };
    } finally {
      abort.release();
    }
  }

  /**
   * A failed settle never fails the answer: the reservation then stays open and counts against both
   * caps as spending, which is the safe side.
   */
  async function settle(handle: ReservationHandle, end: SettleEnd): Promise<void> {
    try {
      await gate.settle(handle, end);
    } catch {
      // Left open on purpose (see above).
    }
  }
}

/**
 * How a call that threw is settled and answered, by the SDK's classes, most specific first, never
 * by message. An answer with a status is the provider refusing the call: not billed. Anything else
 * may have been billed, so its whole reservation stays spent (RFC-009 Decision 1).
 */
function classifyError(error: unknown): { end: SettleEnd; outcome: DesignerFailureOutcome } {
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return { end: { kind: 'no_usage' }, outcome: 'timeout' };
  }
  if (error instanceof Anthropic.APIError && typeof error.status === 'number') {
    return { end: { kind: 'rejected' }, outcome: 'unavailable' };
  }
  return { end: { kind: 'no_usage' }, outcome: 'unavailable' };
}

/**
 * The port's structural signal as the platform's own, which the SDK takes. Honoured when it fires,
 * relied on by nothing: on Workers a request's signal may never fire on a disconnect (not
 * verified, Story 8.2's review), so the deadline alone bounds a call. The caller checks `aborted`
 * just before, with nothing awaited between: an event that already fired is not repeated.
 */
function forwardAbort(signal: DesignerAbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  return {
    signal: controller.signal,
    release: () => signal.removeEventListener('abort', abort),
  };
}

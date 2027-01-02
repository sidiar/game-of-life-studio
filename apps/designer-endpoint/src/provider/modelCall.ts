import type Anthropic from '@anthropic-ai/sdk';
import { utf8ByteLength } from '@gol/designer';
import { worstCaseMicroUsd, type ModelCallSpec, type TokenUsage } from '../ledger/cost';
import type { ActivePrompts, PromptInputs, PromptVersion } from '../prompts/promptVersion';

/**
 * Input tokens nobody here writes: the request's framing and the instructions the provider adds for
 * structured output. A byte is an upper bound on a token, so this is about 1,000 tokens' room.
 */
export const CALL_OVERHEAD_BYTES = 1024;

/**
 * What a call is reserved on (RFC-009 Decision 1): the UTF-8 bytes of everything sent as input for
 * that one call, not of the request body alone. A repair's message is longer, so its spec is its
 * own.
 */
export function modelCallSpec(
  version: Pick<PromptVersion<never>, 'system' | 'format' | 'maxTokens' | 'prices'>,
  message: string,
): ModelCallSpec {
  return {
    inputBytes:
      utf8ByteLength(version.system) +
      utf8ByteLength(JSON.stringify(version.format.schema)) +
      utf8ByteLength(message) +
      CALL_OVERHEAD_BYTES,
    maxOutputTokens: version.maxTokens,
    prices: version.prices,
  };
}

/** The request with the shortest message `names` can be asked with. */
const SMALLEST_NAMES: PromptInputs['names'] = {
  organism: { name: '', rules: [] },
  libraryNames: [],
  exclude: [],
  deadlineMs: 1,
};

/** The same for `explain`: no rule, one seed, nothing found. */
const SMALLEST_EXPLAIN: PromptInputs['explain'] = {
  organism: { name: '', rules: [] },
  facts: {
    solo: { extinction: [0], trend: 'grows', oscillation: [2], maxAge: 0, ruleFired: {} },
    neverFired: [],
    needsRival: [],
    needsTarget: [],
  },
  warnings: [],
  deadlineMs: 1,
};

/** The same for `describe`: a first request, one character long. */
const SMALLEST_DESCRIBE: PromptInputs['describe'] = { prompt: 'a', palette: [], deadlineMs: 1 };

/** The same for `refine`: an unnamed draft with no rules, a one-character instruction. */
const SMALLEST_REFINE: PromptInputs['refine'] = {
  draft: { name: '', dominance: 1, agingEnabled: false, colorToken: '', rules: [] },
  history: [],
  instruction: 'a',
  palette: [],
  deadlineMs: 1,
};

/**
 * What `GET /v1/status` probes the ledger with: the cheapest call the Worker could make, over every
 * type it serves. Not "is the cap reached": near the cap every real call is refused, and `available`
 * would keep the app's triggers enabled for a click that can only fail (owner decision 2026-12-27,
 * Story 8.3's review). `null` when no type is served. The story that serves another type adds its
 * smallest request here.
 */
export function statusProbe({
  names,
  explain,
  describe,
  refine,
}: ActivePrompts): ModelCallSpec | null {
  const specs = [
    names && modelCallSpec(names, names.buildMessage(SMALLEST_NAMES)),
    explain && modelCallSpec(explain, explain.buildMessage(SMALLEST_EXPLAIN)),
    describe && modelCallSpec(describe, describe.buildMessage(SMALLEST_DESCRIBE)),
    refine && modelCallSpec(refine, refine.buildMessage(SMALLEST_REFINE)),
  ].filter((spec) => spec !== undefined);
  return specs.reduce<ModelCallSpec | null>(
    (least, spec) =>
      least === null || worstCaseMicroUsd(spec) < worstCaseMicroUsd(least) ? spec : least,
    null,
  );
}

/** The four counts the ledger prices; the provider sends `null` where a cache was not used. */
export function tokenUsage(usage: Anthropic.Usage): TokenUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
  };
}

/** What a finished answer holds: a value to validate, or why there is none. */
export type Answer =
  { kind: 'value'; value: unknown } | { kind: 'refusal' } | { kind: 'unusable'; error: string };

/**
 * Read an answer by its stop reason. The text is parsed only on `end_turn`: a truncated or refused
 * answer is not JSON of the format. Each other cause has one fixed text for the repair prompt.
 */
export function readAnswer(stopReason: Anthropic.StopReason | null, text: string): Answer {
  switch (stopReason) {
    case 'refusal':
      return { kind: 'refusal' };
    case 'end_turn':
      try {
        return { kind: 'value', value: JSON.parse(text) };
      } catch {
        return { kind: 'unusable', error: 'the answer is not valid JSON' };
      }
    case 'max_tokens':
      return { kind: 'unusable', error: 'the answer was cut off: it was too long' };
    case 'schema_enforcement_failed':
      return { kind: 'unusable', error: 'the answer does not match the required JSON format' };
    default:
      return { kind: 'unusable', error: 'the answer was not finished' };
  }
}

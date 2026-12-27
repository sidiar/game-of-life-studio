import type Anthropic from '@anthropic-ai/sdk';
import { utf8ByteLength } from '@gol/designer';
import type { ModelCallSpec, TokenUsage } from '../ledger/cost';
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

/**
 * What `GET /v1/status` probes the ledger with: the smallest call the Worker could make. Not "is
 * the cap reached": near the cap every real call is refused, and `available` would keep the app's
 * triggers enabled for a click that can only fail (owner decision 2026-12-27, Story 8.3's review).
 * `null` when no type is served. `names` is the only one; the story that activates another type
 * adds its smallest request here and takes the cheapest.
 */
export function statusProbe(prompts: ActivePrompts): ModelCallSpec | null {
  const { names } = prompts;
  return names === undefined ? null : modelCallSpec(names, names.buildMessage(SMALLEST_NAMES));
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

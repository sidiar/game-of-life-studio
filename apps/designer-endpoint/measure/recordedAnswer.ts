import type Anthropic from '@anthropic-ai/sdk';
import {
  MAX_EXPLAIN_SENTENCE_LENGTH,
  MAX_EXPLAIN_SENTENCES,
  utf8ByteLength,
  type ExplainInput,
  type ExplainOutput,
} from '@gol/designer';
import { DESCRIBE_LEAD_IN, TRAIT_REPAIR_LEAD_IN } from '../src/prompts/describe1';
import { EXPLAIN_1, EXPLAIN_LEAD_IN } from '../src/prompts/explain1';
import { REFINE_LEAD_IN } from '../src/prompts/refine1';
import type { ProviderFetch } from '../src/provider/providerDesigner';
import { checkRequestShape } from '../src/requestShape';
import {
  nodeDenseExplain,
  nodeDenseWithProto,
  PLAIN_PROMPT,
  plainOrganism,
  refinePlainAnswer,
  refineWorstAnswer,
  REPAIR_PROMPT,
  unsatisfiableOrganism,
  WORST_PROMPT,
  worstOrganism,
} from '../test/capBodies';
import { asProviderWrites } from '../test/providerShape';

/**
 * Length of the padded `signature`, in characters: a deliberate over-estimate. The Worker keeps
 * numbers only, so a real answer's signature length cannot be read through it; the two real answers
 * seen before the measurement had 51 and 55 output tokens in all, names included, which leaves
 * room for little or no thinking. The parse is timed on far more than such an answer carries.
 */
export const SIGNATURE_LENGTH = 16_384;

/**
 * The largest valid `names` answer: five names of 50 three-byte characters, each distinct, in
 * characters none of the cap bodies uses (`test/capBodies.ts` fills its names with another one),
 * so none is a library or excluded name.
 */
export const RECORDED_NAMES = ['木', '土', '金', '山', '川'].map((last) => '火'.repeat(49) + last);

/** Four bytes a token: a deliberate over-estimate for JSON full of ids. */
export const EXPLAIN_ANSWER_BYTES = 4 * EXPLAIN_1.maxTokens;

type Sentence = ExplainOutput['sentences'][number];

/**
 * The largest valid `explain` answer for one request: first the tags that make it valid (each distinct
 * warning, `neverFired`, `needsTarget`), then as many more `neverFired` tags with the whole list as
 * fit, since a list tag is what the validator works hardest on, then the texts, each filled to its
 * limit in three-byte characters until the size is reached.
 */
export function largestExplanation({
  facts,
  warnings,
}: Pick<ExplainInput, 'facts' | 'warnings'>): ExplainOutput {
  const distinct = new Map(warnings.map((given) => [JSON.stringify(given), given]));
  const neverFired: Sentence = {
    text: '火',
    tag: { kind: 'fact', fact: 'neverFired', value: facts.neverFired },
  };
  const sentences: Sentence[] = [
    ...[...distinct.values()].map(({ warning, ruleIds }): Sentence => ({
      text: '火',
      tag: { kind: 'warning', warning, ruleIds },
    })),
    neverFired,
    { text: '火', tag: { kind: 'fact', fact: 'needsTarget', value: facts.needsTarget } },
  ];
  const size = () => utf8ByteLength(JSON.stringify({ sentences }));
  const step = utf8ByteLength(`,${JSON.stringify(neverFired)}`);
  let left = EXPLAIN_ANSWER_BYTES - size();
  if (left < 0) throw new Error('The tags this answer needs do not fit its size.');
  while (left >= step && sentences.length < MAX_EXPLAIN_SENTENCES) {
    sentences.push(neverFired);
    left -= step;
  }
  return {
    sentences: sentences.map(({ tag }) => {
      const more = Math.min(MAX_EXPLAIN_SENTENCE_LENGTH - 1, Math.floor(left / 3));
      left -= more * 3;
      return { text: '火'.repeat(1 + more), tag };
    }),
  };
}

/** A body as the Worker reads it: parsed, and with body D's `__proto__` keys deleted. */
function asRead(body: unknown): ExplainInput {
  const read = checkRequestShape(JSON.parse(JSON.stringify(body)));
  if (read?.type !== 'explain') throw new Error('This cap body is no explain request.');
  return read;
}

/**
 * A complete Messages API answer. `usage` is all zeros, so a measured call settles to zero and a
 * run writes no spend to development's ledger.
 */
const messageOf = (output: unknown) =>
  ({
    id: 'msg_recorded_for_the_cpu_measurement',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    container: null,
    diagnostics: null,
    content: [
      { type: 'thinking', thinking: '', signature: 'A'.repeat(SIGNATURE_LENGTH) },
      { type: 'text', text: JSON.stringify(output), citations: null },
    ],
    stop_details: null,
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: {
      cache_creation: null,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      inference_geo: null,
      input_tokens: 0,
      output_tokens: 0,
      output_tokens_details: null,
      server_tool_use: null,
      service_tier: 'standard',
      speed: null,
    },
  }) satisfies Anthropic.Message;

const NAMES_BODY = JSON.stringify(messageOf({ names: RECORDED_NAMES }));

/**
 * Built once, when the module loads, from each body's own generator: never by reading the request,
 * which would be CPU that production does not pay. One each, because their rule ids differ.
 */
const EXPLAIN_BODIES = [nodeDenseExplain, nodeDenseWithProto].map((make) => {
  const request = asRead(make());
  const [rule] = request.organism.rules;
  if (rule === undefined) throw new Error('An explain cap body has no rule.');
  return {
    // The id between its quotes, as it stands in the SDK's body (JSON inside a JSON string): D's id
    // alone is the start of A's.
    firstRuleId: JSON.stringify(JSON.stringify(rule.id)).slice(1, -1),
    body: JSON.stringify(messageOf(largestExplanation(request))),
  };
});

const PLAIN_BODY = JSON.stringify(messageOf(asProviderWrites(plainOrganism())));
const WORST_BODY = JSON.stringify(messageOf(asProviderWrites(worstOrganism())));

const REFINE_PLAIN_BODY = JSON.stringify(messageOf(asProviderWrites(refinePlainAnswer())));
const REFINE_WORST_BODY = JSON.stringify(messageOf(asProviderWrites(refineWorstAnswer())));
const UNSATISFIABLE_BODY = JSON.stringify(messageOf(asProviderWrites(unsatisfiableOrganism())));
/** What every version's repair message says: it tells a repair from its first call. */
const REPAIR_SENTENCE = 'An earlier answer to this request was rejected.';

function answerFor(request: string): string | undefined {
  if (request.includes(TRAIT_REPAIR_LEAD_IN)) return WORST_BODY;
  // By the instruction, which alone holds its marker: the worst draft's history is another text.
  if (request.includes(REFINE_LEAD_IN)) {
    if (request.includes(WORST_PROMPT)) return REFINE_WORST_BODY;
    return request.includes(PLAIN_PROMPT) ? REFINE_PLAIN_BODY : undefined;
  }
  if (request.includes(DESCRIBE_LEAD_IN)) {
    if (request.includes(REPAIR_PROMPT)) {
      return request.includes(REPAIR_SENTENCE) ? WORST_BODY : UNSATISFIABLE_BODY;
    }
    if (request.includes(WORST_PROMPT)) return WORST_BODY;
    return request.includes(PLAIN_PROMPT) ? PLAIN_BODY : undefined;
  }
  if (!request.includes(EXPLAIN_LEAD_IN)) return NAMES_BODY;
  return EXPLAIN_BODIES.find(({ firstRuleId }) => request.includes(firstRuleId))?.body;
}

/**
 * The SDK client's `fetch` for the measurement: answers at once and reaches no network. A request it
 * has no answer for gets a 500, so it is seen as `unavailable` and not timed as another body.
 */
export const recordedFetch: ProviderFetch = async (_url, init) => {
  const body = typeof init?.body === 'string' ? answerFor(init.body) : undefined;
  return body === undefined
    ? new Response(null, { status: 500 })
    : new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
};

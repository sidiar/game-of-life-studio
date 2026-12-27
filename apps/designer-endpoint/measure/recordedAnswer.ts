import type Anthropic from '@anthropic-ai/sdk';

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

/**
 * A complete Messages API answer. `usage` is all zeros, so a measured call settles to zero and a
 * run writes no spend to development's ledger.
 */
const ANSWER = {
  id: 'msg_recorded_for_the_cpu_measurement',
  type: 'message',
  role: 'assistant',
  model: 'claude-sonnet-5-5',
  container: null,
  diagnostics: null,
  content: [
    { type: 'thinking', thinking: '', signature: 'A'.repeat(SIGNATURE_LENGTH) },
    { type: 'text', text: JSON.stringify({ names: RECORDED_NAMES }), citations: null },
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
} satisfies Anthropic.Message;

const BODY = JSON.stringify(ANSWER);

/** The SDK client's `fetch` for the measurement: answers at once and reaches no network. */
export const recordedFetch = async (): Promise<Response> =>
  new Response(BODY, { status: 200, headers: { 'Content-Type': 'application/json' } });

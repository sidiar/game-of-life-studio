import type { DescribeResult, ExplainOutput } from '@gol/designer';
import { asProviderWrites } from './providerShape';
import type { ProviderFetch } from '../src/provider/providerDesigner';

// The provider, scripted BELOW the real SDK: at its client's `fetch` option. So the SDK's request
// building, error classes, timeout and parsing are what the tests run, and none of them can reach
// the network. Web-standard globals only: the src/ tests that import this run in the Worker's
// TypeScript program.

export interface ProviderRequest {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

/** One answer of the provider: a response, a thrown error, or something that waits. */
export type Step = () => Promise<Response>;

export interface ScriptedFetch {
  fetch: ProviderFetch;
  requests: ProviderRequest[];
}

/**
 * An array is one step per call, in order; a call past its end rejects, and is in `requests`, whose
 * length every test asserts. One step alone answers every call.
 */
export function createScriptedFetch(script: Step | Step[]): ScriptedFetch {
  const requests: ProviderRequest[] = [];
  const steps = Array.isArray(script) ? [...script] : null;
  return {
    requests,
    fetch: async (input, init) => {
      requests.push({
        url: String(input),
        headers: new Headers(init?.headers),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      const step = steps === null ? (script as Step) : steps.shift();
      if (step === undefined) throw new Error('scriptedFetch: a call the script does not have');
      return abortable(step(), init?.signal ?? undefined);
    },
  };
}

/** As the platform's `fetch` does: an abort rejects, whatever the answer was going to be. */
function abortable(answer: Promise<Response>, signal: AbortSignal | undefined): Promise<Response> {
  if (signal === undefined) return answer;
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
    if (signal.aborted) abort();
    signal.addEventListener('abort', abort, { once: true });
    answer.then(resolve, reject);
  });
}

export const FIVE_NAMES = [
  'Coral Bloom',
  'Tide Walker',
  'Ember Moss',
  'Glass Fern',
  'Quiet Spiral',
];
export const USAGE = { input_tokens: 1000, output_tokens: 200 };

/** A complete Messages API answer: a thinking block, as the real one carries, then the text. */
export function message(
  text: string,
  {
    stopReason = 'end_turn',
    usage = USAGE,
  }: { stopReason?: string; usage?: Record<string, number | null> } = {},
): Step {
  return async () =>
    Response.json({
      id: 'msg_test',
      type: 'message',
      role: 'assistant',
      model: 'claude-sonnet-5-5',
      content: [
        { type: 'thinking', thinking: '', signature: 'sig' },
        { type: 'text', text, citations: null },
      ],
      stop_reason: stopReason,
      stop_sequence: null,
      usage: { cache_read_input_tokens: null, cache_creation_input_tokens: null, ...usage },
    });
}

export const namesAnswer = (names: readonly unknown[] = FIVE_NAMES): Step =>
  message(JSON.stringify({ names }));

/** A valid explanation of `minimalRequests().explain`. */
export const EXPLANATION: ExplainOutput = {
  sentences: [
    {
      text: 'It keeps about the same size.',
      tag: { kind: 'fact', fact: 'trend', run: 'solo', value: 'stable' },
    },
    { text: 'New cells appear beside three neighbours.', tag: { kind: 'rule', ruleId: 'r1' } },
  ],
};
export const explainAnswer = (output: unknown = EXPLANATION): Step =>
  message(JSON.stringify(output));

/** A valid organism, as the contract holds it. Its Survive rule has a range. */
export const DESCRIBED: DescribeResult = {
  kind: 'organism',
  name: 'Slow Blob',
  dominance: 50,
  agingEnabled: false,
  rules: [
    {
      conditions: [
        { property: 'cellState', operator: 'eq', pattern: 'empty' },
        { property: 'neighborCount', operator: 'eq', pattern: 3 },
      ],
      action: 'born',
      summary: 'Born beside three neighbours',
    },
    {
      conditions: [{ property: 'neighborCount', operator: 'range', pattern: [2, 3] }],
      action: 'survive',
      summary: 'Lives on with two or three neighbours',
    },
  ],
  claims: [{ fact: 'trend', value: 'grows' }],
};

export const describeAnswer = (output: unknown = asProviderWrites(DESCRIBED)): Step =>
  message(JSON.stringify(output));

/** An HTTP error of the provider's, in its error shape. */
export function providerError(status: number, type = 'api_error'): Step {
  return async () =>
    Response.json({ type: 'error', error: { type, message: 'scripted' } }, { status });
}

export const thrown = (error: unknown): Step => {
  return () => Promise.reject(error);
};

/** Settles only when the SDK aborts the request. */
export const hanging: Step = () => new Promise(() => {});

/** The headers arrive and the body never does. */
export const stalledBody: Step = async () =>
  new Response(new ReadableStream(), { headers: { 'Content-Type': 'application/json' } });

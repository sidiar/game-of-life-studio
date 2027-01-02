import {
  prepareBlocklist,
  type DescribeInput,
  type ExplainInput,
  type NamesInput,
  type RefineInput,
} from '@gol/designer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFailingLedger,
  createFakeLedger,
  TEST_KEY,
  TEST_LIMITS,
  TEST_NOW,
} from '../../test/fakePorts';
import { minimalRequests } from '../../test/requests';
import { asProviderWrites } from '../../test/providerShape';
import {
  createScriptedFetch,
  DESCRIBED,
  describeAnswer,
  explainAnswer,
  EXPLANATION,
  FIVE_NAMES,
  hanging,
  message,
  namesAnswer,
  providerError,
  stalledBody,
  thrown,
  USAGE,
  type Step,
} from '../../test/scriptedFetch';
import { actualMicroUsd, worstCaseMicroUsd } from '../ledger/cost';
import type { SettleEnd } from '../ledger/ledgerCore';
import { createLedgerGate, type SpendGate } from '../ledger/spendGate';
import { ACTIVE_PROMPTS } from '../prompts/active';
import { REFINE_1 } from '../prompts/refine1';
import { DESCRIBE_1 } from '../prompts/describe1';
import { EXPLAIN_1 } from '../prompts/explain1';
import { NAMES_1 } from '../prompts/names1';
import type { ModelCallReport } from '../requestMeter';
import { modelCallSpec } from './modelCall';
import { createPromptRunner, createProviderDesigner } from './providerDesigner';

// Through the real SDK over a scripted `fetch`, and through the real gate over the fake ledger.

const INPUT: NamesInput = {
  organism: { name: 'Blob', description: 'a slow blob', rules: [] },
  libraryNames: ['Conway'],
  exclude: ['Old Name'],
  deadlineMs: 15_000,
};
const SIGNAL = new AbortController().signal;
const LEDGER = 'ledger:2026-12';
const DAY = 'day:2026-12-24';
const COST = actualMicroUsd(
  { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 },
  NAMES_1.prices,
);
const TOKENS = {
  inputTokens: USAGE.input_tokens,
  outputTokens: USAGE.output_tokens,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};
const bad = namesAnswer(['Conway', ...FIVE_NAMES.slice(1)]);

function setup(
  script: Step | Step[],
  { now = () => TEST_NOW, gate }: { now?: () => number; gate?: SpendGate } = {},
) {
  const ledger = createFakeLedger();
  const provider = createScriptedFetch(script);
  const reports: ModelCallReport[] = [];
  const versions: string[] = [];
  const options = {
    apiKey: TEST_KEY,
    gate: gate ?? createLedgerGate(ledger, TEST_LIMITS, now),
    now,
    fetch: provider.fetch,
    onVersion: ({ id }: { id: string }) => {
      versions.push(id);
    },
    onModelCall: (report: ModelCallReport) => {
      reports.push(report);
    },
  };
  const designer = createProviderDesigner({
    ...options,
    prompts: ACTIVE_PROMPTS,
    blocklist: prepareBlocklist(['spider']),
  });
  const settles = () =>
    ledger.calls.filter((c) => c.method === 'settle').map((c) => c.args[1] as SettleEnd);
  const methods = () => ledger.calls.map((c) => c.method);
  return { ledger, provider, reports, versions, designer, options, settles, methods };
}

describe('one model call', () => {
  it('sends the active version to the provider, and nothing it does not pin', async () => {
    const { designer, provider } = setup([namesAnswer()]);
    expect(await designer.suggestNames(INPUT, SIGNAL)).toEqual({
      outcome: 'ok',
      result: { names: FIVE_NAMES },
      promptVersion: 'names@1',
    });
    expect(provider.requests).toHaveLength(1);
    const [request] = provider.requests;
    expect(request?.url).toBe('https://api.anthropic.com/v1/messages');
    expect(request?.headers.get('Authorization')).toBe(`Bearer ${TEST_KEY}`);
    expect(request?.body).toEqual({
      model: 'claude-sonnet-5-5',
      max_tokens: 2048,
      system: NAMES_1.system,
      messages: [{ role: 'user', content: NAMES_1.buildMessage(INPUT) }],
      output_config: {
        effort: 'low',
        format: { type: 'json_schema', schema: NAMES_1.format.schema },
      },
    });
  });

  it('is reserved at its own worst case before it starts, and settled once with its usage', async () => {
    const { designer, ledger, methods, reports, versions } = setup([
      async () => {
        // The reservation is already in the ledger when the request leaves.
        expect(ledger.calls.map((c) => c.method)).toEqual(['reserve']);
        return namesAnswer()();
      },
    ]);
    await designer.suggestNames(INPUT, SIGNAL);
    expect(methods()).toEqual(['reserve', 'settle']);
    const spec = modelCallSpec(NAMES_1, NAMES_1.buildMessage(INPUT));
    expect(ledger.calls[0]?.args[0]).toMatchObject({ amountMicroUsd: worstCaseMicroUsd(spec) });
    expect(ledger.storage(LEDGER).get(DAY)).toEqual({ spentMicroUsd: COST, open: {} });
    expect(versions).toEqual(['names@1']);
    expect(reports).toEqual([
      { promptVersion: 'names@1', model: 'claude-sonnet-5-5', usage: TOKENS },
    ]);
  });

  it('prices cache reads and writes when the provider reports them', async () => {
    const usage = { ...USAGE, cache_read_input_tokens: 5000, cache_creation_input_tokens: 400 };
    const { designer, settles, reports } = setup([
      message(JSON.stringify({ names: FIVE_NAMES }), { usage }),
    ]);
    await designer.suggestNames(INPUT, SIGNAL);
    const tokens = { ...TOKENS, cacheReadTokens: 5000, cacheWriteTokens: 400 };
    expect(reports[0]?.usage).toEqual(tokens);
    expect(settles()).toEqual([
      { kind: 'usage', actualMicroUsd: actualMicroUsd(tokens, NAMES_1.prices) },
    ]);
  });

  // Every end of a first call that is not worth a repair: the settle, the outcome, one call.
  it.each([
    ['a refusal', message('', { stopReason: 'refusal' }), 'unsafe', 'usage'],
    ['429', providerError(429, 'rate_limit_error'), 'unavailable', 'rejected'],
    ['529, overloaded', providerError(529, 'overloaded_error'), 'unavailable', 'rejected'],
    ['500', providerError(500), 'unavailable', 'rejected'],
    ['401', providerError(401, 'authentication_error'), 'unavailable', 'rejected'],
    ['400', providerError(400, 'invalid_request_error'), 'unavailable', 'rejected'],
    ['a lost connection', thrown(new TypeError('network')), 'unavailable', 'no_usage'],
    [
      'an answer that is not the API',
      async () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } }),
      'unavailable',
      'no_usage',
    ],
    [
      'an answer cut off inside its JSON',
      async () => new Response('{"id":', { headers: { 'Content-Type': 'application/json' } }),
      'unavailable',
      'no_usage',
    ],
  ] as const)('%s', async (_label, step, outcome, end) => {
    const { designer, provider, settles, reports } = setup([step]);
    expect(await designer.suggestNames(INPUT, SIGNAL)).toEqual({
      outcome,
      promptVersion: 'names@1',
    });
    expect(provider.requests).toHaveLength(1);
    expect(settles().map(({ kind }) => kind)).toEqual([end]);
    expect(reports).toHaveLength(1);
    expect(reports[0]?.usage === null).toBe(end !== 'usage');
  });

  // The SDK's own timer, faked; the designer's `now` stands still, but for the last test, where
  // the ledger's answer moves it. The deadline cuts a call short, and without that the version's
  // own ceiling does.
  describe('cut off after it was sent is a timeout, kept as spent', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      ['no answer by the deadline', hanging, 5000, 5000],
      ['a body that never ends, by the deadline', stalledBody, 5000, 5000],
      ['no answer by callTimeoutMs', hanging, 15_000, NAMES_1.callTimeoutMs],
    ])('%s', async (_label, step, deadlineMs, cutAt) => {
      const { designer, provider, settles, reports, ledger } = setup([step]);
      const answer = designer.suggestNames({ ...INPUT, deadlineMs }, SIGNAL);
      await vi.advanceTimersByTimeAsync(cutAt - 1);
      expect(provider.requests).toHaveLength(1);
      expect(settles()).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(await answer).toEqual({ outcome: 'timeout', promptVersion: 'names@1' });
      expect(settles()).toEqual([{ kind: 'no_usage' }]);
      expect(reports).toHaveLength(1);
      const spec = modelCallSpec(NAMES_1, NAMES_1.buildMessage(INPUT));
      expect(ledger.storage(LEDGER).get(DAY)).toEqual({
        spentMicroUsd: worstCaseMicroUsd(spec),
        open: {},
      });
    });

    // The call gets what is left after the ledger answered, not what was left before it was asked.
    it('by the deadline, counted from after the ledger answered', async () => {
      let now = TEST_NOW;
      const inner = createLedgerGate(createFakeLedger(), TEST_LIMITS, () => now);
      const { designer, provider, reports } = setup([hanging], {
        now: () => now,
        gate: {
          ...inner,
          reserve: async (spec) => {
            const reservation = await inner.reserve(spec);
            now += 3000;
            return reservation;
          },
        },
      });
      const answer = designer.suggestNames({ ...INPUT, deadlineMs: 8000 }, SIGNAL);
      let ended = false;
      void answer.then(() => {
        ended = true;
      });
      await vi.advanceTimersByTimeAsync(4999);
      expect([provider.requests.length, ended]).toEqual([1, false]);
      await vi.advanceTimersByTimeAsync(1);
      expect(await answer).toEqual({ outcome: 'timeout', promptVersion: 'names@1' });
      expect(reports).toHaveLength(1);
    });

    // One reading of the clock for the floor and for the call's time: with two, a clock that
    // moves between them would send a call with less than the floor.
    it('at the floor and not a millisecond under it, on a clock that moves at every reading', async () => {
      let now = TEST_NOW;
      const gate = createLedgerGate(createFakeLedger(), TEST_LIMITS, () => TEST_NOW);
      const { designer, provider } = setup([hanging], { now: () => now++, gate });
      // Read at entry, before the reservation and after the grant: two readings later, the floor.
      const deadlineMs = NAMES_1.minCallMs + 2;
      const answer = designer.suggestNames({ ...INPUT, deadlineMs }, SIGNAL);
      let ended = false;
      void answer.then(() => {
        ended = true;
      });
      await vi.advanceTimersByTimeAsync(NAMES_1.minCallMs - 1);
      expect([provider.requests.length, ended]).toEqual([1, false]);
      await vi.advanceTimersByTimeAsync(1);
      expect(await answer).toMatchObject({ outcome: 'timeout' });
    });
  });

  it('is aborted with the caller, and kept as spent', async () => {
    const controller = new AbortController();
    const { designer, settles } = setup([
      () => {
        controller.abort();
        return hanging();
      },
    ]);
    expect(await designer.suggestNames(INPUT, controller.signal)).toMatchObject({
      outcome: 'unavailable',
    });
    expect(settles()).toEqual([{ kind: 'no_usage' }]);
  });

  it('does not start, nor reserve, for a caller already gone', async () => {
    const { designer, provider, methods } = setup([]);
    expect(await designer.suggestNames(INPUT, AbortSignal.abort())).toMatchObject({
      outcome: 'unavailable',
    });
    expect(provider.requests).toEqual([]);
    expect(methods()).toEqual([]);
  });

  it('is not sent, and released, when the caller goes while the ledger answers', async () => {
    const controller = new AbortController();
    const inner = createLedgerGate(createFakeLedger(), TEST_LIMITS, () => TEST_NOW);
    const ends: SettleEnd[] = [];
    const { designer, provider, reports } = setup([], {
      gate: {
        reserve: (spec) => {
          controller.abort();
          return inner.reserve(spec);
        },
        settle: async (_handle, end) => {
          ends.push(end);
        },
      },
    });
    expect(await designer.suggestNames(INPUT, controller.signal)).toMatchObject({
      outcome: 'unavailable',
    });
    // Nothing was sent, so nothing can be billed, and no call is reported.
    expect(provider.requests).toEqual([]);
    expect(ends).toEqual([{ kind: 'rejected' }]);
    expect(reports).toEqual([]);
  });

  it('is not sent when the ledger refuses, and answers with its wait', async () => {
    const { designer, ledger, provider, methods, versions, reports } = setup([]);
    ledger.storage(LEDGER).put(DAY, { spentMicroUsd: 499_999, open: {} });
    expect(await designer.suggestNames(INPUT, SIGNAL)).toEqual({
      outcome: 'budget_exhausted',
      retryAfterSeconds: 12 * 3600,
      promptVersion: 'names@1',
    });
    expect(provider.requests).toEqual([]);
    expect(methods()).toEqual(['reserve']);
    // The version was selected, so the record can name it; no call was made.
    expect([versions, reports]).toEqual([['names@1'], []]);
  });

  it('is not sent when the ledger cannot be asked', async () => {
    const gate = createLedgerGate(createFailingLedger(), TEST_LIMITS, () => TEST_NOW);
    const { designer, provider } = setup([], { gate });
    expect(await designer.suggestNames(INPUT, SIGNAL)).toMatchObject({ outcome: 'unavailable' });
    expect(provider.requests).toEqual([]);
  });

  it('is still answered when its settle fails: the reservation stays open', async () => {
    const ledger = createFakeLedger();
    const inner = createLedgerGate(ledger, TEST_LIMITS, () => TEST_NOW);
    const gate = { ...inner, settle: () => Promise.reject(new Error('Durable Object')) };
    const { designer } = setup([namesAnswer()], { gate });
    expect(await designer.suggestNames(INPUT, SIGNAL)).toMatchObject({ outcome: 'ok' });
    const record = ledger.storage(LEDGER).get(DAY) as { open: object };
    expect(Object.keys(record.open)).toHaveLength(1);
  });
});

describe('the repair', () => {
  it.each([
    [
      'an invalid set',
      bad,
      ['name 1 "Conway" is already a library name'],
      JSON.stringify({ names: ['Conway', ...FIVE_NAMES.slice(1)] }),
    ],
    ['text that is not JSON', message('five names'), ['the answer is not valid JSON'], undefined],
    [
      'an answer cut off at max_tokens',
      message('{"na', { stopReason: 'max_tokens' }),
      ['the answer was cut off: it was too long'],
      undefined,
    ],
    [
      'schema_enforcement_failed',
      message('{', { stopReason: 'schema_enforcement_failed' }),
      ['the answer does not match the required JSON format'],
      undefined,
    ],
    [
      'pause_turn',
      message('', { stopReason: 'pause_turn' }),
      ['the answer was not finished'],
      undefined,
    ],
  ])('after %s carries the answer and its errors', async (_label, first, errors, rejected) => {
    const { designer, provider, settles, ledger, methods } = setup([first, namesAnswer()]);
    expect(await designer.suggestNames(INPUT, SIGNAL)).toEqual({
      outcome: 'ok',
      result: { names: FIVE_NAMES },
      promptVersion: 'names@1',
    });
    expect(provider.requests).toHaveLength(2);
    // One fresh user turn: no assistant turn is replayed.
    const messages = provider.requests[1]?.body.messages as { role: string; content: string }[];
    expect(messages.map(({ role }) => role)).toEqual(['user']);
    for (const error of errors) expect(messages[0]?.content).toContain(`1. ${error}`);
    if (rejected !== undefined) {
      expect(messages[0]?.content).toBe(NAMES_1.buildRepairMessage(INPUT, rejected, errors));
      // Its message is longer, so its reservation is its own.
      const [firstAmount, secondAmount] = ledger.calls
        .filter((c) => c.method === 'reserve')
        .map((c) => (c.args[0] as { amountMicroUsd: number }).amountMicroUsd);
      expect(secondAmount).toBeGreaterThan(firstAmount ?? Number.POSITIVE_INFINITY);
      expect(secondAmount).toBe(
        worstCaseMicroUsd(modelCallSpec(NAMES_1, messages[0]?.content ?? '')),
      );
    }
    expect(methods()).toEqual(['reserve', 'settle', 'reserve', 'settle']);
    expect(settles().map(({ kind }) => kind)).toEqual(['usage', 'usage']);
  });

  it('checks the endpoint blocklist, and names no entry in the error', async () => {
    const blocked = namesAnswer(['Red SPIDER', ...FIVE_NAMES.slice(1)]);
    const { designer, provider } = setup([blocked, namesAnswer()]);
    expect(await designer.suggestNames(INPUT, SIGNAL)).toMatchObject({ outcome: 'ok' });
    expect(JSON.stringify(provider.requests[1]?.body)).toContain('is not allowed');
    expect(JSON.stringify(provider.requests[1]?.body)).not.toContain('spider');
  });

  // Every end of the second call: never a third.
  it.each([
    ['a second invalid answer', bad, 'invalid_output'],
    ['a second unusable answer', message('no'), 'invalid_output'],
    ['a refusal', message('', { stopReason: 'refusal' }), 'unsafe'],
    ['an overload', providerError(529), 'unavailable'],
    ['a lost connection', thrown(new TypeError('network')), 'unavailable'],
  ])('%s is the outcome, after exactly two calls', async (_label, second, outcome) => {
    const { designer, provider, reports, methods } = setup([bad, second, namesAnswer()]);
    expect(await designer.suggestNames(INPUT, SIGNAL)).toEqual({
      outcome,
      promptVersion: 'names@1',
    });
    expect(provider.requests).toHaveLength(2);
    expect(reports).toHaveLength(2);
    expect(methods()).toEqual(['reserve', 'settle', 'reserve', 'settle']);
  });

  it('is a timeout when the repair runs out of time', async () => {
    let now = TEST_NOW;
    const { designer, provider } = setup(
      [
        async () => {
          now += 15_000 - NAMES_1.minCallMs;
          return bad();
        },
        // What the SDK's timer does to a `fetch` in flight, without waiting its 4 s.
        thrown(new DOMException('aborted', 'AbortError')),
      ],
      { now: () => now },
    );
    expect(await designer.suggestNames(INPUT, SIGNAL)).toMatchObject({ outcome: 'timeout' });
    expect(provider.requests).toHaveLength(2);
  });

  it('is budget_exhausted when the ledger has no room for it', async () => {
    const { designer, provider, ledger } = setup([
      async () => {
        const { open } = ledger.storage(LEDGER).get(DAY) as { open: object };
        ledger.storage(LEDGER).put(DAY, { spentMicroUsd: 490_000, open });
        return bad();
      },
    ]);
    expect(await designer.suggestNames(INPUT, SIGNAL)).toEqual({
      outcome: 'budget_exhausted',
      retryAfterSeconds: 12 * 3600,
      promptVersion: 'names@1',
    });
    expect(provider.requests).toHaveLength(1);
  });

  it('can be switched off: one call, and an invalid answer is invalid_output', async () => {
    const { options, provider } = setup([bad]);
    const run = createPromptRunner(options);
    const result = await run({
      version: NAMES_1,
      input: INPUT,
      validate: () => ({ ok: false, errors: ['no'] }),
      signal: SIGNAL,
      repair: false,
    });
    expect(result).toEqual({ outcome: 'invalid_output', promptVersion: 'names@1' });
    expect(provider.requests).toHaveLength(1);
  });
});

// One rule for both calls: none is sent with less than `minCallMs` left (owner decision on Story
// 8.4's second review, 2026-12-27).
describe('the time a call needs', () => {
  /** `answerMs` is what the first model call takes, `ledgerMs` what each reservation takes. */
  function timed(answerMs: number, ledgerMs: readonly number[]) {
    let now = TEST_NOW;
    const ledger = createFakeLedger();
    const inner = createLedgerGate(ledger, TEST_LIMITS, () => now);
    const waits = [...ledgerMs];
    const { designer, provider, reports } = setup(
      [
        async () => {
          now += answerMs;
          return bad();
        },
        namesAnswer(),
      ],
      {
        now: () => now,
        gate: {
          ...inner,
          reserve: async (spec) => {
            const reservation = await inner.reserve(spec);
            now += waits.shift() ?? 0;
            return reservation;
          },
        },
      },
    );
    const calls = () =>
      ledger.calls.map((c) =>
        c.method === 'settle' ? (c.args[1] as SettleEnd).kind : String(c.method),
      );
    const day = () => ledger.storage(LEDGER).get(DAY);
    return { designer, provider, reports, calls, day };
  }
  const FLOOR = NAMES_1.minCallMs;
  const ROOM = INPUT.deadlineMs - FLOOR;

  it('is four seconds', () => {
    expect(FLOOR).toBe(4000);
  });

  it.each([
    ['1 ms', 1],
    ['a millisecond under the floor', FLOOR - 1],
  ])('a first call with %s is neither reserved nor sent', async (_label, deadlineMs) => {
    const { designer, provider, reports, calls } = timed(0, []);
    expect(await designer.suggestNames({ ...INPUT, deadlineMs }, SIGNAL)).toEqual({
      outcome: 'timeout',
      promptVersion: 'names@1',
    });
    expect([provider.requests, reports, calls()]).toEqual([[], [], []]);
  });

  it('a first call exactly at the floor is sent', async () => {
    const { designer, provider } = timed(0, []);
    const result = await designer.suggestNames({ ...INPUT, deadlineMs: FLOOR }, SIGNAL);
    expect(result).toMatchObject({ outcome: 'ok' });
    expect(provider.requests).toHaveLength(2);
  });

  it.each([
    ['at the floor is sent', 0, 'ok', ['reserve', 'usage', 'reserve', 'usage']],
    ['under it is released, unsent', 1, 'timeout', ['reserve', 'rejected']],
  ])('a first call the ledger leaves %s', async (_label, late, outcome, expected) => {
    const { designer, provider, reports, calls, day } = timed(0, [ROOM + late]);
    expect(await designer.suggestNames(INPUT, SIGNAL)).toMatchObject({ outcome });
    expect(calls()).toEqual(expected);
    const sent = expected.filter((call) => call === 'usage').length;
    expect(provider.requests).toHaveLength(sent);
    expect(reports).toHaveLength(sent);
    expect(day()).toEqual({ spentMicroUsd: sent * COST, open: {} });
  });

  it.each([
    ['with exactly the floor left is sent', 0, 0, 'ok', ['reserve', 'usage', 'reserve', 'usage']],
    ['a millisecond later is not reserved', 1, 0, 'timeout', ['reserve', 'usage']],
    [
      'the ledger leaves at the floor is sent',
      -500,
      500,
      'ok',
      ['reserve', 'usage', 'reserve', 'usage'],
    ],
    [
      'the ledger leaves under it is released, unsent',
      -500,
      501,
      'timeout',
      ['reserve', 'usage', 'reserve', 'rejected'],
    ],
  ])('a repair %s', async (_label, late, ledgerMs, outcome, expected) => {
    const { designer, provider, reports, calls, day } = timed(ROOM + late, [0, ledgerMs]);
    expect(await designer.suggestNames(INPUT, SIGNAL)).toMatchObject({ outcome });
    expect(calls()).toEqual(expected);
    const sent = expected.filter((call) => call === 'usage').length;
    expect(provider.requests).toHaveLength(sent);
    expect(reports).toHaveLength(sent);
    expect(day()).toEqual({ spentMicroUsd: sent * COST, open: {} });
  });
});

// Through the same runner as `names`, whose ends are tested above: here, what `explain` brings to it.
describe('explain', () => {
  const { type: _type, visitor: _visitor, ...request } = minimalRequests().explain;
  const EXPLAIN_INPUT = request as unknown as ExplainInput;
  const wrongValue = explainAnswer({
    sentences: [
      { text: 'It grows.', tag: { kind: 'fact', fact: 'trend', run: 'solo', value: 'grows' } },
      { text: 'It never fires.', tag: { kind: 'rule', ruleId: 'r9' } },
    ],
  });
  const ERRORS = [
    'sentence 1: the trend value differs from the measured one',
    'sentence 2: there is no rule "r9"',
  ];
  const OK = { outcome: 'ok', result: EXPLANATION, promptVersion: 'explain@1' };

  it('sends its own version, reserved before and settled once', async () => {
    const { designer, provider, ledger, methods, settles, reports, versions } = setup([
      explainAnswer(),
    ]);
    expect(await designer.explain(EXPLAIN_INPUT, SIGNAL)).toEqual(OK);
    expect(provider.requests.map(({ body }) => body)).toEqual([
      {
        model: 'claude-sonnet-5-5',
        max_tokens: EXPLAIN_1.maxTokens,
        system: EXPLAIN_1.system,
        messages: [{ role: 'user', content: EXPLAIN_1.buildMessage(EXPLAIN_INPUT) }],
        output_config: {
          effort: EXPLAIN_1.effort,
          format: { type: 'json_schema', schema: EXPLAIN_1.format.schema },
        },
      },
    ]);
    expect(methods()).toEqual(['reserve', 'settle']);
    const spec = modelCallSpec(EXPLAIN_1, EXPLAIN_1.buildMessage(EXPLAIN_INPUT));
    expect(ledger.calls[0]?.args[0]).toMatchObject({ amountMicroUsd: worstCaseMicroUsd(spec) });
    expect(settles()).toEqual([
      { kind: 'usage', actualMicroUsd: actualMicroUsd(TOKENS, EXPLAIN_1.prices) },
    ]);
    expect(versions).toEqual(['explain@1']);
    expect(reports).toMatchObject([{ promptVersion: 'explain@1', usage: TOKENS }]);
  });

  it("repairs once, with every one of the validator's errors", async () => {
    const { designer, provider, methods } = setup([wrongValue, explainAnswer()]);
    expect(await designer.explain(EXPLAIN_INPUT, SIGNAL)).toEqual(OK);
    expect(provider.requests).toHaveLength(2);
    const [message] = provider.requests[1]?.body.messages as { content: string }[];
    for (const [index, error] of ERRORS.entries()) {
      expect(message?.content).toContain(`${index + 1}. ${error}`);
    }
    expect(methods()).toEqual(['reserve', 'settle', 'reserve', 'settle']);
  });

  it('is invalid_output after a second failure, and never a third call', async () => {
    const { designer, provider, methods } = setup([wrongValue, wrongValue, explainAnswer()]);
    expect(await designer.explain(EXPLAIN_INPUT, SIGNAL)).toEqual({
      outcome: 'invalid_output',
      promptVersion: 'explain@1',
    });
    expect(provider.requests).toHaveLength(2);
    expect(methods()).toEqual(['reserve', 'settle', 'reserve', 'settle']);
  });

  it.each([
    ['at its floor is sent', 0, 'ok', 2],
    ['a millisecond later is not', 1, 'timeout', 1],
  ])('a repair %s', async (_label, late, outcome, sent) => {
    let now = TEST_NOW;
    const slow: Step = async () => {
      now += EXPLAIN_INPUT.deadlineMs - EXPLAIN_1.minCallMs + late;
      return wrongValue();
    };
    const { designer, provider } = setup([slow, explainAnswer()], { now: () => now });
    expect(await designer.explain(EXPLAIN_INPUT, SIGNAL)).toMatchObject({ outcome });
    expect(provider.requests).toHaveLength(sent);
  });

  it('answers a refusal unsafe, with no repair', async () => {
    const { designer, provider, settles } = setup([message('', { stopReason: 'refusal' })]);
    expect(await designer.explain(EXPLAIN_INPUT, SIGNAL)).toEqual({
      outcome: 'unsafe',
      promptVersion: 'explain@1',
    });
    expect(provider.requests).toHaveLength(1);
    expect(settles().map(({ kind }) => kind)).toEqual(['usage']);
  });

  // The Worker proves kinds and no values, so such a request reaches the designer there.
  it('does not throw on a fact that holds no value of its kind', async () => {
    const solo = { ...EXPLAIN_INPUT.facts.solo, trend: 'spirals' };
    const odd = { ...EXPLAIN_INPUT, facts: { ...EXPLAIN_INPUT.facts, solo } };
    const { designer } = setup(explainAnswer());
    expect(await designer.explain(odd as ExplainInput, SIGNAL)).toMatchObject({
      outcome: 'invalid_output',
    });
  });
});

// The same runner again: what `describe` brings to it, the decline and the trait repair above all.
describe('describe', () => {
  const DESCRIBE_INPUT: DescribeInput = {
    prompt: 'a slow blob',
    palette: ['teal'],
    deadlineMs: 15_000,
  };
  const CLAIMS: NonNullable<DescribeInput['traitRepair']>['claims'] = [
    { fact: 'maxAge', value: 4 },
  ];
  const TRAIT_REPAIR: DescribeInput = {
    ...DESCRIBE_INPUT,
    // The draft's own claims differ on purpose: only the request's list may reach the result.
    traitRepair: { draft: DESCRIBED, claims: CLAIMS, measured: { maxAge: 9 } },
  };
  const WRITTEN = asProviderWrites(DESCRIBED);
  const OK = { outcome: 'ok', result: DESCRIBED, promptVersion: 'describe@1' };
  const INVALID = { outcome: 'invalid_output', promptVersion: 'describe@1' };
  const withCondition = (action: string, condition: object) =>
    describeAnswer({
      ...WRITTEN,
      rules: [{ conditions: [condition], action, summary: 'does something' }],
    });
  const foreignDie = withCondition('die', {
    property: 'cellState',
    operator: 'eq',
    pattern: 'occupied',
  });
  const repairMessage = (provider: ReturnType<typeof setup>['provider']) =>
    (provider.requests[1]?.body.messages as { content: string }[])[0]?.content;

  it('sends its own version, and answers in the shape of the contract', async () => {
    const { designer, provider, methods, versions } = setup([describeAnswer()]);
    expect(JSON.stringify(WRITTEN)).toContain('"pattern":{"min":2,"max":3}');
    expect(await designer.describe(DESCRIBE_INPUT, SIGNAL)).toEqual(OK);
    expect(provider.requests.map(({ body }) => body)).toEqual([
      {
        model: 'claude-sonnet-5-5',
        max_tokens: DESCRIBE_1.maxTokens,
        system: DESCRIBE_1.system,
        messages: [{ role: 'user', content: DESCRIBE_1.buildMessage(DESCRIBE_INPUT) }],
        output_config: {
          effort: DESCRIBE_1.effort,
          format: { type: 'json_schema', schema: DESCRIBE_1.format.schema },
        },
      },
    ]);
    expect(methods()).toEqual(['reserve', 'settle']);
    expect(versions).toEqual(['describe@1']);
  });

  it.each(['off_topic', 'unsafe', 'injection'])(
    'answers a decline as %s, with no repair and its cost settled',
    async (reason) => {
      const { designer, provider, settles, reports } = setup([
        describeAnswer({ kind: 'decline', reason }),
      ]);
      expect(await designer.describe(DESCRIBE_INPUT, SIGNAL)).toEqual({
        outcome: reason,
        promptVersion: 'describe@1',
      });
      expect(provider.requests).toHaveLength(1);
      expect(settles().map(({ kind }) => kind)).toEqual(['usage']);
      expect(reports).toHaveLength(1);
    },
  );

  it('repairs a decline whose reason is none of the format', async () => {
    const { designer, provider } = setup([
      describeAnswer({ kind: 'decline', reason: 'too_hard' }),
      describeAnswer(),
    ]);
    expect(await designer.describe(DESCRIBE_INPUT, SIGNAL)).toEqual(OK);
    expect(repairMessage(provider)).toContain('1. the decline has no reason of the format');
  });

  it('ends on a decline of the repair too', async () => {
    const { designer, provider } = setup([
      foreignDie,
      describeAnswer({ kind: 'decline', reason: 'unsafe' }),
    ]);
    expect(await designer.describe(DESCRIBE_INPUT, SIGNAL)).toMatchObject({ outcome: 'unsafe' });
    expect(provider.requests).toHaveLength(2);
  });

  it('answers a refusal of the provider unsafe', async () => {
    const { designer, provider } = setup([message('', { stopReason: 'refusal' })]);
    expect(await designer.describe(DESCRIBE_INPUT, SIGNAL)).toMatchObject({ outcome: 'unsafe' });
    expect(provider.requests).toHaveLength(1);
  });

  it.each([
    [
      'an organismType condition',
      withCondition('born', {
        property: 'organismType',
        operator: 'eq',
        pattern: 'conways-classic',
      }),
      'rule 1: an organismType condition names "conways-classic": leave it out',
    ],
    [
      'a rule that never meets an own cell',
      foreignDie,
      'rule 1: a survive or die rule acts only on cells the organism holds',
    ],
    [
      'a rule no cell can meet',
      withCondition('born', { property: 'neighborCount', operator: 'gt', pattern: 8 }),
      'rule 1: no cell can ever meet its conditions',
    ],
  ])('repairs %s once, with the error', async (_label, bad, error) => {
    const { designer, provider, methods } = setup([bad, describeAnswer()]);
    expect(await designer.describe(DESCRIBE_INPUT, SIGNAL)).toEqual(OK);
    expect(repairMessage(provider)).toContain(error);
    expect(methods()).toEqual(['reserve', 'settle', 'reserve', 'settle']);
  });

  it('is invalid_output after two invalid answers, and never a third call', async () => {
    const { designer, provider, methods } = setup([foreignDie, foreignDie, describeAnswer()]);
    expect(await designer.describe(DESCRIBE_INPUT, SIGNAL)).toEqual(INVALID);
    expect(provider.requests).toHaveLength(2);
    expect(methods()).toEqual(['reserve', 'settle', 'reserve', 'settle']);
  });

  it.each([
    ['at its floor is sent', 0, 'ok', 2],
    ['a millisecond later is not', 1, 'timeout', 1],
  ])('a repair %s', async (_label, late, outcome, sent) => {
    let now = TEST_NOW;
    const slow: Step = async () => {
      now += DESCRIBE_INPUT.deadlineMs - DESCRIBE_1.minCallMs + late;
      return foreignDie();
    };
    const { designer, provider } = setup([slow, describeAnswer()], { now: () => now });
    expect(await designer.describe(DESCRIBE_INPUT, SIGNAL)).toMatchObject({ outcome });
    expect(provider.requests).toHaveLength(sent);
  });

  describe('a trait repair', () => {
    const { claims: _claims, ...unclaimed } = WRITTEN;
    const twice = [CLAIMS[0], CLAIMS[0]];
    it.each([
      ['its own', WRITTEN],
      ['none', unclaimed],
      ['malformed ones', { ...unclaimed, claims: 'grows' }],
      ['two about one fact', { ...unclaimed, claims: twice }],
      ['four', { ...unclaimed, claims: [...twice, ...twice] }],
    ])('carries the request’s claims when the answer has %s', async (_label, output) => {
      const { designer, provider, methods } = setup([describeAnswer(output)]);
      expect(await designer.describe(TRAIT_REPAIR, SIGNAL)).toEqual({
        ...OK,
        result: { ...DESCRIBED, claims: CLAIMS },
      });
      expect(provider.requests.map(({ body }) => body.messages)).toEqual([
        [{ role: 'user', content: DESCRIBE_1.buildMessage(TRAIT_REPAIR) }],
      ]);
      expect(methods()).toEqual(['reserve', 'settle']);
    });

    it('is one call and no more: an invalid answer is invalid_output', async () => {
      const { designer, provider } = setup([foreignDie, describeAnswer()]);
      expect(await designer.describe(TRAIT_REPAIR, SIGNAL)).toEqual(INVALID);
      expect(provider.requests).toHaveLength(1);
    });

    it('ends on a decline, with its outcome', async () => {
      const { designer, provider } = setup([
        describeAnswer({ kind: 'decline', reason: 'injection' }),
      ]);
      expect(await designer.describe(TRAIT_REPAIR, SIGNAL)).toMatchObject({ outcome: 'injection' });
      expect(provider.requests).toHaveLength(1);
    });
  });
});

describe('refine', () => {
  const REFINE_INPUT: RefineInput = {
    draft: {
      name: 'Blob',
      dominance: 50,
      agingEnabled: false,
      colorToken: 'teal',
      rules: [
        {
          id: 'r1',
          conditions: [{ property: 'organismType', operator: 'eq', pattern: 'prey' }],
          action: 'born',
          summary: '',
        },
      ],
    },
    history: ['a blob'],
    instruction: 'make it slower',
    palette: ['teal'],
    deadlineMs: 15_000,
  };
  const written = (rules: readonly object[], claims: readonly object[] = []) =>
    describeAnswer({ ...asProviderWrites(DESCRIBED), rules, claims });
  const rule = (action: string, pattern: string, property = 'organismType', keepId?: string) => ({
    conditions: [{ property, operator: 'eq', pattern }],
    action,
    summary: 'does something',
    ...(keepId === undefined ? {} : { keepId }),
  });
  const kept = rule('born', 'prey', 'organismType', 'r1');

  it('sends its own version, and answers with the organism and no claims', async () => {
    const { designer, provider, methods, versions } = setup([
      // Duplicate claims are nobody's to repair: a refined draft is never measured.
      written(
        [kept],
        [
          { fact: 'trend', value: 'grows' },
          { fact: 'trend', value: 'grows' },
        ],
      ),
    ]);
    expect(await designer.refine(REFINE_INPUT, SIGNAL)).toEqual({
      outcome: 'ok',
      result: { ...DESCRIBED, rules: [kept], claims: [] },
      promptVersion: 'refine@1',
    });
    expect(provider.requests.map(({ body }) => body)).toEqual([
      {
        model: 'claude-sonnet-5-5',
        max_tokens: REFINE_1.maxTokens,
        system: REFINE_1.system,
        messages: [{ role: 'user', content: REFINE_1.buildMessage(REFINE_INPUT) }],
        output_config: {
          effort: REFINE_1.effort,
          format: { type: 'json_schema', schema: REFINE_1.format.schema },
        },
      },
    ]);
    expect(methods()).toEqual(['reserve', 'settle']);
    expect(versions).toEqual(['refine@1']);
  });

  it('sends a rule naming an id the draft does not hold to the repair', async () => {
    const { designer, provider } = setup([written([rule('born', 'stranger')]), written([kept])]);
    expect(await designer.refine(REFINE_INPUT, SIGNAL)).toMatchObject({ outcome: 'ok' });
    expect(provider.requests).toHaveLength(2);
  });

  // The draft must name the id for the rule to be allowed at all, and `selfId` then decides whether
  // a Die rule on it is a rule about the organism's own cells.
  it("passes the organism's own id to the rule checks", async () => {
    const draft: RefineInput['draft'] = {
      ...REFINE_INPUT.draft,
      rules: [
        {
          ...REFINE_INPUT.draft.rules[0]!,
          conditions: [{ property: 'organismType', operator: 'eq', pattern: 'me' }],
        },
      ],
    };
    const answer = () => written([rule('die', 'me')]);
    const with_ = setup([answer()]);
    expect(
      await with_.designer.refine({ ...REFINE_INPUT, draft, organismId: 'me' }, SIGNAL),
    ).toMatchObject({ outcome: 'ok' });
    const without = setup([answer(), answer()]);
    expect(await without.designer.refine({ ...REFINE_INPUT, draft }, SIGNAL)).toMatchObject({
      outcome: 'invalid_output',
    });
  });

  it.each(['off_topic', 'unsafe', 'injection'])(
    'answers a decline as %s, with no repair',
    async (reason) => {
      const { designer, provider } = setup([describeAnswer({ kind: 'decline', reason })]);
      expect(await designer.refine(REFINE_INPUT, SIGNAL)).toEqual({
        outcome: reason,
        promptVersion: 'refine@1',
      });
      expect(provider.requests).toHaveLength(1);
    },
  );

  it('makes at most two model calls', async () => {
    const invalid = () => written([]);
    const { designer, provider } = setup([invalid(), invalid(), invalid()]);
    expect(await designer.refine(REFINE_INPUT, SIGNAL)).toEqual({
      outcome: 'invalid_output',
      promptVersion: 'refine@1',
    });
    expect(provider.requests).toHaveLength(2);
  });
});

describe('a type with no active version', () => {
  it('is unavailable, with no version, no reservation and no call', async () => {
    const { provider, methods, versions, options } = setup([]);
    const input = {} as never;
    for (const answer of [
      await createProviderDesigner({
        ...options,
        prompts: {},
        blocklist: prepareBlocklist([]),
      }).refine(input, SIGNAL),
      await createProviderDesigner({
        ...options,
        prompts: {},
        blocklist: prepareBlocklist([]),
      }).describe(input, SIGNAL),
      await createProviderDesigner({
        ...options,
        prompts: {},
        blocklist: prepareBlocklist([]),
      }).suggestNames(INPUT, SIGNAL),
      await createProviderDesigner({
        ...options,
        prompts: {},
        blocklist: prepareBlocklist([]),
      }).explain(input, SIGNAL),
    ]) {
      expect(answer).toEqual({ outcome: 'unavailable' });
    }
    expect(provider.requests).toEqual([]);
    expect(methods()).toEqual([]);
    expect(versions).toEqual([]);
  });
});

it('puts the key in no result, no report and no ledger call', async () => {
  for (const step of [providerError(401), thrown(new Error(TEST_KEY)), namesAnswer()]) {
    const { designer, ledger, reports } = setup([step]);
    const result = await designer.suggestNames(INPUT, SIGNAL);
    expect(JSON.stringify([result, reports, ledger.calls])).not.toContain(TEST_KEY);
  }
});

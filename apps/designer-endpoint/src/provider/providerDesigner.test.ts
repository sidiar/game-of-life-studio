import { prepareBlocklist, type NamesInput } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import {
  createFailingLedger,
  createFakeLedger,
  TEST_KEY,
  TEST_LIMITS,
  TEST_NOW,
} from '../../test/fakePorts';
import {
  createScriptedFetch,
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

  it.each([
    ['no answer', hanging],
    ['a body that never ends', stalledBody],
  ])('%s by the deadline is a timeout, kept as spent', async (_label, step) => {
    const { designer, provider, settles, ledger } = setup([step]);
    expect(await designer.suggestNames({ ...INPUT, deadlineMs: 20 }, SIGNAL)).toEqual({
      outcome: 'timeout',
      promptVersion: 'names@1',
    });
    expect(provider.requests).toHaveLength(1);
    expect(settles()).toEqual([{ kind: 'no_usage' }]);
    const spec = modelCallSpec(NAMES_1, NAMES_1.buildMessage(INPUT));
    expect(ledger.storage(LEDGER).get(DAY)).toEqual({
      spentMicroUsd: worstCaseMicroUsd(spec),
      open: {},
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

  it('is not sent when the caller goes while the ledger answers', async () => {
    const controller = new AbortController();
    const inner = createLedgerGate(createFakeLedger(), TEST_LIMITS, () => TEST_NOW);
    const ends: SettleEnd[] = [];
    const { designer, provider } = setup([hanging], {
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
    // The SDK refuses an aborted signal before it calls `fetch`. The reservation is still kept as
    // spent: an aborted call is `no_usage` whenever it was aborted (Story 8.4's FD4).
    expect(provider.requests).toEqual([]);
    expect(ends).toEqual([{ kind: 'no_usage' }]);
  });

  it('is not sent, and released, when the deadline passed while the ledger answered', async () => {
    let now = TEST_NOW;
    const { designer, provider, settles, reports } = setup([], {
      now: () => {
        const at = now;
        now += 8000;
        return at;
      },
    });
    expect(await designer.suggestNames(INPUT, SIGNAL)).toMatchObject({ outcome: 'timeout' });
    expect(provider.requests).toEqual([]);
    expect(settles()).toEqual([{ kind: 'rejected' }]);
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
          now += 15_000 - NAMES_1.repairReserveMs;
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

  it.each([
    ['is started with exactly repairReserveMs left', 0, 'ok', 2],
    ['is not started with a millisecond less: timeout', 1, 'timeout', 1],
  ])('%s', async (_label, late, outcome, calls) => {
    let now = TEST_NOW;
    const { designer, provider, methods } = setup(
      [
        async () => {
          now += INPUT.deadlineMs - NAMES_1.repairReserveMs + late;
          return bad();
        },
        namesAnswer(),
      ],
      { now: () => now },
    );
    expect(await designer.suggestNames(INPUT, SIGNAL)).toMatchObject({ outcome });
    expect(provider.requests).toHaveLength(calls);
    expect(methods().filter((method) => method === 'reserve')).toHaveLength(calls);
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

describe('a type with no active version', () => {
  it('is unavailable, with no version, no reservation and no call', async () => {
    const { designer, provider, methods, versions, options } = setup([]);
    const input = {} as never;
    for (const answer of [
      await designer.describe(input, SIGNAL),
      await designer.refine(input, SIGNAL),
      await designer.explain(input, SIGNAL),
      await createProviderDesigner({
        ...options,
        prompts: {},
        blocklist: prepareBlocklist([]),
      }).suggestNames(INPUT, SIGNAL),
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

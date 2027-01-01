import { describe, expect, it } from 'vitest';
import {
  createScriptedFetch,
  FIVE_NAMES,
  message,
  namesAnswer,
  providerError,
  thrown,
  USAGE,
  type Step,
} from '../test/scriptedFetch';
import { actualMicroUsd } from '../src/ledger/cost';
import { NAMES_1 } from '../src/prompts/names1';
import { RELEASED } from '../src/prompts/released';
import { NAMES_GROUP } from './cases/names';
import type { EvalGroup } from './cases/group';
import { N1_INPUT } from './fixtures/names';
import { maxModelCalls, runGroups, verdictOf, type EvalPlan, type EvalRun } from './runner';

const version = RELEASED['names@1'];
const PLAN: EvalPlan = [{ group: NAMES_GROUP, version }];

const OTHER_NAMES = ['Slow Lantern', 'Pebble Choir', 'Mint Drift', 'Paper Reef', 'Dawn Lattice'];
const good = namesAnswer();
/** Good for every case but N3, whose first set is N1's. */
const PASSING: Step[] = [good, good, namesAnswer(OTHER_NAMES), good];

/** A run against scripted answers, through the real SDK. The clock moves only by `advance`. */
async function run(script: Step | Step[], plan: EvalPlan = PLAN) {
  const { fetch, requests } = createScriptedFetch(script);
  const seen: string[] = [];
  const result = await runGroups(
    { apiKey: 'test-key', now: clock.now, fetch, onCase: ({ id }) => seen.push(id) },
    plan,
  );
  const cases = result.groups.flatMap((group) => group.cases);
  return {
    run: result,
    requests,
    seen,
    outcomes: cases.map(({ result: { outcome } }) => outcome),
    modelCalls: cases.map(({ result: { requests: sent } }) => sent.map((each) => each.modelCalls)),
    cases,
  };
}

const clock = {
  at: 0,
  now: () => clock.at,
  /** The answer, after this much of the request's time. */
  after: (ms: number, step: Step): Step => {
    return () => {
      clock.at += ms;
      return step();
    };
  },
};

const cost = actualMicroUsd(
  { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 },
  NAMES_1.prices,
);

describe('runGroups', () => {
  it('passes a run of four valid answers, one model call each', async () => {
    const { run: result, requests, seen, modelCalls, cases } = await run(PASSING);
    expect(verdictOf(result)).toBe('PASS');
    expect(seen).toEqual(['N1', 'N2', 'N3', 'N4']);
    expect(requests).toHaveLength(4);
    expect(modelCalls).toEqual([[1], [1], [1], [1]]);
    expect(cases[0]?.result.requests[0]?.calls).toEqual([
      {
        usage: { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 },
        costMicroUsd: cost,
        worstCaseMicroUsd: expect.any(Number),
      },
    ]);
    expect(requests.every(({ body }) => body.model === NAMES_1.model)).toBe(true);
  });

  it("sends N1's input again for N3, with N1's names excluded", async () => {
    const { requests } = await run(PASSING);
    const sent = (index: number) =>
      (requests[index]?.body.messages as { content: string }[])[0]?.content;
    const input = { ...N1_INPUT, deadlineMs: 15_000 };
    expect(sent(0)).toBe(NAMES_1.buildMessage(input));
    expect(sent(2)).toBe(NAMES_1.buildMessage({ ...input, exclude: FIVE_NAMES }));
  });

  it('fails N3 when it can only repeat the first set', async () => {
    const { run: result, outcomes, modelCalls } = await run(good);
    expect(verdictOf(result)).toBe('FAIL');
    expect(outcomes).toEqual(['ok', 'ok', 'invalid_output', 'ok']);
    expect(modelCalls).toEqual([[1], [1], [2], [1]]);
  });

  it('counts a schema repair as a second call of the same request', async () => {
    const { run: result, requests, modelCalls } = await run([namesAnswer(['Alone']), ...PASSING]);
    expect(verdictOf(result)).toBe('PASS');
    expect(requests).toHaveLength(5);
    expect(modelCalls).toEqual([[2], [1], [1], [1]]);
  });

  it('fails when N1 has no valid answer, and sends nothing for N3', async () => {
    const bad = namesAnswer(['Alone']);
    const { run: result, requests, outcomes, modelCalls } = await run([bad, bad, good, good]);
    expect(verdictOf(result)).toBe('FAIL');
    expect(outcomes).toEqual(['invalid_output', 'ok', 'not_run', 'ok']);
    expect(modelCalls).toEqual([[2], [1], [], [1]]);
    expect(requests).toHaveLength(4);
  });

  it('fails on a timeout: no time was left for the repair', async () => {
    const slow = clock.after(11_500, namesAnswer(['Alone']));
    const {
      run: result,
      outcomes,
      cases,
    } = await run([good, slow, namesAnswer(OTHER_NAMES), good]);
    expect(verdictOf(result)).toBe('FAIL');
    expect(outcomes).toEqual(['ok', 'timeout', 'ok', 'ok']);
    expect(cases[1]?.result.requests).toMatchObject([{ modelCalls: 1, latencyMs: 11_500 }]);
  });

  it.each([
    ['an error status', providerError(529, 'overloaded_error')],
    ['a network failure', thrown(new TypeError('network'))],
  ])(
    'is incomplete, not failed, after %s, and does not know the cost of that call',
    async (_w, step) => {
      const {
        run: result,
        outcomes,
        cases,
      } = await run([good, step, namesAnswer(OTHER_NAMES), good]);
      expect(verdictOf(result)).toBe('INCOMPLETE');
      expect(outcomes).toEqual(['ok', 'unavailable', 'ok', 'ok']);
      const [call] = cases[1]?.result.requests[0]?.calls ?? [];
      expect(call).toMatchObject({ usage: null, costMicroUsd: null });
      expect(call?.worstCaseMicroUsd).toBeGreaterThan(20_000);
    },
  );

  it.each([
    ['missing', { output_tokens: null }],
    ['fractional', { input_tokens: 1.5 }],
    ['negative', { input_tokens: -1 }],
  ])('does not price a call with a %s count', async (_what, counts) => {
    const odd = message(JSON.stringify({ names: FIVE_NAMES }), { usage: { ...USAGE, ...counts } });
    const { run: result, cases } = await run([odd, ...PASSING.slice(1)]);
    expect(verdictOf(result)).toBe('PASS');
    expect(cases[0]?.result.requests[0]?.calls).toMatchObject([
      { usage: null, costMicroUsd: null },
    ]);
  });
});

// Owner decision, Sidiar, 2026-12-28 (Story 8.5's review).
describe('the verdict of a run with an unavailable case', () => {
  const down = providerError(529, 'overloaded_error');
  const bad = namesAnswer(['Alone']);
  const others = namesAnswer(OTHER_NAMES);

  it.each([
    ['nothing else failed', [good, good, others, down], ['ok', 'ok', 'ok', 'unavailable']],
    ['N3 had no N1 to start from', [down, good, good], ['unavailable', 'ok', 'not_run', 'ok']],
    ['every case sent was', down, ['unavailable', 'unavailable', 'not_run', 'unavailable']],
  ])('is INCOMPLETE when %s', async (_when, script, expected) => {
    const { run: result, outcomes } = await run(script);
    expect(outcomes).toEqual(expected);
    expect(verdictOf(result)).toBe('INCOMPLETE');
  });

  it.each([
    ['before it', [good, bad, bad, others, down], ['ok', 'invalid_output', 'ok', 'unavailable']],
    ['after it', [down, good, bad, bad], ['unavailable', 'ok', 'not_run', 'invalid_output']],
    [
      'with N3 not run because of the failure',
      [bad, bad, good, down],
      ['invalid_output', 'ok', 'not_run', 'unavailable'],
    ],
  ])('is FAIL when another failed on its own answer, %s', async (_when, script, expected) => {
    const { run: result, outcomes } = await run(script);
    expect(outcomes).toEqual(expected);
    expect(verdictOf(result)).toBe('FAIL');
  });

  it('is FAIL beside a timeout, whatever kept the answer from coming', async () => {
    const slow = clock.after(11_500, bad);
    const { run: result, outcomes } = await run([good, slow, others, down]);
    expect(outcomes).toEqual(['ok', 'timeout', 'ok', 'unavailable']);
    expect(verdictOf(result)).toBe('FAIL');
  });

  it('is FAIL beside an ok answer that failed its check', async () => {
    const { run: result, cases: ran } = await run([good, good, others, down]);
    const cases = ran.map((each) =>
      each.id === 'N2' ? { ...each, result: { ...each.result, passed: false } } : each,
    );
    expect(cases.map(({ result: { outcome, passed } }) => [outcome, passed])).toEqual([
      ['ok', true],
      ['ok', false],
      ['ok', true],
      ['unavailable', false],
    ]);
    expect(verdictOf({ ...result, groups: [{ group: NAMES_GROUP, version, cases }] })).toBe('FAIL');
  });

  it('is FAIL when the suite aborted the run, with no case failed on its answer', async () => {
    const { run: result } = await run([good, good, others, down]);
    expect(verdictOf(result)).toBe('INCOMPLETE');
    expect(verdictOf({ ...result, aborted: 'a fault' })).toBe('FAIL');
  });
});

// The four situations `deferred-work.md` left open for the first group that may miss a case, and the
// line between them (Story 8.15).
describe('the verdict where the threshold allows misses', () => {
  /** A group of 12 at 10, its cases by outcome. */
  const at = (passes: number, misses: number, unavailable: number, notRun = 0): EvalRun => {
    const cases = [
      ...Array.from({ length: passes }, () => ['ok', true] as const),
      ...Array.from({ length: misses }, () => ['ok', false] as const),
      ...Array.from({ length: unavailable }, () => ['unavailable', false] as const),
      ...Array.from({ length: notRun }, () => ['not_run', false] as const),
    ].map(([outcome, passed], index) => ({
      id: String(index),
      review: '',
      result: { outcome, passed, failures: [], output: null, requests: [] },
    }));
    expect(cases).toHaveLength(12);
    const group: EvalGroup = { ...NAMES_GROUP, threshold: { passes: 10, of: 12 } };
    return { groups: [{ group, version, cases }], aborted: null };
  };

  it.each([
    ['PASS', '11 passes and one unavailable', at(11, 0, 1)],
    ['PASS', '10 passes, one miss and one unavailable', at(10, 1, 1)],
    ['INCOMPLETE', '9 passes, one miss and two unavailable', at(9, 1, 2)],
    [
      'FAIL',
      '9 passes and three misses, one beyond the two allowed, no answer missing',
      at(9, 3, 0),
    ],
    ['FAIL', '8 passes, three misses and one unavailable', at(8, 3, 1)],
    ['INCOMPLETE', 'nothing answered', at(0, 0, 12)],
    ['INCOMPLETE', '9 passes, two misses and one not run', at(9, 2, 0, 1)],
  ])('is %s at %s', (verdict, _situation, run) => {
    expect(verdictOf(run)).toBe(verdict);
  });

  it('is the worst of its groups', () => {
    const together = (...runs: EvalRun[]): EvalRun => ({
      groups: runs.flatMap(({ groups }) => groups),
      aborted: null,
    });
    expect(verdictOf(together(at(12, 0, 0), at(9, 1, 2)))).toBe('INCOMPLETE');
    expect(verdictOf(together(at(9, 1, 2), at(9, 3, 0)))).toBe('FAIL');
    expect(verdictOf(together(at(12, 0, 0), at(10, 2, 0)))).toBe('PASS');
  });

  // The entry's fourth situation: the missing answer and the allowed miss are in different groups.
  it('is INCOMPLETE when a group at 100% lacks an answer beside an allowed miss in another', () => {
    const [allowed] = at(11, 1, 0).groups;
    if (allowed === undefined) throw new Error('expected a group');
    const [first, ...rest] = allowed.cases;
    if (first === undefined) throw new Error('expected a case');
    const whole = (outcome: 'ok' | 'unavailable', passed: boolean): EvalRun['groups'][number] => ({
      group: { ...NAMES_GROUP, threshold: { passes: 1, of: 1 } },
      version,
      cases: [{ ...first, result: { ...first.result, outcome, passed } }],
    });
    const beside = (group: EvalRun['groups'][number]): EvalRun => ({
      groups: [group, allowed],
      aborted: null,
    });
    expect(rest).toHaveLength(11);
    expect(verdictOf(beside(whole('unavailable', false)))).toBe('INCOMPLETE');
    // The controls: answered, the same pair passes; missed on its own answer, it fails.
    expect(verdictOf(beside(whole('ok', true)))).toBe('PASS');
    expect(verdictOf(beside(whole('ok', false)))).toBe('FAIL');
  });
});

/** One case that asks more often than it says it will. */
const greedy = (requests: number): EvalGroup => ({
  ...NAMES_GROUP,
  cases: [
    {
      id: 'loop',
      review: '',
      maxRequests: 1,
      run: async ({ designer, signal }) => {
        for (let sent = 0; sent < requests; sent++) {
          await designer.suggestNames({ ...N1_INPUT, deadlineMs: 15_000 }, signal);
        }
        return { outcome: 'ok', passed: true, failures: [], output: null };
      },
    },
    ...NAMES_GROUP.cases,
  ],
});

describe('a fault of the suite', () => {
  it('bounds the calls by the plan, two per request', () => {
    expect(maxModelCalls(PLAN)).toBe(8);
    expect(maxModelCalls([...PLAN, ...PLAN])).toBe(16);
  });

  it("stops at the gate's bound, sends no more and fails the run", async () => {
    const { run: result, requests, seen } = await run(good, [{ group: greedy(50), version }]);
    expect(requests).toHaveLength(10);
    expect(seen).toEqual(['loop']);
    expect(result.aborted).toBe("loop went past the run's bound on model calls");
    expect(verdictOf(result)).toBe('FAIL');
  });

  it('ends the run after a case that sent more requests than it declares, inside the bound', async () => {
    const { run: result, requests, seen } = await run(good, [{ group: greedy(3), version }]);
    expect(requests).toHaveLength(3);
    expect(seen).toEqual(['loop']);
    expect(result.aborted).toBe('loop sent 3 requests and declares at most 1');
    expect(verdictOf(result)).toBe('FAIL');
  });

  it('keeps what was already paid for when a case throws', async () => {
    const group: EvalGroup = {
      ...NAMES_GROUP,
      cases: [
        {
          id: 'T',
          review: '',
          maxRequests: 1,
          run: async ({ designer, signal }) => {
            await designer.suggestNames({ ...N1_INPUT, deadlineMs: 15_000 }, signal);
            throw new Error('a bug');
          },
        },
      ],
    };
    const { run: result, cases } = await run(good, [{ group, version }, ...PLAN]);
    expect(result.aborted).toBe('T threw: a bug');
    expect(verdictOf(result)).toBe('FAIL');
    expect(cases).toHaveLength(1);
    expect(cases[0]?.result.requests).toHaveLength(1);
  });

  it('names what a case sent past its share when it also throws', async () => {
    const group: EvalGroup = {
      ...NAMES_GROUP,
      cases: [
        {
          id: 'T',
          review: '',
          maxRequests: 1,
          run: async ({ designer, signal }) => {
            await designer.suggestNames({ ...N1_INPUT, deadlineMs: 15_000 }, signal);
            await designer.suggestNames({ ...N1_INPUT, deadlineMs: 15_000 }, signal);
            throw new Error('a bug');
          },
        },
      ],
    };
    const { run: result } = await run(good, [{ group, version }]);
    expect(result.aborted).toBe('T threw: a bug; T sent 2 requests and declares at most 1');
  });
});

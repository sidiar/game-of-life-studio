import { activeStrategyAnalysis } from '@gol/simulation/analysis';
import { checkRules } from '@gol/simulation/facts';
import type { FactRunOrganism, GridFacts } from '@gol/simulation';
import { describe, expect, it } from 'vitest';
import {
  describeWithTraitCheck,
  type DescribeWithTraitCheckResult,
} from './describeWithTraitCheck';
import type { DescribeInput, DesignerAbortSignal } from './organismDesigner';
import { WIRE_FAILURE_OUTCOMES, type DesignerResult } from './outcomes';
import { DescribeRequestSchema } from './requestSchemas';
import type { DescribeResult } from './resultSchemas';

const SIGNAL: DesignerAbortSignal = {
  aborted: false,
  addEventListener() {},
  removeEventListener() {},
};
const REQUEST = { prompt: 'something that grows', palette: ['sky-blue'], deadlineMs: 15_000 };
/** What the scripted clock adds per request and per fact run. */
const REQUEST_MS = 3_000.25;
const RUN_MS = 500.5;

const FACTS: GridFacts = {
  extinction: ['none', 'none', 'none'],
  trend: 'stable',
  oscillation: ['none', 2, 2],
  maxAge: { atLeast: 7 },
};
const GROWING: GridFacts = { ...FACTS, trend: 'grows' };

function draft(name: string, ...claims: DescribeResult['claims']): DescribeResult {
  return {
    kind: 'organism',
    name,
    dominance: 5,
    agingEnabled: false,
    rules: [
      {
        action: 'born',
        summary: 'Born beside three.',
        conditions: [
          { property: 'cellState', operator: 'eq', pattern: 'empty' },
          { property: 'neighborCount', operator: 'eq', pattern: 3 },
        ],
      },
      {
        action: 'die',
        summary: 'Dies when surrounded.',
        conditions: [{ property: 'occupantNeighborCount', operator: 'gte', pattern: 3 }],
      },
    ],
    claims,
  };
}
const GROWS = { fact: 'trend', value: 'grows' } as const;
const FIRST = draft('First', GROWS);
const REPAIRED = draft('Repaired', GROWS);
const INVALID: DescribeResult = { ...draft('Invalid', GROWS), rules: [] };

const ok = (result: DescribeResult, promptVersion?: string): DesignerResult<DescribeResult> => ({
  outcome: 'ok',
  result,
  ...(promptVersion !== undefined && { promptVersion }),
});

interface Script {
  answers: DesignerResult<DescribeResult>[];
  /** One entry per fact run; `null` is a run the signal stopped, `throws` one that rejected. */
  facts?: (GridFacts | null | 'throws')[];
  deadlineMs?: number;
  runMs?: number;
}

/** Runs one Describe on scripted dependencies. A call past the end of a script throws. */
async function run({
  answers,
  facts = [],
  deadlineMs = REQUEST.deadlineMs,
  runMs = RUN_MS,
}: Script) {
  let clock = 1_000;
  const requests: DescribeInput[] = [];
  const measured: FactRunOrganism[] = [];
  const signals = new Set<DesignerAbortSignal>();
  const result: DescribeWithTraitCheckResult = await describeWithTraitCheck(
    {
      designer: {
        async describe(request, signal) {
          const answer = answers[requests.push(request) - 1];
          if (answer === undefined) throw new Error('a request too many');
          signals.add(signal);
          clock += REQUEST_MS;
          return answer;
        },
      },
      async measure(organism, signal) {
        const answer = facts[measured.push(organism) - 1];
        if (answer === undefined) throw new Error('a fact run too many');
        signals.add(signal);
        clock += runMs;
        if (answer === 'throws') throw new Error('the runner failed');
        return answer;
      },
      checkRules: (rules, selfId, only) => checkRules(rules, selfId, activeStrategyAnalysis, only),
      now: () => clock,
    },
    { ...REQUEST, deadlineMs },
    SIGNAL,
  );
  // Every request and every run gets the caller's own signal, on every path.
  expect([...signals]).toEqual([SIGNAL]);
  return { result, requests, measured, counts: [requests.length, measured.length] };
}

/** What is left for the repair after one request and one run. */
const LEFT = Math.floor(REQUEST.deadlineMs - REQUEST_MS - RUN_MS);

const FIRST_AS_MEASURED = {
  outcome: 'ok_mismatch',
  result: FIRST,
  mismatches: [{ fact: 'trend', claimed: 'grows', measured: 'stable' }],
  measured: { trend: 'stable' },
};

describe('without a repair', () => {
  it.each(WIRE_FAILURE_OUTCOMES)('returns the failure %s as it came', async (outcome) => {
    const failure = { outcome, retryAfterSeconds: 60, promptVersion: 'describe@1' };
    const { result, counts, requests } = await run({ answers: [failure] });
    expect(result).toEqual(failure);
    expect(counts).toEqual([1, 0]);
    expect(requests).toEqual([REQUEST]);
  });

  it('does not trust the response', async () => {
    const { result, counts } = await run({ answers: [ok(INVALID, 'describe@1')] });
    expect(result).toEqual({ outcome: 'invalid_output', promptVersion: 'describe@1' });
    expect(counts).toEqual([1, 0]);
  });

  it('measures nothing when nothing is claimed', async () => {
    const { result, counts } = await run({ answers: [ok(draft('Quiet'), 'describe@1')] });
    expect(result).toEqual(ok(draft('Quiet'), 'describe@1'));
    expect(counts).toEqual([1, 0]);
  });

  it.each([null, 'throws'] as const)(
    'has no draft when the measurement did not finish (%s): unavailable, or timeout at the deadline',
    async (stopped) => {
      const early = await run({ answers: [ok(FIRST)], facts: [stopped] });
      expect(early.result).toEqual({ outcome: 'unavailable' });
      expect(early.counts).toEqual([1, 1]);
      const runMs = REQUEST.deadlineMs - REQUEST_MS;
      const late = await run({ answers: [ok(FIRST)], facts: [stopped], runMs });
      expect(late.result).toEqual({ outcome: 'timeout' });
      expect(late.counts).toEqual([1, 1]);
    },
  );

  it('is ok when every claim matches', async () => {
    const { result, counts, measured } = await run({
      answers: [ok(FIRST, 'describe@1')],
      facts: [GROWING],
    });
    expect(result).toEqual(ok(FIRST, 'describe@1'));
    expect(counts).toEqual([1, 1]);
    expect(measured[0]).toMatchObject({
      dominance: 5,
      survivalRules: [{ id: 'rule-1' }, { id: 'rule-2' }],
    });
  });

  it.each([0, 0.5])('is ok_mismatch, unrepaired, with %d ms left', async (left) => {
    const { result, counts } = await run({
      answers: [ok(FIRST, 'describe@1')],
      facts: [FACTS],
      runMs: REQUEST.deadlineMs - REQUEST_MS - left,
    });
    expect(result).toEqual({ ...FIRST_AS_MEASURED, promptVersion: 'describe@1' });
    expect(counts).toEqual([1, 1]);
  });
});

describe('the trait repair', () => {
  /** The repair as it must be sent, whatever comes back. */
  function expectRepairOf(requests: readonly DescribeInput[]) {
    expect(requests).toEqual([
      REQUEST,
      {
        ...REQUEST,
        deadlineMs: LEFT,
        traitRepair: { draft: FIRST, claims: FIRST.claims, measured: { trend: 'stable' } },
      },
    ]);
  }

  it('is a request the endpoint accepts', async () => {
    const { requests } = await run({ answers: [ok(FIRST), ok(REPAIRED)], facts: [FACTS, GROWING] });
    const sent = {
      type: 'describe',
      visitor: '0b0e7a3c-8d53-4c9b-9a53-6f2b7f3f1a11',
      ...requests[1],
    };
    expect(DescribeRequestSchema.parse(sent)).toEqual(sent);
  });

  it.each(WIRE_FAILURE_OUTCOMES)('that fails with %s leaves the first draft', async (outcome) => {
    const { result, counts, requests } = await run({
      answers: [ok(FIRST, 'describe@1'), { outcome, retryAfterSeconds: 60, promptVersion: 'x@2' }],
      facts: [FACTS],
    });
    expect(result).toEqual({
      ...FIRST_AS_MEASURED,
      promptVersion: 'describe@1',
      repairOutcome: outcome,
      retryAfterSeconds: 60,
    });
    expect(counts).toEqual([2, 1]);
    expectRepairOf(requests);
  });

  it('leaves out a retry time it was not given', async () => {
    const { result } = await run({
      answers: [ok(FIRST), { outcome: 'unavailable' }],
      facts: [FACTS],
    });
    expect(result).not.toHaveProperty('retryAfterSeconds');
    expect(result).not.toHaveProperty('promptVersion');
  });

  it('that answers with an invalid draft leaves the first one', async () => {
    const { result, counts, requests } = await run({
      answers: [ok(FIRST), ok(INVALID)],
      facts: [FACTS],
    });
    expect(result).toEqual(FIRST_AS_MEASURED);
    expect(counts).toEqual([2, 1]);
    expectRepairOf(requests);
  });

  it('that matches is ok', async () => {
    const { result, counts, requests } = await run({
      answers: [ok(FIRST, 'describe@1'), ok(REPAIRED, 'describe@2')],
      facts: [FACTS, GROWING],
    });
    expect(result).toEqual(ok(REPAIRED, 'describe@2'));
    expect(counts).toEqual([2, 2]);
    expectRepairOf(requests);
  });

  it('that still does not match is ok_mismatch, with the repaired draft as measured', async () => {
    const { result, counts, requests } = await run({
      answers: [ok(FIRST, 'describe@1'), ok(REPAIRED, 'describe@2')],
      facts: [FACTS, { ...FACTS, trend: 'wanders' }],
    });
    expect(result).toEqual({
      outcome: 'ok_mismatch',
      result: REPAIRED,
      mismatches: [{ fact: 'trend', claimed: 'grows', measured: 'wanders' }],
      measured: { trend: 'wanders' },
      promptVersion: 'describe@2',
    });
    expect(counts).toEqual([2, 2]);
    expectRepairOf(requests);
  });

  it.each([null, 'throws'] as const)(
    'that could not be measured (%s) leaves the first draft',
    async (stopped) => {
      const { result, counts, requests } = await run({
        answers: [ok(FIRST, 'describe@1'), ok(REPAIRED, 'describe@2')],
        facts: [FACTS, stopped],
      });
      expect(result).toEqual({ ...FIRST_AS_MEASURED, promptVersion: 'describe@1' });
      expect(counts).toEqual([2, 2]);
      expectRepairOf(requests);
    },
  );

  it('that drops the claim is measured against it', async () => {
    const answers = [ok(FIRST), ok(draft('Silent'))];
    const still = await run({ answers, facts: [FACTS, FACTS] });
    expect(still.result).toEqual({ ...FIRST_AS_MEASURED, result: draft('Silent', GROWS) });
    expect(still.counts).toEqual([2, 2]);
    expectRepairOf(still.requests);
    const repaired = await run({ answers, facts: [FACTS, GROWING] });
    expect(repaired.result).toEqual(ok(draft('Silent', GROWS)));
    expect(repaired.counts).toEqual([2, 2]);
  });

  it('that claims what the first draft measured is still held to the first claim', async () => {
    const echo = draft('Echo', { fact: 'trend', value: 'stable' });
    const { result, counts } = await run({ answers: [ok(FIRST), ok(echo)], facts: [FACTS, FACTS] });
    expect(result).toEqual({ ...FIRST_AS_MEASURED, result: draft('Echo', GROWS) });
    expect(counts).toEqual([2, 2]);
  });

  it('that breaks a claim the first draft met is ok_mismatch', async () => {
    const lasting = { fact: 'maxAge', value: { atLeast: 7 } } as const;
    const { result, counts } = await run({
      answers: [ok(draft('First', GROWS, lasting)), ok(REPAIRED)],
      facts: [FACTS, { ...GROWING, maxAge: 2 }],
    });
    expect(counts).toEqual([2, 2]);
    expect(result).toEqual({
      outcome: 'ok_mismatch',
      result: draft('Repaired', GROWS, lasting),
      mismatches: [{ fact: 'maxAge', claimed: { atLeast: 7 }, measured: 2 }],
      measured: { trend: 'grows', maxAge: 2 },
    });
  });

  it('is not held to a claim only it makes', async () => {
    const eager = draft('Eager', GROWS, { fact: 'maxAge', value: 3 });
    const { result, counts } = await run({
      answers: [ok(FIRST), ok(eager)],
      facts: [FACTS, GROWING],
    });
    expect(result).toEqual(ok(draft('Eager', GROWS)));
    expect(counts).toEqual([2, 2]);
  });

  it.each<[string, unknown]>([
    ['two about one fact', [GROWS, { fact: 'trend', value: 'stable' }]],
    ['an unknown value', [{ fact: 'trend', value: 'explodes' }]],
    ['no list', 'grows'],
    ['none at all', undefined],
  ])('is not lost over its own claims: %s', async (_, claims) => {
    const badlyClaimed = { ...REPAIRED, claims } as DescribeResult;
    const { result, counts } = await run({
      answers: [ok(FIRST), ok(badlyClaimed)],
      facts: [FACTS, GROWING],
    });
    expect(result).toEqual(ok(REPAIRED));
    expect(counts).toEqual([2, 2]);
    // Still a mismatch: the repaired draft comes back, with the claims the mismatch is about.
    const still = await run({ answers: [ok(FIRST), ok(badlyClaimed)], facts: [FACTS, FACTS] });
    expect(still.result).toEqual({ ...FIRST_AS_MEASURED, result: REPAIRED });
    expect(still.counts).toEqual([2, 2]);
    // The control: the first draft's claims are validated.
    const asFirst = await run({ answers: [ok(badlyClaimed)] });
    expect(asFirst.result).toEqual({ outcome: 'invalid_output' });
    expect(asFirst.counts).toEqual([1, 0]);
  });
});

it('takes one measurement per pass, whatever the draft claims and its rules ask for (AC6)', async () => {
  const claims = [GROWS, { fact: 'oscillation', value: 2 }] as const;
  const { counts, requests } = await run({
    answers: [ok(draft('First', ...claims)), ok(draft('Repaired', ...claims))],
    facts: [FACTS, FACTS],
  });
  expect(counts).toEqual([2, 2]);
  expect(requests[1].traitRepair?.measured).toEqual({
    trend: 'stable',
    oscillation: ['none', 2, 2],
  });
});

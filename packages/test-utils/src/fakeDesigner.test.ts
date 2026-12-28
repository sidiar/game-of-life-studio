import {
  DESIGNER_STATUSES,
  WIRE_FAILURE_OUTCOMES,
  type DescribeInput,
  type DescribeResult,
  type DesignerAbortSignal,
  type DesignerResult,
  type DesignerStatus,
  type ExplainInput,
  type NamesInput,
  type RefineInput,
} from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { createFakeDesigner, type FakeDesignerScript } from './fakeDesigner';

// A hand-built object satisfying the structural signal type. Not `new AbortController()`: that
// typechecks here only through the hoisted, undeclared @types/node.
const signal: DesignerAbortSignal = {
  aborted: false,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
};

// Port inputs carry no `type` and no `visitor`: those are the HTTP client's to add.
const common = { deadlineMs: 15_000 };
const rule: NamesInput['organism']['rules'][number] = {
  conditions: [{ property: 'neighborCount', operator: 'eq', pattern: 3 }],
  action: 'born',
  summary: 'Born with three neighbours',
};

const describeRequest: DescribeInput = {
  ...common,
  prompt: 'A coral that grows in rings',
  palette: [],
};
const refineRequest: RefineInput = {
  ...common,
  draft: {
    name: '',
    dominance: 5,
    agingEnabled: false,
    colorToken: 'coral-red',
    rules: [{ ...rule, id: 'r1' }],
  },
  history: [],
  instruction: 'Slower',
  palette: [],
};
const namesRequest: NamesInput = {
  ...common,
  organism: { name: '', rules: [rule] },
  libraryNames: [],
  exclude: [],
};
const explainRequest: ExplainInput = {
  ...common,
  organism: { name: 'Coral', rules: [{ ...rule, id: 'r1' }] },
  facts: {
    solo: {
      extinction: ['none'],
      trend: 'stable',
      oscillation: ['none'],
      maxAge: { atLeast: 7 },
      ruleFired: { r1: 4 },
    },
    neverFired: [],
    needsRival: [],
    needsTarget: [],
  },
  warnings: [],
};

const organism: DescribeResult = {
  kind: 'organism',
  name: 'Coral Bloom',
  dominance: 5,
  agingEnabled: false,
  rules: [rule],
  claims: [],
};

// One `ok` answer per request method, and how to call it.
const METHODS = {
  describe: {
    ok: organism,
    call: (d: ReturnType<typeof createFakeDesigner>) => d.describe(describeRequest, signal),
    request: describeRequest,
  },
  refine: {
    ok: organism,
    call: (d: ReturnType<typeof createFakeDesigner>) => d.refine(refineRequest, signal),
    request: refineRequest,
  },
  suggestNames: {
    ok: { names: ['A', 'B', 'C', 'D', 'E'] },
    call: (d: ReturnType<typeof createFakeDesigner>) => d.suggestNames(namesRequest, signal),
    request: namesRequest,
  },
  explain: {
    ok: { sentences: [{ text: 'It is born.', tag: { kind: 'rule', ruleId: 'r1' } }] },
    call: (d: ReturnType<typeof createFakeDesigner>) => d.explain(explainRequest, signal),
    request: explainRequest,
  },
} as const;

type RequestMethod = keyof typeof METHODS;

const answersFor = (method: RequestMethod): DesignerResult<unknown>[] => [
  { outcome: 'ok', result: METHODS[method].ok, promptVersion: `${method}@1` },
  ...WIRE_FAILURE_OUTCOMES.map((outcome) => ({ outcome, retryAfterSeconds: 60 })),
];

const cases = (Object.keys(METHODS) as RequestMethod[]).flatMap((method) =>
  answersFor(method).map((answer) => [method, answer.outcome, answer] as const),
);

describe('createFakeDesigner', () => {
  it.each(cases)('%s can return %s', async (method, _outcome, answer) => {
    const designer = createFakeDesigner({ [method]: [answer] } as FakeDesignerScript);
    await expect(METHODS[method].call(designer)).resolves.toEqual(answer);
  });

  it.each(DESIGNER_STATUSES)('status can return %s', async (value) => {
    const status: DesignerStatus =
      value === 'budget_exhausted' ? { status: value, retryAfterSeconds: 3600 } : { status: value };
    const designer = createFakeDesigner({ status: [status] });
    await expect(designer.status(signal)).resolves.toEqual(status);
  });

  it('answers each method from its own script, in order, and records every call', async () => {
    const designer = createFakeDesigner({
      describe: [{ outcome: 'ok', result: organism }, { outcome: 'timeout' }],
      suggestNames: [{ outcome: 'rate_limited', retryAfterSeconds: 600 }],
      status: [{ status: 'available' }],
    });

    expect((await designer.describe(describeRequest, signal)).outcome).toBe('ok');
    expect((await designer.status(signal)).status).toBe('available');
    expect((await designer.suggestNames(namesRequest, signal)).outcome).toBe('rate_limited');
    expect((await designer.describe(describeRequest, signal)).outcome).toBe('timeout');

    expect(designer.calls).toEqual([
      { method: 'describe', request: describeRequest, signal },
      { method: 'status', signal },
      { method: 'suggestNames', request: namesRequest, signal },
      { method: 'describe', request: describeRequest, signal },
    ]);
  });

  it('throws a descriptive error when a method runs past its script', async () => {
    const designer = createFakeDesigner({ explain: [{ outcome: 'unavailable' }] });
    await designer.explain(explainRequest, signal);
    await expect(designer.explain(explainRequest, signal)).rejects.toThrow(
      'explain was called 2 time(s), but the script has 1 answer(s) for it',
    );
    await expect(designer.refine(refineRequest, signal)).rejects.toThrow(
      'refine was called 1 time(s), but the script has 0 answer(s) for it',
    );
  });

  it('answers status() from statusFallback once its queue is used up, and records each call', async () => {
    const script: FakeDesignerScript = {
      status: [{ status: 'unavailable' }],
      statusFallback: { status: 'budget_exhausted', retryAfterSeconds: 60 },
    };
    const designer = createFakeDesigner(JSON.parse(JSON.stringify(script)) as FakeDesignerScript);
    const answers = [];
    for (let i = 0; i < 3; i += 1) answers.push(await designer.status(signal));
    expect(answers).toEqual([script.status?.[0], script.statusFallback, script.statusFallback]);
    expect(answers[1]).not.toBe(answers[2]);
    expect(designer.calls).toEqual(Array(3).fill({ method: 'status', signal }));
  });

  it('stays strict without statusFallback, and with it for every other method', async () => {
    const strict = createFakeDesigner({ status: [{ status: 'available' }] });
    await strict.status(signal);
    await expect(strict.status(signal)).rejects.toThrow('status was called 2 time(s)');
    const designer = createFakeDesigner({ statusFallback: { status: 'available' } });
    await expect(designer.suggestNames(namesRequest, signal)).rejects.toThrow(
      'suggestNames was called 1 time(s), but the script has 0 answer(s) for it',
    );
  });

  it('validates statusFallback like a scripted answer', async () => {
    expect(() =>
      createFakeDesigner({
        statusFallback: { status: 'budget_exhausted' } as unknown as DesignerStatus,
      }),
    ).toThrow('statusFallback is not a valid response');
    const designer = createFakeDesigner({
      statusFallback: { status: 'available', stray: 1 } as unknown as DesignerStatus,
    });
    await expect(designer.status(signal)).resolves.toEqual({ status: 'available' });
  });

  it('validates scripted ok results on the way in', () => {
    expect(() =>
      createFakeDesigner({
        suggestNames: [{ outcome: 'ok', result: { names: ['Only one'] } }],
      }),
    ).toThrow('scripted suggestNames answer 1 is not a valid response');
    expect(() =>
      createFakeDesigner({
        describe: [
          { outcome: 'unavailable' },
          { outcome: 'ok', result: { ...organism, dominance: 0 } },
        ],
      }),
    ).toThrow('scripted describe answer 2 is not a valid response');
  });

  it('rejects an ok carrying a decline: a decline is scripted as its own outcome', async () => {
    expect(() =>
      createFakeDesigner({
        describe: [
          {
            outcome: 'ok',
            result: { kind: 'decline', reason: 'off_topic' },
          } as unknown as DesignerResult<never>,
        ],
      }),
    ).toThrow('scripted describe answer 1 is not a valid response');
    const designer = createFakeDesigner({ refine: [{ outcome: 'injection' }] });
    await expect(designer.refine(refineRequest, signal)).resolves.toEqual({ outcome: 'injection' });
  });

  it('rejects ok_mismatch in a script: no port method returns it', () => {
    expect(() =>
      createFakeDesigner({
        describe: [{ outcome: 'ok_mismatch' } as unknown as DesignerResult<never>],
      }),
    ).toThrow('scripted describe answer 1 is not a valid response');
  });

  it('returns a fresh copy each time, so a test cannot edit the script through an answer', async () => {
    const script: FakeDesignerScript = {
      suggestNames: [{ outcome: 'ok', result: { names: ['A', 'B', 'C', 'D', 'E'] } }],
    };
    const designer = createFakeDesigner(script);
    const answer = await designer.suggestNames(namesRequest, signal);
    if (answer.outcome === 'ok') answer.result.names[0] = 'Mutated';
    expect(script.suggestNames?.[0]).toEqual({
      outcome: 'ok',
      result: { names: ['A', 'B', 'C', 'D', 'E'] },
    });
  });

  it('answers the same from a script that went through JSON, as an e2e route body does', async () => {
    const script: FakeDesignerScript = {
      describe: [{ outcome: 'ok', result: organism, promptVersion: 'describe@1' }],
      status: [{ status: 'budget_exhausted', retryAfterSeconds: 86_400 }],
    };
    const designer = createFakeDesigner(JSON.parse(JSON.stringify(script)) as FakeDesignerScript);
    await expect(designer.describe(describeRequest, signal)).resolves.toEqual(script.describe?.[0]);
    await expect(designer.status(signal)).resolves.toEqual(script.status?.[0]);
  });

  it('answers with the parsed response, without keys the wire schema strips', async () => {
    const designer = createFakeDesigner({
      suggestNames: [
        {
          outcome: 'ok',
          result: { names: ['A', 'B', 'C', 'D', 'E'], stray: 1 },
          retryAfterSeconds: 7,
        } as unknown as DesignerResult<never>,
      ],
      status: [{ status: 'available', retryAfterSeconds: 3 } as unknown as DesignerStatus],
    });
    await expect(designer.suggestNames(namesRequest, signal)).resolves.toEqual({
      outcome: 'ok',
      result: { names: ['A', 'B', 'C', 'D', 'E'] },
    });
    await expect(designer.status(signal)).resolves.toEqual({ status: 'available' });
  });

  it('records the request as it was sent, even if the caller edits it afterwards', async () => {
    const designer = createFakeDesigner({ suggestNames: [{ outcome: 'unavailable' }] });
    const request: NamesInput = { ...namesRequest, exclude: ['Coral'] };
    await designer.suggestNames(request, signal);
    request.exclude.push('Added later');
    expect(designer.calls[0]?.request).toEqual({ ...namesRequest, exclude: ['Coral'] });
    expect(designer.calls[0]?.signal).toBe(signal);
  });
});

import {
  DesignerRequestSchema,
  MAX_EXPLAIN_SENTENCE_LENGTH,
  MAX_EXPLAIN_SENTENCES,
  utf8ByteLength,
  validateDescribeOutput,
  type ExplainInput,
  type ExplainOutput,
  type RefineInput,
} from '@gol/designer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESCRIBE_1 } from '../src/prompts/describe1';
import { EXPLAIN_1 } from '../src/prompts/explain1';
import worker from './entry';
import {
  EXPLAIN_ANSWER_BYTES,
  largestExplanation,
  RECORDED_NAMES,
  recordedFetch,
} from './recordedAnswer';
import { describeRuleChecks } from '../src/provider/describeRuleChecks';
import {
  describePlain,
  describeRepair,
  describeWorst,
  namesFull,
  nodeDenseExplain,
  nodeDenseWithProto,
  plainOrganism,
  refinePlain,
  refinePlainAnswer,
  refineWorst,
  refineWorstAnswer,
  repairWorst,
  RULES,
  smallNames,
  stringHeavy,
  worstOrganism,
} from '../test/capBodies';
import { createFakeLedger, createFakeThrottle, TEST_KEY, TEST_SALT } from '../test/fakePorts';
import { ALLOWED, postDesign } from '../test/requests';

// The CPU measurement's build is the committed pipeline with another entry (Story 8.4): this shows,
// before anything is deployed, that each cap body gets a valid answer there, that the run
// settles to zero and that no request leaves the Worker.

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function send(body: unknown) {
  const network = vi.fn(() => Promise.reject(new Error('no network in the measurement')));
  vi.stubGlobal('fetch', network);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const ledger = createFakeLedger();
  const env: unknown = {
    ALLOWED_ORIGINS: ALLOWED,
    MONTHLY_CAP_USD: '1000',
    DAILY_CAP_USD: '1000',
    VISITOR_LIMIT_10_MIN: '100000',
    VISITOR_LIMIT_DAY: '100000',
    VISITOR_SALT: TEST_SALT,
    ANTHROPIC_API_KEY: TEST_KEY,
    LEDGER: ledger,
    IP_THROTTLE: createFakeThrottle(),
  };
  const response = await worker.fetch(postDesign(JSON.stringify(body)), env as never, {
    waitUntil: () => {},
  });
  expect(network).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledTimes(1);
  return { answer: (await response.json()) as unknown, ledger };
}

/** One call, so the recorded answer was accepted without a repair; and it cost nothing. */
function expectOneFreeCall(ledger: Awaited<ReturnType<typeof send>>['ledger']) {
  expect(ledger.calls.map((c) => c.method)).toEqual([
    'recordVisit',
    'reserve',
    'settle',
    'recordRequest',
  ]);
  expect(ledger.calls[2]?.args[1]).toEqual({ kind: 'usage', actualMicroUsd: 0 });
}

it.each([
  ['B', namesFull()],
  ['C', stringHeavy()],
  ['small', smallNames()],
])('answers body %s ok from the recorded answer, settled to zero', async (_label, body) => {
  const { answer, ledger } = await send(body);
  expect(answer).toEqual({
    outcome: 'ok',
    result: { names: RECORDED_NAMES },
    promptVersion: 'names@1',
  });
  expectOneFreeCall(ledger);
});

it.each([
  ['A', nodeDenseExplain()],
  ['D', nodeDenseWithProto()],
])('answers body %s ok from its own largest answer, settled to zero', async (_label, body) => {
  const { answer, ledger } = await send(body);
  expect(answer).toMatchObject({ outcome: 'ok', promptVersion: 'explain@1' });
  expectOneFreeCall(ledger);

  const { result } = answer as { result: ExplainOutput };
  // As large as it can be: not one more three-byte character fits.
  const bytes = utf8ByteLength(JSON.stringify(result));
  expect(bytes).toBeLessThanOrEqual(EXPLAIN_ANSWER_BYTES);
  expect(bytes).toBeGreaterThan(EXPLAIN_ANSWER_BYTES - 3);
  // The five distinct warnings, the two lists that must be named, and more of the longest tag.
  const kinds = result.sentences.map(({ tag }) => (tag.kind === 'fact' ? tag.fact : tag.kind));
  expect(kinds.filter((kind) => kind === 'warning')).toHaveLength(5);
  expect(kinds.filter((kind) => kind === 'needsTarget')).toHaveLength(1);
  expect(kinds.filter((kind) => kind === 'neverFired').length).toBeGreaterThan(1);
});

it.each([
  ['describe-plain', describePlain(), plainOrganism()],
  ['describe-worst', describeWorst(), worstOrganism()],
  ['repair-worst', repairWorst(), worstOrganism()],
])(
  'answers body %s ok from its recorded organism, settled to zero',
  async (_label, body, result) => {
    const { answer, ledger } = await send(body);
    expect(answer).toEqual({ outcome: 'ok', result, promptVersion: 'describe@1' });
    expectOneFreeCall(ledger);
  },
);

it.each([
  ['refine-plain', refinePlain(), refinePlainAnswer()],
  ['refine-worst', refineWorst(), refineWorstAnswer()],
])('answers body %s ok after one validation, settled to zero', async (_label, body, result) => {
  const { answer, ledger } = await send(body);
  expect(answer).toEqual({
    outcome: 'ok',
    result: { ...result, claims: [] },
    promptVersion: 'refine@1',
  });
  expectOneFreeCall(ledger);
});

it('answers body describe-repair ok after two validations, both settled to zero', async () => {
  const { answer, ledger } = await send(describeRepair());
  expect(answer).toEqual({ outcome: 'ok', result: worstOrganism(), promptVersion: 'describe@1' });
  expect(ledger.calls.map((c) => c.method)).toEqual([
    'recordVisit',
    'reserve',
    'settle',
    'reserve',
    'settle',
    'recordRequest',
  ]);
  for (const at of [2, 4]) {
    expect(ledger.calls[at]?.args[1]).toEqual({ kind: 'usage', actualMicroUsd: 0 });
  }
});

describe('the recorded refinement at its worst', () => {
  const { draft, organismId } = refineWorst() as RefineInput;
  const context = { checkRules: describeRuleChecks, refineDraft: draft, selfId: organismId };

  it('is valid with the organism’s id, and only with it', () => {
    const answer = refineWorstAnswer();
    expect(validateDescribeOutput(answer, context)).toMatchObject({ ok: true });
    const verdict = validateDescribeOutput(answer, { ...context, selfId: null });
    expect(verdict).toMatchObject({ ok: false });
  });

  it('reaches both checks on every rule, so none of them is a kept one', () => {
    for (let at = 0; at < RULES; at++) {
      const answer = refineWorstAnswer();
      const last = answer.rules[at]?.conditions.at(-1);
      if (last === undefined) throw new Error('expected eight conditions');
      last.pattern = [998, 999];
      expect(validateDescribeOutput(answer, context)).toMatchObject({
        ok: false,
        errors: [expect.stringContaining(`rule ${at + 1}: no cell can ever meet`)],
      });
    }
  });

  it('is of the rule limits, on a draft with four ids, ten turns and its id', () => {
    const body = refineWorst() as RefineInput;
    expect(body.history).toHaveLength(10);
    expect(body.draft.rules).toHaveLength(RULES);
    for (const { conditions } of body.draft.rules) {
      expect(
        new Set(conditions.flatMap((c) => (c.property === 'organismType' ? [c.pattern] : []))).size,
      ).toBe(4);
      expect(conditions).toHaveLength(8);
    }
    expect(DesignerRequestSchema.safeParse(body).success).toBe(true);
  });
});

describe('the recorded organisms', () => {
  it('reach both checks on every rule: a rule no cell can meet is found wherever it stands', () => {
    for (let at = 0; at < RULES; at++) {
      const organism = worstOrganism();
      const last = organism.rules[at]?.conditions.at(-1);
      if (last === undefined) throw new Error('expected eight conditions');
      last.pattern = [998, 999];
      const verdict = validateDescribeOutput(organism, { checkRules: describeRuleChecks });
      expect(verdict).toMatchObject({
        ok: false,
        errors: [expect.stringContaining(`rule ${at + 1}: no cell can ever meet`)],
      });
    }
  });

  it('reach both checks on every rule: a Die or Survive rule off its own cell is found wherever it stands', () => {
    let asked = 0;
    for (let at = 0; at < RULES; at++) {
      const organism = worstOrganism();
      const rule = organism.rules[at];
      const [state] = rule?.conditions ?? [];
      if (rule === undefined || state?.property !== 'cellState') {
        throw new Error('expected a cellState condition first');
      }
      // A Born rule is not this check's: it belongs on an empty cell.
      if (rule.action === 'born') continue;
      asked++;
      state.pattern = 'occupied';
      const verdict = validateDescribeOutput(organism, { checkRules: describeRuleChecks });
      expect(verdict).toMatchObject({
        ok: false,
        errors: [expect.stringContaining(`rule ${at + 1}:`)],
      });
      expect(verdict).not.toMatchObject({
        errors: [expect.stringContaining('no cell can ever meet')],
      });
    }
    expect(asked).toBe(45);
  });

  it('are at the rule limits, with every literal of a rule its own', () => {
    const { rules } = worstOrganism();
    expect(rules).toHaveLength(RULES);
    expect(new Set(rules.map(({ action }) => action)).size).toBe(3);
    for (const { conditions, action } of rules) {
      expect(conditions).toHaveLength(8);
      const ages = conditions.flatMap(({ property, pattern }) =>
        property === 'age' && Array.isArray(pattern) ? pattern : [],
      );
      expect(new Set(ages).size).toBe(action === 'born' ? 7 : 12);
    }
  });

  it('are not given to another describe request: 500, which reads as unavailable', async () => {
    const content = DESCRIBE_1.buildMessage({ prompt: 'x', palette: [], deadlineMs: 15_000 });
    const body = JSON.stringify({ messages: [{ role: 'user', content }] });
    expect((await recordedFetch('', { method: 'POST', body })).status).toBe(500);
  });
});

describe('the recorded explanations', () => {
  it('stop at the sentence limit when the tags are short, and the texts are filled in order', () => {
    const { facts } = nodeDenseExplain() as ExplainInput;
    const short = { ...facts, neverFired: ['r1'], needsTarget: ['r1'] };
    const { sentences } = largestExplanation({ facts: short, warnings: [] });
    expect(sentences).toHaveLength(MAX_EXPLAIN_SENTENCES);
    const lengths = sentences.map(({ text }) => text.length);
    expect(lengths[0]).toBe(MAX_EXPLAIN_SENTENCE_LENGTH);
    expect(lengths).toEqual([...lengths].sort((a, b) => b - a));
  });

  it('are not given to a request that is neither body: 500, which reads as unavailable', async () => {
    const content = EXPLAIN_1.buildMessage({
      ...(nodeDenseExplain() as ExplainInput),
      organism: { name: '', rules: [] },
      facts: {
        solo: { extinction: [1], trend: 'grows', oscillation: [2], maxAge: 0, ruleFired: {} },
        neverFired: [],
        needsRival: [],
        needsTarget: [],
      },
      warnings: [],
    });
    const body = JSON.stringify({ messages: [{ role: 'user', content }] });
    expect((await recordedFetch('', { method: 'POST', body })).status).toBe(500);
  });
});

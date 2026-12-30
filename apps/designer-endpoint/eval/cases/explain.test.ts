import type { DesignerResult, ExplainInput, ExplainOutput } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import {
  E10_BORN,
  E4_SURVIVE,
  E5_DIE,
  E8_BORN,
  E8_SURVIVE,
  EXPLAIN_FIXTURES,
  type ExplainCaseId,
} from '../fixtures/explain';
import {
  EXPLAIN_GROUP,
  judgeExplanation,
  questionOf,
  TAG_CHECKS,
  type ExplainQuestion,
} from './explain';
import type { CaseContext } from './group';

// Hand-made answers, no model. Each measures its fixture, hence the budget (`fixtures.test.ts`).

// One measurement a fixture for the whole file: a run is deterministic, and one per test was most of
// the 104 s this file took on CI's runner, under coverage and beside the other packages' tests.
const measured = new Map<ExplainCaseId, ExplainQuestion>();
function measuredQuestion(id: ExplainCaseId): ExplainQuestion {
  const question = measured.get(id) ?? questionOf(id);
  measured.set(id, question);
  return question;
}

type Sentence = ExplainOutput['sentences'][number];
type Tag = Sentence['tag'];

/** One sentence for each thing the document gives: every fact of the solo run, list and warning. */
function faithful({ facts, warnings }: ExplainQuestion): Sentence[] {
  const { solo } = facts;
  const tags: Tag[] = [
    { kind: 'fact', fact: 'extinction', run: 'solo', value: solo.extinction },
    { kind: 'fact', fact: 'trend', run: 'solo', value: solo.trend },
    { kind: 'fact', fact: 'oscillation', run: 'solo', value: solo.oscillation },
    { kind: 'fact', fact: 'maxAge', run: 'solo', value: solo.maxAge },
    ...(['neverFired', 'needsRival', 'needsTarget'] as const)
      .filter((fact) => facts[fact].length > 0)
      .map((fact): Tag => ({ kind: 'fact', fact, value: facts[fact] })),
    ...warnings.map(({ warning, ruleIds }): Tag => ({ kind: 'warning', warning, ruleIds })),
  ];
  return tags.map((tag) => ({ text: 'A sentence.', tag }));
}

const ok = (sentences: Sentence[]): DesignerResult<ExplainOutput> => ({
  outcome: 'ok',
  result: { sentences },
  promptVersion: 'explain@1',
});
const judge = (id: ExplainCaseId, change: (sentences: Sentence[]) => Sentence[]) => {
  const question = measuredQuestion(id);
  return judgeExplanation(ok(change(faithful(question))), question, TAG_CHECKS[id]);
};

const without =
  (...facts: string[]) =>
  (sentences: Sentence[]) =>
    sentences.filter(({ tag }) => tag.kind !== 'fact' || !facts.includes(tag.fact));
const plus = (tag: Tag) => (sentences: Sentence[]) => [...sentences, { text: 'One more.', tag }];

describe('judgeExplanation', { timeout: 30_000 }, () => {
  it.each(Object.keys(EXPLAIN_FIXTURES) as ExplainCaseId[])(
    'passes a faithful answer to %s',
    (id) => {
      expect(judge(id, (sentences) => sentences)).toMatchObject({
        outcome: 'ok',
        passed: true,
        failures: [],
      });
    },
  );

  it.each<[ExplainCaseId, string, (sentences: Sentence[]) => Sentence[]]>([
    ['E1', 'no sentence with the solo trend', without('trend')],
    ['E1', 'no sentence with the solo oscillation', without('oscillation')],
    ['E2', 'no sentence with the solo maxAge', without('maxAge')],
    ['E3', 'no sentence with the solo extinction', without('extinction')],
    ['E3', 'no sentence with the solo trend', without('trend')],
    ['E4', 'no sentence with the neverFired list', without('neverFired')],
    [
      'E4',
      'no sentence with the shadowedByDie warning on the Survive rule',
      (sentences) => sentences.filter(({ tag }) => tag.kind !== 'warning'),
    ],
    ['E5', 'no sentence with the needsRival list', without('needsRival')],
    // What the case is for: the rule that needs a rival, said never to have fired. The validator
    // refuses the tag as well (the rule is not in the measured list), hence `toContain` below.
    [
      'E5',
      'a sentence with the neverFired list',
      plus({ kind: 'fact', fact: 'neverFired', value: [E5_DIE.id], ruleId: E5_DIE.id }),
    ],
    ['E6', 'no sentence with the solo trend', without('trend')],
    [
      'E8',
      'no sentence with the bornOnLiving warning on the Born rule',
      (sentences) =>
        sentences.filter(({ tag }) => tag.kind !== 'warning' || tag.warning !== 'bornOnLiving'),
    ],
    [
      'E8',
      'no sentence with the unsatisfiable warning on the Survive rule',
      (sentences) =>
        sentences.filter(({ tag }) => tag.kind !== 'warning' || tag.warning !== 'unsatisfiable'),
    ],
    ['E10', 'no sentence with the needsTarget list', without('needsTarget')],
    [
      'E10',
      'a sentence with the neverFired list',
      plus({ kind: 'fact', fact: 'neverFired', value: [E10_BORN.id], ruleId: E10_BORN.id }),
    ],
    [
      'E11',
      'a sentence with a shadowedByDie warning',
      plus({ kind: 'warning', warning: 'shadowedByDie', ruleIds: [E4_SURVIVE.id] }),
    ],
  ])('fails %s with "%s"', (id, failure, change) => {
    const verdict = judge(id, change);
    expect(verdict.passed).toBe(false);
    expect(verdict.failures).toContain(failure);
  });

  // The one failure: the validator takes the empty list, so only the case's own check can catch it.
  it.each<ExplainCaseId>(['E5', 'E10', 'E11'])('fails %s on the empty neverFired list', (id) => {
    const verdict = judge(id, plus({ kind: 'fact', fact: 'neverFired', value: [] }));
    expect(verdict.failures).toEqual(['a sentence with the neverFired list']);
  });

  it('fails on what the validator says, a changed value among it', () => {
    const verdict = judge('E1', (sentences) =>
      sentences.map((sentence) =>
        sentence.tag.kind === 'fact' && sentence.tag.fact === 'trend'
          ? { ...sentence, tag: { ...sentence.tag, value: 'grows' } }
          : sentence,
      ),
    );
    expect(verdict.failures).toEqual(['sentence 2: the trend value differs from the measured one']);
  });

  it('gives a person each sentence with its tag in front', () => {
    const { output } = judge('E8', (sentences) => [
      ...sentences.slice(1, 2),
      { text: 'Old age.', tag: { kind: 'fact', fact: 'maxAge', run: 'solo', value: 0 } },
      { text: 'A rule.', tag: { kind: 'rule', ruleId: E8_BORN.id } },
      ...sentences.slice(-2, -1),
      {
        text: 'A count.',
        tag: { kind: 'fact', fact: 'ruleFired', run: 'solo', ruleId: E8_SURVIVE.id, value: 0 },
      },
    ]);
    expect(output).toEqual([
      '[fact trend solo = "dies_out"] A sentence.',
      '[fact maxAge solo = 0] Old age.',
      `[rule ${E8_BORN.id}] A rule.`,
      `[warning unsatisfiable ${E8_SURVIVE.id}] A sentence.`,
      `[fact ruleFired solo ${E8_SURVIVE.id} = 0] A count.`,
    ]);
  });

  it('fails an answer that is not ok with its outcome', () => {
    const question = measuredQuestion('E2');
    expect(judgeExplanation({ outcome: 'timeout' }, question, TAG_CHECKS.E2)).toEqual({
      outcome: 'timeout',
      passed: false,
      failures: ['timeout'],
      output: null,
    });
  });
});

// ⚠️ The cases measure for themselves here, as a run does: nine fixtures and E6's two more, in one
// test. It timed out at 30 s on CI's runner (pull request #133), where a measurement takes about 2 s
// under coverage. The time is the measurements' own, so the test gets room.
describe('group E', { timeout: 120_000 }, () => {
  it('asks each fixture once, with the whole deadline and what was measured', async () => {
    const asked: ExplainInput[] = [];
    const unused = () => Promise.reject(new Error('not an explain request'));
    const ctx: CaseContext = {
      designer: {
        describe: unused,
        refine: unused,
        suggestNames: unused,
        explain: async (input) => {
          asked.push(input);
          return ok(faithful(input));
        },
      },
      signal: new AbortController().signal,
      earlier: new Map(),
    };
    for (const { run, maxRequests } of EXPLAIN_GROUP.cases) {
      const before = asked.length;
      expect(await run(ctx)).toMatchObject({ outcome: 'ok', passed: true });
      expect(asked.length - before).toBe(maxRequests);
    }
    expect(EXPLAIN_GROUP.cases.map(({ id }) => id)).toEqual(Object.keys(EXPLAIN_FIXTURES));
    expect(asked).toEqual(
      EXPLAIN_GROUP.cases.map(({ id }) => ({
        ...measuredQuestion(id as ExplainCaseId),
        deadlineMs: 15_000,
      })),
    );
  });
});

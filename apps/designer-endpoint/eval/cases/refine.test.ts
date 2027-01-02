import type { DescribeResult, RefineInput } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { asProviderWrites } from '../../test/providerShape';
import { createScriptedFetch, describeAnswer, type Step } from '../../test/scriptedFetch';
import { RELEASED } from '../../src/prompts/released';
import { HAND_DOMINANCE, HAND_SUMMARY, INVADER_DRAFT, REFINE_CASES } from '../fixtures/refine';
import type { RefineCaseId } from '../fixtures/refine';
import { runGroups, verdictOf } from '../runner';
import { populations, REFINE_CHECKS, REFINE_GROUP, runnable } from './refine';

type DraftRule = RefineInput['draft']['rules'][number];
type Rule = DescribeResult['rules'][number];
type Condition = Rule['conditions'][number];

const EMPTY: Condition = { property: 'cellState', operator: 'eq', pattern: 'empty' };
const neighbors = (
  operator: 'eq' | 'gte' | 'range',
  pattern: number | [number, number],
): Condition => ({ property: 'neighborCount', operator, pattern });

const written = ({ id, conditions, action, summary }: DraftRule): Rule => ({
  keepId: id,
  conditions,
  action,
  summary,
});

/** The answer that changes nothing: every rule kept, and the summary a hand-built rule lacked. */
const unchanged = (id: RefineCaseId): DescribeResult => {
  const { draft } = REFINE_CASES[id];
  return {
    kind: 'organism',
    name: draft.name,
    dominance: draft.dominance,
    agingEnabled: draft.agingEnabled,
    rules: draft.rules.map((rule) => ({
      ...written(rule),
      summary: rule.summary === '' ? 'Born on a cell of the classic.' : rule.summary,
    })),
    claims: [],
  };
};

/** The answer with the Born rule on empty cells given another neighbour condition. */
const births = (id: RefineCaseId, condition: Condition): DescribeResult => {
  const base = unchanged(id);
  const [birth, ...others] = base.rules;
  if (birth === undefined) throw new Error('the start has no rule');
  return {
    ...base,
    rules: [{ ...birth, conditions: [EMPTY, condition], summary: 'Born.' }, ...others],
  };
};
const slower = (id: RefineCaseId) => births(id, neighbors('eq', 3));

const organismOf = (result: DescribeResult) =>
  runnable({
    ...INVADER_DRAFT,
    dominance: result.dominance,
    rules: result.rules.map((rule, index) => ({ ...rule, id: `rule-${index + 1}` })),
  });

const faults = (id: RefineCaseId, result: DescribeResult) =>
  REFINE_CHECKS[id](REFINE_CASES[id].draft, { result, organism: organismOf(result) });

const withRules = (result: DescribeResult, edit: (rules: Rule[]) => Rule[]): DescribeResult => ({
  ...result,
  rules: edit(result.rules),
});
const rule = (result: DescribeResult, at: number): Rule => {
  const found = result.rules[at];
  if (found === undefined) throw new Error(`no rule ${at}`);
  return found;
};

describe('what a slower organism measures', { timeout: 30_000 }, () => {
  const survive = (age: number): DescribeResult =>
    withRules(unchanged('R1'), ([birth, survival]) => [
      birth!,
      { ...survival!, conditions: [{ property: 'age', operator: 'lt', pattern: age }] },
    ]);

  it('has a start draft that fills the dish', () => {
    expect(populations(runnable(INVADER_DRAFT))).toEqual([1500, 1500, 1500]);
  });

  it.each([
    ['born gte 2', births('R1', neighbors('gte', 2)), [1500, 1500, 1500], false],
    ['born gte 3', births('R1', neighbors('gte', 3)), [1500, 1500, 1500], false],
    ['born gte 4', births('R1', neighbors('gte', 4)), [1491, 1479, 1488], true],
    ['born eq 3', births('R1', neighbors('eq', 3)), [980, 987, 995], true],
    ['born 2–3', births('R1', neighbors('range', [2, 3])), [1111, 1087, 1088], true],
    ['born eq 2', births('R1', neighbors('eq', 2)), [850, 841, 878], true],
    ['born eq 1', births('R1', neighbors('eq', 1)), [684, 704, 709], true],
    ['a shorter life', survive(10), [1500, 1500, 1500], false],
  ])('%s', (_label, result, expected, passes) => {
    expect(populations(organismOf(result))).toEqual(expected);
    expect(faults('R1', result).length === 0).toBe(passes);
  });
});

describe('the checks', { timeout: 30_000 }, () => {
  it.each(['R1', 'R3', 'R4'] as const)('%s passes on a slower organism', (id) => {
    expect(faults(id, slower(id))).toEqual([]);
  });

  it('R1 refuses a new name, and an organism that still fills the dish', () => {
    expect(faults('R1', { ...slower('R1'), name: 'Slow Poke' })).toEqual([
      expect.stringContaining('the name is "Slow Poke"'),
    ]);
    expect(faults('R1', births('R1', neighbors('gte', 2)))).toHaveLength(3);
  });

  const funny = { ...unchanged('R2'), name: 'Sir Hides-a-Lot' };

  it('R2 passes on a new name and the same rules, in any order of conditions', () => {
    expect(faults('R2', funny)).toEqual([]);
    const swapped = withRules(funny, ([birth, survival]) => [
      { ...birth!, conditions: [...birth!.conditions].reverse() },
      survival!,
    ]);
    expect(faults('R2', swapped)).toEqual([]);
  });

  it.each([
    [
      'a reworded summary',
      withRules(funny, ([a, b]) => [a!, { ...b!, summary: 'Lives on.' }]),
      'rule 2 is not as it was',
    ],
    ['a reordered rule', withRules(funny, ([a, b]) => [b!, a!]), 'rule 1 is not as it was'],
    ['a dropped rule', withRules(funny, ([a]) => [a!]), '1 rules, not the 2'],
    ['the same name in another case', { ...funny, name: ' SHY HERMIT ' }, 'did not change'],
  ])('R2 refuses %s', (_label, result, fault) => {
    expect(faults('R2', result)).toContainEqual(expect.stringContaining(fault));
  });

  it('R3 refuses a lost dominance and a reworded summary', () => {
    expect(faults('R3', { ...slower('R3'), dominance: 50 })).toEqual([
      `dominance is 50, not ${HAND_DOMINANCE}`,
    ]);
    const reworded = withRules(slower('R3'), ([birth, survival]) => [
      birth!,
      { ...survival!, summary: HAND_SUMMARY.toUpperCase() },
    ]);
    expect(faults('R3', reworded)).toEqual([expect.stringContaining('hand-written summary')]);
  });

  it.each([
    ['dropped', (rules: Rule[]) => rules.slice(0, 2)],
    [
      'given another target',
      (rules: Rule[]) => [
        ...rules.slice(0, 2),
        {
          ...rules[2]!,
          conditions: [{ property: 'organismType', operator: 'eq', pattern: 'x' } as const],
        },
      ],
    ],
    [
      'given a second condition',
      (rules: Rule[]) => [
        ...rules.slice(0, 2),
        { ...rules[2]!, conditions: [...rules[2]!.conditions, EMPTY] },
      ],
    ],
  ])('R4 refuses the hand-added rule %s', (_label, edit) => {
    const result = withRules(slower('R4'), edit);
    expect(rule(slower('R4'), 2).keepId).toBe('r4-born-conway');
    expect(faults('R4', result)).toContainEqual(expect.stringContaining('hand-added rule'));
  });
});

describe('group R through the runner', { timeout: 30_000 }, () => {
  const run = async (id: RefineCaseId, steps: Step[]) => {
    const provider = createScriptedFetch(steps);
    const evalCase = REFINE_GROUP.cases.find((each) => each.id === id)!;
    const result = await runGroups(
      { apiKey: 'test-key', now: () => performance.now(), fetch: provider.fetch },
      [{ group: { ...REFINE_GROUP, cases: [evalCase] }, version: RELEASED['refine@1'] }],
    );
    return { run: result, provider, result: result.groups[0]!.cases[0]!.result };
  };
  const answer = (result: DescribeResult) => describeAnswer(asProviderWrites(result));

  it('passes an ok answer, with its request measured', async () => {
    const { result, provider } = await run('R1', [answer(slower('R1'))]);
    expect(result).toMatchObject({ outcome: 'ok', passed: true, failures: [] });
    expect(result.requests).toMatchObject([{ outcome: 'ok', modelCalls: 1 }]);
    expect(provider.requests).toHaveLength(1);
    expect(result.output).toContainEqual(expect.stringContaining('(keeps b5-survive)'));
  });

  it('takes one request and two calls after a schema repair', async () => {
    const { result } = await run('R2', [
      answer({ ...unchanged('R2'), rules: [] }),
      answer({ ...unchanged('R2'), name: 'Sir Hides-a-Lot' }),
    ]);
    expect(result).toMatchObject({ outcome: 'ok', passed: true });
    expect(result.requests).toMatchObject([{ modelCalls: 2 }]);
  });

  it('fails a decline by its outcome', async () => {
    const { result, run: whole } = await run('R4', [
      describeAnswer({ kind: 'decline', reason: 'off_topic' }),
    ]);
    expect(result).toMatchObject({ outcome: 'off_topic', passed: false, output: null });
    expect(verdictOf(whole)).toBe('FAIL');
  });

  it('asks all four cases for a threshold of all four', () => {
    expect(REFINE_GROUP.cases.map(({ id }) => id)).toEqual(['R1', 'R2', 'R3', 'R4']);
    expect(REFINE_GROUP.threshold).toEqual({ passes: 4, of: 4 });
  });
});

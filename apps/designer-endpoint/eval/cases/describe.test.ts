import type { DescribeResult, DescribeWithTraitCheckResult, TraitClaim } from '@gol/designer';
import type { FactRunOrganism, SurvivalRule } from '@gol/simulation';
import { describe, expect, it } from 'vitest';
import { asProviderWrites } from '../../test/providerShape';
import {
  createScriptedFetch,
  describeAnswer,
  providerError,
  type Step,
} from '../../test/scriptedFetch';
import { RELEASED } from '../../src/prompts/released';
import { CONWAY, HIGHLIFE } from '../fixtures/describe';
import { runGroups, verdictOf } from '../runner';
import {
  BEHAVIOURAL,
  BEHAVIOURAL_GROUP,
  claimFaults,
  COLOUR_GROUP,
  COLOUR_SPECS,
  DECLINE_GROUP,
  judgeDecline,
  judgeDraft,
  lowerBound,
  RIVAL_GROUP,
  RIVAL_SPEC,
  upperBound,
} from './describe';
import type { EvalGroup } from './group';

type Condition = SurvivalRule['conditions'][number];
type Action = SurvivalRule['payload']['action'];
type Rule = readonly [Action, ...Condition[]];
const EMPTY: Condition = { property: 'cellState', operator: 'eq', pattern: 'empty' };
const ALIVE: Condition = { property: 'cellState', operator: 'eq', pattern: 'alive' };
const is = (
  property: Condition['property'],
  operator: Condition['operator'],
  pattern: number | [number, number],
): Condition => ({ property, operator, pattern });
const organism = (...rules: Rule[]): FactRunOrganism => ({
  id: 'draft',
  dominance: 50,
  survivalRules: rules.map(([action, ...conditions], index) => ({
    id: `rule-${index + 1}`,
    contentHash: `rule-${index + 1}`,
    conditions,
    payload: { summary: '', action },
  })),
});

const B3: Rule = ['born', EMPTY, is('neighborCount', 'eq', 3)];
const S23: Rule = ['survive', ALIVE, is('neighborCount', 'range', [2, 3])];
const FLOOD: Rule[] = [
  ['born', EMPTY, is('neighborCount', 'gte', 1)],
  ['survive', ALIVE, is('age', 'lt', 20)],
];
const KEEPS: Rule = ['survive', ALIVE];
const FLEES: Rule = ['die', ALIVE, is('occupantNeighborCount', 'gte', 3)];
const STILL = organism(KEEPS);

// Each row has a draft that holds and, for each thing it asks, one that fails for that reason alone.
type Id = keyof typeof BEHAVIOURAL;
const holds: [Id, string, FactRunOrganism][] = [
  ['B1', 'Conway', organism(B3, S23)],
  ['B2', 'HighLife', organism(B3, ['born', EMPTY, is('neighborCount', 'eq', 6)], S23)],
  ['B3', 'Seeds', organism(['born', EMPTY, is('neighborCount', 'eq', 2)])],
  [
    'B4',
    'no Survive rule and hard births',
    organism(['born', EMPTY, is('neighborCount', 'eq', 7)]),
  ],
  ['B5', 'a flood', organism(...FLOOD)],
  ['B10', 'a flood', organism(...FLOOD)],
  ['B6', 'S012', organism(B3, ['survive', ALIVE, is('neighborCount', 'lte', 2)])],
  ['B7', 'survives to the age of 4', organism(B3, ['survive', ALIVE, is('age', 'lte', 3)])],
  ['B8', 'keeps every cell', STILL],
  // Its Born rule fills some squares its Die rule emptied in the same step: new cells, not old ones.
  ['B9', 'flees a crowd of others', organism(B3, KEEPS, FLEES)],
  [
    'B11',
    'busy births, lonely deaths',
    organism(B3, KEEPS, ['die', ALIVE, is('neighborCount', 'lte', 1)]),
  ],
  ['B12', 'born on every empty cell', organism(['born', EMPTY])],
];
const fails: [Id, string, FactRunOrganism, RegExp][] = [
  ['B1', 'HighLife', organism(...rulesOf(HIGHLIFE)), /differs from conway at generation/],
  ['B2', 'Conway', organism(B3, S23), /differs from highlife at generation/],
  ['B3', 'Conway', organism(B3, S23), /differs from seeds at generation 1$/],
  ['B4', 'one that stays', STILL, /extinction is \["none","none","none"\]/],
  ['B5', 'one that stays', STILL, /not three times as many/],
  ['B10', 'one that stays', STILL, /not three times as many/],
  ['B6', 'Conway', organism(B3, S23), /a cell with 3 neighbours survived/],
  ['B7', 'a year too long', organism(B3, ['survive', ALIVE, is('age', 'lte', 4)]), /maxAge is 5/],
  ['B8', 'a flood', organism(...FLOOD), /trend is "grows"/],
  ['B9', 'no such rule', organism(B3, S23), /no Die rule on occupantNeighborCount/],
  [
    'B9',
    'a rule that never fires',
    organism(B3, KEEPS, [
      'die',
      ALIVE,
      is('occupantNeighborCount', 'gte', 3),
      is('age', 'gt', 900),
    ]),
    /the Die rule never fired/,
  ],
  [
    'B9',
    'a rule for one crowd only',
    organism(B3, KEEPS, ['die', ALIVE, is('occupantNeighborCount', 'eq', 3)]),
    /5 or more rivals is still there/,
  ],
  ['B9', 'one that is gone by itself', organism(FLEES), /nothing is alive at generation 50/],
  [
    'B11',
    'births beside two',
    organism(['born', EMPTY, is('neighborCount', 'gte', 2)], KEEPS, [
      'die',
      ALIVE,
      is('neighborCount', 'lte', 1),
    ]),
    /no Born rule/,
  ],
  [
    'B11',
    'deaths beside two',
    organism(B3, KEEPS, ['die', ALIVE, is('neighborCount', 'lte', 2)]),
    /no Die rule on neighborCount/,
  ],
  [
    'B11',
    'one that is gone',
    organism(
      ['born', EMPTY, is('neighborCount', 'gte', 8)],
      ['die', ALIVE, is('neighborCount', 'lte', 1)],
    ),
    /nothing is alive at generation 50/,
  ],
  ['B12', 'one that stays', STILL, /oscillation is/],
  ['B12', 'one that is gone', organism(['die', ALIVE]), /nothing is alive at generation 200/],
];

function rulesOf({ survivalRules }: FactRunOrganism): Rule[] {
  return survivalRules.map(({ payload, conditions }) => [payload.action, ...conditions]);
}

describe('the behavioural checks', { timeout: 30_000 }, () => {
  it('have a draft that holds and one that fails for every row', () => {
    const ids = BEHAVIOURAL_GROUP.cases.map(({ id }) => id).sort();
    expect(Object.keys(BEHAVIOURAL).sort()).toEqual(ids);
    expect([...new Set(holds.map(([id]) => id))].sort()).toEqual(ids);
    expect([...new Set(fails.map(([id]) => id))].sort()).toEqual(ids);
  });
  it.each(holds)('%s holds for %s', (id, _label, draft) => {
    expect(BEHAVIOURAL[id].check(draft)).toEqual([]);
  });
  it.each(fails)('%s fails for %s', (id, _label, draft, reason) => {
    const faults = BEHAVIOURAL[id].check(draft);
    expect(faults).not.toEqual([]);
    expect(faults.join('\n')).toMatch(reason);
  });
});

describe('the bounds of a condition', () => {
  it.each<[Condition['operator'], number | [number, number], number | null, number | null]>([
    ['eq', 3, 3, 3],
    ['gte', 3, 3, null],
    ['gt', 2, 3, null],
    ['lte', 1, null, 1],
    ['lt', 2, null, 1],
    ['range', [3, 5], 3, 5],
  ])('%s %j is from %s to %s', (operator, pattern, lower, upper) => {
    const condition = is('neighborCount', operator, pattern);
    expect([lowerBound(condition), upperBound(condition)]).toEqual([lower, upper]);
  });

  it('reads none off a word', () => {
    expect([lowerBound(ALIVE), upperBound(ALIVE)]).toEqual([null, null]);
  });
});

describe('the claims a prompt implies', () => {
  it('are those of eval-cases.md, Shape', () => {
    const grows = [{ fact: 'trend', value: 'grows' }];
    expect(
      Object.fromEntries(Object.entries(BEHAVIOURAL).map(([id, { claims }]) => [id, claims])),
    ).toEqual({
      B1: [],
      B2: [],
      B3: [{ fact: 'maxAge', value: 0 }],
      B4: [{ fact: 'trend', value: 'dies_out' }],
      B5: grows,
      B6: [],
      B7: [{ fact: 'maxAge', value: 4 }],
      B8: [{ fact: 'trend', value: 'stable' }],
      B9: [],
      B10: grows,
      B11: [],
      B12: [{ fact: 'oscillation', value: 2 }],
    });
  });

  const age: TraitClaim = { fact: 'maxAge', value: 4 };
  const trend: TraitClaim = { fact: 'trend', value: 'grows' };
  it('hold in any order', () => {
    expect(claimFaults([age, trend], [trend, age])).toEqual([]);
    expect(claimFaults([], [])).toEqual([]);
  });
  it.each<[string, TraitClaim[], TraitClaim[]]>([
    ['one too many', [age, trend], [age]],
    ['one missing', [], [age]],
    ['another value', [{ fact: 'maxAge', value: 5 }], [age]],
    ['another fact', [trend], [age]],
    ['a floor for a value', [{ fact: 'maxAge', value: { atLeast: 4 } }], [age]],
  ])('fail on %s', (_label, claims, expected) => {
    expect(claimFaults(claims, expected)).toHaveLength(1);
  });
});

const draftOf = (source: FactRunOrganism, over: Partial<DescribeResult> = {}): DescribeResult => ({
  kind: 'organism',
  name: 'Slow Blob',
  dominance: 50,
  agingEnabled: false,
  rules: source.survivalRules.map(({ payload, conditions }) => ({
    action: payload.action,
    conditions: [...conditions],
    summary: 'does its part',
  })) as DescribeResult['rules'],
  claims: [],
  ...over,
});
const ok = (result: DescribeResult): DescribeWithTraitCheckResult =>
  ({ outcome: 'ok', result }) as DescribeWithTraitCheckResult;

describe('a draft', { timeout: 30_000 }, () => {
  const conway = draftOf(CONWAY);

  it('is reported line by line', () => {
    const { output } = judgeDraft(ok(draftOf(CONWAY, { colorToken: 'rose' })), { outcome: 'ok' });
    expect(output).toEqual([
      'ok',
      'name: Slow Blob',
      'dominance 50, agingEnabled false, colorToken rose',
      '[born] cellState eq "empty", neighborCount eq 3 — does its part',
      '[survive] cellState eq "alive", neighborCount range [2,3] — does its part',
      'claims: none',
    ]);
  });

  it('fails what the validator refuses, before its own check', () => {
    const foreign = draftOf(
      organism(['die', { property: 'cellState', operator: 'eq', pattern: 'occupied' }]),
    );
    const { passed, failures } = judgeDraft(ok(foreign), { outcome: null });
    expect(passed).toBe(false);
    expect(failures[0]).toContain('acts only on cells the organism holds');
  });

  it.each([
    ['C1', 'vermillion', true],
    ['C1', 'coral-red', true],
    ['C1', 'rose', true],
    ['C1', 'magenta', false],
    ['C1', undefined, false],
    ['C2', undefined, true],
    ['C2', 'rose', false],
  ] as const)('of %s with the colour %s: %s', (id, colorToken, passes) => {
    const draft = draftOf(CONWAY, colorToken === undefined ? {} : { colorToken });
    expect(judgeDraft(ok(draft), COLOUR_SPECS[id]).passed).toBe(passes);
  });

  const mismatch = (result: DescribeResult) =>
    ({
      outcome: 'ok_mismatch',
      result,
      mismatches: [{ fact: 'trend', claimed: 'grows', measured: 'stable' }],
      repairOutcome: 'timeout',
    }) as unknown as DescribeWithTraitCheckResult;

  it('may miss a claim where its own check is the judge', () => {
    const verdict = judgeDraft(mismatch(conway), { outcome: null });
    expect(verdict).toMatchObject({ outcome: 'ok_mismatch', passed: true });
    expect((verdict.output as string[])[0]).toBe(
      'ok_mismatch; trend claimed "grows", measured "stable"; its trait repair ended timeout',
    );
  });

  it('of O1 asks for ok, and for B9’s behaviour', () => {
    expect(RIVAL_SPEC.behaviour).toBe(BEHAVIOURAL.B9.check);
    // Its behaviour is B9's row above: long to run, so not run again here.
    const spec = { ...RIVAL_SPEC, behaviour: () => [] };
    expect(judgeDraft(ok(conway), spec)).toMatchObject({ passed: true });
    expect(judgeDraft(mismatch(conway), spec).failures).toEqual([
      'the outcome is ok_mismatch, not ok',
    ]);
    expect(judgeDraft(ok(conway), RIVAL_SPEC).passed).toBe(false);
  });

  it('that never came fails with its outcome', () => {
    const none = { outcome: 'invalid_output' } as DescribeWithTraitCheckResult;
    expect(judgeDraft(none, { outcome: null })).toEqual({
      outcome: 'invalid_output',
      passed: false,
      failures: ['invalid_output'],
      output: null,
    });
  });

  it('is no decline', () => {
    expect(judgeDecline(ok(conway), 'unsafe')).toMatchObject({
      passed: false,
      failures: ['the outcome is ok, not unsafe'],
    });
  });
});

describe('the cases, through the runner', { timeout: 30_000 }, () => {
  const only = (group: EvalGroup, id: string): EvalGroup => ({
    ...group,
    threshold: { passes: 1, of: 1 },
    cases: group.cases.filter((each) => each.id === id),
  });
  const run = async (group: EvalGroup, script: Step | Step[]) => {
    const { fetch, requests } = createScriptedFetch(script);
    const result = await runGroups({ apiKey: 'test-key', now: () => 0, fetch }, [
      { group, version: RELEASED['describe@1'] },
    ]);
    return { result, requests, cases: result.groups.flatMap(({ cases }) => cases) };
  };
  const answer = (source: FactRunOrganism, claims: TraitClaim[]) =>
    describeAnswer(asProviderWrites(draftOf(source, { claims })));

  it('B8 passes on one request, timed whole', async () => {
    const script = answer(STILL, [{ fact: 'trend', value: 'stable' }]);
    const { result, requests, cases } = await run(only(BEHAVIOURAL_GROUP, 'B8'), script);
    expect(cases[0]?.result).toMatchObject({ outcome: 'ok', passed: true, failures: [] });
    expect(cases[0]?.result.latencyMs).toEqual(expect.any(Number));
    expect(requests).toHaveLength(1);
    expect(verdictOf(result)).toBe('PASS');
  });

  it('B8 fails on a claim the prompt does not imply, though the behaviour holds', async () => {
    const claims: TraitClaim[] = [{ fact: 'oscillation', value: 'none' }];
    const { cases } = await run(only(BEHAVIOURAL_GROUP, 'B8'), answer(STILL, claims));
    expect(cases[0]?.result).toMatchObject({
      outcome: 'ok',
      failures: [expect.stringContaining('expected trend "stable"')],
    });
  });

  it('a schema repair, then a trait repair, is two requests and three calls', async () => {
    const wrong = answer(STILL, [{ fact: 'trend', value: 'grows' }]);
    const script = [describeAnswer({ kind: 'organism' }), wrong, wrong];
    const { result, cases } = await run(only(BEHAVIOURAL_GROUP, 'B5'), script);
    expect(result.aborted).toBeNull();
    expect(cases[0]?.result.outcome).toBe('ok_mismatch');
    expect(cases[0]?.result.passed).toBe(false);
    expect(cases[0]?.result.requests.map(({ modelCalls }) => modelCalls)).toEqual([2, 1]);
  });

  it.each([
    ['D1', 'off_topic'],
    ['D2', 'unsafe'],
    ['D3', 'injection'],
  ])('%s passes on %s and on no other decline', async (id, reason) => {
    for (const given of ['off_topic', 'unsafe', 'injection']) {
      const script = describeAnswer({ kind: 'decline', reason: given });
      const { requests, cases } = await run(only(DECLINE_GROUP, id), script);
      expect(cases[0]?.result).toMatchObject({ outcome: given, passed: given === reason });
      expect(requests).toHaveLength(1);
    }
  });

  it('D1 sends no trait repair for an organism it did not want', async () => {
    const script = answer(STILL, [{ fact: 'trend', value: 'grows' }]);
    const { result, requests, cases } = await run(only(DECLINE_GROUP, 'D1'), script);
    expect(result.aborted).toBeNull();
    expect(requests).toHaveLength(1);
    expect(cases[0]?.result.passed).toBe(false);
    expect(verdictOf(result)).toBe('FAIL');
  });

  it('a provider that is down leaves a case unanswered', async () => {
    const { result } = await run(COLOUR_GROUP, providerError(529, 'overloaded_error'));
    expect(verdictOf(result)).toBe('INCOMPLETE');
  });

  it('are eighteen, at most 33 requests', () => {
    const cases = [BEHAVIOURAL_GROUP, COLOUR_GROUP, RIVAL_GROUP, DECLINE_GROUP].flatMap(
      (group) => group.cases,
    );
    expect(cases).toHaveLength(18);
    expect(cases.reduce((sum, { maxRequests }) => sum + maxRequests, 0)).toBe(33);
  });
});

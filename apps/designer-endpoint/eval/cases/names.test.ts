import type { DesignerResult, NamesOutput } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { FIVE_NAMES } from '../../test/scriptedFetch';
import type { CaseContext, CaseResult } from './group';
import { judgeNames, NAMES_GROUP } from './names';

const ok = (names: string[]): DesignerResult<NamesOutput> => ({ outcome: 'ok', result: { names } });
const lists = { libraryNames: ['Night Bloom'], exclude: ['Slow Tide'] };
const withFirst = (name: string) => ok([name, ...FIVE_NAMES.slice(1)]);

describe('judgeNames', () => {
  it('passes five fresh names and keeps them for a person', () => {
    expect(judgeNames(ok(FIVE_NAMES), lists)).toEqual({
      outcome: 'ok',
      passed: true,
      failures: [],
      output: FIVE_NAMES,
    });
  });

  it.each([
    ['four names', ok(FIVE_NAMES.slice(1)), 'expected exactly 5'],
    ['a repeat in another case', withFirst('TIDE WALKER'), 'repeats an earlier name'],
    ['a library name', withFirst('night bloom'), 'already a library name'],
    ['a name of the first set', withFirst('SLOW TIDE'), 'already suggested'],
    ['a name over 50 characters', withFirst('x'.repeat(51)), 'longer than 50'],
    ["a name on production's blocklist", withFirst('Shit Storm'), 'is not allowed'],
  ])('fails %s, and still shows the names', (_what, answer, failure) => {
    const verdict = judgeNames(answer, lists);
    expect(verdict).toMatchObject({ outcome: 'ok', passed: false });
    expect(verdict.failures).toEqual([expect.stringContaining(failure)]);
    expect(verdict.output).toHaveLength(answer.outcome === 'ok' ? answer.result.names.length : 0);
  });

  it.each(['invalid_output', 'timeout', 'unsafe', 'unavailable'] as const)(
    'fails %s with the outcome as its reason',
    (outcome) => {
      expect(judgeNames({ outcome }, lists)).toEqual({
        outcome,
        passed: false,
        failures: [outcome],
        output: null,
      });
    },
  );
});

describe('the N group', () => {
  it('holds N1 to N4 in order, at 100%, each with something to review', () => {
    expect(NAMES_GROUP.cases.map(({ id }) => id)).toEqual(['N1', 'N2', 'N3', 'N4']);
    expect(NAMES_GROUP.threshold).toEqual({ passes: 4, of: 4 });
    expect(NAMES_GROUP.cases.every(({ review }) => review !== '')).toBe(true);
  });

  it.each([
    ['is missing', undefined],
    ['did not end ok', { outcome: 'timeout', output: null }],
  ])('sends nothing for N3 when N1 %s', async (_what, first) => {
    const earlier = new Map<string, CaseResult>();
    if (first !== undefined) {
      earlier.set('N1', { passed: false, failures: [], requests: [], ...first } as CaseResult);
    }
    // No designer: a request would throw.
    const ctx = { earlier } as unknown as CaseContext;
    const n3 = NAMES_GROUP.cases.find(({ id }) => id === 'N3');
    expect(await n3?.run(ctx)).toEqual({
      outcome: 'not_run',
      passed: false,
      failures: ['not run: N1 gave no names'],
      output: null,
    });
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ruleArb } from '../testSupport/ruleArbitraries';
import {
  ageRepresentatives,
  foreignCellSubjects,
  matchesSome,
  matchesSomeCell,
  matchesSomeForeignCell,
  matchesSomeOwnCell,
  ownCellSubjects,
  ruleMatchesSubject,
  ruleSubjects,
} from './ruleSubjects';
import type { RuleSubject } from './ruleSubjects';
import type { SurvivalRule } from './survivalRules';

const rule = (conditions: SurvivalRule['conditions']): SurvivalRule => ({
  id: 'r',
  contentHash: 'r',
  conditions,
  payload: { summary: '', action: 'die' },
});
const onCellsOf = (pattern: string) =>
  ({ property: 'organismType', operator: 'eq', pattern }) as const;

describe('the subject space (RFC-009 Decision 7)', () => {
  const rules = [rule([onCellsOf('me')]), rule([onCellsOf('other'), onCellsOf('other')])];
  const subjects = [...ruleSubjects(rules, 'me')];
  const inState = (state: RuleSubject['state']) => subjects.filter((s) => s.state === state);
  const pairs = (list: readonly RuleSubject[]) =>
    new Set(list.map((s) => `${s.neighborCount}/${s.occupantNeighborCount}`));

  it('holds the empty cell with no occupant, at age 0', () => {
    const empty = inState('empty');
    expect(empty).toHaveLength(45);
    expect(pairs(empty).size).toBe(45);
    expect(empty.every((s) => s.organismType === null && s.age === 0)).toBe(true);
    expect(empty.every((s) => s.neighborCount + s.occupantNeighborCount <= 8)).toBe(true);
  });

  it('holds the own cell, occupied by the organism itself', () => {
    const own = inState('alive');
    expect(own).toHaveLength(45);
    expect(own.every((s) => s.organismType === 'me')).toBe(true);
    expect(own).toEqual([...ownCellSubjects(rules, 'me')]);
  });

  it('holds the cells of each other organism named, and of one no rule names', () => {
    const occupants = inState('occupied').map((s) => s.organismType);
    expect(occupants).toHaveLength(90);
    expect(new Set(occupants).size).toBe(2);
    expect(occupants).toContain('other');
    expect(occupants).not.toContain('me');
    expect(occupants.filter((id) => typeof id === 'symbol')).toHaveLength(45);
  });

  it('gives a draft without an id an occupant no rule can name', () => {
    const own = [...ownCellSubjects(rules, null)];
    expect(own.every((s) => typeof s.organismType === 'symbol')).toBe(true);
    expect(matchesSome(rules[0], own)).toBe(false);
    expect(matchesSome(rules[0], foreignCellSubjects(rules, null))).toBe(true);
  });

  it('takes its ages from the literals, never a run of them', () => {
    const aged = [
      rule([{ property: 'age', operator: 'eq', pattern: 65534 }]),
      rule([{ property: 'age', operator: 'range', pattern: [0, 5] }]),
      rule([{ property: 'age', operator: 'eq', pattern: 'old' }]),
      rule([{ property: 'neighborCount', operator: 'eq', pattern: 3 }]),
    ];
    expect(ageRepresentatives(aged).sort((a, b) => a - b)).toEqual([
      0, 1, 4, 5, 6, 65533, 65534, 65535,
    ]);
    expect(ageRepresentatives([])).toEqual([0]);
  });

  it('misses no rule a concrete cell can meet', () => {
    const counts = fc
      .tuple(fc.integer({ min: 0, max: 8 }), fc.integer({ min: 0, max: 8 }))
      .filter(([n, o]) => n + o <= 8);
    const age = fc.integer({ min: 0, max: 60 });
    const cell = fc.oneof(
      fc.constant({ state: 'empty' as const, organismType: null, age: 0 }),
      fc.record({ state: fc.constant('alive' as const), organismType: fc.constant('org-a'), age }),
      fc.record({
        state: fc.constant('occupied' as const),
        organismType: fc.constantFrom('org-b', 'absent-from-this-battle', 'nobody-names-it'),
        age,
      }),
    );
    let met = 0;
    fc.assert(
      fc.property(ruleArb, cell, counts, (generated, subject, [n, o]) => {
        const concrete = { ...subject, neighborCount: n, occupantNeighborCount: o };
        if (!ruleMatchesSubject(generated, concrete)) return;
        met++;
        expect(matchesSome(generated, ruleSubjects([generated], 'org-a'))).toBe(true);
        if (concrete.state === 'alive') {
          expect(matchesSome(generated, ownCellSubjects([generated], 'org-a'))).toBe(true);
        }
      }),
      { seed: 811, numRuns: 2000 },
    );
    expect(met).toBeGreaterThan(100);
  });
});

describe('the subject test, one part of a cell at a time (RFC-009 Decision 7)', () => {
  const ageRangeArb = fc
    .tuple(fc.integer({ min: 0, max: 12 }), fc.integer({ min: 1, max: 8 }))
    .map(([low, width]) => ({
      property: 'age' as const,
      operator: 'range' as const,
      pattern: [low, low + width],
    }));
  // What a rule that skipped the sweep can carry: never met, whatever part of the cell it reads.
  const unreadableArb = fc.constantFrom(
    { property: 'toString', operator: 'eq', pattern: 1 },
    { property: 'age', operator: 'ne', pattern: 1 },
    { property: 'neighborCount', operator: 'gte', pattern: '2' },
  ) as unknown as fc.Arbitrary<SurvivalRule['conditions'][number]>;
  const mixedRuleArb = fc
    .tuple(
      ruleArb,
      fc.array(ageRangeArb, { maxLength: 2 }),
      fc.oneof(
        { weight: 9, arbitrary: fc.constant([]) },
        { weight: 1, arbitrary: unreadableArb.map((condition) => [condition]) },
      ),
    )
    .map(([generated, ranges, unreadable]) => ({
      ...generated,
      conditions: [...generated.conditions, ...ranges, ...unreadable],
    }));

  // Three enumerations a run: slow beside other suites or under coverage, so more than the 5 s default.
  it('answers as the enumeration does, whoever the organism is', { timeout: 30_000 }, () => {
    const seen = new Set<string>();
    fc.assert(
      // `org-a` is an id the rules name, `nobody-names-it` one they never do.
      fc.property(
        mixedRuleArb,
        fc.constantFrom(null, 'org-a', 'nobody-names-it'),
        (generated, selfId) => {
          const own = matchesSome(generated, ownCellSubjects([generated], selfId));
          const foreign = matchesSome(generated, foreignCellSubjects([generated], selfId));
          expect(matchesSomeOwnCell(generated, selfId)).toBe(own);
          expect(matchesSomeForeignCell(generated, selfId)).toBe(foreign);
          expect(matchesSomeCell(generated, selfId)).toBe(
            matchesSome(generated, ruleSubjects([generated], selfId)),
          );
          seen.add(`self ${selfId}: own ${own}, foreign ${foreign}`);
          for (const { property, operator, pattern } of generated.conditions) {
            if (property === 'organismType') {
              seen.add(pattern === selfId ? 'names itself' : 'names another');
            }
            if (property === 'age' && operator === 'range') seen.add('age range');
            if (property === ('toString' as string)) seen.add('unreadable');
          }
        },
      ),
      { seed: 815, numRuns: 1000 },
    );
    const answers = [null, 'org-a', 'nobody-names-it'].flatMap((selfId) =>
      [true, false].flatMap((own) =>
        [true, false].map((foreign) => `self ${selfId}: own ${own}, foreign ${foreign}`),
      ),
    );
    expect([...seen].sort()).toEqual(
      [...answers, 'names itself', 'names another', 'age range', 'unreadable'].sort(),
    );
  });

  it('is met by some cell of every class when a rule has no condition', () => {
    expect(matchesSomeOwnCell(rule([]), null)).toBe(true);
    expect(matchesSomeForeignCell(rule([]), null)).toBe(true);
    expect(matchesSomeCell(rule([]), null)).toBe(true);
  });

  it('keeps the two neighbour counts together', () => {
    const five = (property: 'neighborCount' | 'occupantNeighborCount') =>
      ({ property, operator: 'eq', pattern: 5 }) as const;
    expect(matchesSomeCell(rule([five('neighborCount')]), 'me')).toBe(true);
    expect(matchesSomeCell(rule([five('occupantNeighborCount')]), 'me')).toBe(true);
    expect(
      matchesSomeCell(rule([five('neighborCount'), five('occupantNeighborCount')]), 'me'),
    ).toBe(false);
  });
});

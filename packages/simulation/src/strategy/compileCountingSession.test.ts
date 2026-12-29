import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CellSubject } from '../gol/cellSubject';
import type { SurvivalRule } from '../gol/survivalRules';
import { compileSession } from '../session/compileEvaluators';
import type { OrganismEvaluators } from '../session/compileEvaluators';
import { isRuleCompilationError } from '../session/validateRules';
import { goldenRule } from '../testSupport/goldenBattles';
import { twoOrganismsArb } from '../testSupport/ruleArbitraries';
import { compileCountingSession } from './compileCountingSession';

const subjectArb: fc.Arbitrary<CellSubject> = fc.record({
  state: fc.constantFrom('empty' as const, 'alive' as const, 'occupied' as const),
  organismType: fc.constantFrom(null, 1, 2),
  age: fc.integer({ min: 0, max: 22 }),
  neighborCount: fc.integer({ min: 0, max: 8 }),
  occupantNeighborCount: fc.integer({ min: 0, max: 8 }),
});

const cell = (over: Partial<CellSubject> = {}): CellSubject => ({
  state: 'empty',
  organismType: null,
  age: 0,
  neighborCount: 0,
  occupantNeighborCount: 0,
  ...over,
});

function at(evaluatorsByRef: readonly (OrganismEvaluators | null)[], ref: number) {
  const evaluators = evaluatorsByRef[ref];
  if (!evaluators) throw new Error(`no evaluators at ref ${ref}`);
  return evaluators;
}

const compileOne = (rules: SurvivalRule[]) => {
  const claimedRules: number[] = [];
  const session = compileCountingSession([{ id: 'o', survivalRules: rules }], claimedRules);
  return { claimedRules, applied: session.counters[0].applied, ...at(session.evaluatorsByRef, 1) };
};

const LONELY = [{ property: 'neighborCount', operator: 'lte', pattern: 2 }] as const;
const ANY = [{ property: 'age', operator: 'gte', pattern: 0 }] as const;

describe('compileCountingSession', () => {
  it('answers as compileSession does, for any rules and any cell (AR-41, fast-check)', () => {
    fc.assert(
      fc.property(
        twoOrganismsArb,
        fc.array(subjectArb, { minLength: 1, maxLength: 20 }),
        (roster, cells) => {
          const plain = compileSession(roster);
          const counting = compileCountingSession(roster, []);
          expect(counting.refById).toEqual(plain.refById);
          expect(counting.maxRelevantAge).toBe(plain.maxRelevantAge);
          for (const ref of [1, 2]) {
            const expected = at(plain.evaluatorsByRef, ref);
            const actual = at(counting.evaluatorsByRef, ref);
            for (const subject of cells) {
              expect(actual.resolvesToDeath(subject)).toBe(expected.resolvesToDeath(subject));
              expect(actual.resolveBirthSurvival(subject)).toBe(
                expected.resolveBirthSurvival(subject),
              );
            }
          }
        },
      ),
      { seed: 810, numRuns: 300 },
    );
  });

  it('counts the first matching Die rule only, by its place in the whole list', () => {
    const { applied, resolvesToDeath } = compileOne([
      goldenRule('born', [...ANY], 'born'),
      goldenRule('die-lonely', [...LONELY], 'die'),
      goldenRule('die-any', [...ANY], 'die'),
    ]);
    resolvesToDeath(cell({ neighborCount: 1 }));
    resolvesToDeath(cell({ neighborCount: 5 }));
    resolvesToDeath(cell({ neighborCount: 6 }));
    expect(applied).toEqual([0, 1, 2]);
  });

  it('notes a claim without counting it', () => {
    const { applied, claimedRules, resolveBirthSurvival } = compileOne([
      goldenRule('die', [...LONELY], 'die'),
      goldenRule('born', [...LONELY], 'born'),
    ]);
    expect(resolveBirthSurvival(cell({ neighborCount: 1 }))).toBe('born');
    expect(resolveBirthSurvival(cell({ neighborCount: 4 }))).toBeNull();
    expect(claimedRules).toEqual([1]);
    expect(applied).toEqual([0, 0]);
  });

  it.each(['empty', 'occupied'] as const)('notes no survive on an %s cell', (state) => {
    // Phase 2 drops that answer, so an entry would have no claim to stand for.
    const { claimedRules, resolveBirthSurvival } = compileOne([
      goldenRule('survive', [...ANY], 'survive'),
    ]);
    expect(resolveBirthSurvival(cell({ state }))).toBe('survive');
    expect(claimedRules).toEqual([]);
    resolveBirthSurvival(cell({ state: 'alive' }));
    expect(claimedRules).toEqual([0]);
  });

  it('throws the same compilation error as Play mode', () => {
    const broken = goldenRule(
      'r',
      [{ property: 'age', operator: 'nope', pattern: 1 } as never],
      'die',
    );
    let error: unknown;
    try {
      compileOne([broken]);
    } catch (caught) {
      error = caught;
    }
    expect(isRuleCompilationError(error)).toBe(true);
  });
});

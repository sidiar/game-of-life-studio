import { CONWAYS_CLASSIC, gridFromPattern } from '@gol/test-utils';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { FactRunOrganism } from '../facts/types';
import type { SurvivalRule } from '../gol/survivalRules';
import { createGrid, gridFromDense } from '../grid/grid';
import type { Grid } from '../grid/grid';
import { compileSession } from '../session/compileEvaluators';
import { goldenRule } from '../testSupport/goldenBattles';
import { twoOrganismsArb } from '../testSupport/ruleArbitraries';
import { deathPhase } from './deathPhase';
import { createRng } from './rng';
import { countAppliedClaims, threePhaseAnalysis } from './threePhaseAnalysis';

const { createCountingStep } = threePhaseAnalysis;
const [BORN, SURVIVE] = CONWAYS_CLASSIC.survivalRules.map(({ id }) => id);

/**
 * Nine contested births: each cell of the empty row has three neighbours of either organism, except its
 * two ends, which have two.
 */
const STRIP = gridFromDense(
  gridFromPattern(['XXXXXXXXXXX', '...........', 'YYYYYYYYYYY'], { '.': 0, X: 1, Y: 2 }),
);
const CONTESTED_BIRTHS = 9;
const middleRow = (grid: Grid, ref: number) =>
  grid.occupant.slice(11, 22).filter((cell) => cell === ref).length;
const contested = (dominance: number, twinDominance: number): FactRunOrganism[] => [
  { ...CONWAYS_CLASSIC, dominance },
  { ...CONWAYS_CLASSIC, id: 'twin', dominance: twinDominance },
];
const count = (grid: Grid, ref: number) => grid.occupant.filter((cell) => cell === ref).length;

const stepOnce = (roster: FactRunOrganism[], source: Grid) => {
  const step = createCountingStep(roster, createRng(5));
  const after = step.step(source, createGrid(source.width, source.height));
  return { after, fired: (id: string) => step.ruleFired(id) };
};

const solo = (survivalRules: SurvivalRule[]): FactRunOrganism => ({
  id: 'solo',
  dominance: 50,
  survivalRules,
});
const ALIVE = { property: 'cellState', operator: 'eq', pattern: 'alive' } as const;

describe('what counts as applied', () => {
  it('leaves out every birth that lost its Dominance contest', () => {
    const { after, fired } = stepOnce(contested(10, 50), STRIP);
    expect(middleRow(after, 2)).toBe(CONTESTED_BIRTHS);
    expect(fired(CONWAYS_CLASSIC.id)[BORN]).toBe(0);
    expect(fired('twin')[BORN]).toBe(CONTESTED_BIRTHS);
  });

  it('gives twins of equal rules and Dominance their own counts', () => {
    // An evaluator shared between them, as `compileSession`'s cache would, counts every birth twice.
    const { after, fired } = stepOnce(contested(50, 50), STRIP);
    const [mine, theirs] = [fired(CONWAYS_CLASSIC.id)[BORN], fired('twin')[BORN]];
    expect(mine + theirs).toBe(CONTESTED_BIRTHS);
    expect(mine).toBe(middleRow(after, 1));
    expect(mine).toBeGreaterThan(0);
    expect(theirs).toBeGreaterThan(0);
  });

  it('leaves out a survival that lost its cell to a birth', () => {
    const takesOver = goldenRule(
      'take',
      [{ property: 'cellState', operator: 'eq', pattern: 'occupied' }],
      'born',
    );
    const roster = (dominance: number): FactRunOrganism[] => [
      solo([goldenRule('stay', [ALIVE], 'survive')]),
      { id: 'invader', dominance, survivalRules: [takesOver] },
    ];
    const source = gridFromDense([[1]]);
    expect(stepOnce(roster(90), source).fired('solo')).toEqual({ stay: 0 });
    expect(stepOnce(roster(10), source).fired('solo')).toEqual({ stay: 1 });
  });

  it("counts a birth on the organism's own cell", () => {
    const { fired } = stepOnce(
      [solo([goldenRule('again', [ALIVE], 'born')])],
      gridFromDense([[1]]),
    );
    expect(fired('solo')).toEqual({ again: 1 });
  });

  it('accounts for every cell: one claim per cell held, one Die match per cell cleared', () => {
    const cells = fc.array(fc.integer({ min: 0, max: 2 }), { minLength: 30, maxLength: 30 });
    let deaths = 0;
    fc.assert(
      fc.property(twoOrganismsArb, cells, fc.integer(), (roster, occupant, seed) => {
        const step = createCountingStep(roster, createRng(seed));
        const session = compileSession(roster);
        const tally = () =>
          roster.map(({ id, survivalRules }) => {
            const fired = step.ruleFired(id);
            const sum = (die: boolean) =>
              survivalRules
                .filter(({ payload }) => (payload.action === 'die') === die)
                .reduce((total, rule) => total + fired[rule.id], 0);
            return { die: sum(true), claims: sum(false) };
          });

        let source = createGrid(6, 5);
        source.occupant.set(occupant);
        let before = tally();
        // Two steps: the counts add up over steps, and the matched rules of the first are gone.
        for (let cycle = 0; cycle < 2; cycle++) {
          const destination = step.step(source, createGrid(6, 5));
          const carried = deathPhase(source, createGrid(6, 5), session);
          const now = tally();
          [1, 2].forEach((ref, i) => {
            expect(now[i].claims - before[i].claims).toBe(count(destination, ref));
            const cleared = count(source, ref) - count(carried, ref);
            expect(now[i].die - before[i].die).toBe(cleared);
            deaths += cleared;
          });
          source = destination;
          before = now;
        }
      }),
      { seed: 810, numRuns: 300 },
    );
    expect(deaths).toBeGreaterThan(0);
  });
});

describe('ruleFired', () => {
  it('has a key for every rule, and is a record of its own on each call', () => {
    const step = createCountingStep([CONWAYS_CLASSIC], createRng(5));
    const first = step.ruleFired(CONWAYS_CLASSIC.id);
    expect(first).toEqual({ [BORN]: 0, [SURVIVE]: 0 });
    first[BORN] = 99;
    expect(step.ruleFired(CONWAYS_CLASSIC.id)[BORN]).toBe(0);
  });

  it('adds up rules that share an id', () => {
    const roster = [
      solo([goldenRule('same', [ALIVE], 'die'), goldenRule('same', [ALIVE], 'survive')]),
    ];
    // Phase 1 clears the only cell, so the count is the Die rule's.
    expect(stepOnce(roster, gridFromDense([[1]])).fired('solo')).toEqual({ same: 1 });
  });

  it('keeps an id that names an object property', () => {
    const { fired } = stepOnce(
      [solo([goldenRule('__proto__', [ALIVE], 'survive')])],
      gridFromDense([[1]]),
    );
    expect(Object.entries(fired('solo'))).toEqual([['__proto__', 1]]);
  });

  it('refuses an id that is not in the roster', () => {
    const step = createCountingStep([CONWAYS_CLASSIC], createRng(5));
    expect(() => step.ruleFired('twin')).toThrow('no organism "twin"');
  });
});

describe('the roster it was created with', () => {
  /** Steps the strip once with a roster edited after creation. */
  const editedStep = (edit: (roster: ReturnType<typeof mutableRoster>) => void) => {
    const roster = mutableRoster();
    const step = createCountingStep(roster, createRng(5));
    edit(roster);
    const after = step.step(STRIP, createGrid(11, 3));
    return { after, mine: step.ruleFired(CONWAYS_CLASSIC.id), theirs: step.ruleFired('twin') };
  };
  const mutableRoster = () => structuredClone(contested(50, 50)) as Mutable<FactRunOrganism>[];

  it('keeps each Dominance', () => {
    const edited = editedStep((roster) => {
      roster[1].dominance = 51;
      roster.reverse();
    });
    expect(edited).toEqual(editedStep(() => {}));
  });

  it('keeps each rule, its pattern, its action and its id', () => {
    const edited = editedStep(([first]) => {
      const [born, survive] = first.survivalRules;
      born.id = 'renamed';
      born.payload.action = 'die';
      for (const condition of [...born.conditions, ...survive.conditions]) {
        if (Array.isArray(condition.pattern)) condition.pattern.fill(8);
        else condition.pattern = 8;
      }
    });
    expect(edited).toEqual(editedStep(() => {}));
    expect(Object.keys(edited.mine)).toEqual([BORN, SURVIVE]);
  });
});

describe('countAppliedClaims', () => {
  it('refuses matched rules that do not line up with the claims', () => {
    const claims = { cellIndex: [0], ref: [1], action: ['born' as const] };
    const counters = [{ ruleIds: ['r'], applied: [0] }];
    expect(() => countAppliedClaims(claims, [], new Uint8Array([1]), counters)).toThrow(
      '0 matched rules for 1 claims',
    );
    countAppliedClaims(claims, [0], new Uint8Array([1]), counters);
    expect(counters[0].applied).toEqual([1]);
  });
});

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] extends object ? Mutable<T[Key]> : T[Key] };

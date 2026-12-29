import {
  CONWAYS_CLASSIC,
  createMockOrganisms,
  createSeededRng,
  emptyGrid,
  FIXED_SEED,
  gridFromPattern,
  placePattern,
} from '@gol/test-utils';
import { describe, expect, it } from 'vitest';
import type { FactRunOrganism } from '../facts/types';
import { cloneGrid, createGrid, gridFromDense } from '../grid/grid';
import type { Grid } from '../grid/grid';
import { compileSession } from '../session/compileEvaluators';
import {
  BEEHIVE,
  BLINKER,
  BLOCK,
  EVICTION_REFUSED,
  evictionRoster,
  GLIDER,
  ORDINARY_BIRTH,
  tiedTwins,
} from '../testSupport/goldenBattles';
import { activeStrategyAnalysis } from './strategyAnalysis';
import { activeStrategy } from './threePhaseStep';

const LEGEND = { '.': 0, X: 1, A: 1, P: 2, C: 3 };
const grid = (rows: string[]): Grid => gridFromDense(gridFromPattern(rows, LEGEND));
const incumbent = grid(['...', '.X.', '...']);
incumbent.age[4] = 5;

const GOLDENS: [name: string, roster: FactRunOrganism[], start: Grid, cycles: number][] = [
  ['blinker, its ages saturating', [CONWAYS_CLASSIC], grid(BLINKER), 10],
  [
    'glider',
    [CONWAYS_CLASSIC],
    gridFromDense(placePattern(emptyGrid(8, 8), gridFromPattern(GLIDER, LEGEND), 3, 3)),
    32,
  ],
  ['block', [CONWAYS_CLASSIC], grid(BLOCK), 10],
  ['beehive', [CONWAYS_CLASSIC], grid(BEEHIVE), 10],
  ['eviction refused', createMockOrganisms(), grid(EVICTION_REFUSED), 6],
  ['eviction won', evictionRoster(10, 90), incumbent, 3],
  ['eviction refused on swapped Dominance', evictionRoster(90, 10), incumbent, 3],
  ['a birth on empty cells only', createMockOrganisms().slice(0, 2), grid(ORDINARY_BIRTH), 6],
  ['a Dominance tie on every cell', tiedTwins(), grid(['....', '....', '....']), 6],
];

describe('activeStrategyAnalysis (AR-41)', () => {
  // The two constants name the same strategy only as long as this holds (RFC-009 Risk 4).
  it.each(GOLDENS)('steps exactly as activeStrategy: %s', (_, roster, start, cycles) => {
    const deps = {
      ...compileSession(roster),
      organisms: roster,
      rng: createSeededRng(FIXED_SEED),
    };
    const counting = activeStrategyAnalysis.createCountingStep(roster, createSeededRng(FIXED_SEED));
    expect(counting.maxRelevantAge).toBe(deps.maxRelevantAge);
    expect(counting.refById).toEqual(deps.refById);

    let expected = cloneGrid(start);
    let actual = cloneGrid(start);
    for (let cycle = 0; cycle < cycles; cycle++) {
      expected = activeStrategy(expected, createGrid(start.width, start.height), deps);
      const destination = createGrid(start.width, start.height);
      expect(counting.step(actual, destination)).toBe(destination);
      actual = destination;
      expect(actual).toEqual(expected);
    }
  });
});

// The golden battles of AR-40 as data, shared by the suites that step them: `threePhaseStep`'s own
// (`conwayGoldens.test.ts`, `conflictGoldens.test.ts`) and the counting step's, which must give the
// same grids. Test-only: source may not import this directory (lint-enforced).
import type { FactRunOrganism } from '../facts/types';
import type { Action, SurvivalRule } from '../gol/survivalRules';

export const BLINKER = ['.....', '..X..', '..X..', '..X..', '.....'];
export const GLIDER = ['.X.', '..X', 'XXX'];
export const BLOCK = ['....', '.XX.', '.XX.', '....'];
export const BEEHIVE = ['......', '..XX..', '.X..X.', '..XX..', '......'];

/** Against `createMockOrganisms()`: the dominance-20 `C` claims the dominance-80 `A`'s cells. */
export const EVICTION_REFUSED = ['......', '.AA...', '.AA...', '......', '....C.', '......'];
/** Against its first two: a `P` birth rule that asks for an empty cell never contests an `A`. */
export const ORDINARY_BIRTH = ['........', '.PP.....', '.PA.....', '..AA..PP', '......P.'];

export const goldenRule = (
  id: string,
  conditions: SurvivalRule['conditions'],
  action: Action,
): SurvivalRule => ({
  id,
  // The cache key is the ORDERED join of a rule list's contentHashes, so distinct rules need
  // distinct hashes or two organisms share one compiled evaluator pair (compileEvaluators.ts).
  contentHash: `hash-${id}`,
  conditions,
  payload: { summary: id, action },
});

/** An incumbent that always survives, and an invader born on any cell another organism holds. */
export const evictionRoster = (
  incumbentDominance: number,
  invaderDominance: number,
): FactRunOrganism[] => [
  {
    id: 'test-incumbent',
    dominance: incumbentDominance,
    survivalRules: [
      goldenRule(
        'incumbent-survive',
        [{ property: 'cellState', operator: 'eq', pattern: 'alive' }],
        'survive',
      ),
    ],
  },
  {
    id: 'test-invader',
    dominance: invaderDominance,
    survivalRules: [
      // Opt-in eviction: a Born rule written to fire on OCCUPIED cells (Decision C). An
      // ordinary `cellState eq empty` birth could never produce this claim.
      goldenRule(
        'invader-born',
        [{ property: 'cellState', operator: 'eq', pattern: 'occupied' }],
        'born',
      ),
    ],
  },
];

/** Identical Dominance, each born on every empty cell: every contest is a tie. */
export const tiedTwins = (names: readonly string[] = ['a', 'b']): FactRunOrganism[] =>
  names.map((name) => ({
    id: `test-twin-${name}`,
    dominance: 50,
    survivalRules: [
      goldenRule(
        `twin-${name}-born`,
        [{ property: 'cellState', operator: 'eq', pattern: 'empty' }],
        'born',
      ),
    ],
  }));

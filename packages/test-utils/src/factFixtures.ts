import { CONWAYS_CLASSIC, type Condition, type Organism, type SurvivalRule } from '@gol/domain';

// Organisms with a known behaviour, for the fact runner's measured cases (Story 8.9). Each is named
// after what it does; `@gol/simulation`'s `behaviourRun.test.ts` proves it does. In memory only.

const EMPTY: Condition = { property: 'cellState', operator: 'eq', pattern: 'empty' };
const ALIVE: Condition = { property: 'cellState', operator: 'eq', pattern: 'alive' };

/**
 * `key` becomes the `contentHash`, so it must be unique per rule: the session's evaluator cache is
 * keyed on the hashes, and two organisms sharing one would share evaluators (Decision E.4).
 */
function rule(
  key: string,
  action: SurvivalRule['payload']['action'],
  conditions: Condition[],
): SurvivalRule {
  return {
    id: `fact-rule-${key}`,
    contentHash: `fact-hash-${key}`,
    conditions,
    payload: { summary: '', action },
  };
}

function organism(id: string, name: string, survivalRules: SurvivalRule[]): Organism {
  return {
    schemaVersion: 1,
    id,
    name,
    colorToken: 'sky-blue',
    dominance: 50,
    agingEnabled: false,
    survivalRules,
  };
}

/** Brian Silverman's Seeds, B2/S∅: nothing ever survives a cycle, so no cell ever ages. */
export function createSeedsOrganism(): Organism {
  return organism('fact-seeds', 'Seeds', [
    rule('seeds-born', 'born', [EMPTY, { property: 'neighborCount', operator: 'eq', pattern: 2 }]),
  ]);
}

/** Nothing claims a cell, so every cell is gone after one generation (M10). */
export function createRulelessOrganism(): Organism {
  return organism('fact-ruleless', 'Ruleless', []);
}

/** Every cell survives and none is born: the population never changes. */
export function createStatueOrganism(): Organism {
  return organism('fact-statue', 'Statue', [rule('statue-survive', 'survive', [ALIVE])]);
}

/** Born beside any cell of its own and never dies: it fills the grid, one cell further a cycle. */
export function createFloodOrganism(): Organism {
  return organism('fact-flood', 'Flood', [
    rule('flood-born', 'born', [EMPTY, { property: 'neighborCount', operator: 'gte', pattern: 1 }]),
    rule('flood-survive', 'survive', [ALIVE]),
  ]);
}

/** B3/S12: a soup thins out to a small, still changing rest. */
export function createSparseOrganism(): Organism {
  return organism('fact-sparse', 'Sparse', [
    rule('sparse-born', 'born', [EMPTY, { property: 'neighborCount', operator: 'eq', pattern: 3 }]),
    rule('sparse-survive', 'survive', [
      ALIVE,
      { property: 'neighborCount', operator: 'range', pattern: [1, 2] },
    ]),
  ]);
}

/** Born where it has no neighbour at all, so it refills a grid it has died out of. */
export function createPhoenixOrganism(): Organism {
  return organism('fact-phoenix', 'Phoenix', [
    rule('phoenix-born', 'born', [
      EMPTY,
      { property: 'neighborCount', operator: 'eq', pattern: 0 },
    ]),
  ]);
}

/**
 * Conway's Classic with a Die rule at `age`, a literal high enough never to fire in a fact run: it
 * plays like Conway, but its ages climb to `age + 1` instead of saturating at 7 (Decision B.5).
 */
export function createLongLivedConway(age: number): Organism {
  return organism('fact-long-lived-conway', 'Long-lived Conway', [
    ...structuredClone(CONWAYS_CLASSIC.survivalRules),
    rule(`long-lived-die-${age}`, 'die', [{ property: 'age', operator: 'gte', pattern: age }]),
  ]);
}

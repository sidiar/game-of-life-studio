import {
  CONWAYS_CLASSIC,
  CONWAYS_CLASSIC_ID,
  type Condition,
  type Organism,
  type SurvivalRule,
} from '@gol/domain';

// Organisms with a known behaviour, for the fact runner's measured cases (Stories 8.9-8.10). Each is
// named after what it does; `@gol/simulation`'s `behaviourRun.test.ts` and `factMeasurement.test.ts`
// prove it does. In memory only.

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

/** Born where it has no neighbour at all, so it refills a grid it has left empty. */
export function createPhoenixOrganism(): Organism {
  return organism('fact-phoenix', 'Phoenix', [
    rule('phoenix-born', 'born', [
      EMPTY,
      { property: 'neighborCount', operator: 'eq', pattern: 0 },
    ]),
  ]);
}

/**
 * Born away from its own kind, on a spot five cells of another organism surround, as mold grows on
 * something else. Nothing survives a cycle, so beside a rival it keeps vanishing and coming back.
 */
export function createMoldOrganism(): Organism {
  return organism('fact-mold', 'Mold', [
    rule('mold-born', 'born', [
      EMPTY,
      { property: 'neighborCount', operator: 'eq', pattern: 0 },
      { property: 'occupantNeighborCount', operator: 'eq', pattern: 5 },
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

/** The id no organism of a measurement has, for rules that wait for a target. */
export const ABSENT_ORGANISM_ID = 'some-other-id';

const OCCUPIED: Condition = { property: 'cellState', operator: 'eq', pattern: 'occupied' };
const onCellsOf = (id: string): Condition => ({
  property: 'organismType',
  operator: 'eq',
  pattern: id,
});
const neighbors = (operator: 'eq' | 'gte' | 'lte', pattern: number): Condition => ({
  property: 'neighborCount',
  operator,
  pattern,
});

/** Conway's rules, unchanged and asked first, then one rule more. */
function conwayWith(id: string, name: string, extra: SurvivalRule, dominance = 50): Organism {
  const rules = [...structuredClone(CONWAYS_CLASSIC.survivalRules), extra];
  return { ...organism(id, name, rules), dominance };
}

/** Its Die rule needs three neighbours of another organism, so alone it never fires (E5, B9). */
export function createSurroundedConway(): Organism {
  return conwayWith(
    'fact-surrounded-conway',
    'Surrounded Conway',
    rule('surrounded-die', 'die', [
      { property: 'occupantNeighborCount', operator: 'gte', pattern: 3 },
    ]),
  );
}

/** A Survive rule on cells it does not hold: it can match beside a rival and still never applies. */
export function createSquatterConway(): Organism {
  return conwayWith(
    'fact-squatter-conway',
    'Squatter Conway',
    rule('squatter-survive', 'survive', [OCCUPIED]),
  );
}

/** Born on cells another organism holds, and dominant enough to take them. */
export function createTakeoverConway(): Organism {
  return conwayWith(
    'fact-takeover-conway',
    'Takeover Conway',
    rule('takeover-born', 'born', [OCCUPIED, neighbors('gte', 2)]),
    90,
  );
}

/** Born on the cells of an organism that is not there (E10). */
export function createTargetingConway(): Organism {
  return conwayWith(
    'fact-targeting-conway',
    'Targeting Conway',
    rule('targeting-born', 'born', [onCellsOf(ABSENT_ORGANISM_ID)]),
  );
}

/** The takeover, aimed at Conway's Classic by id. */
export function createConwayHunter(): Organism {
  return conwayWith(
    'fact-conway-hunter',
    'Conway Hunter',
    rule('hunter-born', 'born', [onCellsOf(CONWAYS_CLASSIC_ID), neighbors('gte', 2)]),
    90,
  );
}

const REBORN_CONWAY_ID = 'fact-reborn-conway';

/** Born on its own cells where Conway's rules let them go: they stay, at age 0. */
export function createRebornConway(): Organism {
  return conwayWith(
    REBORN_CONWAY_ID,
    'Reborn Conway',
    rule('reborn-born', 'born', [onCellsOf(REBORN_CONWAY_ID), neighbors('eq', 1)]),
  );
}

const LATE_REBORN_CONWAY_ID = 'fact-late-reborn-conway';

/** The same on cells older than any fact run lets them get. */
export function createLateRebornConway(): Organism {
  return conwayWith(
    LATE_REBORN_CONWAY_ID,
    'Late-reborn Conway',
    rule('late-reborn-born', 'born', [
      onCellsOf(LATE_REBORN_CONWAY_ID),
      { property: 'age', operator: 'gte', pattern: 1000 },
    ]),
  );
}

/** A Survive rule on another organism's cells, which no battle can satisfy. */
export function createForeignSurvivorConway(): Organism {
  return conwayWith(
    'fact-foreign-survivor-conway',
    'Foreign-survivor Conway',
    rule('foreign-survive', 'survive', [onCellsOf(ABSENT_ORGANISM_ID)]),
  );
}

/** The Die rule takes every cell the Survive rule waits for (E4). */
export function createShadowedOrganism(): Organism {
  return organism('fact-shadowed', 'Shadowed', [
    rule('shadowed-die', 'die', [neighbors('gte', 2)]),
    rule('shadowed-survive', 'survive', [
      ALIVE,
      { property: 'neighborCount', operator: 'range', pattern: [2, 3] },
    ]),
    rule('shadowed-born', 'born', [EMPTY, neighbors('eq', 3)]),
  ]);
}

/**
 * Looks shadowed and is not (E11): the deaths come first, so a cell that had three neighbours may have
 * two left when the Survive rule is asked.
 */
export function createThinnedOrganism(): Organism {
  return organism('fact-thinned', 'Thinned', [
    rule('thinned-die', 'die', [neighbors('lte', 2)]),
    rule('thinned-survive', 'survive', [ALIVE, neighbors('lte', 2)]),
    rule('thinned-born', 'born', [EMPTY, neighbors('eq', 3)]),
  ]);
}

/**
 * A Born rule that asks for a living cell, and a Survive rule no neighbourhood can meet (E8).
 */
export function createMisreadOrganism(): Organism {
  return organism('fact-misread', 'Misread', [
    rule('misread-born', 'born', [ALIVE, neighbors('eq', 3)]),
    rule('misread-survive', 'survive', [
      ALIVE,
      { property: 'neighborCount', operator: 'gt', pattern: 8 },
    ]),
  ]);
}

/**
 * The user's edited copy of the built-in: same id, one rule more on other organisms, and one on
 * `conways-classic`, which is itself.
 */
export function createEditedConway(): Organism {
  return {
    ...structuredClone(CONWAYS_CLASSIC),
    survivalRules: [
      ...structuredClone(CONWAYS_CLASSIC.survivalRules),
      rule('edited-die', 'die', [
        { property: 'occupantNeighborCount', operator: 'gte', pattern: 3 },
      ]),
      rule('edited-reborn', 'born', [onCellsOf(CONWAYS_CLASSIC_ID), neighbors('eq', 1)]),
    ],
  };
}

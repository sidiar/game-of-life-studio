// The finite space of cells a rule can be asked about, from one organism's point of view (RFC-009
// Decision 7). The rule checks of `facts/` and of the three-phase companion both walk it: the first
// may not import `strategy/` and the second may not import the runner, and what they share is the
// meaning of a subject (Decision C.1), which is Game of Life and not either of them.
import { ruleIsSatisfiedBy } from '../engine/firstSatisfiedBy';
import type { Selectors } from '../engine/rule';
import type { CellProperty, CellState } from './cellSubject';
import type { SurvivalRule, SurvivalRules } from './survivalRules';

// The occupant is a library id, never a ref: nothing is interned and no session is compiled. A
// pattern is a string and `eq` is `===`, so no rule can match either symbol by accident.
const SELF_WITHOUT_ID = Symbol('the organism itself, which has no library id yet');
const UNNAMED = Symbol('an organism no rule names');

/** A `CellSubject` whose occupant is named by library id. */
export interface RuleSubject {
  readonly state: CellState;
  readonly organismType: string | symbol | null;
  readonly age: number;
  readonly neighborCount: number;
  readonly occupantNeighborCount: number;
}

const ruleSubjectSelectors: Selectors<RuleSubject, CellProperty> = Object.freeze({
  cellState: (cell: RuleSubject) => cell.state,
  organismType: (cell: RuleSubject) => cell.organismType,
  age: (cell: RuleSubject) => cell.age,
  neighborCount: (cell: RuleSubject) => cell.neighborCount,
  occupantNeighborCount: (cell: RuleSubject) => cell.occupantNeighborCount,
});

/** Asked through the generic engine, so `operators.ts` stays the one definition of each operator. */
export function ruleMatchesSubject(rule: SurvivalRule, subject: RuleSubject): boolean {
  return ruleIsSatisfiedBy(rule, subject, ruleSubjectSelectors);
}

/** The Moore neighbourhood: the two neighbour counts are a pair with at most this sum. */
export const NEIGHBORHOOD_SIZE = 8;

const NEIGHBOR_PAIRS: readonly (readonly [number, number])[] = Object.freeze(
  Array.from({ length: NEIGHBORHOOD_SIZE + 1 }, (_, neighborCount) =>
    Array.from(
      { length: NEIGHBORHOOD_SIZE + 1 - neighborCount },
      (_, occupantNeighborCount) => [neighborCount, occupantNeighborCount] as const,
    ),
  ).flat(),
);

/**
 * The ages that stand for all ages: a comparison changes its answer only at a literal, so 0 and each
 * literal with the value on either side cover every interval between them. Never `0..max`: a literal
 * may be 65534.
 */
export function ageRepresentatives(rules: SurvivalRules): number[] {
  const ages = new Set([0]);
  for (const { conditions } of rules) {
    for (const { property, pattern } of conditions) {
      if (property !== 'age') continue;
      for (const literal of Array.isArray(pattern) ? pattern : [pattern]) {
        if (typeof literal !== 'number') continue;
        for (const age of [literal - 1, literal, literal + 1]) if (age >= 0) ages.add(age);
      }
    }
  }
  return [...ages];
}

/** The cells the organism holds at one age, every neighbourhood. */
export function* ownCellSubjectsAtAge(selfId: string | null, age: number): Generator<RuleSubject> {
  const organismType = selfId ?? SELF_WITHOUT_ID;
  for (const [neighborCount, occupantNeighborCount] of NEIGHBOR_PAIRS) {
    yield { state: 'alive', organismType, age, neighborCount, occupantNeighborCount };
  }
}

/** The cells the organism holds. */
export function* ownCellSubjects(
  rules: SurvivalRules,
  selfId: string | null,
): Generator<RuleSubject> {
  for (const age of ageRepresentatives(rules)) yield* ownCellSubjectsAtAge(selfId, age);
}

/** The empty cells: the grid writes age 0 with occupant 0, so an empty cell has no other age. */
function* emptyCellSubjects(): Generator<RuleSubject> {
  for (const [neighborCount, occupantNeighborCount] of NEIGHBOR_PAIRS) {
    yield {
      state: 'empty',
      organismType: null,
      age: 0,
      neighborCount,
      occupantNeighborCount,
    };
  }
}

/** Who can hold a cell of others: every other organism the rules name, and one they do not. */
function otherOccupants(rules: SurvivalRules, selfId: string | null): Set<string | symbol> {
  const occupants = new Set<string | symbol>([UNNAMED]);
  for (const { conditions } of rules) {
    for (const { property, pattern } of conditions) {
      if (property === 'organismType' && typeof pattern === 'string' && pattern !== selfId) {
        occupants.add(pattern);
      }
    }
  }
  return occupants;
}

/** The cells of others. */
function* otherCellSubjects(rules: SurvivalRules, selfId: string | null): Generator<RuleSubject> {
  const ages = ageRepresentatives(rules);
  for (const organismType of otherOccupants(rules, selfId)) {
    for (const age of ages) {
      for (const [neighborCount, occupantNeighborCount] of NEIGHBOR_PAIRS) {
        yield { state: 'occupied', organismType, age, neighborCount, occupantNeighborCount };
      }
    }
  }
}

/** The cells the organism does not hold: empty ones and those of others. */
export function* foreignCellSubjects(
  rules: SurvivalRules,
  selfId: string | null,
): Generator<RuleSubject> {
  yield* emptyCellSubjects();
  yield* otherCellSubjects(rules, selfId);
}

/** Every cell there is, as far as these rules can tell cells apart. */
export function* ruleSubjects(rules: SurvivalRules, selfId: string | null): Generator<RuleSubject> {
  yield* foreignCellSubjects(rules, selfId);
  yield* ownCellSubjects(rules, selfId);
}

/** Whether any of the subjects meets every condition of the rule. */
export function matchesSome(rule: SurvivalRule, subjects: Iterable<RuleSubject>): boolean {
  for (const subject of subjects) if (ruleMatchesSubject(rule, subject)) return true;
  return false;
}

// The same question without the product. A condition reads one property and a rule is a conjunction,
// so within one kind of cell (own, empty, another's) who holds it, its age and its neighbour counts
// are asked about separately: a cell meets the rule exactly when each part can be met. The product
// did not fit the endpoint's 10 ms of CPU at the rule limits. The generators above stay for the
// shadow check, which reads the cells themselves, and as what the tests compare these answers with.

/** A rule cut by the part of the cell each condition reads. */
interface RuleParts {
  readonly occupancy: SurvivalRule;
  readonly age: SurvivalRule;
  /** The two counts are one part, for they share a sum. Also takes a property no cell has. */
  readonly neighbors: SurvivalRule;
}

function partsOf(rule: SurvivalRule): RuleParts {
  const occupancy: SurvivalRule['conditions'][number][] = [];
  const age: SurvivalRule['conditions'][number][] = [];
  const neighbors: SurvivalRule['conditions'][number][] = [];
  for (const condition of rule.conditions) {
    const { property } = condition;
    if (property === 'cellState' || property === 'organismType') occupancy.push(condition);
    else if (property === 'age') age.push(condition);
    else neighbors.push(condition);
  }
  return {
    occupancy: { ...rule, conditions: occupancy },
    age: { ...rule, conditions: age },
    neighbors: { ...rule, conditions: neighbors },
  };
}

/** An empty cell with no neighbours, which each part varies only where it looks. */
const EMPTY_CELL: RuleSubject = Object.freeze({
  state: 'empty',
  organismType: null,
  age: 0,
  neighborCount: 0,
  occupantNeighborCount: 0,
});

const meetsNeighbors = ({ neighbors }: RuleParts): boolean =>
  NEIGHBOR_PAIRS.some(([neighborCount, occupantNeighborCount]) =>
    ruleMatchesSubject(neighbors, { ...EMPTY_CELL, neighborCount, occupantNeighborCount }),
  );

const meetsSomeAge = ({ age: rule }: RuleParts): boolean =>
  ageRepresentatives([rule]).some((age) => ruleMatchesSubject(rule, { ...EMPTY_CELL, age }));

const meetsOwnOccupancy = ({ occupancy }: RuleParts, selfId: string | null): boolean =>
  ruleMatchesSubject(occupancy, {
    ...EMPTY_CELL,
    state: 'alive',
    organismType: selfId ?? SELF_WITHOUT_ID,
  });

function meetsOtherOccupancy({ occupancy }: RuleParts, selfId: string | null): boolean {
  for (const organismType of otherOccupants([occupancy], selfId)) {
    const subject: RuleSubject = { ...EMPTY_CELL, state: 'occupied', organismType };
    if (ruleMatchesSubject(occupancy, subject)) return true;
  }
  return false;
}

/** An empty cell has one occupancy and one age, both `EMPTY_CELL`'s. */
const meetsEmpty = ({ occupancy, age }: RuleParts): boolean =>
  ruleMatchesSubject(occupancy, EMPTY_CELL) && ruleMatchesSubject(age, EMPTY_CELL);

/** `matchesSome` over `ownCellSubjects([rule], selfId)`. */
export function matchesSomeOwnCell(rule: SurvivalRule, selfId: string | null): boolean {
  const parts = partsOf(rule);
  return meetsOwnOccupancy(parts, selfId) && meetsNeighbors(parts) && meetsSomeAge(parts);
}

/** `matchesSome` over `foreignCellSubjects([rule], selfId)`. */
export function matchesSomeForeignCell(rule: SurvivalRule, selfId: string | null): boolean {
  const parts = partsOf(rule);
  if (!meetsNeighbors(parts)) return false;
  return meetsEmpty(parts) || (meetsOtherOccupancy(parts, selfId) && meetsSomeAge(parts));
}

/** `matchesSome` over `ruleSubjects([rule], selfId)`. */
export function matchesSomeCell(rule: SurvivalRule, selfId: string | null): boolean {
  return matchesSomeOwnCell(rule, selfId) || matchesSomeForeignCell(rule, selfId);
}

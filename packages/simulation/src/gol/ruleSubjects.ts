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

/** The cells of others: every other organism the rules name, and one they do not. */
function* otherCellSubjects(rules: SurvivalRules, selfId: string | null): Generator<RuleSubject> {
  const occupants = new Set<string | symbol>([UNNAMED]);
  for (const { conditions } of rules) {
    for (const { property, pattern } of conditions) {
      if (property === 'organismType' && typeof pattern === 'string' && pattern !== selfId) {
        occupants.add(pattern);
      }
    }
  }
  const ages = ageRepresentatives(rules);
  for (const organismType of occupants) {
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

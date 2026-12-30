// The rule warnings that hold only because of the three-phase order (RFC-009 Decision 7): death is
// decided before survival (M10, FR-5.2). Another strategy would bring its own.
//
// At most one warning per rule, and none for a rule no cell can meet: that one is `unsatisfiable`,
// which `facts/ruleChecks.ts` reports.
import type { RuleWarning, RuleWarningId } from '../facts/types';
import {
  ageRepresentatives,
  foreignCellSubjects,
  matchesSome,
  NEIGHBORHOOD_SIZE,
  ownCellSubjects,
  ownCellSubjectsAtAge,
  ruleMatchesSubject,
} from '../gol/ruleSubjects';
import type { SurvivalRule, SurvivalRules } from '../gol/survivalRules';

/** Indexed `[neighborCount][occupantNeighborCount]`, only where the two sum to 8 at most. */
type NeighborTable<T> = T[][];

function neighborTable<T>(value: T): NeighborTable<T> {
  return Array.from({ length: NEIGHBORHOOD_SIZE + 1 }, (_, n) =>
    Array.from({ length: NEIGHBORHOOD_SIZE + 1 - n }, () => value),
  );
}

/** What the Die rules do to the organism's cells of one age. */
interface DeathsAtAge {
  /** The index of the first Die rule that matches, or -1: the rule Phase 1 credits with the death. */
  readonly credited: NeighborTable<number>;
  /** Whether some Die rule matches here and at every equal or higher pair of neighbour counts. */
  readonly shielded: NeighborTable<boolean>;
}

function deathsAtAge(
  dieRules: readonly SurvivalRule[],
  selfId: string | null,
  age: number,
): DeathsAtAge {
  const credited = neighborTable(-1);
  for (const subject of ownCellSubjectsAtAge(selfId, age)) {
    credited[subject.neighborCount][subject.occupantNeighborCount] = dieRules.findIndex((rule) =>
      ruleMatchesSubject(rule, subject),
    );
  }
  const shielded = neighborTable(false);
  for (let n = NEIGHBORHOOD_SIZE; n >= 0; n--) {
    for (let o = NEIGHBORHOOD_SIZE - n; o >= 0; o--) {
      const atLimit = n + o === NEIGHBORHOOD_SIZE;
      shielded[n][o] =
        credited[n][o] >= 0 && (atLimit || (shielded[n + 1][o] && shielded[n][o + 1]));
    }
  }
  return { credited, shielded };
}

/**
 * The Die rules that always take the cell before `survive` can keep it, or null when some cell it
 * matches can escape. `survive` must match some own cell.
 *
 * Phase 1 reads the original grid and Phase 2 recounts after its deaths: a cell keeps its age, and
 * neither neighbour count can rise. So a cell asked about `survive` was asked about death with the
 * same counts or higher ones, and all of those must be fatal. The deaths this allows for may be
 * impossible on a real grid: the check can miss and never warns wrongly.
 */
function shadowingDieRules(
  survive: SurvivalRule,
  dieRules: readonly SurvivalRule[],
  selfId: string | null,
  deaths: (age: number) => DeathsAtAge,
): SurvivalRule[] | null {
  const creditedIndexes = new Set<number>();
  for (const age of ageRepresentatives([...dieRules, survive])) {
    const kept = [...ownCellSubjectsAtAge(selfId, age)].filter((subject) =>
      ruleMatchesSubject(survive, subject),
    );
    if (kept.length === 0) continue;
    const { credited, shielded } = deaths(age);
    if (!kept.every((s) => shielded[s.neighborCount][s.occupantNeighborCount])) return null;

    // Every pair at or above a kept one: the cells Phase 1 saw before the recount.
    const seen = neighborTable(false);
    for (const s of kept) seen[s.neighborCount][s.occupantNeighborCount] = true;
    for (let n = 0; n <= NEIGHBORHOOD_SIZE; n++) {
      for (let o = 0; o <= NEIGHBORHOOD_SIZE - n; o++) {
        seen[n][o] ||= (n > 0 && seen[n - 1][o]) || (o > 0 && seen[n][o - 1]);
        if (seen[n][o]) creditedIndexes.add(credited[n][o]);
      }
    }
  }
  return dieRules.filter((_, index) => creditedIndexes.has(index));
}

/**
 * `notOwnCell`, then `bornOnLiving`, then `shadowedByDie`, each in rule order. `only` leaves the
 * others out, with their work: `shadowedByDie` is by far the dearest of the three.
 */
export function checkThreePhaseRules(
  rules: SurvivalRules,
  selfId: string | null,
  only?: readonly RuleWarningId[],
): RuleWarning[] {
  const asked = (warning: RuleWarningId) => only === undefined || only.includes(warning);
  const wantsNotOwnCell = asked('notOwnCell');
  const wantsBornOnLiving = asked('bornOnLiving');
  const wantsShadowedByDie = asked('shadowedByDie');
  const notOwnCell: RuleWarning[] = [];
  const bornOnLiving: RuleWarning[] = [];
  const shadowedByDie: RuleWarning[] = [];
  const dieRules = rules.filter(({ payload }) => payload.action === 'die');
  // The tables of one age are the same for every Survive rule, so one call builds each once.
  const tables = new Map<number, DeathsAtAge>();
  const deaths = (age: number): DeathsAtAge => {
    const table = tables.get(age) ?? deathsAtAge(dieRules, selfId, age);
    tables.set(age, table);
    return table;
  };

  for (const rule of rules) {
    const { action } = rule.payload;
    const isAsked =
      action === 'born'
        ? wantsBornOnLiving
        : wantsNotOwnCell || (action === 'survive' && wantsShadowedByDie);
    if (!isAsked) continue;
    const onOwnCell = matchesSome(rule, ownCellSubjects([rule], selfId));
    // Born: satisfiable, and only by the organism's own cells, which covers both a
    // `cellState: alive` condition and an `organismType` naming the organism itself.
    if (action === 'born') {
      if (onOwnCell && !matchesSome(rule, foreignCellSubjects([rule], selfId))) {
        bornOnLiving.push({ warning: 'bornOnLiving', ruleIds: [rule.id] });
      }
      continue;
    }
    // Die and Survive act on the organism's own cells only: Phase 1 asks a cell's occupant, and
    // Phase 2 drops a `survive` from a non-incumbent.
    if (!onOwnCell) {
      if (wantsNotOwnCell && matchesSome(rule, foreignCellSubjects([rule], selfId))) {
        notOwnCell.push({ warning: 'notOwnCell', ruleIds: [rule.id] });
      }
      continue;
    }
    if (action !== 'survive' || !wantsShadowedByDie) continue;
    const shadowing = shadowingDieRules(rule, dieRules, selfId, deaths);
    if (shadowing !== null) {
      shadowedByDie.push({
        warning: 'shadowedByDie',
        ruleIds: [...new Set([rule.id, ...shadowing.map(({ id }) => id)])],
      });
    }
  }

  return [...notOwnCell, ...bornOnLiving, ...shadowedByDie];
}

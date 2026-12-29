// The fact and warning vocabulary of `behaviour-facts.md` (RFC-009 Decisions 6-7), declared here
// because this package produces it: the fact runner (Stories 8.9-8.10) and the rule checks (Story
// 8.11) return exactly these values. Plain types only: no Zod in this package (the schema surface
// stays at the boundaries). `@gol/designer`'s `factSchemas.ts` holds the Zod schemas that parse
// these shapes at the endpoint, and pins each schema's inferred type EQUAL to the type here, so
// neither side can drift. That is why the arrays are not `readonly`: an inferred Zod array is
// mutable, and the pin is an equality, not an assignability.
//
// The fact runner's own shapes (Story 8.9) follow the same rule: its protocol and its step seam are
// declared here, `@gol/designer` holds the protocol's values and `../strategy/` implements the step.
import type { OrganismRef } from '../gol/cellSubject';
import type { SurvivalRules } from '../gol/survivalRules';
import type { Grid } from '../grid/grid';
import type { Rng } from '../strategy/rng';

export type TrendValue = 'dies_out' | 'stable' | 'grows' | 'shrinks' | 'wanders';

/** The smallest repeating period from 2 to 10, or `none` (a static grid is `none`, not 2). */
export type OscillationValue = number | 'none';

/**
 * A plain age, or `{ atLeast: N }` when cells reached the saturation value: they outlived the
 * counter, they did not die at N (RFC-004 §3.3).
 */
export type MaxAgeValue = number | { atLeast: number };

/** The first generation with population 0, or `none`. */
export type ExtinctionValue = number | 'none';

/** The facts of one run (solo, or against the rival fixture), per seed where the fact varies. */
export interface RunFacts {
  extinction: ExtinctionValue[];
  trend: TrendValue;
  oscillation: OscillationValue[];
  maxAge: MaxAgeValue;
  /** Rule id → how many times its action applied, summed across seeds. */
  ruleFired: Record<string, number>;
}

/**
 * The facts read off the grid alone, true under any strategy (RFC-009 Decision 6). `ruleFired` is
 * left out, not returned empty: only the strategy knows which rule decided a cell (Story 8.10), and
 * an empty record would read as "no rule ever fired".
 */
export type GridFacts = Omit<RunFacts, 'ruleFired'>;

/**
 * Everything one fact run measured. `neverFired`, `needsRival` and `needsTarget` sit beside the
 * runs rather than inside one, because each is derived across both: a rule that fires only against
 * the rival is `needsRival`, not `neverFired`.
 */
export interface MeasuredFacts {
  solo: RunFacts;
  withRival?: RunFacts;
  neverFired: string[];
  needsRival: string[];
  needsTarget: string[];
}

export type RuleWarningId =
  'shadowedByDie' | 'unsatisfiable' | 'bornOnLiving' | 'notOwnCell' | 'noBornRule';

/** One rule-check warning with the rules involved (RFC-009 Decision 7). */
export interface RuleWarning {
  warning: RuleWarningId;
  ruleIds: string[];
}

/**
 * The fixed inputs of a fact run. The values are `@gol/designer`'s `FACT_RUN_PROTOCOL`, always
 * passed in: this package cannot import that one. The numbers of the fact DEFINITIONS (windows,
 * thresholds, periods) are not here; they are constants in `factDefinitions.ts`.
 */
export interface FactRunProtocol {
  readonly width: number;
  readonly height: number;
  /** One random soup per seed; per-seed facts come back in this order. */
  readonly seeds: readonly number[];
  /** Integer, 0-100. */
  readonly fillPercent: number;
  /** Must equal the definitions' horizon, `FACT_HORIZON`. */
  readonly generations: number;
  /** Seeds FR-5.4's tie-break generator: fixed here, because a measurement must repeat. */
  readonly tieBreakSeed: number;
}

/** What a fact run reads off an organism. `@gol/domain`'s `Organism` assigns into it (M13). */
export interface FactRunOrganism {
  /** The stable library id (Decision E); refs exist only inside a step. */
  readonly id: string;
  readonly survivalRules: SurvivalRules;
  readonly dominance: number;
}

/** One compiled roster, ready to be stepped. */
export interface FactRunStep {
  /** Writes one generation into `destination` and returns it, like a `SimulationStrategy`. */
  step(source: Grid, destination: Grid): Grid;
  /** The age the engine saturates at for this roster (Decision B.5). */
  readonly maxRelevantAge: number;
  readonly refById: ReadonlyMap<string, OrganismRef>;
}

/**
 * How the runner gets its step: RFC-009 Decision 6 has it RECEIVE the strategy's code and never
 * import it. Takes a roster because the rival run (Story 8.10) steps two organisms.
 */
export type CreateFactRunStep = (organisms: readonly FactRunOrganism[], rng: Rng) => FactRunStep;

export interface BehaviourRunInput {
  readonly organism: FactRunOrganism;
  readonly protocol: FactRunProtocol;
  readonly createStep: CreateFactRunStep;
}

export interface BehaviourRunProgress {
  readonly done: boolean;
  readonly completedGenerations: number;
  /** Seeds times generations: the whole run, not one seed. */
  readonly totalGenerations: number;
}

/** A fact run that can be advanced in slices, so the page stays responsive between them. */
export interface BehaviourRun {
  /**
   * Runs at most `maxGenerations` generations (a positive integer or `Infinity`), seed after seed.
   * Once done it does nothing and returns the same answer.
   */
  advance(maxGenerations: number): BehaviourRunProgress;
  /** @throws Error before the run is done. */
  facts(): GridFacts;
}

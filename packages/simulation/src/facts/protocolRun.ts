// The protocol's part of a fact run, shared by the solo grid run (`behaviourRun.ts`) and the full
// measurement (`factMeasurement.ts`): check the protocol, plan one seeded run per soup, advance them
// in slices, and combine their facts.
import { assertDimension, createGrid } from '../grid/grid';
import { createRng } from '../strategy/rng';
import type { Rng } from '../strategy/rng';
import { FACT_HORIZON, majorityTrend, maxAgeValue } from './factDefinitions';
import { createSeedRun } from './seedRun';
import type { SeedFacts, SeedRun } from './seedRun';
import { assertFillPercent, createSoup } from './soup';
import type {
  BehaviourRunProgress,
  FactRunOrganism,
  FactRunProtocol,
  FactRunStep,
  GridFacts,
} from './types';

export function assertProtocol(protocol: FactRunProtocol): void {
  const { width, height, seeds, fillPercent, generations, tieBreakSeed, rivalSplitSeed } = protocol;
  assertDimension('fact run: width', width);
  assertDimension('fact run: height', height);
  if (seeds.length === 0) throw new Error('fact run: seeds must name at least one soup');
  for (const seed of [...seeds, tieBreakSeed, rivalSplitSeed]) {
    if (!Number.isInteger(seed))
      throw new Error(`fact run: a seed must be an integer, got ${seed}`);
  }
  assertFillPercent('fact run: fillPercent', fillPercent);
  // The definitions name generations up to the horizon, so a shorter or longer run would return
  // facts under the same names that mean something else.
  if (generations !== FACT_HORIZON) {
    throw new Error(`fact run: generations must be ${FACT_HORIZON}, got ${generations}`);
  }
}

export interface SeedPlanInput<Step extends FactRunStep> {
  readonly protocol: FactRunProtocol;
  /** The measured organism first. */
  readonly roster: readonly FactRunOrganism[];
  readonly createStep: (organisms: readonly FactRunOrganism[], rng: Rng) => Step;
  /** Who starts where: one occupancy mask per organism of the roster, in its order. */
  readonly share: (soup: Uint8Array) => readonly Uint8Array[];
}

export interface PlannedSeed<Step extends FactRunStep> {
  readonly step: Step;
  start(): SeedRun;
}

/**
 * One run per soup of the protocol, compiled but not started.
 *
 * ⚠️ Every seed's step is compiled now, not when its turn comes. The run spans many frames, and an
 * organism edited between two slices would otherwise give facts of two different rule sets (the step
 * keeps its own copy of the roster too, see `createActiveFactRunStep`). Each gets a generator of its
 * own, so no seed's tie-breaks depend on the seeds before it.
 *
 * @throws whatever `createStep` throws on invalid rules (`RuleCompilationError`).
 */
export function planSeeds<Step extends FactRunStep>({
  protocol,
  roster,
  createStep,
  share,
}: SeedPlanInput<Step>): PlannedSeed<Step>[] {
  const { width, height, fillPercent, tieBreakSeed } = protocol;
  return protocol.seeds.map((seed) => {
    const step = createStep(roster, createRng(tieBreakSeed));
    const refs = roster.map(({ id }) => {
      const ref = step.refById.get(id);
      if (ref === undefined) {
        throw new Error(`fact run: the step's roster has no organism "${id}"`);
      }
      return ref;
    });
    return {
      step,
      start() {
        const initial = createGrid(width, height);
        share(createSoup(width, height, fillPercent, seed)).forEach((mask, member) => {
          mask.forEach((live, cell) => {
            if (live === 1) initial.occupant[cell] = refs[member];
          });
        });
        return createSeedRun({ initial, step, subject: refs[0] });
      },
    };
  });
}

export interface SeedQueue {
  /** `BehaviourRun.advance`'s contract, over every planned seed. */
  advance(maxGenerations: number): BehaviourRunProgress;
  /**
   * One entry per planned seed, in order.
   *
   * @throws Error before the last one is done.
   */
  finished(): readonly SeedFacts[];
}

/** Runs planned seeds one after another; where a slice ends never changes a fact. */
export function createSeedQueue(seeds: readonly PlannedSeed<FactRunStep>[]): SeedQueue {
  const totalGenerations = seeds.length * FACT_HORIZON;
  const finished: SeedFacts[] = [];
  let current: SeedRun | null = null;
  let completedGenerations = 0;

  return {
    advance(maxGenerations: number): BehaviourRunProgress {
      if (
        maxGenerations !== Infinity &&
        (!Number.isInteger(maxGenerations) || maxGenerations < 1)
      ) {
        throw new Error(
          `advance: maxGenerations must be a positive integer or Infinity, got ${maxGenerations}`,
        );
      }

      let remaining = maxGenerations;
      while (remaining > 0 && finished.length < seeds.length) {
        current ??= seeds[finished.length].start();
        const ran = current.advance(remaining);
        remaining -= ran;
        completedGenerations += ran;
        const facts = current.facts();
        if (facts !== null) {
          finished.push(facts);
          current = null;
        }
      }
      return { done: finished.length === seeds.length, completedGenerations, totalGenerations };
    },

    finished() {
      if (finished.length < seeds.length) {
        throw new Error('facts: the run is not done, advance it first');
      }
      return finished;
    },
  };
}

/** The grid facts of one run. Its seeds share a roster, so they share `maxRelevantAge`. */
export function gridFacts(seeds: readonly SeedFacts[], maxRelevantAge: number): GridFacts {
  return {
    extinction: seeds.map((seed) => seed.extinction),
    trend: majorityTrend(seeds.map((seed) => seed.trend)),
    oscillation: seeds.map((seed) => seed.oscillation),
    maxAge: maxAgeValue(Math.max(...seeds.map((seed) => seed.highestAge)), maxRelevantAge),
  };
}

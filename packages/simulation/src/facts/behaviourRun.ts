// The fact runner (RFC-009 Decision 6): an organism alone, on seeded soups, measured by the
// definitions in `factDefinitions.ts`. Reached through `@gol/simulation/facts` only, so that no
// route's static import graph names it.
import { assertDimension, createGrid } from '../grid/grid';
import { createRng } from '../strategy/rng';
import { FACT_HORIZON, majorityTrend, maxAgeValue } from './factDefinitions';
import { createSeedRun } from './seedRun';
import type { SeedFacts, SeedRun } from './seedRun';
import { createSoup } from './soup';
import type {
  BehaviourRun,
  BehaviourRunInput,
  BehaviourRunProgress,
  FactRunProtocol,
  GridFacts,
} from './types';

function assertProtocol(protocol: FactRunProtocol): void {
  const { width, height, seeds, fillPercent, generations, tieBreakSeed } = protocol;
  assertDimension('fact run: width', width);
  assertDimension('fact run: height', height);
  if (seeds.length === 0) throw new Error('fact run: seeds must name at least one soup');
  for (const seed of [...seeds, tieBreakSeed]) {
    if (!Number.isInteger(seed))
      throw new Error(`fact run: a seed must be an integer, got ${seed}`);
  }
  if (!Number.isInteger(fillPercent) || fillPercent < 0 || fillPercent > 100) {
    throw new Error(`fact run: fillPercent must be an integer in 0..100, got ${fillPercent}`);
  }
  // The definitions name generations up to the horizon, so a shorter or longer run would return
  // facts under the same names that mean something else.
  if (generations !== FACT_HORIZON) {
    throw new Error(`fact run: generations must be ${FACT_HORIZON}, got ${generations}`);
  }
}

/**
 * A solo run over every soup of the protocol, advanced in slices of any size: where a slice ends
 * never changes a fact.
 *
 * @throws Error on an invalid protocol, and whatever `createStep` throws on invalid rules
 *   (`RuleCompilationError`), here and never in the middle of a run.
 */
export function createBehaviourRun({
  organism,
  protocol,
  createStep,
}: BehaviourRunInput): BehaviourRun {
  assertProtocol(protocol);
  const { width, height, fillPercent, tieBreakSeed } = protocol;

  // Every seed's step is compiled now, not when its turn comes. The run spans many frames, and an
  // organism edited between two slices would otherwise give facts of two different rule sets. Each
  // gets a generator of its own, so no seed's tie-breaks depend on the seeds before it.
  const seeds = protocol.seeds.map((seed) => {
    const step = createStep([organism], createRng(tieBreakSeed));
    const subject = step.refById.get(organism.id);
    if (subject === undefined) {
      throw new Error(`fact run: the step's roster has no organism "${organism.id}"`);
    }
    return { seed, step, subject };
  });
  const totalGenerations = seeds.length * FACT_HORIZON;

  const finished: SeedFacts[] = [];
  let current: SeedRun | null = null;
  let completedGenerations = 0;

  function startSeed(index: number): SeedRun {
    const { seed, step, subject } = seeds[index];
    const initial = createGrid(width, height);
    createSoup(width, height, fillPercent, seed).forEach((live, cell) => {
      if (live === 1) initial.occupant[cell] = subject;
    });
    return createSeedRun({ initial, step, subject });
  }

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
        current ??= startSeed(finished.length);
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

    facts(): GridFacts {
      if (finished.length < seeds.length) {
        throw new Error('facts: the run is not done, advance it first');
      }
      return {
        extinction: finished.map((seed) => seed.extinction),
        trend: majorityTrend(finished.map((seed) => seed.trend)),
        oscillation: finished.map((seed) => seed.oscillation),
        // One roster, so one ceiling: every seed's step reports the same `maxRelevantAge`.
        maxAge: maxAgeValue(
          Math.max(...finished.map((seed) => seed.highestAge)),
          seeds[0].step.maxRelevantAge,
        ),
      };
    },
  };
}

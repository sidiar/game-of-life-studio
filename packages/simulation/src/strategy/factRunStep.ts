import type { FactRunOrganism, FactRunStep } from '../facts/types';
import { compileSession } from '../session/compileEvaluators';
import type { Rng } from './rng';
import { activeStrategy } from './threePhaseStep';
import type { SimulationDeps } from './threePhaseStep';

/**
 * The active strategy as the fact runner's step. It lives on the strategy's side of the seam
 * because the runner never imports three-phase code (RFC-009 Decision 6). Story 8.10's counting
 * step replaces it as the default without a change to the runner.
 *
 * ⚠️ A function declaration, not `const createActiveFactRunStep: CreateFactRunStep = …`. The battle
 * routes load the three-phase code lazily and import the main barrel statically; written as a const,
 * Turbopack moved that code into their first-load JS (+1.1 KB gzipped on three routes, measured with
 * `npm run bundle:check`) although no route uses this export.
 *
 * ⚠️ The roster is copied. A fact run spans many frames, and Phase 3 reads `dominance` off the
 * roster at every step: with the caller's own objects, a Dominance edited between two slices would
 * give facts of two different organisms, while the rules, compiled here once, stayed the old ones.
 *
 * @throws RuleCompilationError from `compileSession`, unchanged.
 */
export function createActiveFactRunStep(
  organisms: readonly FactRunOrganism[],
  rng: Rng,
): FactRunStep {
  const session = compileSession(organisms);
  const roster = organisms.map(({ dominance }) => ({ dominance }));
  const deps: SimulationDeps = { ...session, organisms: roster, rng };
  return {
    step: (source, destination) => activeStrategy(source, destination, deps),
    maxRelevantAge: session.maxRelevantAge,
    refById: session.refById,
  };
}

// The fact runner (RFC-009 Decision 6): an organism alone, on seeded soups, measured by the
// definitions in `factDefinitions.ts`. Reached through `@gol/simulation/facts` only, so that no
// route's static import graph names it.
import { assertProtocol, createSeedQueue, gridFacts, planSeeds } from './protocolRun';
import type { BehaviourRun, BehaviourRunInput } from './types';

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
  const seeds = planSeeds({ protocol, roster: [organism], createStep, share: (soup) => [soup] });
  const queue = createSeedQueue(seeds);
  return {
    advance: queue.advance,
    facts: () => gridFacts(queue.finished(), seeds[0].step.maxRelevantAge),
  };
}

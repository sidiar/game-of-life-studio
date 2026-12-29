// The whole of one organism's `MeasuredFacts` (RFC-009 Decision 6): the solo run and, when a rule
// looks at other organisms, a second run on the same soups beside a rival.
import { assertProtocol, createSeedQueue, gridFacts, planSeeds } from './protocolRun';
import type { PlannedSeed } from './protocolRun';
import { needsRivalRun, reservedRivalId, splitSoup } from './rivalRun';
import { deriveRuleFacts, ruleShapes } from './ruleFacts';
import type { SeedFacts } from './seedRun';
import type {
  CountingStep,
  FactMeasurement,
  FactMeasurementInput,
  MeasuredFacts,
  RunFacts,
  StrategyAnalysis,
} from './types';

/** Every seed's step counted the same rules, so the first record has all the keys. */
function sumCounts(counts: readonly Record<string, number>[]): Record<string, number> {
  return Object.fromEntries(
    Object.keys(counts[0]).map((id) => [id, counts.reduce((sum, seed) => sum + seed[id], 0)]),
  );
}

/**
 * A measurement advanced in slices of any size, like `createBehaviourRun`.
 *
 * ⚠️ Everything read later is taken here: both runs' steps are compiled and the rules' shapes copied,
 * so an organism edited between two slices is measured as it was, and invalid rules throw now.
 *
 * @throws Error on an invalid protocol, and `RuleCompilationError` on invalid rules.
 */
export function createFactMeasurement({
  organism,
  protocol,
  analysis,
  rival,
}: FactMeasurementInput): FactMeasurement {
  assertProtocol(protocol);
  const { rivalSplitSeed } = protocol;
  const organismId = organism.id;
  const rivalId = rival.id;

  // Called on the analysis, never detached from it: the contract is a method, and an implementation
  // that reads `this` would otherwise throw here.
  const createStep: StrategyAnalysis['createCountingStep'] = (organisms, rng) =>
    analysis.createCountingStep(organisms, rng);

  // First: compiling validates the rules, and the lines below read them.
  const solo = planSeeds({
    protocol,
    roster: [organism],
    createStep,
    share: (soup) => [soup],
  });
  const rules = ruleShapes(organism.survivalRules);

  // The subject first, the rival second: a tie-break picks by roster position, so the order is part
  // of the measurement.
  const beside = needsRivalRun(organism.survivalRules, rivalId)
    ? planSeeds({
        protocol,
        roster: [
          organism,
          organismId === rivalId
            ? { ...rival, id: reservedRivalId(organism.survivalRules, rivalId) }
            : rival,
        ],
        createStep,
        share: (soup) => splitSoup(soup, rivalSplitSeed),
      })
    : [];
  const queue = createSeedQueue([...solo, ...beside]);

  const runFacts = (
    seeds: readonly PlannedSeed<CountingStep>[],
    finished: readonly SeedFacts[],
  ): RunFacts => ({
    ...gridFacts(finished, seeds[0].step.maxRelevantAge),
    ruleFired: sumCounts(seeds.map(({ step }) => step.ruleFired(organismId))),
  });

  return {
    advance: queue.advance,
    facts(): MeasuredFacts {
      const finished = queue.finished();
      const soloFacts = runFacts(solo, finished.slice(0, solo.length));
      const rivalFacts =
        beside.length > 0 ? runFacts(beside, finished.slice(solo.length)) : undefined;
      return {
        solo: soloFacts,
        // No key at all without a rival run: an absent run is not a run that measured nothing.
        ...(rivalFacts && { withRival: rivalFacts }),
        ...deriveRuleFacts({
          rules,
          organismId,
          rivalId,
          solo: soloFacts.ruleFired,
          withRival: rivalFacts?.ruleFired,
        }),
      };
    },
  };
}

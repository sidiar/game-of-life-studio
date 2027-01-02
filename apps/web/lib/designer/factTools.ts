import { FACT_RUN_PROTOCOL } from '@gol/designer';
import {
  createActiveFactRunStep,
  type BehaviourRun,
  type FactMeasurement,
  type FactMeasurementInput,
  type FactRunOrganism,
  type RuleWarning,
  type RuleWarningId,
  type StrategyAnalysis,
  type SurvivalRules,
} from '@gol/simulation';

export interface FactTools {
  /** The active strategy's analysis is already in it. */
  createFactMeasurement(input: Omit<FactMeasurementInput, 'analysis'>): FactMeasurement;
  /** The organism alone, by the protocol: what a claim is compared with (RFC-009 Decision 5). */
  createSoloRun(organism: FactRunOrganism): BehaviourRun;
  /**
   * `selfId` is the organism's own library id, `null` for a draft that has none yet. `only` asks for
   * some of the warnings, and the others are not paid for.
   */
  checkRules(
    rules: SurvivalRules,
    selfId: string | null,
    only?: readonly RuleWarningId[],
  ): RuleWarning[];
}

/**
 * The fact runner and the rule checks, fetched on first use: the only place the app names these two
 * subpaths, and always by `import()` (RFC-009 Decision 10).
 *
 * Rejects when a chunk cannot be fetched, which stays so until a reload (`lib/designerFactory.ts`):
 * a state for the caller to show, not something to try again.
 */
export async function loadFactTools(): Promise<FactTools> {
  const [facts, { activeStrategyAnalysis }] = await Promise.all([
    import('@gol/simulation/facts'),
    import('@gol/simulation/analysis'),
  ]);
  const analysis: StrategyAnalysis = activeStrategyAnalysis;
  return {
    createFactMeasurement: (input) => facts.createFactMeasurement({ ...input, analysis }),
    createSoloRun: (organism) =>
      facts.createBehaviourRun({
        organism,
        protocol: FACT_RUN_PROTOCOL,
        createStep: createActiveFactRunStep,
      }),
    checkRules: (rules, selfId, only) => facts.checkRules(rules, selfId, analysis, only),
  };
}

import type {
  FactMeasurement,
  FactMeasurementInput,
  RuleWarning,
  StrategyAnalysis,
  SurvivalRules,
} from '@gol/simulation';

export interface FactTools {
  /** The active strategy's analysis is already in it. */
  createFactMeasurement(input: Omit<FactMeasurementInput, 'analysis'>): FactMeasurement;
  /** `selfId` is the organism's own library id, `null` for a draft that has none yet. */
  checkRules(rules: SurvivalRules, selfId: string | null): RuleWarning[];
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
    checkRules: (rules, selfId) => facts.checkRules(rules, selfId, analysis),
  };
}

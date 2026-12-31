import type { DesignerAbortSignal, DesignerOutcome, DesignerRequestType } from '@gol/designer';
import type { EndpointDesigner } from '../../src/dispatch';
import type { TokenUsage } from '../../src/ledger/cost';

// The contract a case group fulfils. A story adds its own beside `names.ts` and
// names it in `catalogue.ts`; the runner, the gate and the report need no edit for it.

/** The sections of `eval-cases.md`, by the letter their case ids start with. */
export type GroupLetter = 'B' | 'C' | 'O' | 'R' | 'N' | 'E' | 'D';

/** One model call, as the provider designer reported it. */
export interface CallMetrics {
  /** `null` when the call ended without usable token counts: its cost is then not known. */
  usage: TokenUsage | null;
  /** By the version's own price table, as the ledger would settle it. */
  costMicroUsd: number | null;
  /** The most it could have cost: what the gate reserved for it. */
  worstCaseMicroUsd: number;
}

/** One request through the port, measured by the runner. */
export interface RequestMetrics {
  outcome: DesignerOutcome;
  modelCalls: number;
  calls: readonly CallMetrics[];
  latencyMs: number;
}

/** What a case says of its own answer. */
export interface CaseVerdict {
  /**
   * `not_run`: the case reached no verdict. It sent nothing, because an earlier one gave it nothing
   * to start from; or its own code threw, and the requests it had sent by then are still listed.
   * `ok_mismatch`: a Describe's draft that does not measure as it claims, which no wire outcome says.
   */
  outcome: DesignerOutcome | 'ok_mismatch' | 'not_run';
  passed: boolean;
  /** Why it did not pass. */
  failures: readonly string[];
  /** What a person reviews, `null` when there is no answer. A list of strings prints as a list. */
  output: unknown;
  /** For a case that is a whole Describe: its requests and its fact runs, as one wait. */
  latencyMs?: number;
}

export interface CaseResult extends CaseVerdict {
  requests: readonly RequestMetrics[];
}

export interface CaseContext {
  /** The port, bound to the prompt version under test. Every request through it is measured. */
  designer: EndpointDesigner;
  signal: DesignerAbortSignal;
  /** The results of this run's earlier cases, by case id. */
  earlier: ReadonlyMap<string, CaseResult>;
}

export interface EvalCase {
  /** As `eval-cases.md` writes it: `N1`. */
  id: string;
  /** What a person confirms, outside every threshold; empty when nothing. */
  review: string;
  /** The most requests it sends: the run's bound on model calls is made from it. */
  maxRequests: number;
  /**
   * Resolves for every outcome of the model's. It returns no request metrics: the runner measures
   * them, so that a case cannot leave a paid call out of the report.
   */
  run(ctx: CaseContext): Promise<CaseVerdict>;
}

export interface EvalGroup {
  letter: GroupLetter;
  /** Which prompt version the group runs on. */
  requestType: DesignerRequestType;
  threshold: { passes: number; of: number };
  /** In run order. */
  cases: readonly EvalCase[];
}

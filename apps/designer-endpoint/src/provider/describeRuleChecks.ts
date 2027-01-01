import type { DescribeRuleChecks } from '@gol/designer';
import { activeStrategyAnalysis } from '@gol/simulation/analysis';
import { checkRules } from '@gol/simulation/facts';

/**
 * The rule checks `validateDescribeOutput` takes: the endpoint decides the schema repair with that
 * validator, so it needs them here (RFC-009 Decisions 4 and 7).
 *
 * ⚠️ The only module of the Worker that reaches either entry, for these two names alone (lint, the
 * import graph pin and `boundary:check` hold it). The Worker still never runs a fact run (RFC-009
 * Decisions 1 and 6). `only` goes through as given: a wider question costs CPU for warnings nobody
 * reads, `shadowedByDie` by far the dearest.
 */
export const describeRuleChecks: DescribeRuleChecks = (rules, selfId, only) =>
  checkRules(rules, selfId, activeStrategyAnalysis, only);

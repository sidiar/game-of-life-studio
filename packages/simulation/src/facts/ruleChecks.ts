// The rule checks (RFC-009 Decision 7): what an organism's rules can do, read off the rules, with no
// simulation. Two warnings are true under any strategy and live here; the ones that rest on a
// strategy's precedence come from its analysis companion, received like the counting step.
import { matchesSome, ruleSubjects } from '../gol/ruleSubjects';
import type { SurvivalRules } from '../gol/survivalRules';
import type { RuleWarning, StrategyAnalysis } from './types';

/**
 * `unsatisfiable` in rule order, then `noBornRule`, then the companion's warnings in its order. One
 * entry is what one sentence names.
 *
 * ⚠️ The rules are expected to have passed `validateSurvivalRules`, as a parsed organism's have. That
 * sweep is not repeated here: a condition the operators cannot compare is never met, so its rule is
 * reported `unsatisfiable`, but a number the sweep refuses (an age of 2.5) is taken as written.
 *
 * @param selfId the organism's own library id, or null for a draft that has none yet.
 */
export function checkRules(
  rules: SurvivalRules,
  selfId: string | null,
  analysis: StrategyAnalysis,
): RuleWarning[] {
  const warnings: RuleWarning[] = rules
    .filter((rule) => !matchesSome(rule, ruleSubjects([rule], selfId)))
    .map(({ id }) => ({ warning: 'unsatisfiable', ruleIds: [id] }));
  // A reading of the rule list: a Born rule that can never match still counts, and has its own entry.
  if (!rules.some(({ payload }) => payload.action === 'born')) {
    warnings.push({ warning: 'noBornRule', ruleIds: [] });
  }
  // Called on the analysis, never detached from it: the contract is a method.
  return [...warnings, ...analysis.checkRules(rules, selfId)];
}

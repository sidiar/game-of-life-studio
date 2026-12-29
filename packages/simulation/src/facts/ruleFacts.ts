// The three rule lists of `behaviour-facts.md`, derived from the counts of the two runs (RFC-009
// Decision 6).
import type { Action, SurvivalRules } from '../gol/survivalRules';
import type { MeasuredFacts } from './types';

/** What the derivation reads off a rule. */
export interface RuleShape {
  readonly id: string;
  readonly action: Action;
  /** The library ids its `organismType` conditions name. */
  readonly organismTypes: readonly unknown[];
}

/** A copy, taken at creation: the organism may be edited while its measurement runs. */
export function ruleShapes(rules: SurvivalRules): RuleShape[] {
  return rules.map(({ id, payload, conditions }) => ({
    id,
    action: payload.action,
    organismTypes: conditions
      .filter(({ property }) => property === 'organismType')
      .map(({ pattern }) => pattern),
  }));
}

export interface RuleFactsInput {
  readonly rules: readonly RuleShape[];
  readonly organismId: string;
  readonly rivalId: string;
  /** Rule id → count in the solo run. */
  readonly solo: Readonly<Record<string, number>>;
  /** The same for the rival run, absent when there was none. */
  readonly withRival?: Readonly<Record<string, number>>;
}

/** Each list holds an id once, in the organism's rule order. */
export function deriveRuleFacts({
  rules,
  organismId,
  rivalId,
  solo,
  withRival,
}: RuleFactsInput): Pick<MeasuredFacts, 'neverFired' | 'needsRival' | 'needsTarget'> {
  // Decided by shape: the target is in neither run's roster, so the count is 0 whatever the rule is
  // worth. Born only: a Die or Survive rule acts on the organism's own cells, so one that waits for
  // another organism there never fires in any battle.
  const targeted = new Set(
    rules
      .filter(
        ({ action, organismTypes }) =>
          action === 'born' && organismTypes.some((id) => id !== rivalId && id !== organismId),
      )
      .map(({ id }) => id),
  );

  const neverFired: string[] = [];
  const needsRival: string[] = [];
  const needsTarget: string[] = [];
  for (const id of new Set(rules.map((rule) => rule.id))) {
    // Rules sharing an id share a count, so what fired is asked first: an id is only as dead as the
    // liveliest rule that has it.
    if (solo[id] > 0) continue;
    if (withRival !== undefined && withRival[id] > 0) needsRival.push(id);
    else if (targeted.has(id)) needsTarget.push(id);
    else neverFired.push(id);
  }
  return { neverFired, needsRival, needsTarget };
}

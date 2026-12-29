import {
  MAX_CONDITIONS_PER_RULE,
  MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  MAX_RULE_ID_LENGTH,
  MAX_RULES_PER_ORGANISM,
} from '@gol/designer';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';

/** Why an organism cannot be sent to the designer at all. */
export type DesignerSizeBlock = 'too_many_rules' | 'too_many_conditions' | 'too_large';

/**
 * The one "too large to send" predicate of the Editor's ✨ actions, which must have the same
 * disabled states (`entry-points.md`). Counted on the draft as the user sees it: every rule and
 * every condition row, finished or not.
 *
 * ⚠️ A names request carries no rule ids, and a long one still blocks it: the rule is one for every
 * action. A body over the byte cap is `too_large` as well, but depends on the request type, so each
 * request's builder reports it (`namesRequest.ts`).
 */
export function designerSizeBlock({
  survivalRules,
}: Pick<OrganismDraft, 'survivalRules'>): DesignerSizeBlock | null {
  if (survivalRules.length > MAX_RULES_PER_ORGANISM) return 'too_many_rules';
  if (survivalRules.some((rule) => rule.conditions.length > MAX_CONDITIONS_PER_RULE)) {
    return 'too_many_conditions';
  }
  // Only an imported organism can carry either: the app's own ids are 36 characters long.
  const longId = survivalRules.some(
    (rule) =>
      rule.id.length > MAX_RULE_ID_LENGTH ||
      rule.conditions.some(
        (condition) =>
          condition.property === 'organismType' &&
          condition.pattern.length > MAX_ORGANISM_TYPE_PATTERN_LENGTH,
      ),
  );
  return longId ? 'too_large' : null;
}

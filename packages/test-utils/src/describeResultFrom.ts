import type { DescribeResult } from '@gol/designer';
import type { Organism } from '@gol/domain';

/**
 * An organism as the answer to a `describe` or a `refine`, claiming `claims`. For scripting the fake
 * designer from an organism whose behaviour is known: take the claims from measuring it.
 *
 * What the app mints is left out, the colour too. A generated rule must explain itself (CAP-4) and
 * most fixture rules do not, so an empty summary becomes a fixed one.
 */
export function describeResultFrom(
  { name, dominance, agingEnabled, survivalRules }: Organism,
  claims: DescribeResult['claims'] = [],
): DescribeResult {
  return {
    kind: 'organism',
    name,
    dominance,
    agingEnabled,
    rules: survivalRules.map(({ conditions, payload: { action, summary } }) => ({
      conditions: [...conditions],
      action,
      summary: summary === '' ? `One of the ${action} rules.` : summary,
    })),
    claims: [...claims],
  };
}

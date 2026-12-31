import type { DescribeResult } from '@gol/designer';

/** What the model writes for an organism: a range as an object, which is the provider's format. */
export function asProviderWrites({ rules, ...organism }: DescribeResult): Record<string, unknown> {
  return {
    ...organism,
    rules: rules.map(({ conditions, ...rule }) => ({
      ...rule,
      conditions: conditions.map(({ property, operator, pattern }) => ({
        property,
        operator,
        pattern: Array.isArray(pattern) ? { min: pattern[0], max: pattern[1] } : pattern,
      })),
    })),
  };
}

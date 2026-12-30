import { DescribeResultSchema } from '@gol/designer';
import { CONWAYS_CLASSIC } from '@gol/domain';
import { describe, expect, it } from 'vitest';
import { describeResultFrom } from './describeResultFrom';
import { createFloodOrganism } from './factFixtures';

describe('describeResultFrom', () => {
  it('is a result the wire carries, with the claims it was given', () => {
    const result = describeResultFrom(createFloodOrganism(), [{ fact: 'trend', value: 'grows' }]);
    expect(DescribeResultSchema.parse(result)).toEqual(result);
    expect(result.claims).toEqual([{ fact: 'trend', value: 'grows' }]);
    expect(describeResultFrom(createFloodOrganism()).claims).toEqual([]);
  });

  it('keeps the rules in order, and their own summaries', () => {
    const { rules } = describeResultFrom(CONWAYS_CLASSIC);
    expect(rules).toEqual(
      CONWAYS_CLASSIC.survivalRules.map(({ conditions, payload }) => ({ conditions, ...payload })),
    );
  });
});

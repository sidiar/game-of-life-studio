import type { SurvivalRule } from '@gol/simulation';
import { describe, expect, it } from 'vitest';
import { describeRuleChecks } from './describeRuleChecks';

const rule = (
  id: string,
  action: SurvivalRule['payload']['action'],
  ...conditions: SurvivalRule['conditions']
): SurvivalRule => ({ id, contentHash: id, conditions, payload: { summary: '', action } });
const RULES = [
  rule('never', 'born', { property: 'neighborCount', operator: 'gt', pattern: 8 }),
  rule('foreign', 'die', { property: 'cellState', operator: 'eq', pattern: 'occupied' }),
  rule('rebirth', 'born', { property: 'cellState', operator: 'eq', pattern: 'alive' }),
  rule('self', 'survive', { property: 'organismType', operator: 'eq', pattern: 'me' }),
];

describe('describeRuleChecks', () => {
  it('answers what it is asked and no more', () => {
    expect(describeRuleChecks(RULES, 'me', ['unsatisfiable', 'notOwnCell'])).toEqual([
      { warning: 'unsatisfiable', ruleIds: ['never'] },
      { warning: 'notOwnCell', ruleIds: ['foreign'] },
    ]);
    expect(describeRuleChecks(RULES, 'me', ['bornOnLiving'])).toEqual([
      { warning: 'bornOnLiving', ruleIds: ['rebirth'] },
    ]);
  });

  it('passes the organism’s own id on', () => {
    expect(describeRuleChecks(RULES, null, ['notOwnCell'])).toEqual([
      { warning: 'notOwnCell', ruleIds: ['foreign'] },
      { warning: 'notOwnCell', ruleIds: ['self'] },
    ]);
  });
});

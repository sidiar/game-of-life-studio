import {
  MAX_CONDITIONS_PER_RULE,
  MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  MAX_RULE_ID_LENGTH,
  MAX_RULES_PER_ORGANISM,
} from '@gol/designer';
import { describe, expect, it } from 'vitest';
import type { ConditionDraft } from '@/lib/organisms/conditionDraft';
import type { RuleDraft } from '@/lib/organisms/ruleDraft';
import { designerSizeBlock, type DesignerSizeBlock } from './designerSize';

const rowsOf = (count: number): ConditionDraft[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `c${i}`,
    // Not finished: a row counts all the same.
    property: 'age',
    operator: 'eq',
    pattern: '',
  }));
const target = (pattern: string): ConditionDraft => ({
  id: 'c',
  property: 'organismType',
  operator: 'eq',
  pattern,
});
const rule = (conditions: ConditionDraft[] = [], id = 'r'): RuleDraft => ({
  id,
  conditions,
  payload: { summary: '', action: 'born' },
});
const rules = (count: number) => Array.from({ length: count }, (_, i) => rule([], `r${i}`));

describe('designerSizeBlock', () => {
  it.each<[string, RuleDraft[], DesignerSizeBlock | null]>([
    ['no rules', [], null],
    ['50 rules', rules(MAX_RULES_PER_ORGANISM), null],
    ['51 rules', rules(MAX_RULES_PER_ORGANISM + 1), 'too_many_rules'],
    ['8 conditions', [rule(rowsOf(MAX_CONDITIONS_PER_RULE))], null],
    ['9 conditions', [rule(), rule(rowsOf(MAX_CONDITIONS_PER_RULE + 1))], 'too_many_conditions'],
    ['a rule id of 128', [rule([], 'x'.repeat(MAX_RULE_ID_LENGTH))], null],
    ['a rule id of 129', [rule([], 'x'.repeat(MAX_RULE_ID_LENGTH + 1))], 'too_large'],
    ['a pattern of 128', [rule([target('x'.repeat(MAX_ORGANISM_TYPE_PATTERN_LENGTH))])], null],
    [
      'a pattern of 129',
      [rule([target('x'.repeat(MAX_ORGANISM_TYPE_PATTERN_LENGTH + 1))])],
      'too_large',
    ],
    [
      'too many rules, one with too many conditions',
      [...rules(MAX_RULES_PER_ORGANISM), rule(rowsOf(MAX_CONDITIONS_PER_RULE + 1))],
      'too_many_rules',
    ],
    [
      'too many rules and a long id: the count is what the user can see',
      [...rules(MAX_RULES_PER_ORGANISM), rule([], 'x'.repeat(MAX_RULE_ID_LENGTH + 1))],
      'too_many_rules',
    ],
  ])('%s', (_label, survivalRules, expected) => {
    expect(designerSizeBlock({ survivalRules })).toBe(expected);
  });
});

import {
  createConwayHunter,
  createEditedConway,
  createForeignSurvivorConway,
  createLongLivedConway,
  createRebornConway,
  createShadowedOrganism,
  createSquatterConway,
  createSurroundedConway,
  createTakeoverConway,
  createTargetingConway,
  createThinnedOrganism,
  CONWAYS_CLASSIC,
} from '@gol/test-utils';
import { describe, expect, it } from 'vitest';
import type { SurvivalRule } from '../gol/survivalRules';
import { checkThreePhaseRules } from './threePhaseRuleChecks';

type Conditions = SurvivalRule['conditions'];
const make =
  (action: SurvivalRule['payload']['action']) =>
  (id: string, ...conditions: Conditions): SurvivalRule => ({
    id,
    contentHash: id,
    conditions,
    payload: { summary: '', action },
  });
const born = make('born');
const survive = make('survive');
const die = make('die');

const state = (pattern: 'empty' | 'alive' | 'occupied') =>
  ({ property: 'cellState', operator: 'eq', pattern }) as const;
const onCellsOf = (pattern: string) =>
  ({ property: 'organismType', operator: 'eq', pattern }) as const;
const neighbors = (operator: 'eq' | 'gte' | 'lte', pattern: number) =>
  ({ property: 'neighborCount', operator, pattern }) as const;
const between = (low: number, high: number) =>
  ({ property: 'neighborCount', operator: 'range', pattern: [low, high] }) as const;
const age = (operator: 'gte' | 'eq', pattern: number) =>
  ({ property: 'age', operator, pattern }) as const;

const checkOrganism = ({
  survivalRules,
  id,
}: {
  survivalRules: readonly SurvivalRule[];
  id: string;
}) => checkThreePhaseRules(survivalRules, id);
const warnings = (rules: readonly SurvivalRule[]) => checkThreePhaseRules(rules, 'me');
const BIRTH = born('born', state('empty'), neighbors('eq', 3));

describe('shadowedByDie', () => {
  it('reports the Survive rule a Die rule always takes first (E4)', () => {
    expect(checkOrganism(createShadowedOrganism())).toEqual([
      {
        warning: 'shadowedByDie',
        ruleIds: ['fact-rule-shadowed-survive', 'fact-rule-shadowed-die'],
      },
    ]);
  });

  it('does not report a cell that can lose neighbours and survive (E11)', () => {
    expect(checkOrganism(createThinnedOrganism())).toEqual([]);
  });

  const low = die('low', between(2, 4));
  const high = die('high', neighbors('gte', 5));
  const kept = survive('kept', between(2, 3));

  it('reports a rule several Die rules cover only together', () => {
    expect(warnings([low, high, kept, BIRTH])).toEqual([
      { warning: 'shadowedByDie', ruleIds: ['kept', 'low', 'high'] },
    ]);
    expect(warnings([low, kept, BIRTH])).toEqual([]);
    expect(warnings([high, kept, BIRTH])).toEqual([]);
  });

  it('lists only the Die rules that are first to match', () => {
    const late = die('late', neighbors('gte', 6));
    expect(warnings([low, high, late, kept, BIRTH])).toEqual([
      { warning: 'shadowedByDie', ruleIds: ['kept', 'low', 'high'] },
    ]);
  });

  it('compares ages', () => {
    const old = die('old', age('gte', 3));
    expect(warnings([old, survive('s', age('gte', 5))])).toEqual([
      { warning: 'shadowedByDie', ruleIds: ['s', 'old'] },
    ]);
    expect(warnings([old, survive('s', age('gte', 2))])).toEqual([]);
  });

  it('covers rivals nearby', () => {
    const always = die('always', {
      property: 'occupantNeighborCount',
      operator: 'gte',
      pattern: 0,
    });
    expect(warnings([always, survive('s', state('alive'), neighbors('eq', 2))])).toEqual([
      { warning: 'shadowedByDie', ruleIds: ['s', 'always'] },
    ]);
  });

  it('reports nothing without a Die rule', () => {
    expect(warnings([kept])).toEqual([]);
  });

  it('names a shared id once', () => {
    const rules = [die('same', neighbors('gte', 0)), survive('same', state('alive'))];
    expect(warnings(rules)).toEqual([{ warning: 'shadowedByDie', ruleIds: ['same'] }]);
  });

  it.each([createSurroundedConway(), createLongLivedConway(100), CONWAYS_CLASSIC])(
    'leaves $name alone',
    (organism) => {
      expect(checkOrganism(organism)).toEqual([]);
    },
  );
});

describe('asked for some warnings only', () => {
  // The shadow check reads the Die rules once more per age, on behalf of a Survive rule. Nothing else
  // reads a rule for another rule, so an equal number of reads means it did not run.
  it('does not run the shadow check unless `shadowedByDie` is asked for', () => {
    let reads = 0;
    const die1 = die('d', neighbors('gte', 2));
    const watched: SurvivalRule = {
      ...die1,
      get conditions() {
        reads++;
        return die1.conditions;
      },
    };
    const rules = [survive('s', state('alive'), neighbors('eq', 2)), watched];
    const readsFor = (check: () => unknown) => {
      reads = 0;
      check();
      return reads;
    };
    const alone = readsFor(() => checkThreePhaseRules([watched], 'me', ['notOwnCell']));
    const beside = readsFor(() =>
      checkThreePhaseRules(rules, 'me', ['unsatisfiable', 'notOwnCell']),
    );
    expect(beside).toBe(alone);
    expect(readsFor(() => checkThreePhaseRules(rules, 'me'))).toBeGreaterThan(alone);

    expect(checkThreePhaseRules(rules, 'me')).toEqual([
      { warning: 'shadowedByDie', ruleIds: ['s', 'd'] },
    ]);
    expect(checkThreePhaseRules(rules, 'me', ['unsatisfiable', 'notOwnCell'])).toEqual([]);
  });

  it('reads no rule at all when none of its warnings is asked for', () => {
    const unread = new Proxy(BIRTH.conditions, {
      get() {
        throw new Error('read');
      },
    });
    const rules = [born('b', state('alive')), survive('s', state('empty'))].map((rule) => ({
      ...rule,
      conditions: unread,
    }));
    expect(checkThreePhaseRules(rules, 'me', ['unsatisfiable', 'noBornRule'])).toEqual([]);
    expect(() => checkThreePhaseRules(rules, 'me')).toThrow('read');
  });
});

describe('notOwnCell', () => {
  it.each([
    [createSquatterConway(), 'fact-rule-squatter-survive'],
    [createForeignSurvivorConway(), 'fact-rule-foreign-survive'],
  ])('reports the Survive rule of $name', (organism, ruleId) => {
    expect(checkOrganism(organism)).toEqual([{ warning: 'notOwnCell', ruleIds: [ruleId] }]);
  });

  it('reports a Die rule on empty cells', () => {
    expect(warnings([die('d', state('empty'))])).toEqual([
      { warning: 'notOwnCell', ruleIds: ['d'] },
    ]);
  });

  it('counts the organism’s own id as its own cell', () => {
    const rules = [die('d', onCellsOf('me'))];
    expect(checkThreePhaseRules(rules, 'me')).toEqual([]);
    expect(checkThreePhaseRules(rules, null)).toEqual([{ warning: 'notOwnCell', ruleIds: ['d'] }]);
  });

  it('leaves a rule no cell can meet to `unsatisfiable`', () => {
    const impossible = neighbors('gte', 9);
    expect(
      warnings([die('d', impossible), survive('s', impossible), born('b', impossible)]),
    ).toEqual([]);
  });
});

describe('bornOnLiving', () => {
  const found = [{ warning: 'bornOnLiving', ruleIds: ['b'] }];

  it('reports a Born rule that requires a living cell', () => {
    expect(warnings([born('b', state('alive'))])).toEqual(found);
  });

  it('reports a Born rule that names the organism itself', () => {
    expect(warnings([born('b', onCellsOf('me'))])).toEqual(found);
    expect(checkThreePhaseRules([born('b', onCellsOf('me'))], null)).toEqual([]);
  });

  it('reports the rebirth rule by id only when the id is the organism’s', () => {
    const { survivalRules, id } = createRebornConway();
    expect(checkThreePhaseRules(survivalRules, id)).toEqual([
      { warning: 'bornOnLiving', ruleIds: ['fact-rule-reborn-born'] },
    ]);
    expect(checkThreePhaseRules(survivalRules, null)).toEqual([]);
    expect(checkThreePhaseRules(survivalRules, 'another')).toEqual([]);
  });

  it('reports only the self-targeting rule of the edited Conway', () => {
    expect(checkOrganism(createEditedConway())).toEqual([
      { warning: 'bornOnLiving', ruleIds: ['fact-rule-edited-reborn'] },
    ]);
  });

  it.each([createTakeoverConway(), createTargetingConway(), createConwayHunter()])(
    'leaves $name, born on others, alone',
    (organism) => {
      expect(checkOrganism(organism)).toEqual([]);
    },
  );
});

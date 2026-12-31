import {
  CONWAYS_CLASSIC,
  createConwayHunter,
  createEditedConway,
  createForeignSurvivorConway,
  createLongLivedConway,
  createMisreadOrganism,
  createRebornConway,
  createRulelessOrganism,
  createSeedsOrganism,
  createShadowedOrganism,
  createSquatterConway,
  createStatueOrganism,
  createSurroundedConway,
  createTakeoverConway,
  createTargetingConway,
  createThinnedOrganism,
} from '@gol/test-utils';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SurvivalRule } from '../gol/survivalRules';
import { activeStrategyAnalysis } from '../strategy/strategyAnalysis';
import { ruleArb } from '../testSupport/ruleArbitraries';
import { createFactMeasurement } from './factMeasurement';
import { checkRules } from './ruleChecks';
import type { FactRunProtocol, RuleWarning, RuleWarningId, StrategyAnalysis } from './types';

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
const is = (
  property: 'neighborCount' | 'occupantNeighborCount' | 'age',
  operator: 'eq' | 'gt' | 'lt' | 'gte' | 'lte',
  pattern: number,
) => ({ property, operator, pattern }) as const;
const neighbors = (operator: 'eq' | 'gt' | 'gte', pattern: number) =>
  is('neighborCount', operator, pattern);

const check = (rules: readonly SurvivalRule[], selfId: string | null = 'me') =>
  checkRules(rules, selfId, activeStrategyAnalysis);
const checkOrganism = (organism: { id: string; survivalRules: readonly SurvivalRule[] }) =>
  check(organism.survivalRules, organism.id);

describe('checkRules', () => {
  it.each([
    CONWAYS_CLASSIC,
    createSeedsOrganism(),
    createThinnedOrganism(),
    createSurroundedConway(),
    createLongLivedConway(100),
    createTakeoverConway(),
    createTargetingConway(),
    createConwayHunter(),
  ])('finds nothing in $name', (organism) => {
    expect(checkOrganism(organism)).toEqual([]);
  });

  // The whole result, so that neither half adds a warning to a rule the other one reports.
  it.each<[{ id: string; survivalRules: readonly SurvivalRule[]; name: string }, RuleWarning]>([
    [
      createShadowedOrganism(),
      {
        warning: 'shadowedByDie',
        ruleIds: ['fact-rule-shadowed-survive', 'fact-rule-shadowed-die'],
      },
    ],
    [createSquatterConway(), { warning: 'notOwnCell', ruleIds: ['fact-rule-squatter-survive'] }],
    [
      createForeignSurvivorConway(),
      { warning: 'notOwnCell', ruleIds: ['fact-rule-foreign-survive'] },
    ],
    [createRebornConway(), { warning: 'bornOnLiving', ruleIds: ['fact-rule-reborn-born'] }],
    [createEditedConway(), { warning: 'bornOnLiving', ruleIds: ['fact-rule-edited-reborn'] }],
  ])('finds one thing only in $0.name', (organism, warning) => {
    expect(checkOrganism(organism)).toEqual([warning]);
  });

  const BIRTH = born('born', state('empty'), neighbors('eq', 3));

  it('reports a rule several Die rules shadow only together, crediting the first to match', () => {
    const low = die('low', { property: 'neighborCount', operator: 'range', pattern: [2, 4] });
    const high = die('high', neighbors('gte', 5));
    const late = die('late', neighbors('gte', 6));
    const kept = survive('kept', { property: 'neighborCount', operator: 'range', pattern: [2, 3] });
    const found = [{ warning: 'shadowedByDie', ruleIds: ['kept', 'low', 'high'] }];
    expect(check([low, high, kept, BIRTH])).toEqual(found);
    expect(check([low, high, late, kept, BIRTH])).toEqual(found);
    expect(check([low, kept, BIRTH])).toEqual([]);
    expect(check([high, kept, BIRTH])).toEqual([]);
  });

  const shadowedBy = (id: string) => [{ warning: 'shadowedByDie', ruleIds: ['s', id] }];

  it('compares ages and rival counts in a shadow', () => {
    const old = die('old', is('age', 'gte', 3));
    const always = die('always', is('occupantNeighborCount', 'gte', 0));
    expect(check([old, survive('s', is('age', 'gte', 5)), BIRTH])).toEqual(shadowedBy('old'));
    expect(check([old, survive('s', is('age', 'gte', 2)), BIRTH])).toEqual([]);
    expect(check([always, survive('s', state('alive')), BIRTH])).toEqual(shadowedBy('always'));
  });

  it('reads the organism’s own id as its own cell, and a draft without one as naming nobody', () => {
    const onEmpty = [die('d', state('empty')), BIRTH];
    const onSelf = [die('d', onCellsOf('me')), BIRTH];
    const notOwn = [{ warning: 'notOwnCell', ruleIds: ['d'] }];
    expect(check(onEmpty)).toEqual(notOwn);
    expect(check(onSelf)).toEqual([]);
    expect(check(onSelf, null)).toEqual(notOwn);
    expect(check(createRebornConway().survivalRules, null)).toEqual([]);
    expect(check(createRebornConway().survivalRules, 'another')).toEqual([]);
  });

  it.each([createRulelessOrganism(), createStatueOrganism()])(
    'finds only the missing Born rule in $name',
    (organism) => {
      expect(checkOrganism(organism)).toEqual([{ warning: 'noBornRule', ruleIds: [] }]);
    },
  );

  it('reports the misread rules of E8, each with its own id', () => {
    expect(checkOrganism(createMisreadOrganism())).toEqual([
      { warning: 'unsatisfiable', ruleIds: ['fact-rule-misread-survive'] },
      { warning: 'bornOnLiving', ruleIds: ['fact-rule-misread-born'] },
    ]);
  });

  const IMPOSSIBLE: [string, Conditions][] = [
    ['nine neighbours', [neighbors('gt', 8)]],
    ['two different counts', [neighbors('eq', 2), neighbors('eq', 3)]],
    ['a range outside 0-8', [{ property: 'neighborCount', operator: 'range', pattern: [9, 12] }]],
    ['ten neighbours in all', [neighbors('eq', 5), is('occupantNeighborCount', 'eq', 5)]],
    ['empty and alive', [state('empty'), state('alive')]],
    ['an occupant of an empty cell', [state('empty'), onCellsOf('other')]],
    ['another id on an own cell', [state('alive'), onCellsOf('other')]],
    ['its own id on a rival cell', [state('occupied'), onCellsOf('me')]],
    ['two occupants', [onCellsOf('other'), onCellsOf('third')]],
    ['an aged empty cell', [state('empty'), is('age', 'gte', 1)]],
    ['no age between', [is('age', 'gt', 5), is('age', 'lt', 6)]],
    // Invalid rules fail closed rather than throw: the sweep is the caller's.
    ['a string for a number', [{ property: 'neighborCount', operator: 'gte', pattern: '2' }]],
  ];

  it.each(IMPOSSIBLE)('reports %s as unsatisfiable, and as nothing else', (_, conditions) => {
    for (const action of [born, survive, die]) {
      const found = check([action('x', ...conditions)]).filter((w) => w.ruleIds.includes('x'));
      expect(found).toEqual([{ warning: 'unsatisfiable', ruleIds: ['x'] }]);
    }
  });

  const POSSIBLE: [string, Conditions][] = [
    ['an age between', [is('age', 'gt', 5), is('age', 'lt', 7)]],
    ['a very old cell', [is('age', 'eq', 65534)]],
    ['eight neighbours in all', [neighbors('eq', 4), is('occupantNeighborCount', 'eq', 4)]],
    ['a new empty cell', [state('empty'), is('age', 'eq', 0)]],
  ];

  it.each(POSSIBLE)('does not report %s as unsatisfiable', (_, conditions) => {
    expect(check([born('x', ...conditions)]).map((w) => w.warning)).not.toContain('unsatisfiable');
  });

  it('counts an unsatisfiable Born rule as a Born rule', () => {
    expect(check([born('b', neighbors('gt', 8))])).toEqual([
      { warning: 'unsatisfiable', ruleIds: ['b'] },
    ]);
  });

  const never = neighbors('gt', 8);
  const shadowing = die('die', neighbors('gte', 2));
  const shadowed = survive('shadowed', state('alive'), neighbors('eq', 2));

  const everyFinding = [
    shadowed,
    born('rebirth', state('alive')),
    born('never-1', never),
    survive('squatter', state('occupied')),
    shadowing,
    die('never-2', never),
  ];

  it('orders its findings: unsatisfiable, then the companion’s, each in rule order', () => {
    expect(check(everyFinding)).toEqual([
      { warning: 'unsatisfiable', ruleIds: ['never-1'] },
      { warning: 'unsatisfiable', ruleIds: ['never-2'] },
      { warning: 'notOwnCell', ruleIds: ['squatter'] },
      { warning: 'bornOnLiving', ruleIds: ['rebirth'] },
      { warning: 'shadowedByDie', ruleIds: ['shadowed', 'die'] },
    ]);
  });

  it('puts noBornRule after unsatisfiable and before the companion’s', () => {
    const rules = [shadowed, survive('squatter', state('occupied')), shadowing, die('n', never)];
    expect(check(rules).map((w) => w.warning)).toEqual([
      'unsatisfiable',
      'noBornRule',
      'notOwnCell',
      'shadowedByDie',
    ]);
  });

  it('passes the asked warnings on to the analysis', () => {
    const asked: unknown[] = [];
    const recording: StrategyAnalysis = {
      createCountingStep: activeStrategyAnalysis.createCountingStep,
      checkRules: (_rules, _selfId, only) => {
        asked.push(only);
        return [];
      },
    };
    checkRules(everyFinding, 'me', recording, ['unsatisfiable', 'notOwnCell']);
    checkRules(everyFinding, 'me', recording);
    expect(asked).toEqual([['unsatisfiable', 'notOwnCell'], undefined]);
  });

  it('checks two rules that share an id as two rules', () => {
    expect(check([born('b', never), born('b', never)])).toEqual([
      { warning: 'unsatisfiable', ruleIds: ['b'] },
      { warning: 'unsatisfiable', ruleIds: ['b'] },
    ]);
  });

  it('shares no array between two results', () => {
    const first = check(everyFinding);
    const second = structuredClone(first);
    for (const { ruleIds } of first) ruleIds.push('changed by the caller');
    first.length = 0;
    expect(check(everyFinding)).toEqual(second);
  });

  it('returns new arrays and leaves a frozen organism as it was', () => {
    const before = structuredClone(CONWAYS_CLASSIC);
    expect(Object.isFrozen(CONWAYS_CLASSIC.survivalRules[0].conditions)).toBe(true);
    const first = checkOrganism(CONWAYS_CLASSIC);
    expect(checkOrganism(CONWAYS_CLASSIC)).not.toBe(first);
    expect(CONWAYS_CLASSIC).toEqual(before);
  });

  it('calls checkRules on the analysis it was given, not detached from it', () => {
    const delegating = {
      inner: activeStrategyAnalysis,
      createCountingStep: activeStrategyAnalysis.createCountingStep,
      checkRules(this: { inner: StrategyAnalysis }, rules, selfId) {
        return this.inner.checkRules(rules, selfId);
      },
    } satisfies StrategyAnalysis & { inner: StrategyAnalysis };
    expect(checkRules([born('b', state('alive'))], 'me', delegating)).toEqual([
      { warning: 'bornOnLiving', ruleIds: ['b'] },
    ]);
  });
});

// Small, so that many rule sets can be measured; the horizon is fixed by the definitions.
const PROTOCOL: FactRunProtocol = {
  width: 12,
  height: 12,
  seeds: [1, 2],
  fillPercent: 35,
  generations: 200,
  tieBreakSeed: 9,
  rivalSplitSeed: 11,
};

// Plain `ruleArb` almost never shadows a rule: one broad or thinning Die rule, one narrow Survive
// rule and a birth that keeps cells coming make both the hit and the near miss common.
const smallCount = fc.integer({ min: 0, max: 4 });
const dieArb = fc.oneof(
  smallCount.map((n) => die('', neighbors('gte', n))),
  smallCount.map((n) => die('', is('neighborCount', 'lte', n))),
);
const surviveArb = fc.oneof(
  smallCount.map((n) => survive('', state('alive'), neighbors('eq', n))),
  smallCount.map((n) => survive('', state('alive'), is('neighborCount', 'lte', n))),
);
const rulesArb = fc
  .tuple(dieArb, surviveArb, fc.array(ruleArb, { maxLength: 3 }))
  .map(([dying, keeping, others]) =>
    [dying, keeping, born('', state('empty'), neighbors('eq', 3)), ...others].map((rule, i) => ({
      ...rule,
      id: `rule-${i}`,
      contentHash: `generated-${i}`,
    })),
  );

describe('checkRules properties (AR-41)', { timeout: 60_000 }, () => {
  const run = (rules: SurvivalRule[]) => {
    const measurement = createFactMeasurement({
      organism: { id: 'org-a', dominance: 50, survivalRules: rules },
      protocol: PROTOCOL,
      analysis: activeStrategyAnalysis,
      rival: { ...CONWAYS_CLASSIC, id: 'org-b' },
    });
    measurement.advance(Infinity);
    return measurement.facts();
  };
  /** The rules a warning says never take effect. */
  const dead = ({ warning, ruleIds }: RuleWarning): string[] => {
    if (warning === 'unsatisfiable' || warning === 'notOwnCell') return ruleIds;
    return warning === 'shadowedByDie' ? [ruleIds[0]] : [];
  };

  it('never calls dead a rule that fires in a measured run', () => {
    // Each warning, and the rival run, must be seen often enough for the property to mean anything.
    const seen = { unsatisfiable: 0, notOwnCell: 0, shadowedByDie: 0, rivalRuns: 0 };
    fc.assert(
      fc.property(rulesArb, (rules) => {
        const found = check(rules, 'org-a');
        for (const { warning } of found) {
          if (warning !== 'noBornRule' && warning !== 'bornOnLiving') seen[warning]++;
        }
        const ids = found.flatMap(dead);
        if (ids.length === 0) return;
        const { solo, withRival } = run(rules);
        if (withRival) seen.rivalRuns++;
        for (const id of ids) {
          expect(solo.ruleFired[id]).toBe(0);
          if (withRival) expect(withRival.ruleFired[id]).toBe(0);
        }
      }),
      { seed: 811, numRuns: 100 },
    );
    expect(seen.unsatisfiable).toBeGreaterThan(30);
    expect(seen.notOwnCell).toBeGreaterThan(10);
    expect(seen.shadowedByDie).toBeGreaterThan(30);
    expect(seen.rivalRuns).toBeGreaterThan(30);
  });

  it('answers a subset with the full answer filtered to it (AC9)', () => {
    const ids: RuleWarningId[] = [
      'shadowedByDie',
      'unsatisfiable',
      'bornOnLiving',
      'notOwnCell',
      'noBornRule',
    ];
    const subsets = Array.from({ length: 2 ** ids.length }, (_, bits) =>
      ids.filter((_, i) => (bits >> i) & 1),
    );
    const seen = new Set<RuleWarningId>();
    // Half of the rule sets lose their Born rules, or `noBornRule` would hardly ever be found.
    const mixedArb = fc
      .tuple(rulesArb, fc.boolean())
      .map(([rules, keepBorn]) =>
        keepBorn ? rules : rules.filter(({ payload }) => payload.action !== 'born'),
      );
    fc.assert(
      fc.property(mixedArb, fc.constantFrom('org-a', 'org-b', null), (rules, selfId) => {
        const full = checkRules(rules, selfId, activeStrategyAnalysis);
        for (const { warning } of full) seen.add(warning);
        for (const only of subsets) {
          expect(checkRules(rules, selfId, activeStrategyAnalysis, only)).toEqual(
            full.filter(({ warning }) => only.includes(warning)),
          );
        }
      }),
      { seed: 813 },
    );
    expect([...seen].sort()).toEqual([...ids].sort());
  });

  it('is deterministic, on the rules and on a copy of them', () => {
    fc.assert(
      fc.property(rulesArb, (rules) => {
        const found = check(rules, 'org-a');
        expect(check(rules, 'org-a')).toEqual(found);
        expect(check(structuredClone(rules), 'org-a')).toEqual(found);
      }),
      { seed: 812 },
    );
  });
});

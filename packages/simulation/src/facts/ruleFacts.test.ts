import { describe, expect, it } from 'vitest';
import type { Action } from '../gol/survivalRules';
import { deriveRuleFacts } from './ruleFacts';
import type { RuleShape } from './ruleFacts';

const shape = (action: Action, ...organismTypes: string[]): RuleShape => ({
  id: 'r',
  action,
  organismTypes,
});
const derive = (rules: RuleShape[], solo: number, withRival?: number) =>
  deriveRuleFacts({
    rules,
    organismId: 'me',
    rivalId: 'rival',
    solo: { r: solo },
    withRival: withRival === undefined ? undefined : { r: withRival },
  });

type Lists = ReturnType<typeof deriveRuleFacts>;
const NONE: Lists = { neverFired: [], needsRival: [], needsTarget: [] };
const NEVER_FIRED: Lists = { ...NONE, neverFired: ['r'] };
const NEEDS_RIVAL: Lists = { ...NONE, needsRival: ['r'] };
const NEEDS_TARGET: Lists = { ...NONE, needsTarget: ['r'] };

describe('deriveRuleFacts', () => {
  it.each<[string, RuleShape, number, number | undefined, Lists]>([
    ['fired solo', shape('born'), 3, undefined, NONE],
    ['fired solo, not beside the rival', shape('die'), 3, 0, NONE],
    ['fired beside the rival only', shape('die'), 0, 2, NEEDS_RIVAL],
    ['fired in neither run', shape('survive'), 0, 0, NEVER_FIRED],
    ['did not fire, no rival run', shape('survive'), 0, undefined, NEVER_FIRED],
    ['Born on an absent organism', shape('born', 'other'), 0, undefined, NEEDS_TARGET],
    ['the same, rival run made for another rule', shape('born', 'other'), 0, 0, NEEDS_TARGET],
    ['Born on two, one absent', shape('born', 'me', 'other'), 0, 0, NEEDS_TARGET],
    ['Born on its own cells', shape('born', 'me'), 0, undefined, NEVER_FIRED],
    ['Born on the rival, which it never beat', shape('born', 'rival'), 0, 0, NEVER_FIRED],
    ['Born on the rival', shape('born', 'rival'), 0, 4, NEEDS_RIVAL],
    ['Die on an absent organism', shape('die', 'other'), 0, undefined, NEVER_FIRED],
    ['Survive on an absent organism', shape('survive', 'other'), 0, undefined, NEVER_FIRED],
  ])('%s', (_, rule, solo, withRival, expected) => {
    expect(derive([rule], solo, withRival)).toEqual(expected);
  });

  it('lists a shared id once, by the shared count first', () => {
    const rules = [shape('born'), shape('born', 'other')];
    expect(derive(rules, 5)).toEqual(NONE);
    expect(derive(rules, 0, 5)).toEqual(NEEDS_RIVAL);
    expect(derive(rules, 0)).toEqual(NEEDS_TARGET);
  });

  it("keeps the organism's rule order", () => {
    const rules = ['z', 'a', 'm'].map((id) => ({ ...shape('die'), id }));
    const { neverFired } = deriveRuleFacts({
      rules,
      organismId: 'me',
      rivalId: 'rival',
      solo: { a: 0, m: 0, z: 0 },
    });
    expect(neverFired).toEqual(['z', 'a', 'm']);
  });
});

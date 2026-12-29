import { CONWAYS_CLASSIC } from '@gol/test-utils';
import { describe, expect, it } from 'vitest';
import type { Action, SurvivalRule } from '../gol/survivalRules';
import { goldenRule } from '../testSupport/goldenBattles';
import { needsRivalRun, reservedRivalId, splitSoup } from './rivalRun';

type Condition = SurvivalRule['conditions'][number];
const withCondition = (condition: Condition, action: Action = 'born') => [
  goldenRule('plain', [{ property: 'neighborCount', operator: 'eq', pattern: 3 }], 'born'),
  goldenRule('r', [{ property: 'age', operator: 'gte', pattern: 0 }, condition], action),
];

describe('needsRivalRun', () => {
  const occupied: Condition = { property: 'cellState', operator: 'eq', pattern: 'occupied' };

  it.each<[string, Condition]>([
    ['cellState occupied', occupied],
    ['occupantNeighborCount', { property: 'occupantNeighborCount', operator: 'eq', pattern: 0 }],
    ["the rival's id", { property: 'organismType', operator: 'eq', pattern: 'rival' }],
  ])('is asked for by %s', (_, condition) => {
    expect(needsRivalRun(withCondition(condition), 'rival')).toBe(true);
  });

  it.each(['born', 'survive', 'die'] as const)('is asked for by a %s rule', (action) => {
    expect(needsRivalRun(withCondition(occupied, action), 'rival')).toBe(true);
  });

  it.each<[string, Condition]>([
    ['cellState empty', { property: 'cellState', operator: 'eq', pattern: 'empty' }],
    ["another organism's id", { property: 'organismType', operator: 'eq', pattern: 'other' }],
  ])('is not asked for by %s', (_, condition) => {
    expect(needsRivalRun(withCondition(condition), 'rival')).toBe(false);
  });

  it("is not asked for by Conway's Classic, or by no rules at all", () => {
    expect(needsRivalRun(CONWAYS_CLASSIC.survivalRules, 'rival')).toBe(false);
    expect(needsRivalRun([], 'rival')).toBe(false);
  });
});

describe('reservedRivalId', () => {
  const naming = (...ids: string[]) =>
    ids.map((pattern) =>
      goldenRule(pattern, [{ property: 'organismType', operator: 'eq', pattern }], 'born'),
    );

  it("is made from the rival's id", () => {
    expect(reservedRivalId(naming('rival'), 'rival')).toBe('rival#rival');
  });

  it('is never an id that a rule names', () => {
    expect(reservedRivalId(naming('rival#rival', 'rival#rival#'), 'rival')).toBe('rival#rival##');
  });
});

describe('splitSoup', () => {
  // A change to the draw order gives other splits for the same seed, and so other facts.
  it('is pinned cell by cell', () => {
    const [subject, rival] = splitSoup(Uint8Array.of(1, 1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1), 1618);
    expect({ subject: subject.join(''), rival: rival.join('') }).toEqual({
      subject: '010110000111',
      rival: '100000011000',
    });
  });

  it('draws nothing for a dead cell', () => {
    const owners = (soup: number[]) => {
      const [subject] = splitSoup(Uint8Array.from(soup), 7);
      return soup.flatMap((live, cell) => (live === 1 ? [subject[cell]] : []));
    };
    expect(owners([0, 1, 0, 0, 1, 1, 0, 1, 1, 1])).toEqual(owners([1, 1, 1, 1, 1, 1]));
  });
});

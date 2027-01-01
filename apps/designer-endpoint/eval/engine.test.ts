import { FACT_RUN_PROTOCOL, FACT_RUN_RIVAL } from '@gol/designer';
import { createGrid, type FactRunOrganism } from '@gol/simulation';
import { activeStrategyAnalysis } from '@gol/simulation/analysis';
import { createFactMeasurement } from '@gol/simulation/facts';
import { describe, expect, it } from 'vitest';
import { neighborsHeldBy, populationOf, rivalRun, soloRun, type WatchedSoup } from './engine';
import { SEEDS } from './fixtures/describe';
import { runOrganism } from './fixtures/explain';

/** Where a soup's population becomes 0 and stays there: the fact's own definition. */
const extinctionOf = ({ grids, subject }: WatchedSoup): number | 'none' => {
  const alive = grids.map((grid) => populationOf(grid, subject) > 0);
  const last = alive.lastIndexOf(true);
  return last === grids.length - 1 ? 'none' : last + 1;
};
function oldestIn(soups: readonly WatchedSoup[]): number {
  let oldest = 0;
  for (const { grids, subject } of soups) {
    for (const { occupant, age } of grids) {
      for (let cell = 0; cell < occupant.length; cell++) {
        const at = age[cell] ?? 0;
        if (at > oldest && occupant[cell] === subject) oldest = at;
      }
    }
  }
  return oldest;
}

/** Dies beside three rivals or more, and out within a few generations of being alone. */
const SHY: FactRunOrganism = {
  id: 'shy',
  dominance: 50,
  survivalRules: [
    {
      id: 'shy-1',
      contentHash: 'shy-1',
      conditions: [{ property: 'occupantNeighborCount', operator: 'gte', pattern: 3 }],
      payload: { summary: '', action: 'die' },
    },
    {
      id: 'shy-2',
      contentHash: 'shy-2',
      conditions: [{ property: 'neighborCount', operator: 'range', pattern: [2, 5] }],
      payload: { summary: '', action: 'survive' },
    },
  ],
};

// The helper repeats the runner's set-up, so it is held against the runner's own facts: the same
// soups, the same split, the same tie-breaks.
describe('the watched runs, against the fact runner', { timeout: 30_000 }, () => {
  it.each([
    ['an organism that dies out', runOrganism('E3'), false],
    ['an organism its rival drives back', SHY, true],
  ])('agree on %s', (_label, organism, besideRival) => {
    const measurement = createFactMeasurement({
      organism,
      protocol: FACT_RUN_PROTOCOL,
      analysis: activeStrategyAnalysis,
      rival: FACT_RUN_RIVAL,
    });
    measurement.advance(Infinity);
    const { solo, withRival } = measurement.facts();
    const { generations } = FACT_RUN_PROTOCOL;
    const alone = soloRun(organism, generations);
    expect(alone.map(extinctionOf)).toEqual(solo.extinction);
    const oldest = oldestIn(alone);
    if (typeof solo.maxAge === 'number') expect(oldest).toBe(solo.maxAge);
    else expect(oldest).toBeGreaterThanOrEqual(solo.maxAge.atLeast);
    // Asserted, so that no row can skip its half in silence.
    expect(withRival !== undefined).toBe(besideRival);
    if (withRival !== undefined) {
      expect(withRival.extinction).toContainEqual(expect.any(Number));
      expect(rivalRun(organism, generations).map(extinctionOf)).toEqual(withRival.extinction);
    }
  });

  it('start from the same soup, the rival holding what the subject does not', () => {
    const [alone] = soloRun(SEEDS, 0);
    const [shared] = rivalRun(SEEDS, 0);
    if (!alone || !shared || shared.rival === null) throw new Error('expected both runs');
    const [soup, split] = [alone.grids[0], shared.grids[0]];
    if (!soup || !split) throw new Error('expected generation 0');
    const total = populationOf(soup, alone.subject);
    expect(total).toBeGreaterThan(0);
    expect(populationOf(split, shared.subject) + populationOf(split, shared.rival)).toBe(total);
  });
});

describe('neighborsHeldBy', () => {
  it('counts one organism, never the cell itself, and stops at the edges', () => {
    const grid = createGrid(3, 3);
    const [subject] = soloRun(SEEDS, 0);
    const ref = subject?.subject;
    if (ref === undefined) throw new Error('expected a run');
    grid.occupant.fill(ref);
    expect([0, 1, 4].map((cell) => neighborsHeldBy(grid, cell, ref))).toEqual([3, 5, 8]);
    grid.occupant.fill(0, 8);
    expect(neighborsHeldBy(grid, 4, ref)).toBe(7);
  });
});

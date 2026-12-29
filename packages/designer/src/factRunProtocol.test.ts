import { CONWAYS_CLASSIC } from '@gol/domain';
import { createActiveFactRunStep } from '@gol/simulation';
import type { FactRunOrganism } from '@gol/simulation';
import { createBehaviourRun } from '@gol/simulation/facts';
import { describe, expect, it } from 'vitest';
import { FACT_RUN_PROTOCOL } from './factRunProtocol';
import { MAX_FACT_SEEDS } from './limits';

describe('FACT_RUN_PROTOCOL', () => {
  it('is pinned value by value', () => {
    // A change here changes every measured fact and invalidates the pinned eval reports.
    expect(FACT_RUN_PROTOCOL).toEqual({
      width: 50,
      height: 30,
      seeds: [1970, 1010, 2718],
      fillPercent: 30,
      generations: 200,
      tieBreakSeed: 3141,
    });
  });

  it('has distinct seeds, no more than the fact schemas accept', () => {
    const { seeds } = FACT_RUN_PROTOCOL;
    expect(new Set(seeds).size).toBe(seeds.length);
    expect(seeds.length).toBeLessThanOrEqual(MAX_FACT_SEEDS);
  });

  it('is frozen, its seeds included', () => {
    expect(Object.isFrozen(FACT_RUN_PROTOCOL)).toBe(true);
    expect(Object.isFrozen(FACT_RUN_PROTOCOL.seeds)).toBe(true);
  });
});

describe('the real runner under the real protocol', () => {
  // Built here, not imported: @gol/test-utils depends on this package.
  const SEEDS: FactRunOrganism = {
    id: 'seeds',
    dominance: 50,
    survivalRules: [
      {
        id: 'seeds-born',
        contentHash: 'seeds-born',
        conditions: [
          { property: 'cellState', operator: 'eq', pattern: 'empty' },
          { property: 'neighborCount', operator: 'eq', pattern: 2 },
        ],
        payload: { summary: '', action: 'born' },
      },
    ],
  };

  const maxAgeOf = (organism: FactRunOrganism) => {
    const run = createBehaviourRun({
      organism,
      protocol: FACT_RUN_PROTOCOL,
      createStep: createActiveFactRunStep,
    });
    run.advance(Infinity);
    return run.facts().maxAge;
  };

  it('Conway measures at least 7', () => {
    expect(maxAgeOf(CONWAYS_CLASSIC)).toEqual({ atLeast: 7 });
  });

  it('Seeds measures 0', () => {
    expect(maxAgeOf(SEEDS)).toBe(0);
  });
});

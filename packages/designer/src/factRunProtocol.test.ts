import { CONWAYS_CLASSIC } from '@gol/domain';
import { createActiveFactRunStep } from '@gol/simulation';
import type { FactRunOrganism } from '@gol/simulation';
import { activeStrategyAnalysis } from '@gol/simulation/analysis';
import { createBehaviourRun, createFactMeasurement } from '@gol/simulation/facts';
import { describe, expect, it } from 'vitest';
import { FACT_RUN_PROTOCOL, FACT_RUN_RIVAL } from './factRunProtocol';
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
      rivalSplitSeed: 1618,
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

describe('FACT_RUN_RIVAL', () => {
  it("is the built-in Conway's Classic", () => {
    expect(FACT_RUN_RIVAL).toBe(CONWAYS_CLASSIC);
    expect(FACT_RUN_RIVAL).toMatchObject({ id: 'conways-classic', dominance: 50 });
  });
});

// The real protocol is 600 generations of 50×30, 1200 with the rival run, and coverage instruments
// every cell of it: the rival-run test took 3.7 s locally and 5.3 s on CI's runner, past Vitest's 5 s
// default (PR #130's first run). The budget is widened for these runs, not for the file.
describe('the real runner under the real protocol', { timeout: 30_000 }, () => {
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

  const measure = (organism: FactRunOrganism) => {
    const run = createFactMeasurement({
      organism,
      protocol: FACT_RUN_PROTOCOL,
      analysis: activeStrategyAnalysis,
      rival: FACT_RUN_RIVAL,
    });
    run.advance(Infinity);
    return run.facts();
  };

  it('Conway fires both its rules and needs no rival', () => {
    const facts = measure(CONWAYS_CLASSIC);
    expect(facts.withRival).toBeUndefined();
    const counts = Object.values(facts.solo.ruleFired);
    expect(counts).toHaveLength(2);
    expect(Math.min(...counts)).toBeGreaterThan(0);
  });

  it('a Die rule on the neighbours of others needs one', () => {
    const facts = measure({
      id: 'surrounded',
      dominance: 50,
      survivalRules: [
        ...CONWAYS_CLASSIC.survivalRules,
        {
          id: 'surrounded-die',
          contentHash: 'surrounded-die',
          conditions: [{ property: 'occupantNeighborCount', operator: 'gte', pattern: 3 }],
          payload: { summary: '', action: 'die' },
        },
      ],
    });
    expect(facts).toMatchObject({
      neverFired: [],
      needsRival: ['surrounded-die'],
      needsTarget: [],
    });
  });
});

import type { OrganismRef } from '../gol/cellSubject';
import { createGridBuffers, swapGridBuffers } from '../grid/doubleBuffer';
import { cloneGrid } from '../grid/grid';
import type { Grid } from '../grid/grid';
import {
  classifyTrend,
  detectOscillation,
  FACT_HORIZON,
  finalExtinction,
  OSCILLATION_FROM,
} from './factDefinitions';
import type { ExtinctionValue, FactRunStep, OscillationValue, TrendValue } from './types';

export interface SeedRunInput {
  /** The starting grid. Copied, never written: the caller keeps it. */
  readonly initial: Grid;
  readonly step: FactRunStep;
  /** The organism being measured, as the step's roster numbers it. */
  readonly subject: OrganismRef;
}

/** What one starting grid showed. The run's own values are combined from these across seeds. */
export interface SeedFacts {
  readonly extinction: ExtinctionValue;
  readonly trend: TrendValue;
  readonly oscillation: OscillationValue;
  /** The raw age; `maxAgeValue` decides whether it is saturated. */
  readonly highestAge: number;
}

export interface SeedRun {
  /** Runs at most `maxGenerations` generations and returns how many it ran. */
  advance(maxGenerations: number): number;
  /** The facts once every generation has run, `null` before. */
  facts(): SeedFacts | null;
}

/**
 * One starting grid, stepped to the horizon and observed at every generation. It takes a grid and
 * not a soup, so a hand-placed pattern and the rival run's split soup (Story 8.10) measure through
 * the same code.
 *
 * ⚠️ It never stops at an empty generation. A Born rule that matches an empty cell with 0 neighbours
 * of its own kind brings the organism back, and every fact, `extinction` included, is read from what
 * follows.
 */
export function createSeedRun({ initial, step, subject }: SeedRunInput): SeedRun {
  let buffers = createGridBuffers(cloneGrid(initial));
  const populations: number[] = [];
  let lateStates: Grid[] = [];
  let highestAge = 0;
  let facts: SeedFacts | null = null;

  function observe(generation: number): void {
    const { occupant, age } = buffers.front;
    let population = 0;
    for (let cell = 0; cell < occupant.length; cell++) {
      // The subject's own cells, never "any occupied cell": a rival's cells are not its population.
      if (occupant[cell] !== subject) continue;
      population++;
      if (age[cell] > highestAge) highestAge = age[cell];
    }
    populations.push(population);
    if (generation >= OSCILLATION_FROM) lateStates.push(cloneGrid(buffers.front));
  }

  observe(0);

  return {
    advance(maxGenerations: number): number {
      const first = populations.length;
      const last = Math.min(FACT_HORIZON, first - 1 + maxGenerations);
      for (let generation = first; generation <= last; generation++) {
        // The same guard as `stepGridBuffers`: a step that returned a grid of its own would leave
        // `back` unwritten, and the swap would promote the grid from two generations ago.
        if (step.step(buffers.front, buffers.back) !== buffers.back) {
          throw new Error('fact run: the step must write and return the destination it was given');
        }
        buffers = swapGridBuffers(buffers);
        observe(generation);
      }
      if (facts === null && last === FACT_HORIZON) {
        facts = {
          extinction: finalExtinction(populations),
          trend: classifyTrend(populations),
          oscillation: detectOscillation(lateStates),
          highestAge,
        };
        lateStates = [];
      }
      return last - first + 1;
    },
    facts: () => facts,
  };
}

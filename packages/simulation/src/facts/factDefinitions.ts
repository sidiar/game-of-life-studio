// The grid facts exactly as `behaviour-facts.md` defines them, as pure functions of what a run
// observed (RFC-009 Decision 6). The numbers below ARE the definitions, so they live beside the
// classifiers and not in the protocol: a run with another window would return the same fact names
// meaning something else.
//
// Generations are counted from the starting grid: generation 0 is the soup, generation g is the
// grid after g steps, and a run observes 0 to FACT_HORIZON inclusive.
import type { Grid } from '../grid/grid';
import type { ExtinctionValue, MaxAgeValue, OscillationValue, TrendValue } from './types';

/** The last observed generation. */
export const FACT_HORIZON = 200;

const STABLE_FROM = 20;
/** The end of the `stable` window, and the generation `grows` and `shrinks` compare with the start. */
const TREND_GENERATION = 100;
const STABLE_TOLERANCE_PERCENT = 10;
const GROWS_PERCENT = 150;
const SHRINKS_PERCENT = 50;

/** `oscillation` compares whole states from here to `FACT_HORIZON`. */
export const OSCILLATION_FROM = 150;
const MIN_PERIOD = 2;
const MAX_PERIOD = 10;

/**
 * An organism counts as extinct only if it is gone for at least this many generations up to the
 * horizon. The longest period `oscillation` looks for, so one that blinks is never read as dead
 * because the run happened to stop on an empty generation.
 */
const GONE_FOR = MAX_PERIOD;

/** The table's order: the per-seed "first match wins", and the winner of a tie between seeds. */
const TREND_ORDER: readonly TrendValue[] = ['dies_out', 'stable', 'grows', 'shrinks', 'wanders'];

/**
 * The generation the organism disappeared for good: population 0 from there to the end of the run.
 * `populations[g]` is generation g's population.
 *
 * ⚠️ Not the first empty generation. An organism born beside others and away from its own kind can
 * vanish and come back while a rival holds the grid (owner decision, 2026-12-29).
 */
export function finalExtinction(populations: readonly number[]): ExtinctionValue {
  let generation = populations.length;
  while (generation > 0 && populations[generation - 1] === 0) generation--;
  return populations.length - generation >= GONE_FOR ? generation : 'none';
}

/**
 * One seed's trend, first match wins. The comparisons are on integers: a mean or a ratio in
 * floating point would make the exact boundaries (±10%, 1.5x, 0.5x) depend on rounding.
 */
export function classifyTrend(populations: readonly number[]): TrendValue {
  if (finalExtinction(populations) !== 'none') return 'dies_out';

  const window = populations.slice(STABLE_FROM, TREND_GENERATION + 1);
  const sum = window.reduce((total, population) => total + population, 0);
  // "Above 0" is a test of its own: an organism that comes back after the window was 0 all through it,
  // which is within any tolerance of its mean.
  const isStable =
    sum > 0 &&
    window.every(
      (population) =>
        100 * Math.abs(population * window.length - sum) <= STABLE_TOLERANCE_PERCENT * sum,
    );
  if (isStable) return 'stable';

  const initial = populations[0];
  const later = populations[TREND_GENERATION];
  if (100 * later >= GROWS_PERCENT * initial) return 'grows';
  if (100 * later <= SHRINKS_PERCENT * initial) return 'shrinks';
  return 'wanders';
}

/** The trend most seeds have; on a tie, the tied value that comes first in `TREND_ORDER`. */
export function majorityTrend(trends: readonly TrendValue[]): TrendValue {
  const seedsWith = (value: TrendValue) => trends.filter((trend) => trend === value).length;
  return TREND_ORDER.reduce((best, value) => (seedsWith(value) > seedsWith(best) ? value : best));
}

function sameState(a: Grid, b: Grid): boolean {
  for (let cell = 0; cell < a.occupant.length; cell++) {
    if (a.occupant[cell] !== b.occupant[cell] || a.age[cell] !== b.age[cell]) return false;
  }
  return true;
}

function repeatsEvery(period: number, states: readonly Grid[]): boolean {
  for (let index = 0; index + period < states.length; index++) {
    if (!sameState(states[index], states[index + period])) return false;
  }
  return true;
}

/**
 * The smallest period that repeats the whole state, over the states of generations
 * `OSCILLATION_FROM` to `FACT_HORIZON` in order. State is occupant AND age, of every organism on
 * the grid: age is a rule input, so a grid whose ages still climb has not repeated.
 */
export function detectOscillation(states: readonly Grid[]): OscillationValue {
  // First, because a grid that has stopped changing also repeats at 2: without this a still life
  // (or an empty grid) would be reported as blinking.
  if (repeatsEvery(1, states)) return 'none';
  for (let period = MIN_PERIOD; period <= MAX_PERIOD; period++) {
    if (repeatsEvery(period, states)) return period;
  }
  return 'none';
}

/**
 * The run's `maxAge`. Phase 3 saturates AT `maxRelevantAge`, so an age equal to it means "at least
 * this": the cell outlived the counter, it did not die there (RFC-004 §3.3).
 */
export function maxAgeValue(highestAge: number, maxRelevantAge: number): MaxAgeValue {
  return highestAge === maxRelevantAge ? { atLeast: maxRelevantAge } : highestAge;
}

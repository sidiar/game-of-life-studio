import { describe, expect, it } from 'vitest';
import { createGrid } from '../grid/grid';
import type { Grid } from '../grid/grid';
import {
  classifyTrend,
  detectOscillation,
  FACT_HORIZON,
  finalExtinction,
  majorityTrend,
  maxAgeValue,
  OSCILLATION_FROM,
} from './factDefinitions';

/** Populations of generations 0 to 200, from a function of the generation. */
const series = (at: (generation: number) => number) =>
  Array.from({ length: FACT_HORIZON + 1 }, (_, generation) => at(generation));

/** 100 everywhere except the named generations. */
const around100 = (exceptions: Record<number, number>) =>
  series((generation) => exceptions[generation] ?? 100);

describe('finalExtinction', () => {
  it.each([
    ['never', series(() => 1), 'none'],
    ['in the starting grid', series(() => 0), 0],
    ['for good at generation 7', series((g) => (g < 7 ? 5 : 0)), 7],
    ['gone twice, the second time for good', series((g) => (g === 7 || g > 20 ? 0 : 5)), 21],
    ['gone and back', series((g) => (g === 7 ? 0 : 5)), 'none'],
    ['gone for exactly the last 10 generations', series((g) => (g < 191 ? 5 : 0)), 191],
    ['gone for only the last 9', series((g) => (g < 192 ? 5 : 0)), 'none'],
    // Period 10, alive one generation in ten: the run ends on its longest empty stretch.
    ['blinking at the longest period', series((g) => (g % 10 === 1 ? 5 : 0)), 'none'],
  ])('%s', (_, populations, expected) => {
    expect(finalExtinction(populations)).toBe(expected);
  });
});

describe('classifyTrend', () => {
  it.each([
    ['stable, then gone for good', series((g) => (g < 191 ? 100 : 0)), 'dies_out'],
    ['gone too late to tell', around100({ 200: 0 }), 'stable'],
    ['gone and back before the window', around100({ 5: 0 }), 'stable'],
    ['gone and back inside the window', around100({ 60: 0 }), 'wanders'],
    [
      'gone all through the window, then back',
      series((g) => (g < 20 || g > 100 ? 100 : 0)),
      'shrinks',
    ],
    // The window's mean is 100 in each of the next two.
    ['exactly ±10% of the mean', around100({ 20: 110, 100: 90 }), 'stable'],
    ['one past ±10%', around100({ 20: 111, 60: 89 }), 'wanders'],
    ['outside ±10% only before and after the window', around100({ 19: 500, 101: 500 }), 'stable'],
    ['grown before generation 20 and flat after', series((g) => (g < 10 ? 10 : 100)), 'stable'],
    ['exactly 1.5x', around100({ 100: 150 }), 'grows'],
    ['just under 1.5x', around100({ 100: 149 }), 'wanders'],
    ['exactly 0.5x', around100({ 100: 50 }), 'shrinks'],
    ['just over 0.5x', around100({ 100: 51 }), 'wanders'],
  ])('%s', (_, populations, expected) => {
    expect(classifyTrend(populations)).toBe(expected);
  });
});

describe('majorityTrend', () => {
  it('takes the value most seeds have', () => {
    expect(majorityTrend(['wanders', 'dies_out', 'wanders'])).toBe('wanders');
  });

  it('breaks a tie by the order of the definitions, not of the seeds', () => {
    expect(majorityTrend(['wanders', 'shrinks', 'grows'])).toBe('grows');
    expect(majorityTrend(['shrinks', 'stable', 'stable', 'shrinks'])).toBe('stable');
  });

  it('takes the only seed there is', () => {
    expect(majorityTrend(['shrinks'])).toBe('shrinks');
  });
});

describe('detectOscillation', () => {
  const COUNT = FACT_HORIZON - OSCILLATION_FROM + 1;
  /** One-cell states of the window, from the cell's [occupant, age] at each index. */
  const states = (at: (index: number) => [occupant: number, age: number]): Grid[] =>
    Array.from({ length: COUNT }, (_, index) => {
      const grid = createGrid(1, 1);
      [grid.occupant[0], grid.age[0]] = at(index);
      return grid;
    });

  it('reports a grid that has stopped changing as none, not as period 2', () => {
    expect(detectOscillation(states(() => [1, 7]))).toBe('none');
    expect(detectOscillation(states(() => [0, 0]))).toBe('none');
  });

  it.each([2, 3, 10])('finds period %i', (period) => {
    expect(detectOscillation(states((i) => [i % period === 0 ? 1 : 0, 0]))).toBe(period);
  });

  it('does not look past period 10', () => {
    expect(detectOscillation(states((i) => [i % 11 === 0 ? 1 : 0, 0]))).toBe('none');
  });

  it('needs the period to hold up to the last generation', () => {
    expect(detectOscillation(states((i) => [i === COUNT - 1 ? 2 : i % 2, 0]))).toBe('none');
  });

  it('reads the age buffer too, not the occupant alone', () => {
    expect(detectOscillation(states((i) => [1, i % 4]))).toBe(4);
    expect(detectOscillation(states((i) => [i % 2, i]))).toBe('none');
  });
});

describe('maxAgeValue', () => {
  it('is saturated only at the ceiling', () => {
    expect(maxAgeValue(7, 7)).toEqual({ atLeast: 7 });
    expect(maxAgeValue(6, 7)).toBe(6);
    expect(maxAgeValue(7, 21)).toBe(7);
  });
});

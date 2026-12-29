import { describe, expect, it } from 'vitest';
import { createSoup } from './soup';

describe('createSoup', () => {
  it('draws one cell at a time, row-major, from the seed (golden)', () => {
    // Pinned by hand from the first run. A failure here means the draw changed, and with it every
    // measured fact and every pinned eval report: fix the draw, not this list.
    expect([...createSoup(6, 4, 30, 1970)]).toEqual([
      ...[1, 0, 0, 0, 0, 0],
      ...[1, 1, 1, 0, 0, 0],
      ...[0, 0, 0, 0, 0, 1],
      ...[0, 1, 0, 0, 0, 1],
    ]);
  });

  it('fills nothing at 0% and everything at 100%', () => {
    expect(createSoup(5, 3, 0, 1).every((cell) => cell === 0)).toBe(true);
    expect(createSoup(5, 3, 100, 1).every((cell) => cell === 1)).toBe(true);
  });

  it('refuses a size that is not a grid size', () => {
    expect(() => createSoup(-1, 3, 30, 1)).toThrow('width');
    expect(() => createSoup(3, 1.5, 30, 1)).toThrow('height');
  });

  it.each([NaN, -1, 101, 30.5])('refuses a fill of %s', (fillPercent) => {
    expect(() => createSoup(3, 3, fillPercent, 1)).toThrow('fillPercent');
  });

  it('refuses a seed that is not an integer', () => {
    expect(() => createSoup(3, 3, 30, 1.5)).toThrow('seed');
  });
});

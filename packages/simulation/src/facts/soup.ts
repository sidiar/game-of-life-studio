import { assertDimension } from '../grid/grid';
import { createRng } from '../strategy/rng';

/** @throws Error unless `fillPercent` is an integer from 0 to 100. */
export function assertFillPercent(name: string, fillPercent: number): void {
  // NaN would compare false against every draw and return an empty soup, which then measures as
  // "extinct at generation 0" for any organism.
  if (!Number.isInteger(fillPercent) || fillPercent < 0 || fillPercent > 100) {
    throw new Error(`${name} must be an integer in 0..100, got ${fillPercent}`);
  }
}

/**
 * A seeded random soup, as a row-major occupancy mask (0 or 1). A mask and not a `Grid`, because
 * who holds each live cell is the run's decision: the rival run (Story 8.10) replays the same soup
 * and assigns its cells by a second draw.
 *
 * ⚠️ The draw order is part of the measurement: one generator per soup, cells row-major, exactly
 * one `int(100)` per cell and nothing else drawn from it. Any other order gives different soups for
 * the same seeds and silently changes every fact. `soup.test.ts` pins one soup cell by cell.
 */
export function createSoup(
  width: number,
  height: number,
  fillPercent: number,
  seed: number,
): Uint8Array {
  assertDimension('createSoup: width', width);
  assertDimension('createSoup: height', height);
  assertFillPercent('createSoup: fillPercent', fillPercent);

  const rng = createRng(seed);
  const mask = new Uint8Array(width * height);
  for (let cell = 0; cell < mask.length; cell++) {
    if (rng.int(100) < fillPercent) mask[cell] = 1;
  }
  return mask;
}

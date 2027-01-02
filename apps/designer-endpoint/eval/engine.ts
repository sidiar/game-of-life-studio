import { FACT_RUN_PROTOCOL, FACT_RUN_RIVAL } from '@gol/designer';
import {
  cloneGrid,
  createGrid,
  createRng,
  type FactRunOrganism,
  type Grid,
  type OrganismRef,
} from '@gol/simulation';
import { createActiveFactRunStep } from '@gol/simulation/analysis';
import { createSoup } from '@gol/simulation/facts';

/** One soup of the protocol, watched generation by generation: what the facts do not say. */
export interface WatchedSoup {
  /** The grid after each generation; `grids[0]` is the soup. */
  readonly grids: readonly Grid[];
  /** The organism's own cells in them, and the rival's in a rival run. */
  readonly subject: OrganismRef;
  readonly rival: OrganismRef | null;
}

/** The organism alone, on each soup of the fact run's protocol. */
export function soloRun(organism: FactRunOrganism, generations: number): WatchedSoup[] {
  return watch([organism], generations, (soup) => [soup]);
}

/** The organism beside the protocol's rival, on the same soups shared out as the fact run does. */
export function rivalRun(organism: FactRunOrganism, generations: number): WatchedSoup[] {
  return watch([organism, FACT_RUN_RIVAL], generations, splitSoup);
}

// ⚠️ The fact runner's own set-up, repeated because it exports none of it (its draw orders included:
// `packages/simulation/src/facts/`). `engine.test.ts` pins this helper against the runner's facts.
function watch(
  roster: readonly FactRunOrganism[],
  generations: number,
  share: (soup: Uint8Array) => readonly Uint8Array[],
): WatchedSoup[] {
  const { width, height, fillPercent, seeds, tieBreakSeed } = FACT_RUN_PROTOCOL;
  return seeds.map((seed) => {
    const step = createActiveFactRunStep(roster, createRng(tieBreakSeed));
    const [subject, rival = null] = roster.map(({ id }) => {
      const ref = step.refById.get(id);
      if (ref === undefined) throw new Error(`the step's roster has no organism "${id}"`);
      return ref;
    });
    if (subject === undefined) throw new Error('a run needs an organism');

    let grid = createGrid(width, height);
    share(createSoup(width, height, fillPercent, seed)).forEach((mask, member) => {
      const ref = member === 0 ? subject : rival;
      mask.forEach((live, cell) => {
        if (live === 1 && ref !== null) grid.occupant[cell] = ref;
      });
    });
    const grids = [cloneGrid(grid)];
    for (let generation = 1; generation <= generations; generation++) {
      grid = step.step(grid, createGrid(width, height));
      grids.push(grid);
    }
    return { grids, subject, rival };
  });
}

/** One draw per live cell, row by row, 0 for the subject: the fact runner's split. */
function splitSoup(soup: Uint8Array): readonly Uint8Array[] {
  const rng = createRng(FACT_RUN_PROTOCOL.rivalSplitSeed);
  const subject = new Uint8Array(soup.length);
  const rival = new Uint8Array(soup.length);
  soup.forEach((live, cell) => {
    if (live === 1) (rng.int(2) === 0 ? subject : rival)[cell] = 1;
  });
  return [subject, rival];
}

/** How many cells of a grid one organism holds. */
export function populationOf({ occupant }: Grid, ref: OrganismRef): number {
  let count = 0;
  for (const held of occupant) if (held === ref) count++;
  return count;
}

/** How many of a cell's neighbours one organism holds; the grid's edges are hard (FR-5.9). */
export function neighborsHeldBy(grid: Grid, cell: number, ref: OrganismRef): number {
  const { width, height, occupant } = grid;
  const column = cell % width;
  const row = (cell - column) / width;
  let count = 0;
  for (let y = Math.max(0, row - 1); y <= Math.min(height - 1, row + 1); y++) {
    for (let x = Math.max(0, column - 1); x <= Math.min(width - 1, column + 1); x++) {
      if ((x !== column || y !== row) && occupant[y * width + x] === ref) count++;
    }
  }
  return count;
}
